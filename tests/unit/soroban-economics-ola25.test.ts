import * as StellarSdk from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { DomainRuleError } from '@/core/domain/state-machine';
import { isEligibleForRelayerFailover } from '@/adapters/stellar/oz-relayer-service';
import {
  buildOptimalFeeBumpTransaction,
  computeConservativePoolCReserveStroops,
  computeWriteRentRatePer1KbStroops,
  estimateOperationFeeStroops,
  extractIpSubnetPrefix,
  reservePoolCForAgreement,
  resolveAdaptiveDailyBudgetStroops,
  type LiveSorobanCostRegime,
} from '@/adapters/stellar/soroban-economics-guard';
import { db, isDatabaseConfigured } from '@/db';
import { agreements, sponsorshipReservations } from '@/db/schema';
import { eq } from 'drizzle-orm';

const TEST_PASSPHRASE = 'Test SDF Network ; September 2015';

const MAINNET_FLOOR_REGIME: LiveSorobanCostRegime = {
  network: 'mainnet',
  fetchedAtMs: Date.now(),
  avgLiveSorobanStateBytes: 1_648_375_437n,
  sorobanStateTargetSizeBytes: 3_000_000_000n,
  writeRentRatePer1KbStroops: 1n,
  sorobanInclusionP90Stroops: 200n,
  recommendedInclusionBaseFeeStroops: 1000n,
  isStateAboveTarget: false,
};

const TESTNET_SURGE_REGIME: LiveSorobanCostRegime = {
  ...MAINNET_FLOOR_REGIME,
  network: 'testnet',
  avgLiveSorobanStateBytes: 7_127_334_739n,
  sorobanStateTargetSizeBytes: 7_000_000_000n,
  writeRentRatePer1KbStroops: 2_465_742n,
  isStateAboveTarget: true,
};

function buildSorobanInnerTx(params: {
  sourceKp: StellarSdk.Keypair;
  inclusionFeeStroops: string;
  resourceFeeStroops: string;
}): StellarSdk.Transaction {
  const acc = new StellarSdk.Account(params.sourceKp.publicKey(), '100');
  const raw = new StellarSdk.TransactionBuilder(acc, {
    fee: params.inclusionFeeStroops,
    networkPassphrase: TEST_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.invokeHostFunction({
        func: StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
          new StellarSdk.xdr.InvokeContractArgs({
            contractAddress: StellarSdk.Address.fromString(
              'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'
            ).toScAddress(),
            functionName: 'decimals',
            args: [],
          })
        ),
        auth: [],
      })
    )
    .setSorobanData(
      new StellarSdk.SorobanDataBuilder()
        .setResourceFee(params.resourceFeeStroops)
        .build()
    )
    .setTimeout(120)
    .build();
  raw.sign(params.sourceKp);
  return raw;
}

describe('Ola 2.5 Soroban economics, optimal FeeBump, Pool A/B/C reserves & failover', () => {
  it('computes exact writeRentRatePer1KbStroops at Mainnet floor (1 stroop) and Testnet 5000x surge (~2.46M stroops)', () => {
    const mainnetRate = computeWriteRentRatePer1KbStroops({
      avgLiveStateBytes: 1_648_375_437n,
      targetStateBytes: 3_000_000_000n,
      rentLow: -17_000n,
      rentHigh: 10_000n,
      growthFactor: 5000n,
    });
    expect(mainnetRate).toBe(1n);

    const testnetRate = computeWriteRentRatePer1KbStroops({
      avgLiveStateBytes: 7_127_334_739n,
      targetStateBytes: 7_000_000_000n,
      rentLow: -17_000n,
      rentHigh: 10_000n,
      growthFactor: 5000n,
    });
    expect(testnetRate).toBeGreaterThan(2_400_000n);
    expect(testnetRate).toBeLessThan(2_550_000n);
  });

  it('assigns operations to Pool A, Pool B, and Pool C with network-appropriate dynamic ceilings (never 60 XLM on Mainnet)', () => {
    const deployA = estimateOperationFeeStroops(
      'smart_account_deploy',
      MAINNET_FLOOR_REGIME
    );
    const fundB = estimateOperationFeeStroops(
      'fund_escrow',
      MAINNET_FLOOR_REGIME
    );
    const releaseC = estimateOperationFeeStroops(
      'milestone_approve_and_release',
      MAINNET_FLOOR_REGIME
    );

    expect(deployA.pool).toBe('A');
    expect(fundB.pool).toBe('B');
    expect(releaseC.pool).toBe('C');

    // On Mainnet floor, dynamic ceilings are < 0.05 XLM (500,000 stroops), NEVER 60 XLM (600,000,000 stroops)
    expect(deployA.dynamicCeilingStroops).toBeLessThan(500_000n);
    expect(fundB.dynamicCeilingStroops).toBeLessThan(500_000n);
    expect(releaseC.dynamicCeilingStroops).toBeLessThan(500_000n);

    // Even at Mainnet 3.00 GB saturation (R=10,000), hard cap stays <= 2.2 XLM
    const saturatedMainnet: LiveSorobanCostRegime = {
      ...MAINNET_FLOOR_REGIME,
      writeRentRatePer1KbStroops: 10_000n,
    };
    expect(
      estimateOperationFeeStroops('fund_escrow', saturatedMainnet)
        .dynamicCeilingStroops
    ).toBeLessThanOrEqual(22_000_000n);
  });

  it('fixes the 120 XLM FeeBump 2x over-reservation bug and blocks inflated inner inclusion bids (V4)', () => {
    const userKp = StellarSdk.Keypair.random();
    const sponsorKp = StellarSdk.Keypair.random();

    // Realistic Mainnet Soroban tx: 1,000 stroops inclusion + 24,000 stroops resourceFee
    const innerTx = buildSorobanInnerTx({
      sourceKp: userKp,
      inclusionFeeStroops: '1000',
      resourceFeeStroops: '24000',
    });

    const built = buildOptimalFeeBumpTransaction({
      sponsorKeypair: sponsorKp,
      innerTx,
      networkPassphrase: TEST_PASSPHRASE,
      operationKind: 'milestone_approve_and_release',
      regime: MAINNET_FLOOR_REGIME,
    });

    // Exact Stellar SDK rule: outerFee = outerBasePerOp * 2 + resourceFee = 1000 * 2 + 24000 = 26,000 stroops (0.0026 XLM vs 120 XLM!)
    expect(built.outerBaseFeePerOpStroops).toBe('1000');
    expect(built.declaredMaxFeeStroops).toBe('26000');
    expect(built.inFlightRequiredStroops).toBe('26000');

    // Replace-by-fee mode multiplies inclusion per op by 10x without double-counting resourceFee
    const rbf = buildOptimalFeeBumpTransaction({
      sponsorKeypair: sponsorKp,
      innerTx,
      networkPassphrase: TEST_PASSPHRASE,
      operationKind: 'milestone_approve_and_release',
      regime: MAINNET_FLOOR_REGIME,
      isReplaceByFee: true,
    });
    expect(rbf.outerBaseFeePerOpStroops).toBe('10000');
    expect(rbf.declaredMaxFeeStroops).toBe('44000');

    // Malicious inner tx with 5 XLM inclusion bid must be rejected (V4 closed)
    const maliciousInner = buildSorobanInnerTx({
      sourceKp: userKp,
      inclusionFeeStroops: '50000000',
      resourceFeeStroops: '24000',
    });
    expect(() =>
      buildOptimalFeeBumpTransaction({
        sponsorKeypair: sponsorKp,
        innerTx: maliciousInner,
        networkPassphrase: TEST_PASSPHRASE,
        operationKind: 'fund_escrow',
        regime: MAINNET_FLOOR_REGIME,
      })
    ).toThrow(/excede el límite de seguridad/);
  });

  it('computes dynamic Pool C Never-Strand-Funded-Escrow reserves scaling with milestones, rent, retries and TTL restoration', () => {
    const res2MilestonesFloor = computeConservativePoolCReserveStroops({
      pendingMilestonesCount: 2,
      regime: MAINNET_FLOOR_REGIME,
    });
    const res5MilestonesFloor = computeConservativePoolCReserveStroops({
      pendingMilestonesCount: 5,
      regime: MAINNET_FLOOR_REGIME,
    });
    expect(res5MilestonesFloor).toBeGreaterThan(res2MilestonesFloor);

    // Under elevated Mainnet rent (R=5,000), reserve adapts upward automatically (never stuck at a fixed 0.25 XLM!)
    const elevatedRegime: LiveSorobanCostRegime = {
      ...MAINNET_FLOOR_REGIME,
      writeRentRatePer1KbStroops: 5_000n,
    };
    const res2Elevated = computeConservativePoolCReserveStroops({
      pendingMilestonesCount: 2,
      regime: elevatedRegime,
    });
    expect(res2Elevated).toBeGreaterThan(2_500_000n); // > 0.25 XLM when rent rises
    expect(res2Elevated).toBeGreaterThan(res2MilestonesFloor * 5n);

    // Testnet surge reserve also adapts dynamically
    const resTestnet = computeConservativePoolCReserveStroops({
      pendingMilestonesCount: 2,
      regime: TESTNET_SURGE_REGIME,
    });
    expect(resTestnet).toBeGreaterThan(200_000_000n);
  });

  it('normalizes IPv4 /24 and IPv6 /48 subnets and adapts daily sponsorship budgets', () => {
    expect(extractIpSubnetPrefix('190.161.42.19')).toBe('ipv4:190.161.42.0/24');
    expect(extractIpSubnetPrefix('190.161.42.250')).toBe('ipv4:190.161.42.0/24');
    expect(extractIpSubnetPrefix('2001:db8:abcd:1234::1')).toBe(
      'ipv6:2001:db8:abcd::/48'
    );

    const mainnetBudget = resolveAdaptiveDailyBudgetStroops(MAINNET_FLOOR_REGIME);
    expect(mainnetBudget).toBe(400_000_000n); // 40 XLM base configurable
  });

  it('triggers automatic failover on HTTP 429, FEE_LIMIT_EXCEEDED and 5xx from OpenZeppelin Channels, but NOT on 403 auth errors', () => {
    expect(
      isEligibleForRelayerFailover(
        new DomainRuleError('FEE_LIMIT_EXCEEDED', 'Quota reached', 429)
      )
    ).toBe(true);
    expect(
      isEligibleForRelayerFailover(
        new DomainRuleError('OZ_RELAYER_REJECTED', 'FEE_LIMIT_EXCEEDED in 24h window', 400)
      )
    ).toBe(true);
    expect(
      isEligibleForRelayerFailover(
        new DomainRuleError('OZ_RELAYER_NETWORK_TIMEOUT', 'Gateway timeout', 504)
      )
    ).toBe(true);
    expect(
      isEligibleForRelayerFailover(
        new DomainRuleError('RELAYER_INVALID_SIGNATURE', 'Invalid auth signature', 403)
      )
    ).toBe(false);
  });

  it('prevents Pool C over-commitment under concurrent funding bursts (advisory lock stress test)', async () => {
    if (!isDatabaseConfigured()) return;

    const singleReq = computeConservativePoolCReserveStroops({
      pendingMilestonesCount: 2,
      regime: MAINNET_FLOOR_REGIME,
    });

    // Insert 6 temporary isolated agreements to test 6 parallel Pool C reservations
    // against a Pool C balance sized to admit AT MOST 3 concurrent agreements!
    const createdIds: string[] = [];
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    for (let i = 0; i < 6; i++) {
      const [ag] = await db
        .insert(agreements)
        .values({
          slug: `stress-poolc-${suffix}-${i}`,
          engagementId: `STRESS-PC-${suffix}-${i}`,
          title: 'Stress Pool C Concurrency',
          eventName: 'Stress Test',
          eventDate: '2026-12-27',
          eventLocation: 'Santiago',
          serviceScope: 'Concurrency reservation test',
          clientLabel: 'Client',
          providerLabel: 'Provider',
          clientAddress: StellarSdk.Keypair.random().publicKey(),
          providerAddress: StellarSdk.Keypair.random().publicKey(),
          totalAmountUsdc: '1.00',
          agreementCommitmentHash: 's256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          agreementSalt: '00'.repeat(32),
          checkinPinEncrypted: 'enc:v2:test',
          checkinPinHash: '00'.repeat(32),
          checkinPinSalt: '00'.repeat(16),
          status: 'accepted_awaiting_funding',
        })
        .returning();
      createdIds.push(ag.id);
    }

    try {
      // Account for any already-active reservations in DB + exact room for 3 new ones + 15M stroops base reserve
      const existingActive = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.status, 'active'));
      const preExistingSum = existingActive.reduce(
        (acc, r) =>
          acc + (BigInt(r.reservedStroops) - BigInt(r.consumedStroops)),
        0n
      );
      const tightSponsorBalance =
        15_000_000n + preExistingSum + singleReq * 3n + 100n;

      const results = await Promise.allSettled(
        createdIds.map((id, idx) =>
          reservePoolCForAgreement({
            agreementId: id,
            slug: `stress-poolc-${suffix}-${idx}`,
            pendingMilestonesCount: 2,
            availablePoolCSponsorBalanceStroops: tightSponsorBalance,
            regime: MAINNET_FLOOR_REGIME,
          })
        )
      );

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(succeeded.length).toBe(3);
      expect(rejected.length).toBe(3);
    } finally {
      for (const id of createdIds) {
        await db.delete(agreements).where(eq(agreements.id, id));
      }
    }
  });
});
