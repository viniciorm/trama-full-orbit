export interface RampProviderCapabilities {
  providerName: string;
  supportedCorridors: string[];
  chileClpSupported: boolean;
  sandboxHealthy: boolean;
  requiresTenantCredentials: boolean;
  notes: string;
}

/**
 * Abstraction preserved for future fiat on/off-ramp adapters (e.g. Stellar SEP-24 anchors).
 */
export interface RampPort {
  getCapabilities(): Promise<RampProviderCapabilities>;
}
