'use client';

import * as StellarSdk from '@stellar/stellar-sdk';
import {
  IndexedDBStorage,
  LocalStorageAdapter,
  SmartAccountKit,
  createDefaultContext,
  createWebAuthnSigner,
} from 'smart-account-kit';
import {
  decodeBase64UrlToUint8Array,
  encodeBase64Url,
} from '@/core/domain/base64url';
import { DomainRuleError } from '@/core/domain/state-machine';
import {
  WalletModalCancelledError,
  type PortableSecondaryAssociationBundle,
  type SmartAccountRuleSummary,
  type WalletAuthPort,
  type WalletSession,
  type WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';

export const PASSKEY_OZ_ACCOUNT_WASM_V080 =
  'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
export const PASSKEY_WEBAUTHN_VERIFIER_TESTNET =
  'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';

const PASSKEY_SESSION_STORAGE_KEY = 'trama_passkey_session_v1';
const PASSKEY_PENDING_DEPLOY_PREFIX = 'trama_passkey_pending_deploy_v1:';
const TESTNET_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  'Test SDF Network ; September 2015';
const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ||
  'https://horizon-testnet.stellar.org';
const USDC_SAC =
  process.env.NEXT_PUBLIC_USDC_SAC ||
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

export function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  return encodeBase64Url(bytes);
}

export function base64UrlToUint8Array(input: string): Uint8Array {
  return decodeBase64UrlToUint8Array(input);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function extractRawP256FromSpki(spkiBuffer: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(spkiBuffer);
  // SubjectPublicKeyInfo for P-256 uncompressed key ends with the 65-byte `0x04 || X(32) || Y(32)` point
  if (bytes.length >= 65 && bytes[bytes.length - 65] === 0x04) {
    return bytes.slice(bytes.length - 65);
  }
  throw new Error(
    'El autenticador no devolvió una clave pública WebAuthn P-256 (ES256) compatible.'
  );
}

function isWebAuthnCancelled(err: unknown): boolean {
  if (err instanceof WalletModalCancelledError) return true;
  const name = (err as { name?: string })?.name || '';
  const msg =
    err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  return (
    name === 'NotAllowedError' ||
    name === 'AbortError' ||
    msg.includes('notallowederror') ||
    msg.includes('operation either timed out or was not allowed') ||
    msg.includes('cancelled') ||
    msg.includes('canceled')
  );
}

function txResultErrorMessage(result: unknown, fallback: string): string {
  const raw = (result as { error?: unknown })?.error;
  if (!raw) return fallback;
  if (typeof raw === 'string') return raw;
  if (raw instanceof Error) return raw.message;
  return fallback;
}

function countSorobanAuthInvocations(
  inv: StellarSdk.xdr.SorobanAuthorizedInvocation
): number {
  let count = 1;
  for (const sub of inv.subInvocations ?? []) {
    count += countSorobanAuthInvocations(sub);
  }
  return count;
}

export function resolveRuntimeRpId(): string {
  if (typeof window === 'undefined') {
    return process.env.NEXT_PUBLIC_WEBAUTHN_RP_ID?.trim() || 'localhost';
  }
  const envRp = process.env.NEXT_PUBLIC_WEBAUTHN_RP_ID?.trim();
  const host = window.location.hostname;
  if (envRp && (host === envRp || host.endsWith(`.${envRp}`))) {
    return envRp;
  }
  return host;
}

export class PasskeySmartAccountAdapter implements WalletAuthPort {
  private kitInstance: SmartAccountKit | null = null;
  private storageInstance: IndexedDBStorage | LocalStorageAdapter | null = null;

  private getStorage(): IndexedDBStorage | LocalStorageAdapter {
    if (this.storageInstance) return this.storageInstance;
    try {
      if (typeof indexedDB !== 'undefined') {
        this.storageInstance = new IndexedDBStorage();
        return this.storageInstance;
      }
    } catch {
      // Fallback to LocalStorageAdapter
    }
    this.storageInstance = new LocalStorageAdapter();
    return this.storageInstance;
  }

  private getKit(): SmartAccountKit {
    if (typeof window === 'undefined') {
      throw new Error('Passkeys WebAuthn solo están disponibles en el navegador.');
    }
    if (this.kitInstance) return this.kitInstance;

    const origin = window.location.origin;
    const rpId = resolveRuntimeRpId();

    this.kitInstance = new SmartAccountKit({
      rpcUrl: RPC_URL,
      horizonUrl: HORIZON_URL,
      networkPassphrase: TESTNET_PASSPHRASE,
      accountWasmHash: PASSKEY_OZ_ACCOUNT_WASM_V080,
      acceptedWasmHashes: [PASSKEY_OZ_ACCOUNT_WASM_V080],
      acceptedBirthWasmHashes: [PASSKEY_OZ_ACCOUNT_WASM_V080],
      webauthnVerifierAddress: PASSKEY_WEBAUTHN_VERIFIER_TESTNET,
      relayerUrl: `${origin}/api/relayer`,
      indexerUrl: `${origin}/api/smart-accounts/indexer`,
      rpId,
      rpName: process.env.NEXT_PUBLIC_WEBAUTHN_RP_NAME?.trim() || 'TRAMA',
      allowedOrigins: [origin],
      storage: this.getStorage(),
    });

    return this.kitInstance;
  }

  private persistSession(session: WalletSession): WalletSession {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(
        PASSKEY_SESSION_STORAGE_KEY,
        JSON.stringify(session)
      );
    }
    return session;
  }

  async getRestoredSession(): Promise<WalletSession | null> {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(PASSKEY_SESSION_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as WalletSession;
      if (!parsed.address || parsed.accountType !== 'smart_c') return null;
      if (!parsed.isDeployedOnChain && !parsed.pendingDeployPayload) {
        const storedPending = this.loadPendingDeployArtifact(parsed.address);
        if (storedPending) {
          return {
            ...parsed,
            pendingDeployPayload: storedPending,
          };
        }
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private savePendingDeployArtifact(
    contractId: string,
    payload: { func: string; auth: string[] } | null
  ): void {
    if (typeof window === 'undefined') return;
    const key = `${PASSKEY_PENDING_DEPLOY_PREFIX}${contractId}`;
    if (!payload) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(payload));
    }
  }

  private loadPendingDeployArtifact(
    contractId: string
  ): { func: string; auth: string[] } | null {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(
      `${PASSKEY_PENDING_DEPLOY_PREFIX}${contractId}`
    );
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { func?: string; auth?: string[] };
      if (typeof parsed.func === 'string' && Array.isArray(parsed.auth)) {
        return { func: parsed.func, auth: parsed.auth };
      }
      return null;
    } catch {
      return null;
    }
  }

  async createPasskeyAccount(nickname?: string): Promise<WalletSession> {
    const kit = this.getKit();
    const cleanLabel = (nickname?.trim() || 'Cuenta TRAMA').slice(0, 48);
    try {
      // Ola 2.5 Lazy Deploy (`autoSubmit: false`): derives deterministic `C...` address and
      // sealed `{ func: CreateContractV2, auth }` locally with 0 on-chain txs and 0 XLM!
      const created = (await kit.createWallet('TRAMA', cleanLabel, {
        autoSubmit: false,
      })) as {
        contractId: string;
        credentialId: string;
        relayerPayload?: { func: string; auth: string[] };
      };

      const pendingPayload = created.relayerPayload ?? null;
      this.savePendingDeployArtifact(created.contractId, pendingPayload);

      return this.persistSession({
        address: created.contractId,
        accountType: 'smart_c',
        providerKind: 'passkey_smart_c',
        walletName: 'Passkey (Smart Account)',
        credentialId: created.credentialId,
        contextRuleId: 0,
        isDeployedOnChain: false,
        pendingDeployPayload: pendingPayload,
        networkPassphrase: TESTNET_PASSPHRASE,
      });
    } catch (err) {
      if (isWebAuthnCancelled(err)) {
        throw new WalletModalCancelledError(
          'Creación de Passkey cancelada por el usuario.'
        );
      }
      throw err;
    }
  }

  async ensureDeployedOnChain(expectedAddress?: string): Promise<WalletSession> {
    let session = await this.getRestoredSession();
    const targetAddr = expectedAddress || session?.address || '';
    if (!targetAddr) {
      throw new Error('Conecta primero tu cuenta Passkey activa.');
    }
    if (!session || session.address !== targetAddr) {
      session = await this.connectExistingPasskey({ contractId: targetAddr });
    }

    if (session.isDeployedOnChain) {
      return session;
    }

    // Check if already deployed on-chain (e.g., JIT deployed server-side during acceptAgreement or fund_escrow!)
    try {
      const checkRes = await fetch(
        `/api/smart-accounts/register?contractId=${encodeURIComponent(
          targetAddr
        )}`,
        { cache: 'no-store' }
      );
      if (checkRes.ok) {
        const checkData = (await checkRes.json()) as {
          isDeployedOnChain?: boolean;
          signers?: Array<{ contextRuleId: number; credentialId: string }>;
        };
        if (
          checkData.isDeployedOnChain ||
          (checkData.signers && checkData.signers.length > 0)
        ) {
          this.savePendingDeployArtifact(targetAddr, null);
          return this.persistSession({
            ...session,
            isDeployedOnChain: true,
            pendingDeployPayload: null,
          });
        }
      }
    } catch {
      // Proceed to client-driven JIT relayer deployment
    }

    const pendingPayload =
      session.pendingDeployPayload || this.loadPendingDeployArtifact(targetAddr);
    if (!pendingPayload) {
      // Already deployed previously without pending artifact
      return this.persistSession({
        ...session,
        isDeployedOnChain: true,
        pendingDeployPayload: null,
      });
    }

    const relayerRes = await fetch('/api/relayer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        func: pendingPayload.func,
        auth: pendingPayload.auth,
      }),
    });
    const relayerBody = (await relayerRes.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      data?: { hash?: string; ledger?: number };
    };
    const txHash = relayerBody.data?.hash || '';
    if (!relayerRes.ok || !relayerBody.success || !txHash) {
      throw new Error(
        relayerBody.message ||
          'No se pudo activar bajo demanda la Smart Account en Stellar Testnet.'
      );
    }

    if (txHash !== 'ALREADY_DEPLOYED_ONCHAIN') {
      if (session.credentialId) {
        await this.getStorage()
          .update(session.credentialId, {
            deploymentStatus: 'deployed',
            deploymentTransactionHash: txHash,
            creationTransactionHash: txHash,
            creationLedger: relayerBody.data?.ledger || undefined,
          })
          .catch(() => {});
      }
      await fetch('/api/smart-accounts/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creationTxHash: txHash,
          contractId: targetAddr,
        }),
      }).catch(() => {});
    }

    this.savePendingDeployArtifact(targetAddr, null);
    return this.persistSession({
      ...session,
      isDeployedOnChain: true,
      pendingDeployPayload: null,
    });
  }

  async connectExistingPasskey(options?: {
    credentialId?: string;
    contractId?: string;
    recoveryBundleCode?: string;
  }): Promise<WalletSession> {
    const kit = this.getKit();
    try {
      let targetCredId = options?.credentialId?.trim() || undefined;
      let targetContractId = options?.contractId?.trim() || undefined;
      let importedRuleId: number | undefined;

      if (options?.recoveryBundleCode?.trim()) {
        let bundle: PortableSecondaryAssociationBundle;
        let backupPubKeyBytes: Uint8Array;
        try {
          const rawJson = new TextDecoder().decode(
            base64UrlToUint8Array(options.recoveryBundleCode.trim())
          );
          bundle = JSON.parse(rawJson) as PortableSecondaryAssociationBundle;
          if (
            bundle.version !== 1 ||
            !bundle.contractId ||
            !bundle.credentialId ||
            !bundle.publicKeyBase64Url
          ) {
            throw new Error('INVALID_BUNDLE_FIELDS');
          }
          // Validate both credentialId and publicKeyBase64Url upfront with strict RFC 4648 Base64URL
          base64UrlToUint8Array(bundle.credentialId);
          backupPubKeyBytes = base64UrlToUint8Array(bundle.publicKeyBase64Url);
        } catch {
          throw new DomainRuleError(
            'INVALID_RECOVERY_BUNDLE_CODE',
            'El código de asociación de respaldo no es válido o está incompleto.',
            400
          );
        }

        await this.getStorage().save({
          credentialId: bundle.credentialId,
          publicKey: backupPubKeyBytes,
          contractId: bundle.contractId,
          nickname: bundle.nickname || 'Passkey de respaldo',
          createdAt: Date.now(),
          isPrimary: false,
          associationVerified: true,
          contextRuleId: bundle.contextRuleId,
          deploymentStatus: 'deployed',
          birthWasmHash: bundle.birthWasmHash,
          creationTransactionHash: bundle.creationTxHash,
          creationLedger: bundle.creationLedger,
          birthConstructorArgsHash: bundle.birthConstructorArgsHash,
        } as unknown as Parameters<IndexedDBStorage['save']>[0]);

        targetCredId = bundle.credentialId;
        targetContractId = bundle.contractId;
        importedRuleId = bundle.contextRuleId;
      }

      let connected: { contractId: string; credentialId: string } | null = null;
      let lastErr: unknown = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          connected = await kit.connectWallet(
            targetCredId || targetContractId
              ? {
                  credentialId: targetCredId,
                  contractId: targetContractId,
                  fresh: Boolean(options?.recoveryBundleCode),
                }
              : undefined
          );
          break;
        } catch (err) {
          if (isWebAuthnCancelled(err)) {
            throw err;
          }
          lastErr = err;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 1800));
          }
        }
      }

      if (!connected) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('No se pudo conectar la cuenta Passkey.');
      }

      let resolvedRuleId = importedRuleId ?? 0;
      try {
        const res = await fetch(
          `/api/smart-accounts/register?contractId=${encodeURIComponent(
            connected.contractId
          )}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            signers?: Array<{ contextRuleId: number; credentialId: string }>;
          };
          const match = data.signers?.find(
            (s) => s.credentialId === connected!.credentialId
          );
          if (match) {
            resolvedRuleId = match.contextRuleId;
          }
        }
      } catch {
        // Keep default ruleId
      }

      this.savePendingDeployArtifact(connected.contractId, null);
      return this.persistSession({
        address: connected.contractId,
        accountType: 'smart_c',
        providerKind: 'passkey_smart_c',
        walletName: 'Passkey (Smart Account)',
        credentialId: connected.credentialId,
        contextRuleId: resolvedRuleId,
        isDeployedOnChain: true,
        pendingDeployPayload: null,
        networkPassphrase: TESTNET_PASSPHRASE,
      });
    } catch (err) {
      if (isWebAuthnCancelled(err)) {
        throw new WalletModalCancelledError(
          'Acceso con Passkey cancelado por el usuario.'
        );
      }
      throw err;
    }
  }

  async connect(): Promise<WalletSession> {
    const restored = await this.getRestoredSession();
    if (restored?.credentialId) {
      return this.connectExistingPasskey({
        credentialId: restored.credentialId,
        contractId: restored.address,
      });
    }
    return this.connectExistingPasskey();
  }

  async disconnect(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PASSKEY_SESSION_STORAGE_KEY);
    }
    if (this.kitInstance) {
      try {
        await this.kitInstance.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  private async ensureKitConnectedForAddress(expectedAddress: string): Promise<{
    kit: SmartAccountKit;
    session: WalletSession;
  }> {
    const kit = this.getKit();
    const session = await this.ensureDeployedOnChain(expectedAddress);
    if (kit.contractId !== expectedAddress) {
      await kit.connectWallet({
        credentialId: session.credentialId,
        contractId: expectedAddress,
      });
    }
    return { kit, session };
  }

  async signTransaction(): Promise<string> {
    throw new Error(
      'Las Smart Accounts con Passkey utilizan autorizaciones Soroban explícitas (signSorobanAuthEntries) en lugar de firmas de sobre clásico G....'
    );
  }

  async signSorobanAuthEntries(params: {
    authEntriesXdr: string[];
    expectedAddress: string;
    expirationLedger?: number;
  }): Promise<string[]> {
    const { kit, session } = await this.ensureKitConnectedForAddress(
      params.expectedAddress
    );
    const activeRuleId = session.contextRuleId ?? 0;

    try {
      const signedOut: string[] = [];
      for (const entryB64 of params.authEntriesXdr) {
        const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
          entryB64,
          'base64'
        );
        const credType = entry.credentials.type as string;
        const rawCreds = entry.credentials as unknown as {
          address?: StellarSdk.xdr.SorobanAddressCredentials;
          addressV2?: StellarSdk.xdr.SorobanAddressCredentials;
        };
        const addrCreds =
          credType === 'sorobanCredentialsAddress'
            ? rawCreds.address
            : credType === 'sorobanCredentialsAddressV2'
              ? rawCreds.addressV2
              : null;
        const entryAddr = addrCreds
          ? StellarSdk.Address.fromScAddress(addrCreds.address).toString()
          : null;

        if (entryAddr === params.expectedAddress) {
          const numContexts = countSorobanAuthInvocations(entry.rootInvocation);
          const signedEntryB64 = await kit.signAuthEntry(entryB64, {
            contextRuleIds: Array(numContexts).fill(activeRuleId),
            expiration: params.expirationLedger,
          });
          signedOut.push(signedEntryB64);
        } else {
          signedOut.push(entryB64);
        }
      }
      return signedOut;
    } catch (err) {
      if (isWebAuthnCancelled(err)) {
        throw new WalletModalCancelledError(
          'Autorización financiera con Passkey cancelada.'
        );
      }
      throw err;
    }
  }

  async signWebAuthnChallenge(params: {
    challengeBase64Url: string;
    expectedAddress: string;
    rpId?: string;
  }): Promise<WebAuthnOffChainProof> {
    if (typeof window === 'undefined' || !window.navigator?.credentials) {
      throw new Error('WebAuthn no está disponible en este navegador.');
    }
    const session = await this.getRestoredSession();
    const resolvedRpId = params.rpId || resolveRuntimeRpId();
    const challengeBytes = base64UrlToUint8Array(params.challengeBase64Url);

    try {
      const cred = (await window.navigator.credentials.get({
        publicKey: {
          challenge: toArrayBuffer(challengeBytes),
          rpId: resolvedRpId,
          userVerification: 'required',
          timeout: 60_000,
          ...(session?.address === params.expectedAddress && session.credentialId
            ? {
                allowCredentials: [
                  {
                    id: toArrayBuffer(base64UrlToUint8Array(session.credentialId)),
                    type: 'public-key' as const,
                  },
                ],
              }
            : {}),
        },
      })) as PublicKeyCredential | null;

      if (!cred) {
        throw new WalletModalCancelledError();
      }
      const assertion = cred.response as AuthenticatorAssertionResponse;
      return {
        kind: 'webauthn_p256',
        credentialId: bytesToBase64Url(cred.rawId),
        authenticatorData: bytesToBase64Url(assertion.authenticatorData),
        clientDataJSON: bytesToBase64Url(assertion.clientDataJSON),
        signature: bytesToBase64Url(assertion.signature),
      };
    } catch (err) {
      if (isWebAuthnCancelled(err)) {
        throw new WalletModalCancelledError(
          'Verificación de identidad con Passkey cancelada.'
        );
      }
      throw err;
    }
  }

  async listOnChainRules(contractId: string): Promise<SmartAccountRuleSummary[]> {
    const session = await this.getRestoredSession();
    const res = await fetch(
      `/api/smart-accounts/register?contractId=${encodeURIComponent(contractId)}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return [];
    const body = (await res.json()) as {
      signers?: Array<{
        contextRuleId: number;
        ruleName: string;
        validUntilLedger: number | null;
        credentialId: string;
      }>;
    };
    const grouped = new Map<number, SmartAccountRuleSummary>();
    for (const s of body.signers ?? []) {
      const existing = grouped.get(s.contextRuleId);
      if (existing) {
        existing.credentialIds.push(s.credentialId);
        if (s.credentialId === session?.credentialId) {
          existing.isCurrentDeviceRule = true;
        }
      } else {
        grouped.set(s.contextRuleId, {
          contextRuleId: s.contextRuleId,
          name: s.ruleName,
          credentialIds: [s.credentialId],
          isCurrentDeviceRule: s.credentialId === session?.credentialId,
          validUntilLedger: s.validUntilLedger,
        });
      }
    }
    return [...grouped.values()].sort(
      (a, b) => a.contextRuleId - b.contextRuleId
    );
  }

  async addBackupPasskey(nickname = 'Dispositivo de respaldo'): Promise<{
    contextRuleId: number;
    credentialId: string;
    recoveryBundleCode: string;
  }> {
    if (typeof window === 'undefined' || !window.navigator?.credentials) {
      throw new Error('WebAuthn no está disponible en este navegador.');
    }
    const currentSession = await this.getRestoredSession();
    if (!currentSession) {
      throw new Error('Conecta primero tu cuenta Passkey activa.');
    }
    const { kit } = await this.ensureKitConnectedForAddress(
      currentSession.address
    );

    const rpId = resolveRuntimeRpId();
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cleanName = nickname.trim().slice(0, 36) || 'Passkey de respaldo';

    try {
      const createdCred = (await window.navigator.credentials.create({
        publicKey: {
          challenge: toArrayBuffer(challenge),
          rp: { id: rpId, name: 'TRAMA' },
          user: {
            id: toArrayBuffer(userId),
            name: `${cleanName} (${currentSession.address.slice(0, 6)})`,
            displayName: cleanName,
          },
          pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
          authenticatorSelection: {
            residentKey: 'preferred',
            userVerification: 'required',
          },
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;

      if (!createdCred) {
        throw new WalletModalCancelledError();
      }

      const attResp = createdCred.response as AuthenticatorAttestationResponse;
      const spki = attResp.getPublicKey?.();
      if (!spki) {
        throw new Error(
          'Este navegador no expuso la clave pública SPKI de la Passkey.'
        );
      }

      const rawPub65 = extractRawP256FromSpki(spki);
      const credIdBytes = new Uint8Array(createdCred.rawId);
      const credIdB64Url = bytesToBase64Url(credIdBytes);

      const backupSigner = createWebAuthnSigner(
        PASSKEY_WEBAUTHN_VERIFIER_TESTNET,
        rawPub65,
        credIdBytes
      );

      const addTx = await kit.rules.add(
        createDefaultContext(),
        cleanName,
        [backupSigner],
        new Map()
      );
      const addRes = await kit.signAndSubmitAdmin(addTx);
      if (!addRes.success) {
        throw new Error(
          txResultErrorMessage(
            addRes,
            'No se pudo registrar la regla de respaldo on-chain.'
          )
        );
      }

      // Query live on-chain state to confirm exact rule ID & register secondary pointer
      const rules = await this.listOnChainRules(currentSession.address);
      const matchedRule = rules.find((r) =>
        r.credentialIds.includes(credIdB64Url)
      );
      const assignedRuleId = matchedRule?.contextRuleId ?? 1;

      const storedCreds = await kit.credentials.getForWallet();
      const primaryStored = storedCreds.find((c) => c.creationTransactionHash);

      let birthMeta = {
        birthWasmHash: PASSKEY_OZ_ACCOUNT_WASM_V080,
        creationTxHash: primaryStored?.creationTransactionHash || '',
        creationLedger: primaryStored?.creationLedger || 0,
        constructorArgsHash: primaryStored?.birthConstructorArgsHash || '',
      };

      const regRes = await fetch('/api/smart-accounts/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creationTxHash: birthMeta.creationTxHash,
          contractId: currentSession.address,
          secondaryCredentialId: credIdB64Url,
          secondaryContextRuleId: assignedRuleId,
        }),
      });
      if (regRes.ok) {
        const regBody = (await regRes.json()) as {
          verifiedBirth?: {
            birthWasmHash: string;
            creationTxHash: string;
            creationLedger: number;
            constructorArgsHash: string;
          };
        };
        if (regBody.verifiedBirth) {
          birthMeta = regBody.verifiedBirth;
        }
      }

      const portableBundle: PortableSecondaryAssociationBundle = {
        version: 1,
        contractId: currentSession.address,
        credentialId: credIdB64Url,
        publicKeyBase64Url: bytesToBase64Url(rawPub65),
        contextRuleId: assignedRuleId,
        nickname: cleanName,
        birthWasmHash: birthMeta.birthWasmHash,
        creationTxHash: birthMeta.creationTxHash,
        creationLedger: birthMeta.creationLedger,
        birthConstructorArgsHash: birthMeta.constructorArgsHash,
      };

      const recoveryBundleCode = bytesToBase64Url(
        new TextEncoder().encode(JSON.stringify(portableBundle))
      );

      return {
        contextRuleId: assignedRuleId,
        credentialId: credIdB64Url,
        recoveryBundleCode,
      };
    } catch (err) {
      if (isWebAuthnCancelled(err)) {
        throw new WalletModalCancelledError(
          'Registro de Passkey de respaldo cancelado.'
        );
      }
      throw err;
    }
  }

  async revokeContextRule(ruleId: number): Promise<string> {
    const currentSession = await this.getRestoredSession();
    if (!currentSession) {
      throw new Error('Conecta primero tu cuenta Passkey activa.');
    }
    const rules = await this.listOnChainRules(currentSession.address);
    if (rules.length <= 1) {
      throw new Error(
        'Por seguridad no puedes revocar la única regla de acceso activa de tu cuenta.'
      );
    }
    if (ruleId === (currentSession.contextRuleId ?? 0)) {
      throw new Error(
        'No puedes revocar la credencial activa desde este mismo dispositivo; conéctate con tu credencial de respaldo para revocar el dispositivo extraviado.'
      );
    }
    const { kit } = await this.ensureKitConnectedForAddress(
      currentSession.address
    );
    const removeTx = await kit.rules.remove(ruleId);
    const res = await kit.signAndSubmitAdmin(removeTx);
    if (!res.success || !res.hash) {
      throw new Error(
        txResultErrorMessage(
          res,
          'No se pudo revocar la credencial en el contrato Soroban.'
        )
      );
    }
    return res.hash;
  }

  async transferUsdcGasless(
    destinationAddress: string,
    amountUsdc: number
  ): Promise<string> {
    const currentSession = await this.getRestoredSession();
    if (!currentSession) {
      throw new Error('Conecta primero tu cuenta Passkey activa.');
    }
    const { kit } = await this.ensureKitConnectedForAddress(
      currentSession.address
    );
    const res = await kit.transfer(USDC_SAC, destinationAddress.trim(), amountUsdc);
    if (!res.success || !res.hash) {
      throw new Error(
        txResultErrorMessage(
          res,
          'No se pudo completar el envío patrocinado de USDC.'
        )
      );
    }
    return res.hash;
  }
}

export const passkeySmartAccountAdapter = new PasskeySmartAccountAdapter();
