'use client';

import * as StellarSdk from '@stellar/stellar-sdk';
import {
  IndexedDBStorage,
  LocalStorageAdapter,
  SmartAccountError,
  SmartAccountErrorCode,
  SmartAccountKit,
  createDefaultContext,
  createWebAuthnSigner,
} from 'smart-account-kit';
import {
  decodeBase64UrlToUint8Array,
  encodeBase64Url,
} from '@/core/domain/base64url';
import {
  DomainRuleError,
  formatExactStroopsToUsdc,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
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

const WEBAUTHN_UP_FLAG = 0x01;
const WEBAUTHN_UV_FLAG = 0x04;
const AUTHENTICATOR_DATA_MIN_BYTES = 37;

/**
 * Converts an ASN.1 DER-encoded ECDSA P-256 signature (`0x30 <len> 0x02 <rLen> <r> 0x02 <sLen> <s>`)
 * into raw 64-byte IEEE P1363 format (`r(32) || s(32)`) required by Web Crypto `crypto.subtle.verify`.
 */
export function derEcdsaToP1363(der: Uint8Array): Uint8Array {
  if (der.length === 64 && der[0] !== 0x30) {
    return der;
  }
  if (der.length < 8 || der[0] !== 0x30) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_P256_SIGNATURE',
      'Firma WebAuthn DER inválida.',
      403
    );
  }
  let pos = 1;
  let seqLen = der[pos++];
  if (seqLen & 0x80) {
    const lenBytes = seqLen & 0x7f;
    if (lenBytes !== 1 || pos >= der.length) {
      throw new DomainRuleError(
        'INVALID_WEBAUTHN_P256_SIGNATURE',
        'Longitud DER WebAuthn inválida.',
        403
      );
    }
    seqLen = der[pos++];
  }
  if (der[pos++] !== 0x02) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_P256_SIGNATURE',
      'Entero R DER inválido en firma WebAuthn.',
      403
    );
  }
  const rLen = der[pos++];
  const rRaw = der.subarray(pos, pos + rLen);
  pos += rLen;

  if (der[pos++] !== 0x02) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_P256_SIGNATURE',
      'Entero S DER inválido en firma WebAuthn.',
      403
    );
  }
  const sLen = der[pos++];
  const sRaw = der.subarray(pos, pos + sLen);

  const normalize32 = (intBytes: Uint8Array): Uint8Array => {
    let start = 0;
    while (start < intBytes.length - 1 && intBytes[start] === 0x00) {
      start++;
    }
    const trimmed = intBytes.subarray(start);
    if (trimmed.length > 32) {
      throw new DomainRuleError(
        'INVALID_WEBAUTHN_P256_SIGNATURE',
        'Componente ECDSA P-256 excede 32 bytes.',
        403
      );
    }
    const out = new Uint8Array(32);
    out.set(trimmed, 32 - trimmed.length);
    return out;
  };

  const out = new Uint8Array(64);
  out.set(normalize32(rRaw), 0);
  out.set(normalize32(sRaw), 32);
  return out;
}

/**
 * Cryptographically verifies a fresh WebAuthn P-256 assertion in the browser
 * (`UP` + `UV` flags, `rpIdHash == SHA-256(rpId)`, `clientData.challenge`,
 * `clientData.origin`, and ECDSA P-256 signature) before restoring a locally
 * stored Lazy-Deploy (`pending`) Smart Account session.
 */
async function verifyFreshWebAuthnAssertionLocal(params: {
  rawPublicKey65: Uint8Array;
  expectedChallengeBytes: Uint8Array;
  expectedRpId: string;
  expectedOrigin: string;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  signatureDer: Uint8Array;
}): Promise<void> {
  if (params.authenticatorData.length < AUTHENTICATOR_DATA_MIN_BYTES) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_AUTH_DATA',
      'Datos de autenticador WebAuthn incompletos.',
      403
    );
  }
  const flags = params.authenticatorData[32];
  if (
    (flags & WEBAUTHN_UP_FLAG) === 0 ||
    (flags & WEBAUTHN_UV_FLAG) === 0
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_USER_VERIFICATION_REQUIRED',
      'Se requiere verificación biométrica o PIN del dispositivo (UV/UP).',
      403
    );
  }

  const clientData = JSON.parse(
    new TextDecoder().decode(params.clientDataJSON)
  ) as {
    type?: string;
    challenge?: string;
    origin?: string;
    crossOrigin?: boolean;
  };

  if (
    clientData.type !== 'webauthn.get' ||
    typeof clientData.challenge !== 'string' ||
    clientData.crossOrigin === true
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_CHALLENGE_MISMATCH',
      'El desafío WebAuthn firmado no coincide.',
      403
    );
  }
  const actualChal = base64UrlToUint8Array(clientData.challenge);
  if (
    actualChal.length !== params.expectedChallengeBytes.length ||
    !actualChal.every((b, idx) => b === params.expectedChallengeBytes[idx])
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_CHALLENGE_MISMATCH',
      'El desafío WebAuthn firmado no coincide con la sesión actual.',
      403
    );
  }
  if (params.expectedOrigin && clientData.origin !== params.expectedOrigin) {
    throw new DomainRuleError(
      'WEBAUTHN_ORIGIN_MISMATCH',
      'El origen WebAuthn no coincide con el dominio de TRAMA.',
      403
    );
  }

  const expectedRpHash = new Uint8Array(
    await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(params.expectedRpId)
    )
  );
  const actualRpHash = params.authenticatorData.subarray(0, 32);
  if (!actualRpHash.every((b, idx) => b === expectedRpHash[idx])) {
    throw new DomainRuleError(
      'WEBAUTHN_RPID_MISMATCH',
      'El rpId del autenticador Passkey no coincide con el dominio de TRAMA.',
      403
    );
  }

  const clientDataHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(params.clientDataJSON))
  );
  const signedPayload = new Uint8Array(
    params.authenticatorData.length + clientDataHash.length
  );
  signedPayload.set(params.authenticatorData, 0);
  signedPayload.set(clientDataHash, params.authenticatorData.length);

  const p1363Sig = derEcdsaToP1363(params.signatureDer);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(params.rawPublicKey65),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    toArrayBuffer(p1363Sig),
    toArrayBuffer(signedPayload)
  );
  if (!valid) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_P256_SIGNATURE',
      'La firma criptográfica Passkey (P-256) no es válida.',
      403
    );
  }
}

/**
 * Extracts original `SmartAccountKit` error codes (`SmartAccountErrorCode`, e.g. `2005` /
 * `WALLET_PROVENANCE_UNVERIFIED`, `2006` / `WALLET_OWNERSHIP_UNVERIFIED`, `10000` / `CONTRACT_ERROR`)
 * without exposing any secret or PII, attaching them as structured metadata for diagnostics & i18n.
 */
export function extractSmartAccountSdkErrorInfo(err: unknown): {
  sdkCodeName: string;
  sdkNumericCode: number | null;
  reason: string | null;
  safeSummary: string;
} | null {
  if (err instanceof SmartAccountError) {
    const num = typeof err.code === 'number' ? err.code : null;
    const enumName =
      num !== null && typeof SmartAccountErrorCode[num] === 'string'
        ? SmartAccountErrorCode[num]
        : err.name || 'SMART_ACCOUNT_SDK_ERROR';
    const rawReason =
      err.context && typeof (err.context as { reason?: unknown }).reason === 'string'
        ? ((err.context as { reason: string }).reason || null)
        : null;
    const contractCode =
      typeof (err as unknown as { contractCode?: unknown }).contractCode === 'number'
        ? (err as unknown as { contractCode: number }).contractCode
        : null;
    const suffix = [
      num !== null ? `#${num}` : null,
      contractCode !== null ? `contract=${contractCode}` : null,
      rawReason ? `reason=${rawReason}` : null,
    ]
      .filter(Boolean)
      .join(' ');
    return {
      sdkCodeName: enumName,
      sdkNumericCode: num,
      reason: rawReason,
      safeSummary: `${enumName}${suffix ? ` (${suffix})` : ''}`,
    };
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/not found on-chain|not have been deployed yet/i.test(msg)) {
    return {
      sdkCodeName: 'WALLET_NOT_FOUND_ONCHAIN',
      sdkNumericCode: SmartAccountErrorCode.WALLET_NOT_FOUND,
      reason: 'undeployed_onchain',
      safeSummary: 'WALLET_NOT_FOUND_ONCHAIN (#2003 reason=undeployed_onchain)',
    };
  }
  return null;
}

function enrichPasskeyError(err: unknown): Error {
  if (err instanceof DomainRuleError || err instanceof WalletModalCancelledError) {
    return err;
  }
  const info = extractSmartAccountSdkErrorInfo(err);
  const baseErr =
    err instanceof Error
      ? err
      : new Error('No se pudo conectar la cuenta Passkey.');
  if (info) {
    return Object.assign(baseErr, {
      code: info.sdkCodeName,
      diagnosticRef: info.safeSummary,
      errorMeta: {
        code: info.sdkCodeName,
        diagnosticRef: info.safeSummary,
        technicalDetail: info.safeSummary,
      },
    });
  }
  return baseErr;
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
          verifiedBirth?: {
            birthWasmHash: string;
            creationTxHash: string;
            creationLedger: number;
            constructorArgsHash: string;
          } | null;
          signers?: Array<{ contextRuleId: number; credentialId: string }>;
        };
        if (
          checkData.isDeployedOnChain ||
          (checkData.signers && checkData.signers.length > 0)
        ) {
          if (session.credentialId && checkData.verifiedBirth) {
            await this.getStorage()
              .update(session.credentialId, {
                deploymentStatus: 'deployed',
                deploymentError: undefined,
                birthWasmHash: checkData.verifiedBirth.birthWasmHash,
                deploymentTransactionHash:
                  checkData.verifiedBirth.creationTxHash,
                creationTransactionHash: checkData.verifiedBirth.creationTxHash,
                creationLedger: checkData.verifiedBirth.creationLedger,
                birthConstructorArgsHash:
                  checkData.verifiedBirth.constructorArgsHash,
              })
              .catch(() => {});
          }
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
      const regRes = await fetch('/api/smart-accounts/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creationTxHash: txHash,
          contractId: targetAddr,
        }),
      }).catch(() => null);
      const regBody = (await regRes?.json().catch(() => null)) as {
        verifiedBirth?: {
          wasmHash?: string;
          birthWasmHash?: string;
          creationTxHash: string;
          creationLedger: number;
          constructorArgsHash?: string;
        };
      } | null;

      if (session.credentialId) {
        const vb = regBody?.verifiedBirth;
        await this.getStorage()
          .update(session.credentialId, {
            deploymentStatus: 'deployed',
            deploymentError: undefined,
            deploymentTransactionHash: vb?.creationTxHash || txHash,
            creationTransactionHash: vb?.creationTxHash || txHash,
            creationLedger:
              vb?.creationLedger || relayerBody.data?.ledger || undefined,
            ...(vb?.wasmHash || vb?.birthWasmHash
              ? { birthWasmHash: vb.wasmHash || vb.birthWasmHash }
              : {}),
            ...(vb?.constructorArgsHash
              ? { birthConstructorArgsHash: vb.constructorArgsHash }
              : {}),
          })
          .catch(() => {});
      }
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

      // Helper to rebuild & persist a Lazy-Deploy (`pending`) Smart Account session from local IndexedDB
      const recoverPendingLocalSession = async (
        credId: string,
        fallbackContractId?: string
      ): Promise<WalletSession | null> => {
        const stored = (await this.getStorage()
          .get(credId)
          .catch(() => null)) as {
          credentialId: string;
          publicKey?: Uint8Array;
          contractId?: string;
        } | null;
        if (!stored?.publicKey) return null;

        const rebuilt = (await kit.credentials.deploy(credId, {
          autoSubmit: false,
        })) as {
          contractId: string;
          relayerPayload?: { func: string; auth: string[] };
        };
        const resolvedContractId =
          rebuilt.contractId || stored.contractId || fallbackContractId || '';
        if (!resolvedContractId) return null;
        const freshPayload =
          rebuilt.relayerPayload ??
          this.loadPendingDeployArtifact(resolvedContractId) ??
          null;
        this.savePendingDeployArtifact(resolvedContractId, freshPayload);
        return this.persistSession({
          address: resolvedContractId,
          accountType: 'smart_c',
          providerKind: 'passkey_smart_c',
          walletName: 'Passkey (Smart Account)',
          credentialId: credId,
          contextRuleId: 0,
          isDeployedOnChain: false,
          pendingDeployPayload: freshPayload,
          networkPassphrase: TESTNET_PASSPHRASE,
        });
      };

      // Interactive "Sign in with existing Passkey" (no explicit IDs & no recovery bundle):
      // Supports BOTH deployed on-chain accounts AND undeployed Lazy-Deploy accounts in 1 biometric touch!
      // P0.3 Security Proof: We ONLY intercept with a pre-connectWallet WebAuthn prompt when local
      // IndexedDB actually holds an undeployed (`pending`) credential that `kit.connectWallet` would
      // not yet find on-chain. When IndexedDB is empty (new device / browser) or all stored credentials
      // are already deployed, `kit.connectWallet({ prompt: true })` runs 1 single WebAuthn prompt and
      // passes `{ response, challenge }` directly into SmartAccountKit's native provenance + live ContextRule
      // revocation + fresh assertion checks!
      if (!targetCredId && !targetContractId && !options?.recoveryBundleCode) {
        const allStored = await this.getStorage()
          .getAll()
          .catch(() => []);
        const hasPendingLocalCredential = allStored.some(
          (item) =>
            (item as { deploymentStatus?: string }).deploymentStatus ===
              'pending' || !(item as { birthConstructorArgsHash?: string }).birthConstructorArgsHash
        );

        if (
          hasPendingLocalCredential &&
          typeof window !== 'undefined' &&
          window.navigator?.credentials
        ) {
          const rpId = resolveRuntimeRpId();
          const origin = window.location.origin;
          const challengeBytes = crypto.getRandomValues(new Uint8Array(32));
          const cred = (await window.navigator.credentials.get({
            publicKey: {
              challenge: toArrayBuffer(challengeBytes),
              rpId,
              userVerification: 'required',
              timeout: 60_000,
            },
          })) as PublicKeyCredential | null;

          if (!cred) {
            throw new WalletModalCancelledError();
          }

          const authedCredId = bytesToBase64Url(cred.rawId);
          const assertion = cred.response as AuthenticatorAssertionResponse;
          const stored = (await this.getStorage()
            .get(authedCredId)
            .catch(() => null)) as {
            credentialId: string;
            publicKey?: Uint8Array;
            contractId?: string;
          } | null;

          if (stored?.publicKey) {
            await verifyFreshWebAuthnAssertionLocal({
              rawPublicKey65: new Uint8Array(stored.publicKey),
              expectedChallengeBytes: challengeBytes,
              expectedRpId: rpId,
              expectedOrigin: origin,
              authenticatorData: new Uint8Array(assertion.authenticatorData),
              clientDataJSON: new Uint8Array(assertion.clientDataJSON),
              signatureDer: new Uint8Array(assertion.signature),
            });

            if (stored.contractId) {
              const regCheck = await fetch(
                `/api/smart-accounts/register?contractId=${encodeURIComponent(
                  stored.contractId
                )}`,
                { cache: 'no-store' }
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);

              if (regCheck && !regCheck.isDeployedOnChain) {
                const recoveredLazy = await recoverPendingLocalSession(
                  authedCredId,
                  stored.contractId
                );
                if (recoveredLazy) return recoveredLazy;
              }

              if (regCheck?.isDeployedOnChain && regCheck.verifiedBirth) {
                await this.getStorage()
                  .update(authedCredId, {
                    deploymentStatus: 'deployed',
                    deploymentError: undefined,
                    birthWasmHash: regCheck.verifiedBirth.birthWasmHash,
                    deploymentTransactionHash:
                      regCheck.verifiedBirth.creationTxHash,
                    creationTransactionHash:
                      regCheck.verifiedBirth.creationTxHash,
                    creationLedger: regCheck.verifiedBirth.creationLedger,
                    birthConstructorArgsHash:
                      regCheck.verifiedBirth.constructorArgsHash,
                  })
                  .catch(() => {});
              }
            }
            targetCredId = authedCredId;
            targetContractId = stored.contractId || undefined;
          } else {
            // User selected a synced Passkey not cached in local IndexedDB while another pending
            // credential existed locally: verify the fresh assertion against the live on-chain
            // verified birth signer BEFORE hydrating storage, preserving 100% of birth + live rule checks!
            const authedCredHex = Array.from(base64UrlToUint8Array(authedCredId))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('');
            const lookupRes = await fetch(
              `/api/smart-accounts/indexer/api/lookup/${encodeURIComponent(
                authedCredHex
              )}`,
              { cache: 'no-store' }
            )
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null);
            const lookupContracts = Array.isArray(lookupRes?.contracts)
              ? (lookupRes.contracts as Array<{ contract_id?: string }>)
              : [];
            const candidateContractId =
              lookupContracts.length === 1
                ? lookupContracts[0]?.contract_id
                : undefined;

            if (candidateContractId) {
              const regCheck = await fetch(
                `/api/smart-accounts/register?contractId=${encodeURIComponent(
                  candidateContractId
                )}`,
                { cache: 'no-store' }
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);

              const matchingPrimaryLiveSigner = (
                regCheck?.signers as
                  | Array<{
                      contextRuleId: number;
                      credentialId: string;
                      publicKeyBase64Url?: string;
                    }>
                  | undefined
              )?.find(
                (s) =>
                  s.credentialId === authedCredId &&
                  s.contextRuleId === 0 &&
                  Boolean(s.publicKeyBase64Url)
              );

              if (
                matchingPrimaryLiveSigner?.publicKeyBase64Url &&
                regCheck?.isDeployedOnChain &&
                regCheck?.verifiedBirth?.constructorArgsHash
              ) {
                const livePubKey65 = base64UrlToUint8Array(
                  matchingPrimaryLiveSigner.publicKeyBase64Url
                );
                await verifyFreshWebAuthnAssertionLocal({
                  rawPublicKey65: livePubKey65,
                  expectedChallengeBytes: challengeBytes,
                  expectedRpId: rpId,
                  expectedOrigin: origin,
                  authenticatorData: new Uint8Array(assertion.authenticatorData),
                  clientDataJSON: new Uint8Array(assertion.clientDataJSON),
                  signatureDer: new Uint8Array(assertion.signature),
                });

                await this.getStorage()
                  .save({
                    credentialId: authedCredId,
                    publicKey: livePubKey65,
                    contractId: candidateContractId,
                    createdAt: Date.now(),
                    isPrimary: true,
                    deploymentStatus: 'deployed',
                    birthWasmHash: regCheck.verifiedBirth.birthWasmHash,
                    creationTransactionHash:
                      regCheck.verifiedBirth.creationTxHash,
                    creationLedger: regCheck.verifiedBirth.creationLedger,
                    birthConstructorArgsHash:
                      regCheck.verifiedBirth.constructorArgsHash,
                  } as unknown as Parameters<IndexedDBStorage['save']>[0])
                  .catch(() => {});

                targetContractId = candidateContractId;
              }
            }
            targetCredId = authedCredId;
          }
        }
      }

      // If explicit targetContractId/targetCredId is provided, pre-hydrate verifiedBirth (if deployed)
      // or recover pending local Lazy-Deploy session if still undeployed on-chain!
      if (targetContractId && !options?.recoveryBundleCode) {
        const regCheck = await fetch(
          `/api/smart-accounts/register?contractId=${encodeURIComponent(
            targetContractId
          )}`,
          { cache: 'no-store' }
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);

        if (regCheck && !regCheck.isDeployedOnChain) {
          let pendingCredId = targetCredId;
          if (!pendingCredId) {
            const byContract = await this.getStorage()
              .getByContract(targetContractId)
              .catch(() => []);
            pendingCredId = byContract[0]?.credentialId;
          }
          if (pendingCredId) {
            const recoveredLazy = await recoverPendingLocalSession(
              pendingCredId,
              targetContractId
            );
            if (recoveredLazy) return recoveredLazy;
          }
        } else if (
          regCheck?.isDeployedOnChain &&
          regCheck.verifiedBirth &&
          targetCredId
        ) {
          await this.getStorage()
            .update(targetCredId, {
              deploymentStatus: 'deployed',
              deploymentError: undefined,
              birthWasmHash: regCheck.verifiedBirth.birthWasmHash,
              deploymentTransactionHash: regCheck.verifiedBirth.creationTxHash,
              creationTransactionHash: regCheck.verifiedBirth.creationTxHash,
              creationLedger: regCheck.verifiedBirth.creationLedger,
              birthConstructorArgsHash:
                regCheck.verifiedBirth.constructorArgsHash,
            })
            .catch(() => {});
        }
      }

      const maxAttempts = targetCredId || targetContractId ? 3 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          connected = await kit.connectWallet(
            targetCredId || targetContractId
              ? {
                  credentialId: targetCredId,
                  contractId: targetContractId,
                  fresh: Boolean(options?.recoveryBundleCode),
                }
              : {
                  // Interactive "Sign in with existing Passkey" MUST always require 1 fresh
                  // biometric/PIN assertion (never 0 silent restore, never 2 double prompts).
                  fresh: true,
                }
          );
          break;
        } catch (err) {
          if (isWebAuthnCancelled(err)) {
            throw err;
          }
          // If connectWallet reported undeployed contract for a locally stored pending credential, recover it!
          const errMsg = err instanceof Error ? err.message : String(err ?? '');
          const undeployedMatch =
            /not found on-chain for credential ([A-Za-z0-9_-]+)/i.exec(errMsg);
          const candidatePendingCred = undeployedMatch?.[1] || targetCredId;
          if (
            candidatePendingCred &&
            /not found on-chain|not have been deployed yet/i.test(errMsg)
          ) {
            const recoveredLazy = await recoverPendingLocalSession(
              candidatePendingCred,
              targetContractId
            );
            if (recoveredLazy) return recoveredLazy;
          }
          lastErr = err;
          const sdkInfo = extractSmartAccountSdkErrorInfo(err);
          // Do not blindly re-prompt or retry deterministic ownership/not-found errors
          if (
            sdkInfo &&
            (sdkInfo.sdkCodeName === 'WALLET_NOT_FOUND_ONCHAIN' ||
              sdkInfo.sdkCodeName === 'WALLET_OWNERSHIP_UNVERIFIED' ||
              sdkInfo.sdkCodeName === 'CREDENTIAL_NOT_FOUND')
          ) {
            break;
          }
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      }

      if (!connected) {
        throw enrichPasskeyError(
          lastErr ?? new Error('No se pudo conectar la cuenta Passkey.')
        );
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
      throw enrichPasskeyError(err);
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
    amountUsdc: number | string
  ): Promise<string> {
    const currentSession = await this.getRestoredSession();
    if (!currentSession) {
      throw new Error('Conecta primero tu cuenta Passkey activa.');
    }
    const cleanDest = destinationAddress.trim();
    const exactStroops = parseUsdcToStroops(amountUsdc);
    const exactAmountUsdc = formatExactStroopsToUsdc(exactStroops);

    // P0.3 Defense-in-depth: pre-verify sponsorship eligibility, voucher quota, balance,
    // destination trustline, and live credential status BEFORE triggering any WebAuthn prompt!
    const preflightUrl = `/api/relayer?action=preflight_usdc_egress&contractId=${encodeURIComponent(
      currentSession.address
    )}&destination=${encodeURIComponent(cleanDest)}&amountUsdc=${encodeURIComponent(
      exactAmountUsdc
    )}${
      currentSession.credentialId
        ? `&credentialId=${encodeURIComponent(currentSession.credentialId)}`
        : ''
    }`;
    const preflightRes = await fetch(preflightUrl, { cache: 'no-store' });
    const preflightBody = (await preflightRes.json().catch(() => ({}))) as {
      eligible?: boolean;
      code?: string;
      message?: string;
      destinationAddress?: string;
      amountUsdc?: string;
    };
    if (!preflightRes.ok || !preflightBody.eligible) {
      throw new DomainRuleError(
        preflightBody.code || 'USDC_EGRESS_PREFLIGHT_REJECTED',
        preflightBody.message ||
          'Esta transferencia no cumple los requisitos de patrocinio en Stellar Testnet.',
        preflightRes.status || 403
      );
    }

    // Strict binding invariant: verified preflight recipient & exact stroops MUST match the summary authorized by user
    if (
      (preflightBody.destinationAddress &&
        preflightBody.destinationAddress !== cleanDest) ||
      (preflightBody.amountUsdc &&
        parseUsdcToStroops(preflightBody.amountUsdc) !== exactStroops)
    ) {
      throw new DomainRuleError(
        'WITHDRAWAL_SUMMARY_MISMATCH',
        'El monto o destinatario verificado no coincide exactamente con el resumen financiero mostrado.',
        409
      );
    }

    const { kit } = await this.ensureKitConnectedForAddress(
      currentSession.address
    );
    const exactTransferNumber = Number(exactAmountUsdc);
    if (
      !Number.isFinite(exactTransferNumber) ||
      parseUsdcToStroops(String(exactTransferNumber)) !== exactStroops
    ) {
      throw new DomainRuleError(
        'WITHDRAWAL_SUMMARY_MISMATCH',
        'No se pudo representar con precisión exacta de stroops el monto autorizado.',
        400
      );
    }
    const res = await kit.transfer(USDC_SAC, cleanDest, exactTransferNumber);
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
