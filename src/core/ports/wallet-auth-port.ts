export interface WalletSession {
  address: string;
  accountType: 'classic_g' | 'smart_c';
  walletName: string;
  networkPassphrase: string;
}

/**
 * Client-side port abstracting Stellar wallet authentication and signing.
 * Supports Stellar Wallets Kit v2 (classic G... accounts) today and reserves
 * signAuthEntry() for future Smart Account Kit (C... Passkey) adapters.
 */
export interface WalletAuthPort {
  connect(): Promise<WalletSession>;
  disconnect(): Promise<void>;
  getRestoredSession(): Promise<WalletSession | null>;
  signTransaction(unsignedXdr: string, expectedAddress: string): Promise<string>;
  signAuthEntry?(authEntryXdr: string, expectedAddress: string): Promise<string>;
}
