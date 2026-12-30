import * as StellarSdk from '@stellar/stellar-sdk';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { DomainRuleError } from '@/core/domain/state-machine';
import { db, isDatabaseConfigured } from '@/db';
import {
  egressVouchers,
  registeredSmartAccounts,
  sponsorshipLedger,
  sponsorshipReservations,
  type SponsorshipPoolId,
} from '@/db/schema';

export type EconomicOperationKind =
  | 'smart_account_deploy'
  | 'self_admin'
  | 'deploy_escrow_factory'
  | 'fund_escrow'
  | 'milestone_checkin'
  | 'milestone_evidence'
  | 'milestone_approve'
  | 'milestone_approve_and_release'
  | 'milestone_release'
  | 'milestone_dispute'
  | 'dispute_resolve'
  | 'withdraw_remaining_funds'
  | 'usdc_egress_transfer';

export type CircuitBreakerLevel = 'OK' | 'YELLOW' | 'ORANGE' | 'RED';

export type DynamicFeeToleranceTier =
  | 'LEVEL_1_NORMAL'
  | 'LEVEL_2_ACCEPTABLE_VARIANCE'
  | 'LEVEL_3_ECONOMIC_RISK';

/**
 * Empirically verified on Stellar Testnet (#6406865) and Mainnet (#66153359) under Protocol 30 (`CAP-0062`):
 * `rs-soroban-env` clamps `fee_per_rent_1kb` to `MINIMUM_WRITE_FEE_PER_1KB = 1,000 stroops/KB`
 * even when the linear interpolation `rentLow + interp` is negative (`< 66.67%` of `sorobanStateTargetSizeBytes`).
 * Kept strictly scoped to Testnet (`resolveEffectiveWriteRentRateStroops`) so Mainnet models/configs remain untouched.
 */
export const TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS = 1_000n;
export const MAX_SIMULATION_LEDGER_DRIFT = 12;
export const MAX_SESSION_SPONSORED_FEE_NORMAL_TESTNET_STROOPS = 25_000_000n; // 2.50 XLM cumulative session cap (non-surge)
export const MAX_SESSION_SPONSORED_FEE_SURGE_TESTNET_STROOPS = 2_500_000_000n; // 250 XLM cumulative session cap (5000x surge only)

export interface LiveSorobanCostRegime {
  network: 'testnet' | 'mainnet';
  fetchedAtMs: number;
  latestLedger?: number;
  writeRentRatePer1KbStroops: bigint;
  effectiveWriteRentRatePer1KbStroops?: bigint;
  persistentRentRateDenominator?: bigint;
  sorobanInclusionP90Stroops: bigint;
  recommendedInclusionBaseFeeStroops: bigint;
  avgLiveSorobanStateBytes: bigint;
  sorobanStateTargetSizeBytes: bigint;
  isStateAboveTarget: boolean;
}

export interface FeeToleranceDiagnosticEntry {
  diagnosticRef: string;
  timestamp: string;
  network: 'testnet' | 'mainnet';
  operationKind: EconomicOperationKind;
  tier: DynamicFeeToleranceTier;
  declaredMaxFeeStroops: string;
  estimatedNetStroops: string;
  estimatedDeclaredMaxStroops: string;
  level1NormalCeilingStroops: string;
  level2AcceptableCeilingStroops: string;
  hardCapStroops: string;
  effectiveWriteRentRatePer1KbStroops: string;
  rpcRefreshed: boolean;
  resimulated: boolean;
  reasonCode: string;
  agreementId: string | null;
}

const recentFeeToleranceDiagnostics: FeeToleranceDiagnosticEntry[] = [];

function pushFeeToleranceDiagnostic(entry: FeeToleranceDiagnosticEntry): void {
  recentFeeToleranceDiagnostics.unshift(entry);
  if (recentFeeToleranceDiagnostics.length > 80) {
    recentFeeToleranceDiagnostics.length = 80;
  }
}

export function getRecentFeeToleranceDiagnostics(): FeeToleranceDiagnosticEntry[] {
  return [...recentFeeToleranceDiagnostics];
}

export function resolveEffectiveWriteRentRateStroops(
  regime: LiveSorobanCostRegime
): bigint {
  if (regime.network === 'mainnet') {
    // Section 5 constraint: Do NOT alter Mainnet model/parameters
    return regime.writeRentRatePer1KbStroops;
  }
  if (
    regime.effectiveWriteRentRatePer1KbStroops &&
    regime.effectiveWriteRentRatePer1KbStroops > 0n
  ) {
    return regime.effectiveWriteRentRatePer1KbStroops;
  }
  return regime.writeRentRatePer1KbStroops <
    TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS
    ? TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS
    : regime.writeRentRatePer1KbStroops;
}

const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  StellarSdk.Networks.TESTNET;

let cachedRegime: LiveSorobanCostRegime | null = null;
let regimeInFlight: Promise<LiveSorobanCostRegime> | null = null;

function isMainnetPassphrase(passphrase = NETWORK_PASSPHRASE): boolean {
  return passphrase === StellarSdk.Networks.PUBLIC;
}

/**
 * Canonical `rs-soroban-env` v30.0.1 write rent rate per 1 KB calculation.
 */
export function computeWriteRentRatePer1KbStroops(params: {
  avgLiveStateBytes: bigint;
  targetStateBytes: bigint;
  rentLow: bigint;
  rentHigh: bigint;
  growthFactor: bigint;
}): bigint {
  const { avgLiveStateBytes, targetStateBytes, rentLow, rentHigh, growthFactor } =
    params;
  if (targetStateBytes <= 0n) return 1n;
  const spread = rentHigh - rentLow;
  let rate: bigint;
  if (avgLiveStateBytes <= targetStateBytes) {
    const interp =
      (spread * avgLiveStateBytes + targetStateBytes - 1n) / targetStateBytes;
    rate = rentLow + interp;
  } else {
    const excess = avgLiveStateBytes - targetStateBytes;
    const surge =
      (spread * excess * growthFactor + targetStateBytes - 1n) / targetStateBytes;
    rate = rentHigh + surge;
  }
  return rate < 1n ? 1n : rate;
}

export async function getLiveSorobanCostRegime(options?: {
  forceRefresh?: boolean;
  rpcUrlOverride?: string;
  networkPassphraseOverride?: string;
}): Promise<LiveSorobanCostRegime> {
  const now = Date.now();
  if (
    !options?.forceRefresh &&
    !options?.rpcUrlOverride &&
    cachedRegime &&
    now - cachedRegime.fetchedAtMs < 45_000
  ) {
    return cachedRegime;
  }
  if (!options?.forceRefresh && !options?.rpcUrlOverride && regimeInFlight) {
    return regimeInFlight;
  }

  const targetRpc = options?.rpcUrlOverride || RPC_URL;
  const passphrase = options?.networkPassphraseOverride || NETWORK_PASSPHRASE;
  const network: 'testnet' | 'mainnet' = isMainnetPassphrase(passphrase)
    ? 'mainnet'
    : 'testnet';

  const fetchPromise = (async (): Promise<LiveSorobanCostRegime> => {
    try {
      const rpc = new StellarSdk.rpc.Server(targetRpc);
      const ledgerCostKey = StellarSdk.xdr.LedgerKey.configSetting(
        new StellarSdk.xdr.LedgerKeyConfigSetting({
          configSettingId:
            StellarSdk.xdr.ConfigSettingId.configSettingContractLedgerCostV0,
        })
      );
      const windowKey = StellarSdk.xdr.LedgerKey.configSetting(
        new StellarSdk.xdr.LedgerKeyConfigSetting({
          configSettingId:
            StellarSdk.xdr.ConfigSettingId
              .configSettingLiveSorobanStateSizeWindow,
        })
      );
      const archivalKey = StellarSdk.xdr.LedgerKey.configSetting(
        new StellarSdk.xdr.LedgerKeyConfigSetting({
          configSettingId:
            StellarSdk.xdr.ConfigSettingId.configSettingStateArchival,
        })
      );

      const [feeStats, entriesRes] = await Promise.all([
        rpc.getFeeStats(),
        fetch(targetRpc, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getLedgerEntries',
            params: {
              keys: [
                ledgerCostKey.toXDR('base64'),
                windowKey.toXDR('base64'),
                archivalKey.toXDR('base64'),
              ],
            },
          }),
        }).then((r) => r.json()),
      ]);

      const p90Raw = BigInt(feeStats?.sorobanInclusionFee?.p90 || '100');
      const recommendedIncl =
        p90Raw * 2n < 1000n
          ? 1000n
          : p90Raw * 2n > 100_000n
            ? 100_000n
            : p90Raw * 2n;

      let targetBytes = network === 'mainnet' ? 3_000_000_000n : 7_000_000_000n;
      let rentLow = -17_000n;
      let rentHigh = 10_000n;
      let growthFactor = 5_000n;
      let persistentDenom = network === 'mainnet' ? 1_126n : 2_103n;
      let avgStateBytes = network === 'mainnet' ? 1_650_000_000n : 7_000_000_000n;

      for (const item of entriesRes?.result?.entries || []) {
        const data = StellarSdk.xdr.LedgerEntryData.fromXDR(item.xdr, 'base64');
        if (data.type !== 'configSetting') continue;
        const cs = data.configSetting;
        if (cs.type === 'configSettingContractLedgerCostV0') {
          const v = cs.contractLedgerCost;
          targetBytes = BigInt(v.sorobanStateTargetSizeBytes.toString());
          rentLow = BigInt(v.rentFee1KbSorobanStateSizeLow.toString());
          rentHigh = BigInt(v.rentFee1KbSorobanStateSizeHigh.toString());
          growthFactor = BigInt(v.sorobanStateRentFeeGrowthFactor);
        } else if (cs.type === 'configSettingStateArchival') {
          const rawDenom = BigInt(
            cs.stateArchivalSettings.persistentRentRateDenominator.toString()
          );
          if (rawDenom > 0n) persistentDenom = rawDenom;
        } else if (cs.type === 'configSettingLiveSorobanStateSizeWindow') {
          const samples = cs.liveSorobanStateSizeWindow || [];
          if (samples.length > 0) {
            const sum = samples.reduce(
              (acc: bigint, val: { toString(): string }) =>
                acc + BigInt(val.toString()),
              0n
            );
            avgStateBytes = sum / BigInt(samples.length);
          }
        }
      }

      const writeRentRatePer1KbStroops = computeWriteRentRatePer1KbStroops({
        avgLiveStateBytes: avgStateBytes,
        targetStateBytes: targetBytes,
        rentLow,
        rentHigh,
        growthFactor,
      });
      const effectiveWriteRentRatePer1KbStroops =
        network === 'testnet' &&
        writeRentRatePer1KbStroops < TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS
          ? TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS
          : writeRentRatePer1KbStroops;
      const latestLedger = Number(
        entriesRes?.result?.latestLedger ||
          (feeStats as unknown as { latestLedger?: number })?.latestLedger ||
          0
      );

      const regime: LiveSorobanCostRegime = {
        network,
        fetchedAtMs: Date.now(),
        latestLedger: latestLedger > 0 ? latestLedger : undefined,
        writeRentRatePer1KbStroops,
        effectiveWriteRentRatePer1KbStroops,
        persistentRentRateDenominator: persistentDenom,
        sorobanInclusionP90Stroops: p90Raw,
        recommendedInclusionBaseFeeStroops: recommendedIncl,
        avgLiveSorobanStateBytes: avgStateBytes,
        sorobanStateTargetSizeBytes: targetBytes,
        isStateAboveTarget: avgStateBytes > targetBytes,
      };
      if (!options?.rpcUrlOverride) {
        cachedRegime = regime;
      }
      return regime;
    } catch {
      // Conservative safe fallback if RPC config query transiently fails
      const fallbackWriteRate = network === 'mainnet' ? 100n : 2_600_000n;
      return {
        network,
        fetchedAtMs: Date.now(),
        writeRentRatePer1KbStroops: fallbackWriteRate,
        effectiveWriteRentRatePer1KbStroops: fallbackWriteRate,
        sorobanInclusionP90Stroops: 200n,
        recommendedInclusionBaseFeeStroops: 1000n,
        avgLiveSorobanStateBytes:
          network === 'mainnet' ? 1_650_000_000n : 7_130_000_000n,
        sorobanStateTargetSizeBytes:
          network === 'mainnet' ? 3_000_000_000n : 7_000_000_000n,
        isStateAboveTarget: network === 'testnet',
      };
    } finally {
      if (!options?.rpcUrlOverride) {
        regimeInFlight = null;
      }
    }
  })();

  if (!options?.rpcUrlOverride) {
    regimeInFlight = fetchPromise;
  }
  return fetchPromise;
}

/**
 * Calibration profiles per operation derived from XDR forensic measurements (38 Testnet txs + Mainnet TTL adjustment):
 * - `baseStroops`: Non-refundable CPU + IO + events + TTL entry write baseline
 * - `rentFactorTestnet`: Empirical stroops per unit of `writeRentRate1Kb` on Testnet (7d min_persistent_ttl + explicit 30d bumps)
 * - `rentFactorMainnet`: Empirical stroops per unit of `writeRentRate1Kb` on Mainnet (120d min_persistent_ttl + explicit 30d bumps)
 * - `mainnetHardCapStroops`: Absolute safety ceiling on Mainnet (even at 3.00 GB saturation, NEVER 60 XLM)
 * - `testnetHardCapStroops`: Absolute safety ceiling on Testnet (accommodates 5,000x state-size surge)
 */
const OP_COST_PROFILES: Record<
  EconomicOperationKind,
  {
    pool: SponsorshipPoolId;
    baseStroops: bigint;
    rentFactorMainnet: bigint;
    rentFactorTestnet: bigint;
    testnetExtraRentPerMilestoneAbove2?: bigint;
    testnetLevel1FloorStroops: bigint;
    testnetNormalHardCapStroops: bigint;
    mainnetHardCapStroops: bigint;
    testnetHardCapStroops: bigint;
  }
> = {
  smart_account_deploy: {
    pool: 'A',
    baseStroops: 35_000n,
    rentFactorMainnet: 1_750n,
    rentFactorTestnet: 90n,
    testnetLevel1FloorStroops: 350_000n,
    testnetNormalHardCapStroops: 6_000_000n, // 0.60 XLM max when Testnet < targetBytes
    mainnetHardCapStroops: 22_000_000n, // 2.20 XLM max on Mainnet
    testnetHardCapStroops: 220_000_000n, // 22 XLM max on Testnet 5000x surge
  },
  self_admin: {
    pool: 'A',
    baseStroops: 35_000n,
    rentFactorMainnet: 1_400n,
    rentFactorTestnet: 55n,
    testnetLevel1FloorStroops: 250_000n,
    testnetNormalHardCapStroops: 5_000_000n, // 0.50 XLM
    mainnetHardCapStroops: 16_000_000n, // 1.60 XLM
    testnetHardCapStroops: 180_000_000n, // 18 XLM
  },
  deploy_escrow_factory: {
    pool: 'B',
    baseStroops: 14_000n,
    rentFactorMainnet: 750n,
    rentFactorTestnet: 135n, // 234 units at denom=1215 -> ~249k net / ~284k declaredMax at R=1000 (2 milestones)
    testnetExtraRentPerMilestoneAbove2: 30n, // +52 units at denom=1215 -> matches +58.7k declaredMax per extra milestone
    testnetLevel1FloorStroops: 450_000n, // 0.045 XLM normal declaredMax floor for 1-tx TW V2 Factory
    testnetNormalHardCapStroops: 8_500_000n, // 0.85 XLM strict cap when Testnet < targetBytes (56x tighter than 48 XLM!)
    mainnetHardCapStroops: 12_000_000n, // 1.20 XLM
    testnetHardCapStroops: 480_000_000n, // 48 XLM (active strictly when isStateAboveTarget === true)
  },
  fund_escrow: {
    pool: 'B',
    baseStroops: 45_000n,
    rentFactorMainnet: 1_200n,
    rentFactorTestnet: 170n,
    testnetExtraRentPerMilestoneAbove2: 18n,
    testnetLevel1FloorStroops: 560_000n,
    testnetNormalHardCapStroops: 12_000_000n, // 1.20 XLM
    mainnetHardCapStroops: 15_000_000n, // 1.50 XLM
    testnetHardCapStroops: 580_000_000n, // 58 XLM
  },
  milestone_checkin: {
    pool: 'B',
    baseStroops: 30_000n,
    rentFactorMainnet: 500n,
    rentFactorTestnet: 145n,
    testnetLevel1FloorStroops: 350_000n,
    testnetNormalHardCapStroops: 7_500_000n, // 0.75 XLM
    mainnetHardCapStroops: 6_500_000n, // 0.65 XLM
    testnetHardCapStroops: 400_000_000n, // 40 XLM
  },
  milestone_evidence: {
    pool: 'B',
    baseStroops: 30_000n,
    rentFactorMainnet: 400n,
    rentFactorTestnet: 40n,
    testnetLevel1FloorStroops: 220_000n,
    testnetNormalHardCapStroops: 4_000_000n, // 0.40 XLM
    mainnetHardCapStroops: 5_500_000n, // 0.55 XLM
    testnetHardCapStroops: 120_000_000n, // 12 XLM
  },
  milestone_approve: {
    pool: 'B',
    baseStroops: 28_000n,
    rentFactorMainnet: 400n,
    rentFactorTestnet: 25n,
    testnetLevel1FloorStroops: 180_000n,
    testnetNormalHardCapStroops: 3_500_000n, // 0.35 XLM
    mainnetHardCapStroops: 5_000_000n, // 0.50 XLM
    testnetHardCapStroops: 80_000_000n, // 8 XLM
  },
  usdc_egress_transfer: {
    pool: 'B',
    baseStroops: 28_000n,
    rentFactorMainnet: 500n,
    rentFactorTestnet: 145n,
    testnetLevel1FloorStroops: 350_000n,
    testnetNormalHardCapStroops: 7_000_000n, // 0.70 XLM
    mainnetHardCapStroops: 6_000_000n, // 0.60 XLM
    testnetHardCapStroops: 380_000_000n, // 38 XLM
  },
  milestone_approve_and_release: {
    pool: 'C',
    baseStroops: 42_000n,
    rentFactorMainnet: 750n,
    rentFactorTestnet: 80n,
    testnetLevel1FloorStroops: 320_000n,
    testnetNormalHardCapStroops: 6_000_000n, // 0.60 XLM
    mainnetHardCapStroops: 10_000_000n, // 1.00 XLM
    testnetHardCapStroops: 240_000_000n, // 24 XLM
  },
  milestone_release: {
    pool: 'C',
    baseStroops: 38_000n,
    rentFactorMainnet: 450n,
    rentFactorTestnet: 40n,
    testnetLevel1FloorStroops: 220_000n,
    testnetNormalHardCapStroops: 4_500_000n, // 0.45 XLM
    mainnetHardCapStroops: 7_500_000n, // 0.75 XLM
    testnetHardCapStroops: 150_000_000n, // 15 XLM
  },
  milestone_dispute: {
    pool: 'C',
    baseStroops: 30_000n,
    rentFactorMainnet: 400n,
    rentFactorTestnet: 30n,
    testnetLevel1FloorStroops: 180_000n,
    testnetNormalHardCapStroops: 3_500_000n, // 0.35 XLM
    mainnetHardCapStroops: 5_500_000n, // 0.55 XLM
    testnetHardCapStroops: 90_000_000n, // 9 XLM
  },
  dispute_resolve: {
    pool: 'C',
    baseStroops: 42_000n,
    rentFactorMainnet: 750n,
    rentFactorTestnet: 80n,
    testnetLevel1FloorStroops: 320_000n,
    testnetNormalHardCapStroops: 6_000_000n, // 0.60 XLM
    mainnetHardCapStroops: 11_000_000n, // 1.10 XLM
    testnetHardCapStroops: 240_000_000n, // 24 XLM
  },
  withdraw_remaining_funds: {
    pool: 'C',
    baseStroops: 42_000n,
    rentFactorMainnet: 750n,
    rentFactorTestnet: 80n,
    testnetLevel1FloorStroops: 320_000n,
    testnetNormalHardCapStroops: 6_000_000n, // 0.60 XLM
    mainnetHardCapStroops: 11_000_000n, // 1.10 XLM
    testnetHardCapStroops: 240_000_000n, // 24 XLM
  },
};

export function resolvePoolForOperation(
  opKind: EconomicOperationKind
): SponsorshipPoolId {
  return OP_COST_PROFILES[opKind].pool;
}

export function estimateOperationFeeStroops(
  opKind: EconomicOperationKind,
  regime: LiveSorobanCostRegime,
  options?: { milestoneCount?: number }
): {
  pool: SponsorshipPoolId;
  estimatedNetStroops: bigint;
  estimatedDeclaredMaxStroops: bigint;
  dynamicCeilingStroops: bigint;
  level2AcceptableCeilingStroops: bigint;
  hardCapStroops: bigint;
} {
  const profile = OP_COST_PROFILES[opKind];
  const liveDenom =
    regime.persistentRentRateDenominator &&
    regime.persistentRentRateDenominator > 0n
      ? regime.persistentRentRateDenominator
      : regime.network === 'mainnet'
        ? 1_126n
        : 2_103n;

  const extraMilestones =
    regime.network === 'testnet' && options?.milestoneCount && options.milestoneCount > 2
      ? BigInt(Math.min(3, options.milestoneCount - 2))
      : 0n;
  const rawTestnetRentFactor =
    profile.rentFactorTestnet +
    extraMilestones * (profile.testnetExtraRentPerMilestoneAbove2 ?? 0n);

  // Normalize empirical rentFactor against live persistentRentRateDenominator
  const baseRentFactor =
    regime.network === 'mainnet'
      ? (profile.rentFactorMainnet * 1_126n + liveDenom - 1n) / liveDenom
      : (rawTestnetRentFactor * 2_103n + liveDenom - 1n) / liveDenom;

  const hardCap =
    regime.network === 'mainnet'
      ? profile.mainnetHardCapStroops
      : regime.isStateAboveTarget
        ? profile.testnetHardCapStroops
        : profile.testnetNormalHardCapStroops;

  const effectiveRentRate = resolveEffectiveWriteRentRateStroops(regime);
  const estimatedRent = baseRentFactor * effectiveRentRate;
  const estimatedNet =
    profile.baseStroops +
    estimatedRent +
    regime.recommendedInclusionBaseFeeStroops;

  // `assembleTransaction` in `@stellar/stellar-sdk` declares `+15%` refundable safety buffer over rent/events
  const estimatedDeclaredMax =
    profile.baseStroops +
    (estimatedRent * 115n + 99n) / 100n +
    regime.recommendedInclusionBaseFeeStroops;

  let dynamicCeiling: bigint;
  if (regime.network === 'mainnet') {
    // Section 5: Preserve Mainnet configuration & ceilings 100% untouched
    const rawMainnetCeiling = (estimatedNet * 185n) / 100n;
    const flooredMainnet =
      rawMainnetCeiling < 180_000n ? 180_000n : rawMainnetCeiling;
    dynamicCeiling = flooredMainnet > hardCap ? hardCap : flooredMainnet;
  } else {
    const fromDeclared = (estimatedDeclaredMax * 145n + 99n) / 100n;
    const fromNet = (estimatedNet * 175n + 99n) / 100n;
    const candidate = fromDeclared > fromNet ? fromDeclared : fromNet;
    const milestoneFloor =
      profile.testnetLevel1FloorStroops + extraMilestones * 60_000n;
    const floored = candidate < milestoneFloor ? milestoneFloor : candidate;
    dynamicCeiling = floored > hardCap ? hardCap : floored;
  }

  // Bounded Level-2 acceptable variance ceiling (deterministic, non-progressive, strictly <= hardCap)
  const rawLevel2 = (dynamicCeiling * 220n) / 100n;
  const level2AcceptableCeiling = rawLevel2 > hardCap ? hardCap : rawLevel2;

  return {
    pool: profile.pool,
    estimatedNetStroops: estimatedNet > hardCap ? hardCap : estimatedNet,
    estimatedDeclaredMaxStroops:
      estimatedDeclaredMax > hardCap ? hardCap : estimatedDeclaredMax,
    dynamicCeilingStroops: dynamicCeiling,
    level2AcceptableCeilingStroops: level2AcceptableCeiling,
    hardCapStroops: hardCap,
  };
}

/**
 * Builds an optimal `FeeBumpTransaction` matching `@stellar/stellar-sdk@17` rules:
 * `FeeBumpTransaction.fee = outerBaseFeePerOp * (innerOps + 1) + innerResourceFee`
 *
 * Prevents:
 * 1) The `2x * 60 XLM = 120 XLM` over-reservation bug when passing a total cap as `baseFee`.
 * 2) Double-counting `innerResourceFee`.
 * 3) Sponsoring an attacker-inflated `innerTx.fee` (`V4` closed).
 */
export function buildOptimalFeeBumpTransaction(params: {
  sponsorKeypair: StellarSdk.Keypair;
  innerTx: StellarSdk.Transaction;
  networkPassphrase: string;
  operationKind: EconomicOperationKind;
  regime: LiveSorobanCostRegime;
  isReplaceByFee?: boolean;
  allowLevel2Variance?: boolean;
  milestoneCount?: number;
}): {
  feeBumpTx: StellarSdk.FeeBumpTransaction;
  outerBaseFeePerOpStroops: string;
  declaredMaxFeeStroops: string;
  inFlightRequiredStroops: string;
  innerResourceFeeStroops: string;
  dynamicCeilingStroops: string;
} {
  const {
    sponsorKeypair,
    innerTx,
    networkPassphrase,
    operationKind,
    regime,
    isReplaceByFee,
    allowLevel2Variance,
    milestoneCount,
  } = params;

  const innerOps = BigInt(Math.max(1, innerTx.operations.length));
  const env = innerTx.toEnvelope();
  let innerResourceFee = 0n;
  if (env.type === 'envelopeTypeTx') {
    const ext = env.v1.tx.ext as unknown as {
      sorobanData?: { resourceFee: { toString(): string } };
    };
    if (ext?.sorobanData?.resourceFee !== undefined) {
      innerResourceFee = BigInt(ext.sorobanData.resourceFee.toString());
    }
  }

  const innerTotalFee = BigInt(innerTx.fee);
  if (innerTotalFee < innerResourceFee) {
    throw new DomainRuleError(
      'INVALID_INNER_TX_FEE',
      'La tarifa declarada de la transacción interna es menor que su resourceFee Soroban.',
      400
    );
  }

  const innerInclusionTotal = innerTotalFee - innerResourceFee;
  const innerInclusionPerOp =
    (innerInclusionTotal + innerOps - 1n) / innerOps;

  // Block maliciously inflated inner inclusion bids (> 0.05 XLM/op)
  if (innerInclusionPerOp > 500_000n) {
    throw new DomainRuleError(
      'INNER_INCLUSION_FEE_INFLATED',
      `La puja de inclusión de la transacción interna (${innerInclusionPerOp} stroops/op) excede el límite de seguridad permitido para patrocinio.`,
      403
    );
  }

  const est = estimateOperationFeeStroops(operationKind, regime, {
    milestoneCount,
  });
  const rbfRequired = isReplaceByFee ? innerInclusionPerOp * 10n : 0n;
  let outerBasePerOp = regime.recommendedInclusionBaseFeeStroops;
  if (innerInclusionPerOp > outerBasePerOp) outerBasePerOp = innerInclusionPerOp;
  if (rbfRequired > outerBasePerOp) outerBasePerOp = rbfRequired;
  if (outerBasePerOp < 100n) outerBasePerOp = 100n;

  const outerTotalMaxFee = outerBasePerOp * (innerOps + 1n) + innerResourceFee;
  const activeCeiling = allowLevel2Variance
    ? est.level2AcceptableCeilingStroops
    : est.dynamicCeilingStroops;
  if (outerTotalMaxFee > activeCeiling) {
    const diagRef = `ECON-FB-${Date.now().toString(36).toUpperCase()}`;
    throw new DomainRuleError(
      'FEE_BUMP_CEILING_EXCEEDED',
      'El costo de procesamiento de la red ha aumentado temporalmente. Tus fondos están seguros y puedes volver a intentarlo.',
      422,
      {
        retryable: true,
        fundsSafeVerified: true,
        diagnosticRef: diagRef,
        feeTier: 'LEVEL_3_ECONOMIC_RISK',
        technicalDetail: `FeeBump outerMaxFee=${outerTotalMaxFee} stroops > ceiling=${activeCeiling} stroops (op=${operationKind}, hardCap=${est.hardCapStroops})`,
      }
    );
  }

  const feeBumpTx = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(
    sponsorKeypair,
    outerBasePerOp.toString(),
    innerTx,
    networkPassphrase
  );
  feeBumpTx.sign(sponsorKeypair);

  return {
    feeBumpTx,
    outerBaseFeePerOpStroops: outerBasePerOp.toString(),
    declaredMaxFeeStroops: feeBumpTx.fee,
    inFlightRequiredStroops: feeBumpTx.fee,
    innerResourceFeeStroops: innerResourceFee.toString(),
    dynamicCeilingStroops: activeCeiling.toString(),
  };
}

export async function getCumulativeSponsoredFeeForAgreementStroops(
  agreementId?: string | null
): Promise<bigint> {
  if (!agreementId || !isDatabaseConfigured()) return 0n;
  const rows = await db
    .select({ actualNetFeeStroops: sponsorshipLedger.actualNetFeeStroops })
    .from(sponsorshipLedger)
    .where(eq(sponsorshipLedger.agreementId, agreementId));
  return rows.reduce(
    (sum, r) => sum + BigInt(r.actualNetFeeStroops || '0'),
    0n
  );
}

/**
 * Bounded 3-Level Dynamic Fee Tolerance Evaluator (`BUG-FO-002`):
 * - Level 1 (Normal): `declaredMaxFeeStroops <= level1NormalCeilingStroops` -> proceed immediately.
 * - Level 2 (Acceptable Variance): `> level1` -> force-refresh live RPC regime (`max 1` refresh),
 *   verify simulation ledger freshness (`<= 12` ledgers drift, re-simulating at most once if stale),
 *   run optional contract/agreement state reconciliation, verify circuit breaker, session/agreement
 *   cumulative budget & Pool C backing, and authorize ONLY if `<= level2AcceptableCeilingStroops`
 *   AND `<= hardCapStroops` (non-progressive, deterministic ceiling).
 * - Level 3 (Economic Risk): exceeds bounded Level-2 ceiling, hard cap, or treasury/session safety ->
 *   block before signing/broadcasting, record internal diagnostic reference, and throw a clean,
 *   human-understandable recoverable error.
 */
export async function evaluateSponsoredFeeTolerance<TPrepared = undefined>(params: {
  operationKind: EconomicOperationKind;
  declaredMaxFeeStroops: bigint;
  regime: LiveSorobanCostRegime;
  milestoneCount?: number;
  agreementId?: string | null;
  simLatestLedger?: number;
  fundsSafeVerified?: boolean;
  explicitMaxCapOverrideStroops?: bigint | null;
  refreshRegimeFn?: () => Promise<LiveSorobanCostRegime>;
  resimulateOnceFn?: (freshRegime: LiveSorobanCostRegime) => Promise<{
    declaredMaxFeeStroops: bigint;
    simLatestLedger?: number;
    preparedArtifact: TPrepared;
  }>;
  reconcileStateFn?: () => Promise<void>;
}): Promise<{
  tier: 'LEVEL_1_NORMAL' | 'LEVEL_2_ACCEPTABLE_VARIANCE';
  authorizedMaxFeeStroops: bigint;
  regime: LiveSorobanCostRegime;
  estimate: ReturnType<typeof estimateOperationFeeStroops>;
  rpcRefreshed: boolean;
  resimulated: boolean;
  preparedArtifact?: TPrepared;
  diagnosticRef: string;
}> {
  const est1 = estimateOperationFeeStroops(params.operationKind, params.regime, {
    milestoneCount: params.milestoneCount,
  });

  const makeDiagRef = (prefix: string) =>
    `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

  const maxSessionCap =
    params.regime.network === 'mainnet'
      ? 35_000_000n
      : params.regime.isStateAboveTarget
        ? MAX_SESSION_SPONSORED_FEE_SURGE_TESTNET_STROOPS
        : MAX_SESSION_SPONSORED_FEE_NORMAL_TESTNET_STROOPS;

  const alreadySpentAgreement = await getCumulativeSponsoredFeeForAgreementStroops(
    params.agreementId
  );

  const isStaleSimulation =
    Boolean(params.simLatestLedger) &&
    Boolean(params.regime.latestLedger) &&
    Number(params.regime.latestLedger) - Number(params.simLatestLedger) >
      MAX_SIMULATION_LEDGER_DRIFT;

  const withinExplicitOverride1 =
    !params.explicitMaxCapOverrideStroops ||
    params.declaredMaxFeeStroops <= params.explicitMaxCapOverrideStroops;

  // LEVEL 1 — Normal operation (within expected operating ceiling, fresh simulation, within session budget)
  if (
    !isStaleSimulation &&
    withinExplicitOverride1 &&
    params.declaredMaxFeeStroops <= est1.dynamicCeilingStroops &&
    params.declaredMaxFeeStroops <= est1.hardCapStroops &&
    (est1.pool === 'C' ||
      alreadySpentAgreement + params.declaredMaxFeeStroops <= maxSessionCap)
  ) {
    if (est1.pool !== 'C') {
      const cb1 = await evaluateTreasuryCircuitBreaker(params.regime);
      if (cb1.level === 'RED') {
        throw new DomainRuleError(
          'TREASURY_CIRCUIT_BREAKER_RED',
          'El patrocinio de nuevas operaciones está temporalmente en pausa preventiva por límite diario de tesorería.',
          503,
          {
            retryable: true,
            fundsSafeVerified: Boolean(params.fundsSafeVerified),
            diagnosticRef: makeDiagRef('ECON-CB'),
            feeTier: 'LEVEL_3_ECONOMIC_RISK',
          }
        );
      }
    }

    const diagRef = makeDiagRef('ECON-L1');
    return {
      tier: 'LEVEL_1_NORMAL',
      authorizedMaxFeeStroops: params.declaredMaxFeeStroops,
      regime: params.regime,
      estimate: est1,
      rpcRefreshed: false,
      resimulated: false,
      diagnosticRef: diagRef,
    };
  }

  // LEVEL 2 — Acceptable variance evaluation (at most ONE live RPC refresh & ONE re-simulation)
  const refreshFn =
    params.refreshRegimeFn ||
    (() => getLiveSorobanCostRegime({ forceRefresh: true }));
  const freshRegime = await refreshFn();
  let candidateMaxFee = params.declaredMaxFeeStroops;
  let candidateArtifact: TPrepared | undefined;
  let resimulated = false;

  const simNeedsRefresh =
    Boolean(params.resimulateOnceFn) &&
    (isStaleSimulation ||
      (Boolean(params.simLatestLedger) &&
        Boolean(freshRegime.latestLedger) &&
        Number(freshRegime.latestLedger) - Number(params.simLatestLedger) >
          MAX_SIMULATION_LEDGER_DRIFT));

  if (simNeedsRefresh && params.resimulateOnceFn) {
    const freshSim = await params.resimulateOnceFn(freshRegime);
    candidateMaxFee = freshSim.declaredMaxFeeStroops;
    candidateArtifact = freshSim.preparedArtifact;
    resimulated = true;
  }

  if (params.reconcileStateFn) {
    await params.reconcileStateFn();
  }

  const freshEst = estimateOperationFeeStroops(
    params.operationKind,
    freshRegime,
    { milestoneCount: params.milestoneCount }
  );

  const freshSessionCap =
    freshRegime.network === 'mainnet'
      ? 35_000_000n
      : freshRegime.isStateAboveTarget
        ? MAX_SESSION_SPONSORED_FEE_SURGE_TESTNET_STROOPS
        : MAX_SESSION_SPONSORED_FEE_NORMAL_TESTNET_STROOPS;

  const cb2 = await evaluateTreasuryCircuitBreaker(freshRegime);
  const dailyBudget = BigInt(cb2.dailyBudgetStroops || '0');
  const spentAB = BigInt(cb2.spentLast24hPoolABStroops || '0');

  let blockReasonCode: string | null = null;
  if (
    params.explicitMaxCapOverrideStroops &&
    candidateMaxFee > params.explicitMaxCapOverrideStroops
  ) {
    blockReasonCode = 'EXCEEDS_EXPLICIT_ENV_CAP';
  } else if (candidateMaxFee > freshEst.hardCapStroops) {
    blockReasonCode = 'EXCEEDS_ABSOLUTE_HARD_CAP';
  } else if (candidateMaxFee > freshEst.level2AcceptableCeilingStroops) {
    blockReasonCode = 'EXCEEDS_LEVEL_2_VARIANCE_CEILING';
  } else if (freshEst.pool !== 'C' && cb2.level === 'RED') {
    blockReasonCode = 'CIRCUIT_BREAKER_RED';
  } else if (
    freshEst.pool !== 'C' &&
    dailyBudget > 0n &&
    spentAB + freshEst.estimatedNetStroops > dailyBudget
  ) {
    blockReasonCode = 'DAILY_TREASURY_BUDGET_EXHAUSTED';
  } else if (
    freshEst.pool !== 'C' &&
    alreadySpentAgreement + candidateMaxFee > freshSessionCap
  ) {
    blockReasonCode = 'SESSION_CUMULATIVE_BUDGET_EXCEEDED';
  }

  const effRent = resolveEffectiveWriteRentRateStroops(freshRegime);

  if (!blockReasonCode) {
    const chosenTier: 'LEVEL_1_NORMAL' | 'LEVEL_2_ACCEPTABLE_VARIANCE' =
      candidateMaxFee <= freshEst.dynamicCeilingStroops
        ? 'LEVEL_1_NORMAL'
        : 'LEVEL_2_ACCEPTABLE_VARIANCE';
    const diagRef = makeDiagRef(
      chosenTier === 'LEVEL_1_NORMAL' ? 'ECON-L1R' : 'ECON-L2'
    );
    pushFeeToleranceDiagnostic({
      diagnosticRef: diagRef,
      timestamp: new Date().toISOString(),
      network: freshRegime.network,
      operationKind: params.operationKind,
      tier: chosenTier,
      declaredMaxFeeStroops: candidateMaxFee.toString(),
      estimatedNetStroops: freshEst.estimatedNetStroops.toString(),
      estimatedDeclaredMaxStroops:
        freshEst.estimatedDeclaredMaxStroops.toString(),
      level1NormalCeilingStroops: freshEst.dynamicCeilingStroops.toString(),
      level2AcceptableCeilingStroops:
        freshEst.level2AcceptableCeilingStroops.toString(),
      hardCapStroops: freshEst.hardCapStroops.toString(),
      effectiveWriteRentRatePer1KbStroops: effRent.toString(),
      rpcRefreshed: true,
      resimulated,
      reasonCode:
        chosenTier === 'LEVEL_2_ACCEPTABLE_VARIANCE'
          ? 'AUTHORIZED_WITHIN_LEVEL_2_BOUNDED_VARIANCE'
          : 'AUTHORIZED_AFTER_REGIME_REFRESH',
      agreementId: params.agreementId || null,
    });

    return {
      tier: chosenTier,
      authorizedMaxFeeStroops: candidateMaxFee,
      regime: freshRegime,
      estimate: freshEst,
      rpcRefreshed: true,
      resimulated,
      preparedArtifact: candidateArtifact,
      diagnosticRef: diagRef,
    };
  }

  // LEVEL 3 — Economic risk: block safely, preserve agreement state, record diagnostics
  const diagRef = makeDiagRef('ECON-L3');
  const technicalDetail = `ref=${diagRef} reason=${blockReasonCode} op=${params.operationKind} declaredMax=${candidateMaxFee} estNet=${freshEst.estimatedNetStroops} L1=${freshEst.dynamicCeilingStroops} L2=${freshEst.level2AcceptableCeilingStroops} hardCap=${freshEst.hardCapStroops} effRent1Kb=${effRent} network=${freshRegime.network}`;

  pushFeeToleranceDiagnostic({
    diagnosticRef: diagRef,
    timestamp: new Date().toISOString(),
    network: freshRegime.network,
    operationKind: params.operationKind,
    tier: 'LEVEL_3_ECONOMIC_RISK',
    declaredMaxFeeStroops: candidateMaxFee.toString(),
    estimatedNetStroops: freshEst.estimatedNetStroops.toString(),
    estimatedDeclaredMaxStroops: freshEst.estimatedDeclaredMaxStroops.toString(),
    level1NormalCeilingStroops: freshEst.dynamicCeilingStroops.toString(),
    level2AcceptableCeilingStroops:
      freshEst.level2AcceptableCeilingStroops.toString(),
    hardCapStroops: freshEst.hardCapStroops.toString(),
    effectiveWriteRentRatePer1KbStroops: effRent.toString(),
    rpcRefreshed: true,
    resimulated,
    reasonCode: blockReasonCode,
    agreementId: params.agreementId || null,
  });

  const safeMessage = params.fundsSafeVerified
    ? 'El costo de procesamiento de la red ha aumentado temporalmente. Tus fondos están seguros y puedes volver a intentarlo.'
    : 'El costo de procesamiento de la red ha aumentado temporalmente. Verifica el estado actual del acuerdo y vuelve a intentarlo.';

  throw new DomainRuleError('NETWORK_FEE_TEMPORARILY_HIGH', safeMessage, 503, {
    retryable: true,
    fundsSafeVerified: Boolean(params.fundsSafeVerified),
    diagnosticRef: diagRef,
    feeTier: 'LEVEL_3_ECONOMIC_RISK',
    technicalDetail,
  });
}

/**
 * Normalizes an IP address to its `/24` IPv4 or `/48` IPv6 subnet prefix so distributed
 * rotation across sibling IPs in the same hosting block shares the subnet quota.
 */
export function extractIpSubnetPrefix(ipInput?: string | null): string {
  const ip = (ipInput || 'unknown').trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.');
    return `ipv4:${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (ip.includes(':')) {
    const groups = ip.split(':').filter(Boolean).slice(0, 3);
    return `ipv6:${groups.join(':')}::/48`;
  }
  return `ip:${ip.slice(0, 32)}`;
}

/**
 * Resolves the configurable daily sponsorship budget (`Pool A + Pool B`) in stroops,
 * adapting dynamically to network rent conditions rather than using a fixed universal constant.
 */
export function resolveAdaptiveDailyBudgetStroops(
  regime: LiveSorobanCostRegime
): bigint {
  const rawXlm = Number(process.env.TRAMA_DAILY_SPONSOR_BUDGET_XLM || '40');
  const baseBudgetXlm = Number.isFinite(rawXlm) && rawXlm > 0 ? rawXlm : 40;
  const baseStroops = BigInt(Math.round(baseBudgetXlm * 1e7));

  if (regime.network === 'testnet' && regime.writeRentRatePer1KbStroops > 10_000n) {
    const testnetCapXlm = Number(
      process.env.TRAMA_TESTNET_DAILY_SPONSOR_BUDGET_XLM || '2500'
    );
    const maxTestnetStroops = BigInt(
      Math.round(
        (Number.isFinite(testnetCapXlm) && testnetCapXlm > 0
          ? testnetCapXlm
          : 2500) * 1e7
      )
    );
    return baseStroops > maxTestnetStroops ? baseStroops : maxTestnetStroops;
  }

  // On Mainnet, allow controlled scaling up to 2.5x base budget if live rent rate exceeds 2,500 stroops/KB
  if (regime.writeRentRatePer1KbStroops >= 2_500n) {
    return (baseStroops * 25n) / 10n;
  }
  return baseStroops;
}

export async function evaluateTreasuryCircuitBreaker(
  regime?: LiveSorobanCostRegime
): Promise<{
  level: CircuitBreakerLevel;
  dailyBudgetStroops: string;
  spentLast24hPoolABStroops: string;
  spentLast24hPoolCStroops: string;
  utilizationRatio: number;
  activeReservedPoolCStroops: string;
  alerts: string[];
}> {
  const activeRegime = regime || (await getLiveSorobanCostRegime());
  const dailyBudget = resolveAdaptiveDailyBudgetStroops(activeRegime);

  if (!isDatabaseConfigured()) {
    return {
      level: 'OK',
      dailyBudgetStroops: dailyBudget.toString(),
      spentLast24hPoolABStroops: '0',
      spentLast24hPoolCStroops: '0',
      utilizationRatio: 0,
      activeReservedPoolCStroops: '0',
      alerts: [],
    };
  }

  const since24h = new Date(Date.now() - 24 * 3600_000);
  const recentRows = await db
    .select({
      pool: sponsorshipLedger.pool,
      actualNetFeeStroops: sponsorshipLedger.actualNetFeeStroops,
    })
    .from(sponsorshipLedger)
    .where(gte(sponsorshipLedger.createdAt, since24h));

  let spentAB = 0n;
  let spentC = 0n;
  for (const r of recentRows) {
    const val = BigInt(r.actualNetFeeStroops || '0');
    if (r.pool === 'C') spentC += val;
    else spentAB += val;
  }

  const activeResRows = await db
    .select({
      reservedStroops: sponsorshipReservations.reservedStroops,
      consumedStroops: sponsorshipReservations.consumedStroops,
    })
    .from(sponsorshipReservations)
    .where(eq(sponsorshipReservations.status, 'active'));

  let activeReservedC = 0n;
  for (const r of activeResRows) {
    const rem =
      BigInt(r.reservedStroops || '0') - BigInt(r.consumedStroops || '0');
    if (rem > 0n) activeReservedC += rem;
  }

  const ratio =
    dailyBudget > 0n ? Number((spentAB * 10_000n) / dailyBudget) / 10_000 : 0;

  let level: CircuitBreakerLevel = 'OK';
  const alerts: string[] = [];
  if (ratio >= 0.95) {
    level = 'RED';
    alerts.push(
      'CIRCUIT_BREAKER_RED: Presupuesto diario de patrocinio (Pool A+B) >= 95%. Nuevos fondeos y registros pausados; Pool C (liquidación de acuerdos activos) sigue 100% operativo.'
    );
  } else if (ratio >= 0.85) {
    level = 'ORANGE';
    alerts.push(
      'CIRCUIT_BREAKER_ORANGE: Presupuesto diario (Pool A+B) >= 85%. Onboarding no financiado (Pool A) pausado preventivamente.'
    );
  } else if (ratio >= 0.7) {
    level = 'YELLOW';
    alerts.push(
      'TREASURY_ALERT_YELLOW: Consumo de patrocinio alcanzó el 70% del presupuesto diario.'
    );
  }

  return {
    level,
    dailyBudgetStroops: dailyBudget.toString(),
    spentLast24hPoolABStroops: spentAB.toString(),
    spentLast24hPoolCStroops: spentC.toString(),
    utilizationRatio: Number(ratio.toFixed(4)),
    activeReservedPoolCStroops: activeReservedC.toString(),
    alerts,
  };
}

/**
 * Computes conservative dynamic `Pool C` settlement reserve required before allowing
 * `fund_escrow` (*Never-Strand-Funded-Escrow*):
 * Accounts for:
 * - Pending milestones `M`
 * - Worst-case exit per milestone (`dispute` + `resolve_dispute` + `2` retries)
 * - `withdraw_remaining_funds` contingency
 * - Rent/fee volatility multiplier (`2.5x` when rent is near floor, `1.6x` when already elevated)
 * - State archival / TTL restoration margin (`+15%` + per-milestone restoration buffer)
 */
export function computeConservativePoolCReserveStroops(params: {
  pendingMilestonesCount: number;
  regime: LiveSorobanCostRegime;
}): bigint {
  const m = BigInt(Math.max(1, params.pendingMilestonesCount));
  const disputeCeiling = estimateOperationFeeStroops(
    'milestone_dispute',
    params.regime
  ).dynamicCeilingStroops;
  const resolveCeiling = estimateOperationFeeStroops(
    'dispute_resolve',
    params.regime
  ).dynamicCeilingStroops;
  const releaseCeiling = estimateOperationFeeStroops(
    'milestone_approve_and_release',
    params.regime
  ).dynamicCeilingStroops;
  const withdrawCeiling = estimateOperationFeeStroops(
    'withdraw_remaining_funds',
    params.regime
  ).dynamicCeilingStroops;

  const perMilestoneWorstExit =
    disputeCeiling + resolveCeiling > releaseCeiling
      ? disputeCeiling + resolveCeiling
      : releaseCeiling;

  // Retry allowance (2 apply-time non-refundable retries per milestone = ~40,000 stroops each)
  const retryAllowance = m * 80_000n;
  // Archival / TTL extension contingency per milestone
  const ttlRestoreMargin =
    params.regime.network === 'mainnet'
      ? m * (250_000n + 300n * params.regime.writeRentRatePer1KbStroops)
      : m * 5_000_000n;

  const rawExit =
    m * perMilestoneWorstExit + withdrawCeiling + retryAllowance + ttlRestoreMargin;

  // Volatility multiplier: 2.5x at low rent, 1.5x at elevated rent (never fixed 0.25 XLM!)
  const volatilityNum =
    params.regime.writeRentRatePer1KbStroops < 1_000n ? 250n : 150n;
  return (rawExit * volatilityNum + 99n) / 100n;
}

/**
 * Atomically checks `Pool C` treasury capacity across all concurrent funded agreements
 * and commits a dedicated accounting reservation for `agreementId` BEFORE `fund_escrow`.
 */
export async function reservePoolCForAgreement(params: {
  agreementId: string;
  slug: string;
  pendingMilestonesCount: number;
  availablePoolCSponsorBalanceStroops: bigint;
  regime?: LiveSorobanCostRegime;
}): Promise<{
  reservedStroops: string;
  totalCommittedPoolCStroops: string;
  availablePoolCStroops: string;
}> {
  const activeRegime = params.regime || (await getLiveSorobanCostRegime());
  const cb = await evaluateTreasuryCircuitBreaker(activeRegime);
  if (cb.level === 'RED') {
    throw new DomainRuleError(
      'TREASURY_CIRCUIT_BREAKER_RED',
      'El patrocinio de nuevos fondeos está temporalmente en pausa preventiva por límite diario de tesorería. Los acuerdos ya fondeados operan con normalidad.',
      503
    );
  }

  const requiredReserve = computeConservativePoolCReserveStroops({
    pendingMilestonesCount: params.pendingMilestonesCount,
    regime: activeRegime,
  });

  if (!isDatabaseConfigured()) {
    if (params.availablePoolCSponsorBalanceStroops < requiredReserve) {
      throw new DomainRuleError(
        'SETTLEMENT_RESERVE_UNAVAILABLE',
        'Capacidad insuficiente en Pool C para garantizar la liquidación futura de este acuerdo.',
        503
      );
    }
    return {
      reservedStroops: requiredReserve.toString(),
      totalCommittedPoolCStroops: requiredReserve.toString(),
      availablePoolCStroops:
        params.availablePoolCSponsorBalanceStroops.toString(),
    };
  }

  return db.transaction(async (tx) => {
    // Serialize concurrent Pool C reservations with Postgres transaction advisory lock
    await tx.execute(sql`SELECT pg_advisory_xact_lock(7742031)`);

    const existingRows = await tx
      .select()
      .from(sponsorshipReservations)
      .where(eq(sponsorshipReservations.status, 'active'));

    let alreadyCommittedOther = 0n;
    let existingForThis: typeof existingRows[number] | undefined;
    for (const row of existingRows) {
      if (row.agreementId === params.agreementId) {
        existingForThis = row;
      } else {
        const rem =
          BigInt(row.reservedStroops || '0') -
          BigInt(row.consumedStroops || '0');
        if (rem > 0n) alreadyCommittedOther += rem;
      }
    }

    const totalNeeded = alreadyCommittedOther + requiredReserve;
    // Keep 1.0 XLMclassic minimum account reserve margin on sponsor account
    const usableSponsor =
      params.availablePoolCSponsorBalanceStroops > 15_000_000n
        ? params.availablePoolCSponsorBalanceStroops - 15_000_000n
        : 0n;

    if (usableSponsor < totalNeeded) {
      throw new DomainRuleError(
        'SETTLEMENT_RESERVE_UNAVAILABLE',
        `Protección Never-Strand-Funded-Escrow: la bóveda Pool C no dispone de margen libre suficiente (${usableSponsor} stroops disponibles vs ${totalNeeded} requeridos) para garantizar todas las salidas de acuerdos concurrentes.`,
        503
      );
    }

    const rentSnapshot =
      resolveEffectiveWriteRentRateStroops(activeRegime).toString();

    if (existingForThis) {
      await tx
        .update(sponsorshipReservations)
        .set({
          pendingMilestonesCount: params.pendingMilestonesCount,
          reservedStroops: requiredReserve.toString(),
          rentRateSnapshotStroops: rentSnapshot,
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(sponsorshipReservations.agreementId, params.agreementId));
    } else {
      await tx
        .insert(sponsorshipReservations)
        .values({
          agreementId: params.agreementId,
          slug: params.slug,
          pendingMilestonesCount: params.pendingMilestonesCount,
          reservedStroops: requiredReserve.toString(),
          consumedStroops: '0',
          rentRateSnapshotStroops: rentSnapshot,
          status: 'active',
        })
        .onConflictDoUpdate({
          target: sponsorshipReservations.agreementId,
          set: {
            pendingMilestonesCount: params.pendingMilestonesCount,
            reservedStroops: requiredReserve.toString(),
            rentRateSnapshotStroops: rentSnapshot,
            status: 'active',
            updatedAt: new Date(),
          },
        });
    }

    return {
      reservedStroops: requiredReserve.toString(),
      totalCommittedPoolCStroops: totalNeeded.toString(),
      availablePoolCStroops: usableSponsor.toString(),
    };
  });
}

/**
 * Releases a pre-funding `Pool C` reservation ONLY when pre-funding deployment/preparation
 * aborted BEFORE any escrow contract held funds on-chain (prevents orphan reservations from
 * starving legitimate funded escrows, while allowing atomic re-activation on user retry).
 */
export async function releaseUnfundedPoolCReservation(
  agreementId: string
): Promise<void> {
  if (!isDatabaseConfigured() || !agreementId) return;
  await db
    .update(sponsorshipReservations)
    .set({
      status: 'released',
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(sponsorshipReservations.agreementId, agreementId),
        eq(sponsorshipReservations.status, 'active'),
        eq(sponsorshipReservations.consumedStroops, '0')
      )
    );
}

/**
 * Enforces `Pool A` (Onboarding & Self-Admin) anti-abuse rules (`V1`, `V2b`),
 * including distributed anti-bot controls (IP, `/24` subnet, and global 10-min velocity spike).
 */
export async function enforcePoolAOnboardingGuard(params: {
  operationKind: 'smart_account_deploy' | 'self_admin';
  actorAddress: string;
  clientIp?: string | null;
  hasVerifiedAgreementContext?: boolean;
  regime?: LiveSorobanCostRegime;
}): Promise<void> {
  const activeRegime = params.regime || (await getLiveSorobanCostRegime());
  const cb = await evaluateTreasuryCircuitBreaker(activeRegime);

  if (cb.level === 'RED') {
    throw new DomainRuleError(
      'POOL_A_CIRCUIT_BREAKER_RED',
      'El patrocinio de nuevas cuentas está temporalmente pausado por límite diario de tesorería.',
      503
    );
  }
  if (cb.level === 'ORANGE' && !params.hasVerifiedAgreementContext) {
    throw new DomainRuleError(
      'POOL_A_CIRCUIT_BREAKER_ORANGE',
      'Alta demanda de patrocinio: solo se despliegan cuentas vinculadas a un acuerdo activo.',
      429
    );
  }

  if (!isDatabaseConfigured()) return;

  if (params.operationKind === 'self_admin') {
    const [acc] = await db
      .select()
      .from(registeredSmartAccounts)
      .where(eq(registeredSmartAccounts.contractId, params.actorAddress))
      .limit(1);

    const maxMutations = Number(
      process.env.TRAMA_MAX_SPONSORED_ACCOUNT_MUTATIONS || '3'
    );
    if (acc && acc.mutationsSponsored >= maxMutations) {
      throw new DomainRuleError(
        'ACCOUNT_MUTATION_QUOTA_EXCEEDED',
        `Esta Smart Account ya utilizó su cuota máxima de modificaciones administrativas patrocinadas (${maxMutations}).`,
        429
      );
    }
    return;
  }

  // Distributed velocity guard for `smart_account_deploy`:
  // 1) Per `/24` or `/48` subnet in last 24h
  // 2) Global 10-minute spike detector (distributed botnet across many subnets!)
  const subnet = extractIpSubnetPrefix(params.clientIp);
  const since24h = new Date(Date.now() - 24 * 3600_000);
  const since10m = new Date(Date.now() - 10 * 60_000);

  const [subnetRows, globalBurstRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(sponsorshipLedger)
      .where(
        and(
          eq(sponsorshipLedger.operationType, 'smart_account_deploy'),
          eq(sponsorshipLedger.clientIpSubnet, subnet),
          gte(sponsorshipLedger.createdAt, since24h)
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(sponsorshipLedger)
      .where(
        and(
          eq(sponsorshipLedger.operationType, 'smart_account_deploy'),
          gte(sponsorshipLedger.createdAt, since10m)
        )
      ),
  ]);

  const maxPerSubnet24h = Number(
    process.env.TRAMA_MAX_DEPLOYS_PER_SUBNET_24H || '12'
  );
  const maxGlobal10m = Number(
    process.env.TRAMA_MAX_GLOBAL_DEPLOYS_10M || '30'
  );

  if ((subnetRows[0]?.count ?? 0) >= maxPerSubnet24h) {
    throw new DomainRuleError(
      'SUBNET_ONBOARDING_QUOTA_EXCEEDED',
      'Se alcanzó el límite diario de creación patrocinada de cuentas desde tu red.',
      429
    );
  }
  if ((globalBurstRows[0]?.count ?? 0) >= maxGlobal10m) {
    throw new DomainRuleError(
      'GLOBAL_ONBOARDING_VELOCITY_EXCEEDED',
      'Protección anti-bot activa por pico inusual de registros globales. Reintenta en unos minutos.',
      429
    );
  }
}

export async function incrementSponsoredAccountMutation(
  contractId: string
): Promise<void> {
  if (!isDatabaseConfigured()) return;
  await db
    .update(registeredSmartAccounts)
    .set({
      mutationsSponsored: sql`${registeredSmartAccounts.mutationsSponsored} + 1`,
    })
    .where(eq(registeredSmartAccounts.contractId, contractId));
}

/**
 * Grants `count` sponsored `USDC_SAC.transfer` egress vouchers to a Smart Account
 * when it participates in a funded or settled TRAMA escrow (capped at 6 per account).
 */
export async function grantEgressVouchersOnSettlement(
  contractId: string,
  count = 2
): Promise<void> {
  if (!isDatabaseConfigured() || !contractId.startsWith('C')) return;
  await db
    .insert(egressVouchers)
    .values({
      contractId,
      remainingTransfers: count,
      totalGranted: count,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: egressVouchers.contractId,
      set: {
        remainingTransfers: sql`LEAST(${egressVouchers.remainingTransfers} + ${count}, 6)`,
        totalGranted: sql`${egressVouchers.totalGranted} + ${count}`,
        updatedAt: new Date(),
      },
    });
}

/**
 * Reads remaining sponsored `USDC_SAC.transfer` egress vouchers for a Smart Account
 * without mutating state (used by pre-signature sponsorship preflight).
 */
export async function getEgressVoucherQuota(contractId: string): Promise<{
  remainingTransfers: number;
  totalGranted: number;
}> {
  if (!isDatabaseConfigured() || !contractId.startsWith('C')) {
    return { remainingTransfers: 0, totalGranted: 0 };
  }
  const [row] = await db
    .select({
      remainingTransfers: egressVouchers.remainingTransfers,
      totalGranted: egressVouchers.totalGranted,
    })
    .from(egressVouchers)
    .where(eq(egressVouchers.contractId, contractId))
    .limit(1);
  return {
    remainingTransfers: row?.remainingTransfers ?? 0,
    totalGranted: row?.totalGranted ?? 0,
  };
}

/**
 * Consumes 1 sponsored `USDC_SAC.transfer` egress voucher (`V2a` closed: blocks
 * `0 USDC` spam loops and arbitrary non-TRAMA free gas transfers).
 */
export async function consumeEgressVoucherForUsdcTransfer(params: {
  contractId: string;
  amountStroops: bigint;
  regime?: LiveSorobanCostRegime;
}): Promise<void> {
  if (params.amountStroops < 100_000n) {
    throw new DomainRuleError(
      'USDC_EGRESS_AMOUNT_TOO_SMALL',
      'El retiro patrocinado de USDC requiere un monto mínimo de 0.01 USDC (transferencias de monto cero bloqueadas).',
      403
    );
  }
  const activeRegime = params.regime || (await getLiveSorobanCostRegime());
  const cb = await evaluateTreasuryCircuitBreaker(activeRegime);
  if (cb.level === 'RED') {
    throw new DomainRuleError(
      'POOL_B_CIRCUIT_BREAKER_RED',
      'El patrocinio de retiros está temporalmente en pausa preventiva por límite diario de tesorería. Tus fondos permanecen seguros en tu cuenta.',
      503
    );
  }
  if (!isDatabaseConfigured()) return;

  const updated = await db
    .update(egressVouchers)
    .set({
      remainingTransfers: sql`${egressVouchers.remainingTransfers} - 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(egressVouchers.contractId, params.contractId),
        sql`${egressVouchers.remainingTransfers} > 0`
      )
    )
    .returning();

  if (updated.length === 0) {
    throw new DomainRuleError(
      'USDC_EGRESS_VOUCHER_REQUIRED',
      'El patrocinio gratuito de transferencias salientes de USDC está reservado para cuentas que hayan fondeado o recibido pagos en acuerdos verificados de TRAMA.',
      403
    );
  }
}

/**
 * Records a completed sponsored transaction in `sponsorship_ledger` and updates
 * `Pool C` reservation consumption / settlement status when applicable.
 */
export async function recordSponsoredOperationMetric(params: {
  txHash: string;
  operationKind: EconomicOperationKind;
  agreementId?: string | null;
  actorAddress: string;
  clientIp?: string | null;
  isNewAccount?: boolean;
  isRetry?: boolean;
  isDispute?: boolean;
  providerUsed: string;
  estimatedFeeStroops?: string;
  declaredMaxFeeStroops: string;
  inFlightRequiredStroops?: string;
  actualNetFeeStroops: string;
  initialCollectedStroops?: string;
  markAgreementReservationSettled?: boolean;
  regime?: LiveSorobanCostRegime;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const activeRegime = params.regime || (await getLiveSorobanCostRegime());
  const est = estimateOperationFeeStroops(params.operationKind, activeRegime);
  const pool = est.pool;

  const estimatedBig = BigInt(
    params.estimatedFeeStroops || est.estimatedNetStroops.toString()
  );
  const actualBig = BigInt(params.actualNetFeeStroops || '0');
  const initialBig = BigInt(
    params.initialCollectedStroops || params.declaredMaxFeeStroops || '0'
  );
  const refundBig = initialBig > actualBig ? initialBig - actualBig : 0n;
  const deltaBig = actualBig - estimatedBig;

  await db
    .insert(sponsorshipLedger)
    .values({
      txHash: params.txHash,
      pool,
      operationType: params.operationKind,
      agreementId: params.agreementId || null,
      actorAddress: params.actorAddress,
      clientIpSubnet: extractIpSubnetPrefix(params.clientIp),
      isNewAccount: Boolean(params.isNewAccount),
      isRetry: Boolean(params.isRetry),
      isDispute: Boolean(params.isDispute),
      providerUsed: params.providerUsed,
      estimatedFeeStroops: estimatedBig.toString(),
      declaredMaxFeeStroops: params.declaredMaxFeeStroops,
      inFlightRequiredStroops:
        params.inFlightRequiredStroops || params.declaredMaxFeeStroops,
      actualNetFeeStroops: actualBig.toString(),
      refundStroops: refundBig.toString(),
      estimationDeltaStroops: deltaBig.toString(),
      rentRatePer1KbStroops:
        resolveEffectiveWriteRentRateStroops(activeRegime).toString(),
      network: activeRegime.network,
    })
    .onConflictDoNothing();

  if (params.agreementId && pool === 'C') {
    await db
      .update(sponsorshipReservations)
      .set({
        consumedStroops: sql`(CAST(${sponsorshipReservations.consumedStroops} AS BIGINT) + ${actualBig.toString()})::text`,
        ...(params.markAgreementReservationSettled
          ? { status: 'settled' as const }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(sponsorshipReservations.agreementId, params.agreementId));
  } else if (params.agreementId && params.markAgreementReservationSettled) {
    await db
      .update(sponsorshipReservations)
      .set({ status: 'settled', updatedAt: new Date() })
      .where(eq(sponsorshipReservations.agreementId, params.agreementId));
  }
}

export async function getEconomicDiagnosticsSnapshot() {
  const regime = await getLiveSorobanCostRegime();
  const cb = await evaluateTreasuryCircuitBreaker(regime);

  if (!isDatabaseConfigured()) {
    return {
      network: regime.network,
      liveRegime: {
        writeRentRatePer1KbStroops:
          regime.writeRentRatePer1KbStroops.toString(),
        sorobanInclusionP90Stroops:
          regime.sorobanInclusionP90Stroops.toString(),
        recommendedInclusionBaseFeeStroops:
          regime.recommendedInclusionBaseFeeStroops.toString(),
        avgLiveSorobanStateBytes: regime.avgLiveSorobanStateBytes.toString(),
        sorobanStateTargetSizeBytes:
          regime.sorobanStateTargetSizeBytes.toString(),
        isStateAboveTarget: regime.isStateAboveTarget,
      },
      circuitBreaker: cb,
      pools: {},
      byOperation: {},
      recentTransactions: [],
    };
  }

  const rows = await db
    .select()
    .from(sponsorshipLedger)
    .orderBy(desc(sponsorshipLedger.createdAt))
    .limit(200);

  const pools: Record<
    string,
    { count: number; actualNetStroops: bigint; refundStroops: bigint }
  > = {
    A: { count: 0, actualNetStroops: 0n, refundStroops: 0n },
    B: { count: 0, actualNetStroops: 0n, refundStroops: 0n },
    C: { count: 0, actualNetStroops: 0n, refundStroops: 0n },
  };
  const byOp: Record<
    string,
    {
      count: number;
      actualNetStroops: bigint;
      estimatedStroops: bigint;
      retries: number;
      disputes: number;
      newAccounts: number;
    }
  > = {};

  for (const r of rows) {
    const net = BigInt(r.actualNetFeeStroops || '0');
    const ref = BigInt(r.refundStroops || '0');
    const est = BigInt(r.estimatedFeeStroops || '0');
    if (pools[r.pool]) {
      pools[r.pool].count += 1;
      pools[r.pool].actualNetStroops += net;
      pools[r.pool].refundStroops += ref;
    }
    const cur = byOp[r.operationType] || {
      count: 0,
      actualNetStroops: 0n,
      estimatedStroops: 0n,
      retries: 0,
      disputes: 0,
      newAccounts: 0,
    };
    cur.count += 1;
    cur.actualNetStroops += net;
    cur.estimatedStroops += est;
    if (r.isRetry) cur.retries += 1;
    if (r.isDispute) cur.disputes += 1;
    if (r.isNewAccount) cur.newAccounts += 1;
    byOp[r.operationType] = cur;
  }

  return {
    network: regime.network,
    liveRegime: {
      latestLedger: regime.latestLedger ?? null,
      writeRentRatePer1KbStroops: regime.writeRentRatePer1KbStroops.toString(),
      effectiveWriteRentRatePer1KbStroops:
        resolveEffectiveWriteRentRateStroops(regime).toString(),
      persistentRentRateDenominator:
        regime.persistentRentRateDenominator?.toString() ?? null,
      sorobanInclusionP90Stroops: regime.sorobanInclusionP90Stroops.toString(),
      recommendedInclusionBaseFeeStroops:
        regime.recommendedInclusionBaseFeeStroops.toString(),
      avgLiveSorobanStateBytes: regime.avgLiveSorobanStateBytes.toString(),
      sorobanStateTargetSizeBytes:
        regime.sorobanStateTargetSizeBytes.toString(),
      isStateAboveTarget: regime.isStateAboveTarget,
    },
    circuitBreaker: cb,
    recentFeeToleranceDecisions: getRecentFeeToleranceDiagnostics().slice(0, 25),
    pools: Object.fromEntries(
      Object.entries(pools).map(([k, v]) => [
        k,
        {
          txCount: v.count,
          actualNetStroops: v.actualNetStroops.toString(),
          actualNetXlm: (Number(v.actualNetStroops) / 1e7).toFixed(7),
          refundStroops: v.refundStroops.toString(),
        },
      ])
    ),
    byOperation: Object.fromEntries(
      Object.entries(byOp).map(([k, v]) => [
        k,
        {
          txCount: v.count,
          actualNetStroops: v.actualNetStroops.toString(),
          actualNetXlm: (Number(v.actualNetStroops) / 1e7).toFixed(7),
          estimatedStroops: v.estimatedStroops.toString(),
          estimationDeltaStroops: (
            v.actualNetStroops - v.estimatedStroops
          ).toString(),
          retries: v.retries,
          disputes: v.disputes,
          newAccounts: v.newAccounts,
        },
      ])
    ),
    recentTransactions: rows.slice(0, 25).map((r) => ({
      txHash: r.txHash,
      pool: r.pool,
      operationType: r.operationType,
      actorAddress: r.actorAddress,
      providerUsed: r.providerUsed,
      estimatedFeeStroops: r.estimatedFeeStroops,
      declaredMaxFeeStroops: r.declaredMaxFeeStroops,
      inFlightRequiredStroops: r.inFlightRequiredStroops,
      actualNetFeeStroops: r.actualNetFeeStroops,
      refundStroops: r.refundStroops,
      estimationDeltaStroops: r.estimationDeltaStroops,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
