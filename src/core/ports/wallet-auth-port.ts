export type WalletAuthProviderKind =
  | 'passkey_smart_c'
  | 'wallets_kit_g'
  | 'testnet_judge_sandbox';

export interface PendingSmartAccountDeployPayload {
  func: string;
  auth: string[];
}

export interface WalletSession {
  address: string;
  accountType: 'classic_g' | 'smart_c';
  providerKind?: WalletAuthProviderKind;
  walletName: string;
  credentialId?: string;
  contextRuleId?: number;
  backedUp?: boolean;
  isDeployedOnChain?: boolean;
  pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
  networkPassphrase: string;
}

export interface WebAuthnOffChainProof {
  kind: 'webauthn_p256';
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
}

export interface SmartAccountRuleSummary {
  contextRuleId: number;
  name: string;
  credentialIds: string[];
  isCurrentDeviceRule: boolean;
  validUntilLedger: number | null;
}

export interface PortableSecondaryAssociationBundle {
  version: 1;
  contractId: string;
  credentialId: string;
  publicKeyBase64Url: string;
  contextRuleId: number;
  nickname: string;
  birthWasmHash: string;
  creationTxHash: string;
  creationLedger: number;
  birthConstructorArgsHash: string;
}

export class WalletModalCancelledError extends Error {
  public readonly code = 'WALLET_MODAL_CANCELLED';
  constructor(message = 'Operación o conexión cancelada por el usuario.') {
    super(message);
    this.name = 'WalletModalCancelledError';
  }
}

/**
 * Client-side port abstracting Stellar authentication and explicit financial
 * authorization across Passkey Smart Accounts (`C...`, primary User-First path)
 * and Stellar Wallets Kit v2 (`G...` classic wallets, secondary Web3 path).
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
  signWebAuthnChallenge?(params: {
    challengeBase64Url: string;
    expectedAddress: string;
    rpId?: string;
  }): Promise<WebAuthnOffChainProof>;
  ensureDeployedOnChain?(expectedAddress?: string): Promise<WalletSession>;
}
