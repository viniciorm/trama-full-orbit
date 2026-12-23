'use client';

import type { SmartBriefTemplateId } from '@/core/domain/smart-brief-templates';
import type {
  WalletAuthPort,
  WalletSession,
} from '@/core/ports/wallet-auth-port';

const SANDBOX_STORAGE_KEY = 'trama:guided-demo-session:v1';
const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';

export type GuidedDemoRole = 'client' | 'provider' | 'arbitrator';

export interface StoredGuidedDemoSession {
  sandboxSessionId: string;
  sandboxToken: string;
  activeRole: GuidedDemoRole;
  clientAddress: string;
  providerAddress: string;
  arbitratorAddress?: string | null;
  agreementSlug: string;
  organizerAccessToken: string | null;
  templateId: SmartBriefTemplateId;
  expiresAt: string;
}

function readStoredSandbox(): StoredGuidedDemoSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGuidedDemoSession;
    if (
      !parsed.sandboxSessionId ||
      !parsed.sandboxToken ||
      !parsed.clientAddress ||
      !parsed.providerAddress ||
      !parsed.agreementSlug
    ) {
      return null;
    }
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() < Date.now()) {
      window.sessionStorage.removeItem(SANDBOX_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredSandbox(state: StoredGuidedDemoSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      window.sessionStorage.removeItem(SANDBOX_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage quota errors
  }
}

function toWalletSession(stored: StoredGuidedDemoSession): WalletSession {
  const isClient = stored.activeRole === 'client';
  const isArbitrator =
    stored.activeRole === 'arbitrator' && Boolean(stored.arbitratorAddress);
  return {
    address: isArbitrator
      ? stored.arbitratorAddress!
      : isClient
        ? stored.clientAddress
        : stored.providerAddress,
    accountType: 'classic_g',
    providerKind: 'testnet_judge_sandbox',
    walletName: isArbitrator
      ? 'Demo Guiada · Árbitro (Testnet)'
      : isClient
        ? 'Demo Guiada · Contratante (Testnet)'
        : 'Demo Guiada · Prestador (Testnet)',
    isDeployedOnChain: true,
    networkPassphrase: TESTNET_PASSPHRASE,
  };
}

/**
 * Isolated Guided Evaluator Demo Adapter (`TestnetSandboxWalletAdapter`) behind `WalletAuthPort`:
 * - Zero browser extensions required; 1-click role switching (`Client <-> Provider`).
 * - Zero private keys in the browser (`S...` keys never leave server HKDF memory).
 * - Per-evaluator isolated accounts & `isSandbox: true` agreements executing real
 *   verifiable Stellar Testnet transactions on official Trustless Work Multi-Release V2.
 */
export class TestnetSandboxWalletAdapter implements WalletAuthPort {
  getActiveSandboxMeta(): StoredGuidedDemoSession | null {
    return readStoredSandbox();
  }

  async startGuidedDemo(options?: {
    initialRole?: GuidedDemoRole;
    templateId?: SmartBriefTemplateId;
    locale?: 'es' | 'en';
    isReset?: boolean;
  }): Promise<{
    walletSession: WalletSession;
    sandbox: StoredGuidedDemoSession;
  }> {
    const previous = options?.isReset ? readStoredSandbox() : null;
    const res = await fetch('/api/demo/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: options?.isReset ? 'reset' : 'start',
        initialRole: options?.initialRole || 'client',
        templateId: options?.templateId || 'event_photography',
        locale: options?.locale || 'es',
        previousSandboxSessionId: previous?.sandboxSessionId,
        previousSandboxToken: previous?.sandboxToken,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(
        body?.error?.message ||
          'No se pudo inicializar el entorno aislado de demostración en Stellar Testnet.'
      );
    }

    const stored: StoredGuidedDemoSession = {
      sandboxSessionId: body.sandboxSessionId,
      sandboxToken: body.sandboxToken,
      activeRole:
        body.activeRole === 'provider'
          ? 'provider'
          : body.activeRole === 'arbitrator'
            ? 'arbitrator'
            : 'client',
      clientAddress: body.clientAddress,
      providerAddress: body.providerAddress,
      arbitratorAddress: body.arbitratorAddress ?? null,
      agreementSlug: body.agreementSlug,
      organizerAccessToken: body.organizerAccessToken ?? null,
      templateId: body.templateId || 'event_photography',
      expiresAt: body.expiresAt,
    };

    writeStoredSandbox(stored);

    // Persist organizer access token under the standard agreement storage key so PIN/QR reveal works seamlessly
    if (typeof window !== 'undefined' && stored.organizerAccessToken) {
      try {
        window.localStorage.setItem(
          `trama:org-token:${stored.agreementSlug}`,
          stored.organizerAccessToken
        );
      } catch {
        // ignore
      }
    }

    return {
      walletSession: toWalletSession(stored),
      sandbox: stored,
    };
  }

  async switchRole(role: GuidedDemoRole): Promise<WalletSession> {
    const stored = readStoredSandbox();
    if (!stored) {
      throw new Error('No hay una sesión activa de demostración guiada.');
    }
    if (role === 'arbitrator' && !stored.arbitratorAddress) {
      throw new Error(
        'Esta sesión de Demo Guiada se creó antes de habilitar el árbitro aislado por sesión (BUG-FO-001). Pulsa "Reiniciar Demo" para abrir una nueva sesión con los 3 roles aislados (Contratante, Prestador y Árbitro).'
      );
    }
    const next: StoredGuidedDemoSession = {
      ...stored,
      activeRole: role,
    };
    writeStoredSandbox(next);
    return toWalletSession(next);
  }

  async connect(): Promise<WalletSession> {
    const existing = readStoredSandbox();
    if (existing) {
      return toWalletSession(existing);
    }
    const started = await this.startGuidedDemo({ initialRole: 'client' });
    return started.walletSession;
  }

  async disconnect(): Promise<void> {
    writeStoredSandbox(null);
  }

  async getRestoredSession(): Promise<WalletSession | null> {
    const stored = readStoredSandbox();
    return stored ? toWalletSession(stored) : null;
  }

  async signTransaction(
    unsignedXdr: string,
    expectedAddress: string
  ): Promise<string> {
    const stored = readStoredSandbox();
    if (!stored) {
      throw new Error(
        'La sesión de demostración guiada expiró o fue cerrada. Reinicia la demo.'
      );
    }

    const role: GuidedDemoRole | null =
      expectedAddress === stored.clientAddress
        ? 'client'
        : expectedAddress === stored.providerAddress
          ? 'provider'
          : stored.arbitratorAddress &&
              expectedAddress === stored.arbitratorAddress
            ? 'arbitrator'
            : null;

    if (!role) {
      throw new Error(
        'Aislamiento de demo: esta cuenta de demostración no corresponde al participante solicitado.'
      );
    }

    const res = await fetch('/api/demo/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'sign_testnet_tx',
        sandboxSessionId: stored.sandboxSessionId,
        sandboxToken: stored.sandboxToken,
        role,
        unsignedXdr,
      }),
    });
    const body = await res.json();
    if (!res.ok || !body.signedXdr) {
      throw new Error(
        body?.error?.message ||
          'No se pudo firmar la transacción en el entorno de demostración.'
      );
    }
    return body.signedXdr as string;
  }
}

export const testnetSandboxWalletAdapter = new TestnetSandboxWalletAdapter();
