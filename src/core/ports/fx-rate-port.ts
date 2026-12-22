export const VERIFIED_REFLECTOR_CURRENCIES = [
  'CLP',
  'USD',
  'EUR',
  'ARS',
  'BRL',
  'MXN',
  'COP',
  'PEN',
] as const;

export type ReferenceCurrencyCode =
  (typeof VERIFIED_REFLECTOR_CURRENCIES)[number];

export interface FxCurrencyQuote {
  base: 'USD';
  quote: ReferenceCurrencyCode;
  unitsPerUsd: number;
  usdPerUnit: number;
  oracleTimestamp: number;
  updatedAtIso: string;
  ageSeconds: number;
  source: string;
  contractId: string;
  koyweCorridorSupported: boolean;
  isFallbackReference?: boolean;
}

export interface FxReferenceQuote {
  base: 'USD';
  quote: 'CLP';
  clpPerUsd: number;
  usdPerClp: number;
  oracleTimestamp: number;
  source: string;
  contractId: string;
  readOnlyDisclaimer: string;
}

export interface MultiCurrencyFxSnapshot {
  settlementAsset: 'USDC';
  oracleName: string;
  contractId: string;
  fetchedAtIso: string;
  supportedCurrencies: ReferenceCurrencyCode[];
  quotes: Record<ReferenceCurrencyCode, FxCurrencyQuote>;
  disclaimers: {
    es: string;
    en: string;
  };
}

/**
 * Read-only reference FX port. Never used to automatically mutate agreed USDC amounts.
 */
export interface FxRatePort {
  getUsdToClpReference(): Promise<FxReferenceQuote | null>;
  getMultiCurrencySnapshot(): Promise<MultiCurrencyFxSnapshot>;
}
