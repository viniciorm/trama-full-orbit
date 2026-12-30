import {
  DomainRuleError,
  formatExactStroopsToUsdc,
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
 * `TRAMA_PLATFORM_FEE_BPS` (multiple of 100), defaulting to 0% (0 bps) in Full Orbit.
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

export interface DisputeDistributionInput {
  recipientAddress: string;
  amountUsdc: string;
}

export interface DisputeResolutionBreakdown {
  milestoneGrossUsdc: string;
  milestoneGrossStroops: bigint;
  clientGrossUsdc: string;
  clientGrossStroops: bigint;
  clientProtocolFeeUsdc: string;
  clientPlatformFeeUsdc: string;
  clientNetUsdc: string;
  clientNetStroops: bigint;
  providerGrossUsdc: string;
  providerGrossStroops: bigint;
  providerProtocolFeeUsdc: string;
  providerPlatformFeeUsdc: string;
  providerNetUsdc: string;
  providerNetStroops: bigint;
  totalProtocolFeeUsdc: string;
  totalProtocolFeeStroops: bigint;
  totalPlatformFeeUsdc: string;
  totalPlatformFeeStroops: bigint;
  totalCombinedFeeUsdc: string;
  totalCombinedFeeStroops: bigint;
  canonicalDistributions: Array<{
    recipientAddress: string;
    amountUsdc: string;
  }>;
}

/**
 * Validates and computes the exact stroop-level fee & net payout breakdown for
 * official Trustless Work Multi-Release V2 `resolve_dispute` distributions
 * (verified empirically against WASM `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`):
 * - Only `clientAddress` and/or `providerAddress` may receive funds (blocks 3rd-party diversion).
 * - Gross shares in stroops MUST sum to 100% of `milestoneAmountUsdc` (`Error(Contract, #16)` otherwise).
 * - Trustless Work deducts 0.30% (`30 bps`) + `platformFeeBps` pro-rata from each non-zero share.
 */
export function calculateDisputeResolutionBreakdown(params: {
  milestoneAmountUsdc: string | number;
  clientAddress: string;
  providerAddress: string | null;
  distributions: DisputeDistributionInput[];
  platformFeeBps: number;
}): DisputeResolutionBreakdown {
  bpsToPercent(params.platformFeeBps);
  const milestoneStroops = parseUsdcToStroops(params.milestoneAmountUsdc);
  const cleanClient = params.clientAddress.trim();
  const cleanProvider = params.providerAddress?.trim() || '';

  if (!cleanClient || cleanClient.startsWith('PENDING_CLIENT')) {
    throw new DomainRuleError(
      'INVALID_CLIENT_FOR_RESOLUTION',
      'El acuerdo no cuenta con una dirección de contratante válida para distribuir fondos.',
      409
    );
  }
  if (!cleanProvider) {
    throw new DomainRuleError(
      'INVALID_PROVIDER_FOR_RESOLUTION',
      'El acuerdo no cuenta con una dirección de prestador válida para distribuir fondos.',
      409
    );
  }
  if (
    !Array.isArray(params.distributions) ||
    params.distributions.length === 0 ||
    params.distributions.length > 2
  ) {
    throw new DomainRuleError(
      'INVALID_DISPUTE_DISTRIBUTIONS',
      'La resolución debe especificar entre 1 y 2 destinatarios autorizados (contratante y/o prestador).',
      400
    );
  }

  let clientGrossStroops = 0n;
  let providerGrossStroops = 0n;
  const seenRecipients = new Set<string>();

  for (const item of params.distributions) {
    const addr = item.recipientAddress?.trim() || '';
    if (!addr || (addr !== cleanClient && addr !== cleanProvider)) {
      throw new DomainRuleError(
        'UNAUTHORIZED_DISTRIBUTION_RECIPIENT',
        'Seguridad: el árbitro solo puede distribuir los fondos en custodia entre el contratante y el prestador registrados en el acuerdo.',
        403
      );
    }
    if (seenRecipients.has(addr)) {
      throw new DomainRuleError(
        'DUPLICATE_DISTRIBUTION_RECIPIENT',
        'No se permiten destinatarios duplicados en la distribución de disputa.',
        400
      );
    }
    seenRecipients.add(addr);

    const shareStroops = parseUsdcToStroops(item.amountUsdc);
    if (addr === cleanClient) {
      clientGrossStroops += shareStroops;
    } else {
      providerGrossStroops += shareStroops;
    }
  }

  const sumStroops = clientGrossStroops + providerGrossStroops;
  if (sumStroops !== milestoneStroops) {
    throw new DomainRuleError(
      'DISTRIBUTION_SUM_MISMATCH',
      `La suma de los montos distribuidos (${formatStroopsToUsdc(sumStroops)} USDC) debe coincidir exactamente con el monto protegido del hito en disputa (${formatStroopsToUsdc(milestoneStroops)} USDC).`,
      400
    );
  }

  const denom = BigInt(BPS_DENOMINATOR);
  const twBps = BigInt(TW_PROTOCOL_FEE_BPS);
  const platBps = BigInt(params.platformFeeBps);

  const clientTwFee = (clientGrossStroops * twBps) / denom;
  const clientPlatFee = (clientGrossStroops * platBps) / denom;
  const clientNetStroops = clientGrossStroops - clientTwFee - clientPlatFee;

  const providerTwFee = (providerGrossStroops * twBps) / denom;
  const providerPlatFee = (providerGrossStroops * platBps) / denom;
  const providerNetStroops =
    providerGrossStroops - providerTwFee - providerPlatFee;

  const totalTwFee = clientTwFee + providerTwFee;
  const totalPlatFee = clientPlatFee + providerPlatFee;
  const totalCombinedFee = totalTwFee + totalPlatFee;

  const canonicalDistributions: Array<{
    recipientAddress: string;
    amountUsdc: string;
  }> = [];
  if (clientGrossStroops > 0n) {
    canonicalDistributions.push({
      recipientAddress: cleanClient,
      amountUsdc: formatExactStroopsToUsdc(clientGrossStroops),
    });
  }
  if (providerGrossStroops > 0n) {
    canonicalDistributions.push({
      recipientAddress: cleanProvider,
      amountUsdc: formatExactStroopsToUsdc(providerGrossStroops),
    });
  }

  return {
    milestoneGrossUsdc: formatExactStroopsToUsdc(milestoneStroops),
    milestoneGrossStroops: milestoneStroops,
    clientGrossUsdc: formatExactStroopsToUsdc(clientGrossStroops),
    clientGrossStroops,
    clientProtocolFeeUsdc: formatExactStroopsToUsdc(clientTwFee),
    clientPlatformFeeUsdc: formatExactStroopsToUsdc(clientPlatFee),
    clientNetUsdc: formatExactStroopsToUsdc(clientNetStroops),
    clientNetStroops,
    providerGrossUsdc: formatExactStroopsToUsdc(providerGrossStroops),
    providerGrossStroops,
    providerProtocolFeeUsdc: formatExactStroopsToUsdc(providerTwFee),
    providerPlatformFeeUsdc: formatExactStroopsToUsdc(providerPlatFee),
    providerNetUsdc: formatExactStroopsToUsdc(providerNetStroops),
    providerNetStroops,
    totalProtocolFeeUsdc: formatExactStroopsToUsdc(totalTwFee),
    totalProtocolFeeStroops: totalTwFee,
    totalPlatformFeeUsdc: formatExactStroopsToUsdc(totalPlatFee),
    totalPlatformFeeStroops: totalPlatFee,
    totalCombinedFeeUsdc: formatExactStroopsToUsdc(totalCombinedFee),
    totalCombinedFeeStroops: totalCombinedFee,
    canonicalDistributions,
  };
}

/**
 * Frozen baseline showcase agreements preserved unaltered from Build Your Bridge — Stellar Chile
 * (`v0.2.0-testnet`, created <= 2026-12-20 UTC with `platformFeeBps = 100`).
 */
export const STELLAR_CHILE_HISTORICAL_BASELINE_CUTOFF_ISO =
  '2026-12-21T00:00:00.000Z';

export const STELLAR_CHILE_HISTORICAL_BASELINE_SLUGS: ReadonlySet<string> =
  new Set([
    'festival-fauna-otono-8762e0',
    'ciclo-acustico-matucana-61f458',
    'gala-anual-teatro-municipal-6bfe60',
    'encuentro-escenico-gam-a1f8de',
    'feria-diseno-barrio-italia-1a0314',
  ]);

export type AgreementFeeRegime =
  | 'full_orbit_zero_trama_fee'
  | 'historical_stellar_chile_v020_baseline'
  | 'configurable_test_parameter';

export function isHistoricalStellarChileBaselineAgreement(input: {
  slug?: string | null;
  isDemo?: boolean | null;
  createdAt?: string | null;
}): boolean {
  const cleanSlug = input.slug?.trim() || '';
  if (cleanSlug && STELLAR_CHILE_HISTORICAL_BASELINE_SLUGS.has(cleanSlug)) {
    return true;
  }
  if (!input.isDemo || !input.createdAt) {
    return false;
  }
  const createdMs = Date.parse(input.createdAt);
  return (
    Number.isFinite(createdMs) &&
    createdMs < Date.parse(STELLAR_CHILE_HISTORICAL_BASELINE_CUTOFF_ISO)
  );
}

export function resolveAgreementFeeRegime(input: {
  platformFeeBps?: number | null;
  slug?: string | null;
  isDemo?: boolean | null;
  createdAt?: string | null;
}): AgreementFeeRegime {
  const bps = input.platformFeeBps ?? 0;
  if (bps <= 0) {
    return 'full_orbit_zero_trama_fee';
  }
  if (isHistoricalStellarChileBaselineAgreement(input)) {
    return 'historical_stellar_chile_v020_baseline';
  }
  return 'configurable_test_parameter';
}

export function formatFeePolicyParenthetical(params: {
  platformFeeBps?: number | null;
  regime: AgreementFeeRegime;
  locale: 'es' | 'en';
}): string {
  const bps = params.platformFeeBps ?? 0;
  if (params.regime === 'full_orbit_zero_trama_fee' || bps <= 0) {
    return params.locale === 'en'
      ? 'Trustless Work protocol 0.3% · TRAMA fee 0%'
      : 'Protocolo Trustless Work 0.3% · Comisión TRAMA 0%';
  }
  const pctLabel = `${Number((bps / 100).toFixed(2))}%`;
  if (params.regime === 'historical_stellar_chile_v020_baseline') {
    return params.locale === 'en'
      ? `Trustless Work protocol 0.3% + ${pctLabel} historical Stellar Chile parameter (v0.2.0-testnet)`
      : `Protocolo Trustless Work 0.3% + ${pctLabel} parámetro histórico Stellar Chile (v0.2.0-testnet)`;
  }
  return params.locale === 'en'
    ? `Trustless Work protocol 0.3% + ${pctLabel} configurable TRAMA test parameter`
    : `Protocolo Trustless Work 0.3% + ${pctLabel} parámetro configurable de prueba TRAMA`;
}

/**
 * Safely sums two non-negative USDC string amounts (including `"0"` or `"0.00"`)
 * at exact 7-decimal stroop precision without throwing when either term is zero.
 */
export function sumNonNegativeUsdcAmounts(
  firstUsdc?: string | null,
  secondUsdc?: string | null
): string {
  const parseOrZero = (raw?: string | null): bigint => {
    const trimmed = raw?.trim() || '';
    if (!trimmed || Number(trimmed) <= 0) return 0n;
    return parseUsdcToStroops(trimmed);
  };
  return formatExactStroopsToUsdc(
    parseOrZero(firstUsdc) + parseOrZero(secondUsdc)
  );
}
