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

/**
 * Read-only reference FX port. Never used to automatically mutate agreed USDC amounts.
 */
export interface FxRatePort {
  getUsdToClpReference(): Promise<FxReferenceQuote | null>;
}
