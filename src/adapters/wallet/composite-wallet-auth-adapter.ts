'use client';

import type { SmartBriefTemplateId } from '@/core/domain/smart-brief-templates';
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
import {
  TestnetSandboxWalletAdapter,
  testnetSandboxWalletAdapter,
  type GuidedDemoRole,
  type StoredGuidedDemoSession,
} from '@/adapters/wallet/testnet-sandbox-wallet-adapter';

/**
 * Unified User-First `WalletAuthPort` adapter (`CompositeWalletAuthAdapter`):
 * - Primary path (`passkey_smart_c`): WebAuthn Passkeys + OpenZeppelin Smart Accounts (`C...`)
 *   with zero extensions, zero seed phrases, and sponsored gas (`0 XLM`).
 * - Guided Evaluator Demo (`testnet_judge_sandbox`): Server-isolated Testnet accounts (`G...`)
 *   with zero private keys in the browser and 1-click `Client <-> Provider` role switching.
 * - Secondary path (`wallets_kit_g`): Stellar Wallets Kit v2.8 (`G...` classic wallets)
 *   for existing Web3 users.
 */
export class CompositeWalletAuthAdapter implements WalletAuthPort {
  constructor(
    public readonly passkeyAdapter: PasskeySmartAccountAdapter = passkeySmartAccountAdapter,
    public readonly classicAdapter: StellarWalletsKitV2Adapter = classicWalletsKitAdapter,
    public readonly sandboxAdapter: TestnetSandboxWalletAdapter = testnetSandboxWalletAdapter
  ) {}

  getActiveGuidedDemoMeta(): StoredGuidedDemoSession | null {
    return this.sandboxAdapter.getActiveSandboxMeta();
  }

  async getRestoredSession(): Promise<WalletSession | null> {
    const sandboxSession = await this.sandboxAdapter.getRestoredSession();
    if (sandboxSession) return sandboxSession;
    const passkeySession = await this.passkeyAdapter.getRestoredSession();
    if (passkeySession) return passkeySession;
    return this.classicAdapter.getRestoredSession();
  }

  async startGuidedDemo(options?: {
    initialRole?: GuidedDemoRole;
    templateId?: SmartBriefTemplateId;
    locale?: 'es' | 'en';
    isReset?: boolean;
  }) {
    await Promise.all([
      this.passkeyAdapter.disconnect(),
      this.classicAdapter.disconnect(),
    ]);
    return this.sandboxAdapter.startGuidedDemo(options);
  }

  async switchGuidedDemoRole(role: GuidedDemoRole): Promise<WalletSession> {
    return this.sandboxAdapter.switchRole(role);
  }

  async createPasskeyAccount(nickname?: string): Promise<WalletSession> {
    await Promise.all([
      this.classicAdapter.disconnect(),
      this.sandboxAdapter.disconnect(),
    ]);
    return this.passkeyAdapter.createPasskeyAccount(nickname);
  }

  async connectExistingPasskey(options?: {
    credentialId?: string;
    contractId?: string;
    recoveryBundleCode?: string;
  }): Promise<WalletSession> {
    await Promise.all([
      this.classicAdapter.disconnect(),
      this.sandboxAdapter.disconnect(),
    ]);
    return this.passkeyAdapter.connectExistingPasskey(options);
  }

  async connectClassicWallet(): Promise<WalletSession> {
    await Promise.all([
      this.passkeyAdapter.disconnect(),
      this.sandboxAdapter.disconnect(),
    ]);
    return this.classicAdapter.connect();
  }

  async connect(): Promise<WalletSession> {
    const restored = await this.getRestoredSession();
    if (restored?.providerKind === 'testnet_judge_sandbox') {
      return this.sandboxAdapter.connect();
    }
    if (restored?.accountType === 'smart_c') {
      return this.passkeyAdapter.connect();
    }
    return this.classicAdapter.connect();
  }

  async disconnect(): Promise<void> {
    await Promise.all([
      this.sandboxAdapter.disconnect(),
      this.passkeyAdapter.disconnect(),
      this.classicAdapter.disconnect(),
    ]);
  }

  async signTransaction(
    unsignedXdr: string,
    expectedAddress: string
  ): Promise<string> {
    const activeSandbox = this.sandboxAdapter.getActiveSandboxMeta();
    if (
      activeSandbox &&
      (expectedAddress === activeSandbox.clientAddress ||
        expectedAddress === activeSandbox.providerAddress ||
        (activeSandbox.arbitratorAddress &&
          expectedAddress === activeSandbox.arbitratorAddress))
    ) {
      return this.sandboxAdapter.signTransaction(unsignedXdr, expectedAddress);
    }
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

  async transferUsdcGasless(
    destinationAddress: string,
    amountUsdc: number | string
  ) {
    return this.passkeyAdapter.transferUsdcGasless(
      destinationAddress,
      amountUsdc
    );
  }
}

export const compositeWalletAuthAdapter = new CompositeWalletAuthAdapter();
