export type RampDirection = 'onramp' | 'offramp';
export type RampEnvironmentMode =
  | 'testnet_only_no_fiat_execution'
  | 'provider_sandbox'
  | 'provider_production';

export interface RampProviderCapabilities {
  providerName: string;
  supportedCorridors: string[];
  chileClpSupported: boolean;
  sandboxHealthy: boolean;
  requiresTenantCredentials: boolean;
  environmentMode?: RampEnvironmentMode;
  supportedPaymentMethods?: Record<string, string[]>;
  notes: string;
}

export interface RampQuoteRequest {
  direction: RampDirection;
  fiatCurrency: 'CLP' | 'ARS' | 'BRL' | 'MXN' | 'COP' | 'PEN';
  amountIn: number;
}

export interface RampIndicativeQuote {
  providerName: string;
  direction: RampDirection;
  symbolIn: string;
  symbolOut: string;
  amountIn: number;
  amountOut: number;
  exchangeRate: number;
  providerFee: number;
  providerFeeCurrency: string;
  networkFee: number;
  executable: boolean;
  quoteValiditySeconds: number | null;
  environmentBoundaryNotice: string;
  quotedAtIso: string;
}

export interface RampAddressCompatibility {
  address: string;
  addressKind: 'classic_g' | 'smart_c' | 'muxed_m' | 'invalid';
  direction: RampDirection;
  directlySupported: boolean;
  requiresClassicTrustline: boolean;
  memoRequirement: 'none' | 'muxed_cap0067_id_only' | 'classic_memo_supported';
  notes: string;
}

/**
 * Provider-independent fiat on/off-ramp port (`RampPort`).
 * Prioritizes Koywe Crypto API (`USDC Stellar` <-> `CLP` / LatAm) while preserving
 * Gaian (`GaianEvaluationAdapter`) and future SEP-24 anchors behind the same contract.
 */
export interface RampPort {
  getCapabilities(): Promise<RampProviderCapabilities>;
  getIndicativeQuote?(request: RampQuoteRequest): Promise<RampIndicativeQuote>;
  checkStellarAddressCompatibility?(
    address: string,
    direction: RampDirection
  ): RampAddressCompatibility;
}
