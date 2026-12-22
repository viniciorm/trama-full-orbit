'use client';

import type {
  SmartAccountRuleSummary,
  WalletAuthPort,
  WalletSession,
  WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
import {
  PasskeySmartAccountAdapter,
  passkeySmartAccountAdapter,
} from '@/adapters/wallet/passkey-smart-account-adapter';
import {
  StellarWalletsKitV2Adapter,
  walletAuthAdapter as classicWalletsKitAdapter,
} from '@/adapters/wallet/stellar-wallets-kit-adapter';

/**
 * Unified User-First `WalletAuthPort` adapter (`CompositeWalletAuthAdapter`):
 * - Primary path (`passkey_smart_c`): WebAuthn Passkeys + OpenZeppelin Smart Accounts (`C...`)
 *   with zero extensions, zero seed phrases, and sponsored gas (`0 XLM`).
 * - Secondary path (`wallets_kit_g`): Stellar Wallets Kit v2.8 (`G...` classic wallets)
 *   for existing Web3 users.
 */
export class CompositeWalletAuthAdapter implements WalletAuthPort {
  constructor(
    public readonly passkeyAdapter: PasskeySmartAccountAdapter = passkeySmartAccountAdapter,
    public readonly classicAdapter: StellarWalletsKitV2Adapter = classicWalletsKitAdapter
  ) {}

  async getRestoredSession(): Promise<WalletSession | null> {
    const passkeySession = await this.passkeyAdapter.getRestoredSession();
    if (passkeySession) return passkeySession;
    return this.classicAdapter.getRestoredSession();
  }

  async createPasskeyAccount(nickname?: string): Promise<WalletSession> {
    await this.classicAdapter.disconnect();
    return this.passkeyAdapter.createPasskeyAccount(nickname);
  }

  async connectExistingPasskey(options?: {
    credentialId?: string;
    contractId?: string;
    recoveryBundleCode?: string;
  }): Promise<WalletSession> {
    await this.classicAdapter.disconnect();
    return this.passkeyAdapter.connectExistingPasskey(options);
  }

  async connectClassicWallet(): Promise<WalletSession> {
    await this.passkeyAdapter.disconnect();
    return this.classicAdapter.connect();
  }

  async connect(): Promise<WalletSession> {
    const restored = await this.getRestoredSession();
    if (restored?.accountType === 'smart_c') {
      return this.passkeyAdapter.connect();
    }
    return this.classicAdapter.connect();
  }

  async disconnect(): Promise<void> {
    await Promise.all([
      this.passkeyAdapter.disconnect(),
      this.classicAdapter.disconnect(),
    ]);
  }

  async signTransaction(
    unsignedXdr: string,
    expectedAddress: string
  ): Promise<string> {
    if (expectedAddress.startsWith('C')) {
      return this.passkeyAdapter.signTransaction();
    }
    return this.classicAdapter.signTransaction(unsignedXdr, expectedAddress);
  }

  async signSorobanAuthEntries(params: {
    authEntriesXdr: string[];
    expectedAddress: string;
    expirationLedger?: number;
  }): Promise<string[]> {
    return this.passkeyAdapter.signSorobanAuthEntries(params);
  }

  async signWebAuthnChallenge(params: {
    challengeBase64Url: string;
    expectedAddress: string;
    rpId?: string;
  }): Promise<WebAuthnOffChainProof> {
    return this.passkeyAdapter.signWebAuthnChallenge(params);
  }

  async ensureDeployedOnChain(expectedAddress?: string): Promise<WalletSession> {
    const restored = await this.getRestoredSession();
    const target = expectedAddress || restored?.address || '';
    if (target.startsWith('C')) {
      return this.passkeyAdapter.ensureDeployedOnChain(target);
    }
    if (restored) return restored;
    throw new Error('No hay sesión activa.');
  }

  async listOnChainRules(contractId: string): Promise<SmartAccountRuleSummary[]> {
    return this.passkeyAdapter.listOnChainRules(contractId);
  }

  async addBackupPasskey(nickname?: string) {
    return this.passkeyAdapter.addBackupPasskey(nickname);
  }

  async revokeContextRule(ruleId: number) {
    return this.passkeyAdapter.revokeContextRule(ruleId);
  }

  async transferUsdcGasless(destinationAddress: string, amountUsdc: number) {
    return this.passkeyAdapter.transferUsdcGasless(
      destinationAddress,
      amountUsdc
    );
  }
}

export const compositeWalletAuthAdapter = new CompositeWalletAuthAdapter();
