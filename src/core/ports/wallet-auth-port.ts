export type WalletAuthProviderKind =
  | 'passkey_smart_c'
  | 'wallets_kit_g'
  | 'testnet_judge_sandbox';

export interface WalletSession {
  address: string;
  accountType: 'classic_g' | 'smart_c';
  providerKind?: WalletAuthProviderKind;
  walletName: string;
  credentialId?: string;
  contextRuleId?: number;
  networkPassphrase: string;
}

export class WalletModalCancelledError extends Error {
  public readonly code = 'WALLET_MODAL_CANCELLED';
  constructor(message = 'Conexión de billetera cancelada por el usuario.') {
    super(message);
    this.name = 'WalletModalCancelledError';
  }
}

/**
 * Client-side port abstracting Stellar authentication and explicit transaction
 * authorization across Passkey Smart Accounts (`C...`, Ola 2) and Stellar Wallets
 * Kit v2 (`G...` classic wallets), keeping isolated Judge Sandbox adapters separate.
 */
export interface WalletAuthPort {
  connect(): Promise<WalletSession>;
  disconnect(): Promise<void>;
  getRestoredSession(): Promise<WalletSession | null>;
  signTransaction(unsignedXdr: string, expectedAddress: string): Promise<string>;
  signAuthEntry?(authEntryXdr: string, expectedAddress: string): Promise<string>;
  signSorobanAuthEntries?(params: {
    authEntriesXdr: string[];
    expectedAddress: string;
    expirationLedger?: number;
  }): Promise<string[]>;
}
