import {
  DomainRuleError,
  formatStroopsToUsdc,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';

/**
 * Trustless Work fixed protocol fee: 0.30% = 30 basis points (verified in
 * `contracts/escrow/src/modules/fee/calculator.rs`).
 */
export const TW_PROTOCOL_FEE_BPS = 30;
export const BPS_DENOMINATOR = 10_000;
export const MAX_PLATFORM_FEE_BPS = 9_900; // 99.00% contract cap (9900 + 30 <= 10000)
export const MAX_PLATFORM_FEE_PERCENT = 99;

/**
 * Hardcoded Trustless Work Mainnet fee wallet (verified in
 * `multi-release-main/contracts/escrow/src/core/escrow.rs`).
 */
export const TW_MAINNET_PROTOCOL_FEE_ADDRESS =
  'GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN';

/**
 * Default platform fee percentage for TRAMA in Full Orbit: 0% (0 bps).
 * TRAMA does NOT introduce an unapproved commercial fee; remains configurable via
 * `TRAMA_PLATFORM_FEE_PERCENT` (integer 0..99) solely for technical testing.
 */
export const DEFAULT_TEST_PLATFORM_FEE_PERCENT = 0;

export interface ConfiguredPlatformFee {
  percent: number;
  bps: number;
  isTestReferenceValue: true;
}

/**
 * Converts a platform fee percentage into on-chain basis points (`1` -> `100`).
 * By default enforces integer percentages (`0..99`) required by Trustless Work Core API v2.
 */
export function percentToBps(
  percent: number,
  options: { requireIntegerForApiV2?: boolean } = {}
): number {
  const requireInteger = options.requireIntegerForApiV2 ?? true;

  if (typeof percent !== 'number' || !Number.isFinite(percent)) {
    throw new DomainRuleError(
      'INVALID_PLATFORM_FEE_PERCENT',
      'El porcentaje de comisión de plataforma debe ser un número finito.',
      400
    );
  }
  if (percent < 0 || percent > MAX_PLATFORM_FEE_PERCENT) {
    throw new DomainRuleError(
      'PLATFORM_FEE_OUT_OF_RANGE',
      `El porcentaje de comisión debe estar entre 0% y ${MAX_PLATFORM_FEE_PERCENT}%.`,
      400
    );
  }
  if (requireInteger && !Number.isInteger(percent)) {
    throw new DomainRuleError(
      'PLATFORM_FEE_MUST_BE_INTEGER_PERCENT',
      'La Core API v2 de Trustless Work exige un porcentaje entero (0 a 99) para escalar sin pérdida a basis points.',
      400
    );
  }

  const bpsExact = percent * 100;
  const bpsRounded = Math.round(bpsExact);
  if (Math.abs(bpsExact - bpsRounded) > 1e-6) {
    throw new DomainRuleError(
      'PLATFORM_FEE_PRECISION_LOSS',
      'El porcentaje de comisión tiene más de dos decimales y no puede representarse exactamente en basis points.',
      400
    );
  }
  if (
    bpsRounded < 0 ||
    bpsRounded > MAX_PLATFORM_FEE_BPS ||
    bpsRounded + TW_PROTOCOL_FEE_BPS > BPS_DENOMINATOR
  ) {
    throw new DomainRuleError(
      'PLATFORM_FEE_BPS_OVERFLOW',
      'La suma de la comisión de plataforma y el 0.30% del protocolo excede el límite permitido del contrato.',
      400
    );
  }

  return bpsRounded;
}

/**
 * Converts on-chain basis points (`u32`) to a human percentage (`100` -> `1`, `30` -> `0.3`).
 */
export function bpsToPercent(bps: number): number {
  if (
    typeof bps !== 'number' ||
    !Number.isFinite(bps) ||
    !Number.isInteger(bps)
  ) {
    throw new DomainRuleError(
      'INVALID_PLATFORM_FEE_BPS',
      'Los basis points de comisión deben ser un entero finito.',
      400
    );
  }
  if (
    bps < 0 ||
    bps > MAX_PLATFORM_FEE_BPS ||
    bps + TW_PROTOCOL_FEE_BPS > BPS_DENOMINATOR
  ) {
    throw new DomainRuleError(
      'PLATFORM_FEE_BPS_OUT_OF_RANGE',
      `Los basis points de comisión deben estar entre 0 y ${MAX_PLATFORM_FEE_BPS}.`,
      400
    );
  }
  return bps / 100;
}

/**
 * Converts on-chain basis points strictly to the integer percentage (`0..99`)
 * expected by `@trustless-work/escrow-js` (`DeployMultiReleaseEscrowPayload.platformFee`).
 * Rejects fractional percentages (`bps % 100 !== 0`) so values are never silently truncated
 * nor passed raw (`100` bps mistaken for `100%`).
 */
export function bpsToApiV2IntegerPercent(bps: number): number {
  const pct = bpsToPercent(bps);
  if (bps % 100 !== 0 || !Number.isInteger(pct)) {
    throw new DomainRuleError(
      'PLATFORM_FEE_NOT_API_V2_INTEGER',
      `El valor ${bps} bps (${pct}%) no es múltiplo exacto de 100 bps requerido por Core API v2.`,
      400
    );
  }
  return pct;
}

/**
 * Resolves the configurable TRAMA platform fee from environment variables.
 * Supports `TRAMA_PLATFORM_FEE_PERCENT` (preferred, integer 0..99) or legacy
 * `TRAMA_PLATFORM_FEE_BPS` (multiple of 100), defaulting to 1% (100 bps) as a
 * documented test value.
 */
export function resolveConfiguredTramaPlatformFee(
  env: Record<string, string | undefined> = process.env
): ConfiguredPlatformFee {
  const rawPct = env.TRAMA_PLATFORM_FEE_PERCENT?.trim();
  if (rawPct !== undefined && rawPct !== '') {
    const parsedPct = Number(rawPct);
    const bps = percentToBps(parsedPct, { requireIntegerForApiV2: true });
    return {
      percent: parsedPct,
      bps,
      isTestReferenceValue: true,
    };
  }

  const rawBps = env.TRAMA_PLATFORM_FEE_BPS?.trim();
  if (rawBps !== undefined && rawBps !== '') {
    const parsedBps = Number(rawBps);
    const percent = bpsToApiV2IntegerPercent(parsedBps);
    return {
      percent,
      bps: parsedBps,
      isTestReferenceValue: true,
    };
  }

  return {
    percent: DEFAULT_TEST_PLATFORM_FEE_PERCENT,
    bps: percentToBps(DEFAULT_TEST_PLATFORM_FEE_PERCENT),
    isTestReferenceValue: true,
  };
}

export interface EscrowFeeBreakdown {
  grossAmountUsdc: string;
  protocolFeeBps: number;
  protocolFeePercentLabel: string;
  protocolFeeUsdc: string;
  platformFeeBps: number;
  platformFeePercentLabel: string;
  platformFeeUsdc: string;
  netReceiverUsdc: string;
  netReceiverStroops: bigint;
}

/**
 * Reproduces Trustless Work's exact on-chain `FeeCalculator::calculate_standard_fees`
 * (`contracts/escrow/src/modules/fee/calculator.rs`) using 7-decimal stroop integer division.
 * Fees are deducted at release from the milestone amount (never funded extra upfront).
 */
export function calculateEscrowFeeBreakdown(
  grossAmountUsdc: string | number,
  platformFeeBps: number
): EscrowFeeBreakdown {
  const pct = bpsToPercent(platformFeeBps);
  const totalStroops = parseUsdcToStroops(grossAmountUsdc);
  const denom = BigInt(BPS_DENOMINATOR);

  const protocolFeeStroops =
    (totalStroops * BigInt(TW_PROTOCOL_FEE_BPS)) / denom;
  const platformFeeStroops =
    (totalStroops * BigInt(platformFeeBps)) / denom;
  const netReceiverStroops =
    totalStroops - protocolFeeStroops - platformFeeStroops;

  return {
    grossAmountUsdc: formatStroopsToUsdc(totalStroops),
    protocolFeeBps: TW_PROTOCOL_FEE_BPS,
    protocolFeePercentLabel: '0.3%',
    protocolFeeUsdc: formatStroopsToUsdc(protocolFeeStroops),
    platformFeeBps,
    platformFeePercentLabel: `${Number(pct.toFixed(2))}%`,
    platformFeeUsdc: formatStroopsToUsdc(platformFeeStroops),
    netReceiverUsdc: formatStroopsToUsdc(netReceiverStroops),
    netReceiverStroops,
  };
}

/**
 * Builds the canonical URL for Trustless Work's official read-only Escrow Viewer
 * (`Trustless-Work/trustlesswork-viewer`: `/[network]/[version]/[contractId]`).
 */
export function getTrustlessWorkViewerUrl(
  contractId: string,
  network: 'testnet' | 'mainnet' = 'testnet',
  version: 'v1' | 'v2' = 'v2'
): string {
  return `https://viewer.trustlesswork.com/${network}/${version}/${contractId.trim()}`;
}
