import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { MemoryStorage, SmartAccountKit } from 'smart-account-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OZ_SMART_ACCOUNT_WASM_V080,
  OZ_WEBAUTHN_VERIFIER_TESTNET,
  fromBase64Url,
  toBase64Url,
  verifySmartAccountWebAuthnOffChainProof,
} from '@/adapters/stellar/smart-account-registry';
import { ozRelayerService } from '@/adapters/stellar/oz-relayer-service';
import {
  PasskeySmartAccountAdapter,
  base64UrlToUint8Array,
  bytesToBase64Url,
} from '@/adapters/wallet/passkey-smart-account-adapter';
import {
  decodeBase64UrlToUint8Array,
  encodeBase64Url,
} from '@/core/domain/base64url';
import { getTrustlessWorkViewerUrl } from '@/core/domain/fees';
import { DomainRuleError } from '@/core/domain/state-machine';
import type { EscrowPort } from '@/core/ports/escrow-port';
import type {
  PortableSecondaryAssociationBundle,
  WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { agreements } from '@/db/schema';
import { translateRecoverableError } from '@/lib/i18n';

const TEST_ORIGIN = 'https://trama-full-orbit.vercel.app';
const TEST_RP_ID = 'trama-full-orbit.vercel.app';

interface VirtualPasskeyIdentity {
  contractId: string;
  credentialId: string;
  credentialIdBytes: Buffer;
  rawPublicKey65: Buffer;
  privateKey: crypto.KeyObject;
  pendingDeployPayload: {
    func: string;
    auth: string[];
  };
}

/**
 * Creates a real OpenZeppelin v0.8.0 Lazy-Deploy Smart Account (`autoSubmit: false`)
 * whose WebAuthn `credentialId` is deterministically crafted to contain BOTH `-` (62)
 * and `_` (63) in Base64URL (`0xfb, 0xff, 0xbf, ...`), reproducing BUG-FO-004.
 */
async function createLazyPasskeyIdentityWithUrlChars(
  seedByte: number
): Promise<VirtualPasskeyIdentity> {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const rawPublicKey65 = Buffer.concat([
    Buffer.from([0x04]),
    fromBase64Url(jwk.x),
    fromBase64Url(jwk.y),
  ]);

  // Bytes [0xfb, 0xff, 0xbf, ...] guarantee '-' (index 62) and '_' (index 63) in Base64URL
  const credBytes = Buffer.alloc(32);
  credBytes[0] = 0xfb;
  credBytes[1] = 0xff;
  credBytes[2] = 0xbf;
  credBytes[3] = seedByte & 0xff;
  crypto.randomFillSync(credBytes, 4, 28);

  const credentialId = encodeBase64Url(credBytes);
  expect(credentialId).toContain('-');
  expect(credentialId).toContain('_');

  const webAuthn = {
    async startRegistration({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string };
    }) {
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: optionsJSON.challenge,
          origin: TEST_ORIGIN,
          crossOrigin: false,
        }),
        'utf8'
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: encodeBase64Url(clientDataJSON),
          attestationObject: encodeBase64Url(Buffer.alloc(32)),
          publicKey: encodeBase64Url(rawPublicKey65),
          publicKeyAlgorithm: -7,
          transports: ['internal' as const, 'hybrid' as const],
        },
      };
    },
    async startAuthentication() {
      throw new Error('Unused in createWallet({ autoSubmit: false })');
    },
  };

  const kit = new SmartAccountKit({
    rpcUrl: 'https://soroban-testnet.stellar.org',
    horizonUrl: 'https://horizon-testnet.stellar.org',
    networkPassphrase: StellarSdk.Networks.TESTNET,
    accountWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
    acceptedWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    acceptedBirthWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    webauthnVerifierAddress: OZ_WEBAUTHN_VERIFIER_TESTNET,
    rpId: TEST_RP_ID,
    rpName: 'TRAMA',
    allowedOrigins: [TEST_ORIGIN],
    storage: new MemoryStorage(),
    webAuthn: webAuthn as unknown as ConstructorParameters<
      typeof SmartAccountKit
    >[0]['webAuthn'],
  });

  const created = (await kit.createWallet('TRAMA', 'Passkey BUG-FO-004', {
    autoSubmit: false,
  })) as unknown as {
    contractId: string;
    credentialId: string;
    relayerPayload?: { func: string; auth: string[] };
  };

  expect(created.relayerPayload?.func).toBeTruthy();
  expect(Array.isArray(created.relayerPayload?.auth)).toBe(true);

  return {
    contractId: created.contractId,
    credentialId,
    credentialIdBytes: credBytes,
    rawPublicKey65,
    privateKey,
    pendingDeployPayload: {
      func: created.relayerPayload!.func,
      auth: created.relayerPayload!.auth,
    },
  };
}

function signRealWebAuthnProof(params: {
  identity: VirtualPasskeyIdentity;
  challengeInClientData: string;
  rpId?: string;
  origin?: string;
  flags?: number;
  tamperSignature?: boolean;
}): WebAuthnOffChainProof {
  const rpIdHash = crypto
    .createHash('sha256')
    .update(params.rpId ?? TEST_RP_ID, 'utf8')
    .digest();
  // Default flags: UP (0x01) | UV (0x04) = 0x05
  const flagsByte = Buffer.from([params.flags ?? 0x05]);
  const signCount = Buffer.alloc(4, 0);
  const authData = Buffer.concat([rpIdHash, flagsByte, signCount]);

  const clientDataBytes = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: params.challengeInClientData,
      origin: params.origin ?? TEST_ORIGIN,
      crossOrigin: false,
    }),
    'utf8'
  );
  const clientDataHash = crypto
    .createHash('sha256')
    .update(clientDataBytes)
    .digest();

  const derSig = Buffer.from(
    crypto.sign(
      'sha256',
      Buffer.concat([authData, clientDataHash]),
      params.identity.privateKey
    )
  );
  if (params.tamperSignature) {
    derSig[derSig.length - 1] ^= 0x01;
  }

  return {
    kind: 'webauthn_p256',
    credentialId: params.identity.credentialId,
    authenticatorData: encodeBase64Url(authData),
    clientDataJSON: encodeBase64Url(clientDataBytes),
    signature: encodeBase64Url(derSig),
  };
}

function buildMockEscrowPort(): EscrowPort {
  const fakeContractId =
    'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY';
  const officialFeeWallet = StellarSdk.Keypair.random().publicKey();
  let counter = 1;

  return {
    isOfficialSdkConfigured: () => true,
    async prepareDeployEscrow(input) {
      return {
        contractId: fakeContractId,
        invocationTargetContractId:
          'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W',
        unsignedXdr: `UNSIGNED_DEPLOY_${input.engagementId}`,
        operationType: 'deploy_escrow',
        expectedSigner: input.clientAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: StellarSdk.Keypair.random().publicKey(),
        resolverAddress: StellarSdk.Keypair.random().publicKey(),
        protocolFeeAddress: officialFeeWallet,
        deployTxHash: `deploy_${Date.now()}_${counter++}`,
        deployLedger: 6600100 + counter,
        initTxHash: `init_${Date.now()}_${counter++}`,
        initLedger: 6600100 + counter,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareFundEscrow(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_FUND_${params.contractId}`,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_STATUS_${params.milestoneIndex}`,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveAndReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APP_REL_${params.milestoneIndex}`,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async submitSignedTransaction(params) {
      const seed = `${params.signedXdr || 'tx'}_${counter++}`;
      return {
        txHash: Buffer.from(seed, 'utf8')
          .toString('hex')
          .padEnd(64, 'b')
          .slice(0, 64),
        ledger: 6600100 + counter,
        contractId: params.contractId || fakeContractId,
        feeSponsored: true,
        onChainBalanceUsdc: '1.00',
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-BUG-FO-004',
        balanceUsdc: '1.00',
        viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
        milestones: [],
      };
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('BUG-FO-004 — Strict RFC 4648 Base64URL Codec & WebAuthn Passkey Flows', () => {
  it('decodes and round-trips Base64URL strings containing `-`, `_`, padding (`=`, `==`), and whitespace without window.atob', () => {
    for (const byteLen of [1, 2, 3, 15, 16, 17, 31, 32, 33, 64, 65]) {
      const buf = Buffer.alloc(byteLen);
      for (let i = 0; i < byteLen; i++) {
        buf[i] = [0xfb, 0xff, 0xef, 0xbf, i & 0xff][i % 5];
      }

      const encodedClient = bytesToBase64Url(buf);
      const encodedServer = toBase64Url(buf);
      const encodedCore = encodeBase64Url(buf);
      expect(encodedClient).toBe(encodedCore);
      expect(encodedServer).toBe(encodedCore);
      expect(encodedCore).not.toContain('+');
      expect(encodedCore).not.toContain('/');
      expect(encodedCore).not.toContain('=');

      if (byteLen >= 3) {
        expect(encodedCore).toContain('-');
        expect(encodedCore).toContain('_');
      }

      // Unpadded round-trip
      expect(Buffer.from(base64UrlToUint8Array(encodedCore)).equals(buf)).toBe(
        true
      );
      expect(fromBase64Url(encodedCore).equals(buf)).toBe(true);

      // Padded ('=' or '==') + standard Base64 ('+' and '/') + multiline whitespace round-trip
      const stdBase64Padded = buf.toString('base64');
      const urlBase64Padded = stdBase64Padded
        .replace(/\+/g, '-')
        .replace(/\//g, '_');
      const wrappedWithWhitespace = `  \n\t${urlBase64Padded.slice(0, 4)}\r\n${urlBase64Padded.slice(4)} \t `;

      expect(
        Buffer.from(decodeBase64UrlToUint8Array(stdBase64Padded)).equals(buf)
      ).toBe(true);
      expect(
        Buffer.from(decodeBase64UrlToUint8Array(urlBase64Padded)).equals(buf)
      ).toBe(true);
      expect(
        Buffer.from(decodeBase64UrlToUint8Array(wrappedWithWhitespace)).equals(
          buf
        )
      ).toBe(true);
      expect(fromBase64Url(wrappedWithWhitespace).equals(buf)).toBe(true);
    }
  });

  it('strictly rejects malformed Base64URL inputs (`% 4 === 1`, invalid characters, bad padding, empty strings)', () => {
    const invalidInputs = [
      '',
      '   \n\t  ',
      'a',
      'abcde',
      '=',
      '==',
      '===',
      'ab===',
      'abc==',
      'ab=cd',
      'ab$c',
      'ab@c',
      'ab.c',
      'abñc',
    ];

    for (const bad of invalidInputs) {
      expect(() => decodeBase64UrlToUint8Array(bad)).toThrowError(
        DomainRuleError
      );
      expect(() => base64UrlToUint8Array(bad)).toThrowError(DomainRuleError);
      expect(() => fromBase64Url(bad)).toThrowError(DomainRuleError);
      try {
        decodeBase64UrlToUint8Array(bad);
      } catch (err) {
        expect((err as DomainRuleError).code).toBe('INVALID_BASE64URL_ENCODING');
      }
    }
  });

  it('reproduces and verifies PasskeySmartAccountAdapter.signWebAuthnChallenge when both challenge and credentialId contain `-` and `_`', async () => {
    const identity = await createLazyPasskeyIdentityWithUrlChars(0x41);
    const challengeRaw = Buffer.alloc(32, 0xaa);
    challengeRaw[0] = 0xfb;
    challengeRaw[1] = 0xff;
    challengeRaw[2] = 0xbf;
    const challengeBase64Url = encodeBase64Url(challengeRaw);
    expect(challengeBase64Url).toContain('-');
    expect(challengeBase64Url).toContain('_');

    const localStore = new Map<string, string>();
    // Store session WITHOUT inline pendingDeployPayload to also verify getRestoredSession() re-hydration!
    localStore.set(
      'trama_passkey_session_v1',
      JSON.stringify({
        address: identity.contractId,
        accountType: 'smart_c',
        providerKind: 'passkey_smart_c',
        walletName: 'Passkey (Smart Account)',
        credentialId: identity.credentialId,
        contextRuleId: 0,
        isDeployedOnChain: false,
        pendingDeployPayload: null,
        networkPassphrase: StellarSdk.Networks.TESTNET,
      })
    );
    localStore.set(
      `trama_passkey_pending_deploy_v1:${identity.contractId}`,
      JSON.stringify(identity.pendingDeployPayload)
    );

    let capturedChallengeBytes: Uint8Array | null = null;
    let capturedAllowCredBytes: Uint8Array | null = null;

    const fakeWindow = {
      location: {
        origin: TEST_ORIGIN,
        hostname: TEST_RP_ID,
      },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => {
          localStore.set(k, v);
        },
        removeItem: (k: string) => {
          localStore.delete(k);
        },
      },
      navigator: {
        credentials: {
          get: async (opts: CredentialRequestOptions) => {
            const pk = opts.publicKey!;
            capturedChallengeBytes = new Uint8Array(
              pk.challenge as ArrayBuffer
            );
            capturedAllowCredBytes = new Uint8Array(
              pk.allowCredentials![0].id as ArrayBuffer
            );
            const signed = signRealWebAuthnProof({
              identity,
              challengeInClientData: challengeBase64Url,
            });
            return {
              id: identity.credentialId,
              rawId: base64UrlToUint8Array(identity.credentialId).buffer,
              type: 'public-key',
              response: {
                authenticatorData: base64UrlToUint8Array(
                  signed.authenticatorData
                ).buffer,
                clientDataJSON: base64UrlToUint8Array(signed.clientDataJSON)
                  .buffer,
                signature: base64UrlToUint8Array(signed.signature).buffer,
              },
            };
          },
        },
      },
    };
    vi.stubGlobal('window', fakeWindow);

    const adapter = new PasskeySmartAccountAdapter();
    const restored = await adapter.getRestoredSession();
    expect(restored?.pendingDeployPayload).toEqual(
      identity.pendingDeployPayload
    );

    const proof = await adapter.signWebAuthnChallenge({
      challengeBase64Url,
      expectedAddress: identity.contractId,
      rpId: TEST_RP_ID,
    });

    expect(Buffer.from(capturedChallengeBytes!).equals(challengeRaw)).toBe(
      true
    );
    expect(
      Buffer.from(capturedAllowCredBytes!).equals(identity.credentialIdBytes)
    ).toBe(true);
    expect(proof.kind).toBe('webauthn_p256');
    expect(proof.credentialId).toBe(identity.credentialId);
  });

  it('decodes backup Passkey recoveryBundleCode with `-` and `_` and surfaces clean INVALID_RECOVERY_BUNDLE_CODE on corruption', async () => {
    const identity = await createLazyPasskeyIdentityWithUrlChars(0x77);
    const bundle: PortableSecondaryAssociationBundle = {
      version: 1,
      contractId: identity.contractId,
      credentialId: identity.credentialId,
      publicKeyBase64Url: bytesToBase64Url(identity.rawPublicKey65),
      contextRuleId: 1,
      nickname: 'Android Backup',
      birthWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
      creationTxHash: 'a'.repeat(64),
      creationLedger: 654321,
      birthConstructorArgsHash: 'b'.repeat(64),
    };
    expect(bundle.publicKeyBase64Url.length).toBeGreaterThan(80);

    const recoveryBundleCode = bytesToBase64Url(
      new TextEncoder().encode(JSON.stringify(bundle))
    );
    const decodedBundle = JSON.parse(
      new TextDecoder().decode(base64UrlToUint8Array(recoveryBundleCode))
    ) as PortableSecondaryAssociationBundle;
    expect(decodedBundle).toEqual(bundle);

    const localStore = new Map<string, string>();
    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
    });

    const adapter = new PasskeySmartAccountAdapter();
    const savedRecords: Array<Record<string, unknown>> = [];
    vi.spyOn(
      adapter as unknown as {
        getStorage: () => {
          save: (rec: Record<string, unknown>) => Promise<void>;
        };
      },
      'getStorage'
    ).mockReturnValue({
      save: async (rec) => {
        savedRecords.push(rec);
      },
    });
    vi.spyOn(
      adapter as unknown as {
        getKit: () => {
          connectWallet: (opts?: Record<string, unknown>) => Promise<{
            contractId: string;
            credentialId: string;
          }>;
        };
      },
      'getKit'
    ).mockReturnValue({
      connectWallet: async (opts) => ({
        contractId: String(opts?.contractId),
        credentialId: String(opts?.credentialId),
      }),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          signers: [{ contextRuleId: 1, credentialId: identity.credentialId }],
        }),
      })
    );

    const connected = await adapter.connectExistingPasskey({
      recoveryBundleCode: ` \n ${recoveryBundleCode} \n `,
    });
    expect(connected.address).toBe(identity.contractId);
    expect(connected.credentialId).toBe(identity.credentialId);
    expect(connected.contextRuleId).toBe(1);
    expect(savedRecords).toHaveLength(1);
    expect(
      Buffer.from(savedRecords[0].publicKey as Uint8Array).equals(
        identity.rawPublicKey65
      )
    ).toBe(true);

    // Corrupted recovery code throws typed INVALID_RECOVERY_BUNDLE_CODE
    await expect(
      adapter.connectExistingPasskey({ recoveryBundleCode: 'bad$bundle===' })
    ).rejects.toMatchObject({
      code: 'INVALID_RECOVERY_BUNDLE_CODE',
    });
  });

  it('verifies bidirectional Passkey acceptance, padded/unpadded challenges, organizer PIN reveal, private deliverable reveal, and strict cryptographic rejections', async () => {
    const clientPasskey = await createLazyPasskeyIdentityWithUrlChars(0x11);
    const providerPasskey = await createLazyPasskeyIdentityWithUrlChars(0x22);
    const attackerPasskey = await createLazyPasskeyIdentityWithUrlChars(0x33);

    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('soroban-testnet.stellar.org')) {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              result: { latestLedger: 1500123, entries: [] },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return origFetch(input, init);
      })
    );
    vi.spyOn(ozRelayerService, 'sponsorAndSubmitFuncAuth').mockResolvedValue({
      txHash: 'ALREADY_DEPLOYED_ONCHAIN',
      ledger: 6600100,
      routeUsed: 'local_feebump_fallback',
      feeChargedStroops: '0',
      poolUsed: 'pool_a_onboarding',
    } as unknown as Awaited<
      ReturnType<typeof ozRelayerService.sponsorAndSubmitFuncAuth>
    >);

    const service = new AgreementService(buildMockEscrowPort(), {
      enforceLiveNetworkPrechecks: false,
    });

    // 1. Flow A: Client-originated agreement accepted by Provider Passkey (with '=' padded clientData.challenge!)
    const clientOrig = await service.createAgreement({
      category: 'event_photography',
      title: 'Cobertura Fotográfica BUG-FO-004 Dir A',
      eventName: 'Encuentro Cultural Santiago',
      eventDate: '2027-02-10',
      eventLocation: 'Centro Cultural Santiago',
      serviceScope:
        'Cobertura fotográfica completa con check-in presencial y entrega digital en alta resolución.',
      clientLabel: 'Contratante Passkey',
      providerLabel: 'Fotógrafa Passkey',
      initiatorRole: 'client',
      initiatorAddress: clientPasskey.contractId,
      milestones: [
        {
          title: 'Llegada y check-in en recinto',
          description: 'Verificación presencial PIN/QR',
          amountUsdc: '1.00',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Entrega de galería editada',
          description: 'Enlace HTTPS privado con hash SHA-256',
          amountUsdc: '1.00',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const provChal = await service.buildAcceptanceChallenge({
      slug: clientOrig.agreement.slug,
      actorAddress: providerPasskey.contractId,
    });
    expect(provChal.challengeType).toBe('webauthn_p256');
    const rawChalStr = provChal.challengeBase64Url!;
    expect(rawChalStr).toBeTruthy();

    // Add trailing '=' padding to clientData.challenge (simulating Android WebView padding behavior)
    const paddedChalStr =
      rawChalStr + '='.repeat((4 - (rawChalStr.length % 4)) % 4);
    expect(paddedChalStr.endsWith('=')).toBe(true);

    // Negative Security Checks BEFORE accepting: confirm zero weakening of cryptographic checks!
    const tamperedProof = signRealWebAuthnProof({
      identity: providerPasskey,
      challengeInClientData: rawChalStr,
      tamperSignature: true,
    });
    await expect(
      verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: providerPasskey.contractId,
        expectedChallengeBase64Url: rawChalStr,
        proof: tamperedProof,
        pendingDeployPayload: providerPasskey.pendingDeployPayload,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
      })
    ).rejects.toMatchObject({
      code: 'INVALID_WEBAUTHN_P256_SIGNATURE',
      httpStatus: 403,
    });

    const noUvProof = signRealWebAuthnProof({
      identity: providerPasskey,
      challengeInClientData: rawChalStr,
      flags: 0x01, // UP only, missing UV (0x04)
    });
    await expect(
      verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: providerPasskey.contractId,
        expectedChallengeBase64Url: rawChalStr,
        proof: noUvProof,
        pendingDeployPayload: providerPasskey.pendingDeployPayload,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
      })
    ).rejects.toMatchObject({ code: 'WEBAUTHN_USER_VERIFICATION_REQUIRED' });

    const wrongRpProof = signRealWebAuthnProof({
      identity: providerPasskey,
      challengeInClientData: rawChalStr,
      rpId: 'phishing-domain.example',
    });
    await expect(
      verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: providerPasskey.contractId,
        expectedChallengeBase64Url: rawChalStr,
        proof: wrongRpProof,
        pendingDeployPayload: providerPasskey.pendingDeployPayload,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
      })
    ).rejects.toMatchObject({ code: 'WEBAUTHN_RPID_MISMATCH' });

    const wrongSignerProof = signRealWebAuthnProof({
      identity: attackerPasskey,
      challengeInClientData: rawChalStr,
    });
    await expect(
      verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: providerPasskey.contractId,
        expectedChallengeBase64Url: rawChalStr,
        proof: wrongSignerProof,
        pendingDeployPayload: providerPasskey.pendingDeployPayload,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
      })
    ).rejects.toMatchObject({ code: 'WEBAUTHN_LAZY_CREDENTIAL_MISMATCH' });

    // Valid Provider Passkey signature (with '=' padded challenge) succeeds!
    const validProviderProof = signRealWebAuthnProof({
      identity: providerPasskey,
      challengeInClientData: paddedChalStr,
    });
    const acceptedA = await service.acceptAgreement(
      clientOrig.agreement.slug,
      providerPasskey.contractId,
      {
        webAuthnProof: validProviderProof,
        pendingDeployPayload: providerPasskey.pendingDeployPayload,
        challengeIssuedAt: provChal.challengeIssuedAt,
        challengeMac: provChal.challengeMac,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
        requireCryptographicProof: true,
      }
    );
    expect(acceptedA.agreement.status).toBe('accepted_awaiting_funding');
    expect(acceptedA.agreement.providerAddress).toBe(
      providerPasskey.contractId
    );

    // 2. Flow B: Provider-originated proposal accepted by Client Passkey + PIN reveal + Private Deliverable reveal!
    const providerOrig = await service.createAgreement({
      category: 'event_photography',
      title: 'Propuesta Fotógrafo BUG-FO-004 Dir B',
      eventName: 'Gala Teatro Municipal',
      eventDate: '2027-02-15',
      eventLocation: 'Teatro Municipal',
      serviceScope:
        'Propuesta iniciada por fotógrafo con galería privada HTTPS protegida criptográficamente.',
      clientLabel: 'Contratante Passkey',
      providerLabel: 'Fotógrafo Passkey',
      initiatorRole: 'provider',
      initiatorAddress: providerPasskey.contractId,
      pendingDeployPayload: providerPasskey.pendingDeployPayload,
      milestones: [
        {
          title: 'Llegada y check-in presencial',
          description: 'PIN de recinto',
          amountUsdc: '1.00',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Galería privada en alta resolución',
          description: 'Entrega final HTTPS',
          amountUsdc: '1.00',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const clientAcceptChal = await service.buildAcceptanceChallenge({
      slug: providerOrig.agreement.slug,
      actorAddress: clientPasskey.contractId,
    });
    expect(clientAcceptChal.challengeType).toBe('webauthn_p256');

    const validClientAcceptProof = signRealWebAuthnProof({
      identity: clientPasskey,
      challengeInClientData: clientAcceptChal.challengeBase64Url!,
    });
    const acceptedB = await service.acceptAgreement(
      providerOrig.agreement.slug,
      clientPasskey.contractId,
      {
        webAuthnProof: validClientAcceptProof,
        pendingDeployPayload: clientPasskey.pendingDeployPayload,
        challengeIssuedAt: clientAcceptChal.challengeIssuedAt,
        challengeMac: clientAcceptChal.challengeMac,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
        requireCryptographicProof: true,
      }
    );
    expect(acceptedB.agreement.status).toBe('accepted_awaiting_funding');
    expect(acceptedB.agreement.clientAddress).toBe(clientPasskey.contractId);

    // Mark funded so organizer PIN/QR reveal, check-in, and milestone 2 private deliverable reveal run end-to-end
    await db
      .update(agreements)
      .set({
        status: 'funded_active',
        escrowContractId:
          'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY',
      })
      .where(eq(agreements.slug, providerOrig.agreement.slug));

    // Organizer PIN/QR reveal via Client Passkey (with pendingDeployPayload!)
    const pinChal = service.buildOrganizerRevealChallenge({
      slug: providerOrig.agreement.slug,
      actorAddress: clientPasskey.contractId,
    });
    expect(pinChal.challengeType).toBe('webauthn_p256');
    const revealedPin =
      await service.revealOrganizerCheckinCredentialsWithChallenge({
        slug: providerOrig.agreement.slug,
        actorAddress: clientPasskey.contractId,
        webAuthnProof: signRealWebAuthnProof({
          identity: clientPasskey,
          challengeInClientData: pinChal.challengeBase64Url!,
        }),
        pendingDeployPayload: clientPasskey.pendingDeployPayload,
        challengeIssuedAt: pinChal.challengeIssuedAt,
        challengeMac: pinChal.challengeMac,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
      });
    expect(revealedPin.organizerCheckinCredentials.pin).toMatch(/^\d{6}$/);

    const prepCheckin = await service.prepareCheckinTransaction({
      slug: providerOrig.agreement.slug,
      actorAddress: providerPasskey.contractId,
      milestoneIndex: 0,
      mode: 'pin',
      codeValue: revealedPin.organizerCheckinCredentials.pin,
    });
    await service.confirmAndPersistSignedOperation({
      slug: providerOrig.agreement.slug,
      actorAddress: providerPasskey.contractId,
      signedXdr: `SIG:${prepCheckin.unsignedXdr}`,
      operationType: 'milestone_checkin',
      milestoneIndex: 0,
      pendingEvidence: prepCheckin.pendingEvidence,
    });

    await db
      .update(agreements)
      .set({
        status: 'milestone_1_released',
      })
      .where(eq(agreements.slug, providerOrig.agreement.slug));

    const privateDeliverableUrl =
      'https://drive.proton.me/urls/TRAMA-PRIVATE-GALLERY-FO004#tokenSecret';
    const prepEv = await service.prepareDeliverableEvidenceTransaction({
      slug: providerOrig.agreement.slug,
      actorAddress: providerPasskey.contractId,
      milestoneIndex: 1,
      summary: '180 fotografías RAW y JPG finales del evento',
      deliveryUrl: privateDeliverableUrl,
      deliverableCount: 180,
    });
    await service.confirmAndPersistSignedOperation({
      slug: providerOrig.agreement.slug,
      actorAddress: providerPasskey.contractId,
      signedXdr: `SIG:${prepEv.unsignedXdr}`,
      operationType: 'milestone_evidence',
      milestoneIndex: 1,
      pendingEvidence: prepEv.pendingEvidence,
    });

    // Public anonymous / unverified viewer sees redacted URL
    const publicView = await service.getAgreementPublicView(
      providerOrig.agreement.slug,
      { viewerAddress: clientPasskey.contractId }
    );
    const pubEv = publicView.evidences.find((e) => e.milestoneIndex === 1)!;
    expect(pubEv.deliveryUrl).toBeNull();
    expect(pubEv.deliveryUrlProtected).toBe(true);

    // Client Passkey reveals private deliverable via WebAuthn challenge + pendingDeployPayload!
    const delivChal = service.buildDeliverableAccessChallenge({
      slug: providerOrig.agreement.slug,
      actorAddress: clientPasskey.contractId,
    });
    expect(delivChal.challengeType).toBe('webauthn_p256');
    const revealedDeliv = await service.revealPrivateDeliverableWithChallenge({
      slug: providerOrig.agreement.slug,
      actorAddress: clientPasskey.contractId,
      webAuthnProof: signRealWebAuthnProof({
        identity: clientPasskey,
        challengeInClientData: delivChal.challengeBase64Url!,
      }),
      pendingDeployPayload: clientPasskey.pendingDeployPayload,
      challengeIssuedAt: delivChal.challengeIssuedAt,
      challengeMac: delivChal.challengeMac,
      expectedOrigin: TEST_ORIGIN,
      expectedRpId: TEST_RP_ID,
    });
    expect(revealedDeliv.participantViewToken).toBeTruthy();

    const unlockedEv = revealedDeliv.evidences.find(
      (e) => e.milestoneIndex === 1
    )!;
    expect(unlockedEv.deliveryUrl).toBe(privateDeliverableUrl);
    expect(unlockedEv.deliveryUrlProtected).toBe(false);
  });

  it('translates Passkey / Base64URL / recovery errors clearly into Spanish and English without technical jargon', () => {
    const legacyAtobError = new Error(
      "Failed to execute 'atob' on 'Window': The string to be decoded is not correctly encoded."
    );
    const esAtob = translateRecoverableError(legacyAtobError, 'es');
    const enAtob = translateRecoverableError(legacyAtobError, 'en');
    expect(esAtob.title).toContain('Passkey');
    expect(esAtob.detail).not.toContain('atob');
    expect(enAtob.title).toContain('Passkey');
    expect(enAtob.detail).not.toContain('atob');

    const recoveryErr = new DomainRuleError(
      'INVALID_RECOVERY_BUNDLE_CODE',
      'Bad bundle',
      400
    );
    expect(translateRecoverableError(recoveryErr, 'es').title).toContain(
      'Código de respaldo'
    );
    expect(translateRecoverableError(recoveryErr, 'en').title).toContain(
      'Invalid backup Passkey'
    );

    const rpErr = new DomainRuleError('WEBAUTHN_RPID_MISMATCH', 'rpId', 403);
    expect(translateRecoverableError(rpErr, 'es').detail).toContain(
      'trama-full-orbit.vercel.app'
    );
    expect(translateRecoverableError(rpErr, 'en').detail).toContain(
      'trama-full-orbit.vercel.app'
    );
  });
});
