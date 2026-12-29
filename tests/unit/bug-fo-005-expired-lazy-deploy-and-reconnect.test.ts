import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  MemoryStorage,
  SmartAccountKit,
  WalletProvenanceError,
} from 'smart-account-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OZ_SMART_ACCOUNT_WASM_V080,
  OZ_WEBAUTHN_VERIFIER_TESTNET,
  fromBase64Url,
  getSharedOzKitDeployerKeypair,
  refreshSharedDeployerPendingDeployPayload,
} from '@/adapters/stellar/smart-account-registry';
import {
  PasskeySmartAccountAdapter,
  base64UrlToUint8Array,
  bytesToBase64Url,
  derEcdsaToP1363,
  extractSmartAccountSdkErrorInfo,
} from '@/adapters/wallet/passkey-smart-account-adapter';
import { encodeBase64Url } from '@/core/domain/base64url';
import { translateRecoverableError } from '@/lib/i18n';

const TEST_ORIGIN = 'https://trama-full-orbit.vercel.app';
const TEST_RP_ID = 'trama-full-orbit.vercel.app';
const RPC_URL = 'https://soroban-testnet.stellar.org';

async function createLazyPasskeyFixture(seedByte: number) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const rawPublicKey65 = Buffer.concat([
    Buffer.from([0x04]),
    fromBase64Url(jwk.x),
    fromBase64Url(jwk.y),
  ]);

  const credBytes = Buffer.alloc(32);
  credBytes[0] = 0xfb;
  credBytes[1] = 0xff;
  credBytes[2] = 0xbf;
  credBytes[3] = seedByte & 0xff;
  crypto.randomFillSync(credBytes, 4, 28);
  const credentialId = encodeBase64Url(credBytes);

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

  const storage = new MemoryStorage();
  const kit = new SmartAccountKit({
    rpcUrl: RPC_URL,
    horizonUrl: 'https://horizon-testnet.stellar.org',
    networkPassphrase: StellarSdk.Networks.TESTNET,
    accountWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
    acceptedWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    acceptedBirthWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    webauthnVerifierAddress: OZ_WEBAUTHN_VERIFIER_TESTNET,
    rpId: TEST_RP_ID,
    rpName: 'TRAMA',
    allowedOrigins: [TEST_ORIGIN],
    storage,
    webAuthn: webAuthn as unknown as ConstructorParameters<
      typeof SmartAccountKit
    >[0]['webAuthn'],
  });

  const created = (await kit.createWallet('TRAMA', 'Passkey BUG-FO-005', {
    autoSubmit: false,
  })) as unknown as {
    contractId: string;
    credentialId: string;
    relayerPayload?: { func: string; auth: string[] };
  };

  return {
    kit,
    storage,
    contractId: created.contractId,
    credentialId,
    rawPublicKey65,
    privateKey,
    pendingDeployPayload: created.relayerPayload!,
  };
}

function buildDerSignedAssertion(params: {
  privateKey: crypto.KeyObject;
  challengeBytes: Uint8Array;
  rpId?: string;
  origin?: string;
  tamper?: boolean;
}) {
  const rpHash = crypto
    .createHash('sha256')
    .update(params.rpId ?? TEST_RP_ID, 'utf8')
    .digest();
  const authData = Buffer.concat([
    rpHash,
    Buffer.from([0x05]), // UP (0x01) | UV (0x04)
    Buffer.from([0, 0, 0, 1]),
  ]);
  const clientDataBytes = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge: bytesToBase64Url(params.challengeBytes),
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
      params.privateKey
    )
  );
  if (params.tamper) {
    derSig[derSig.length - 1] ^= 0x01;
  }
  return {
    authenticatorData: new Uint8Array(authData),
    clientDataJSON: new Uint8Array(clientDataBytes),
    signatureDer: new Uint8Array(derSig),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('BUG-FO-005 — Expired Lazy-Deploy CreateContractV2 Refresh & Existing Passkey Reconnection', () => {
  it('reproduces HostError: Error(Auth, InvalidInput) on expired CreateContractV2 auth and verifies refreshed payload passes Soroban enforce validation (100% offline-safe)', async () => {
    const fixture = await createLazyPasskeyFixture(0x51);
    const useLiveRpc = process.env.TRAMA_LIVE_RPC_UNIT_TEST === '1';
    const currentLedger = useLiveRpc
      ? (await new StellarSdk.rpc.Server(RPC_URL).getLatestLedger()).sequence
      : 6_512_000;

    if (!useLiveRpc) {
      // Deterministic offline Soroban host `enforce` simulator validating exact Soroban
      // `signatureExpirationLedger >= currentLedger` + Ed25519 signature over `buildAuthorizationEntryPreimage`!
      const deployerPub = getSharedOzKitDeployerKeypair();
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
          const parsedBody = JSON.parse(String(init?.body || '{}')) as {
            id?: number;
            method?: string;
            params?: { transaction?: string; authMode?: string };
          };
          if (parsedBody.method === 'simulateTransaction') {
            const tx = StellarSdk.TransactionBuilder.fromXDR(
              parsedBody.params!.transaction!,
              StellarSdk.Networks.TESTNET
            ) as StellarSdk.Transaction;
            const op = tx.operations[0] as StellarSdk.Operation.InvokeHostFunction;
            for (const entry of op.auth || []) {
              if (entry.credentials.type !== 'sorobanCredentialsAddress') {
                throw new Error('Expected sorobanCredentialsAddress');
              }
              const cred = entry.credentials.address;
              if (cred.signatureExpirationLedger < currentLedger) {
                return new Response(
                  JSON.stringify({
                    jsonrpc: '2.0',
                    id: parsedBody.id ?? 1,
                    result: {
                      error:
                        'HostError: Error(Auth, InvalidInput) — signature has expired',
                    },
                  }),
                  { status: 200 }
                );
              }
              const unsigned = new StellarSdk.xdr.SorobanAuthorizationEntry({
                credentials:
                  StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
                    new StellarSdk.xdr.SorobanAddressCredentials({
                      address: cred.address,
                      nonce: cred.nonce,
                      signatureExpirationLedger: cred.signatureExpirationLedger,
                      signature: StellarSdk.xdr.ScVal.scvVoid(),
                    })
                  ),
                rootInvocation: entry.rootInvocation,
              });
              const preimage = StellarSdk.buildAuthorizationEntryPreimage(
                unsigned,
                cred.signatureExpirationLedger,
                StellarSdk.Networks.TESTNET
              );
              const sigVec =
                cred.signature.type === 'scvVec'
                  ? cred.signature.vec ?? []
                  : [];
              const firstItem = sigVec[0];
              const sigMap =
                firstItem && firstItem.type === 'scvMap'
                  ? firstItem.map ?? []
                  : [];
              const sigEntry = sigMap.find(
                (m: StellarSdk.xdr.ScMapEntry) =>
                  m.key.type === 'scvSymbol' &&
                  m.key.sym.toString() === 'signature'
              );
              const rawSig = Buffer.from(
                sigEntry && sigEntry.val.type === 'scvBytes'
                  ? sigEntry.val.bytes.toBytes()
                  : new Uint8Array()
              );
              const ok = deployerPub.verify(
                StellarSdk.hash(preimage.toXDR()),
                rawSig
              );
              if (!ok) {
                return new Response(
                  JSON.stringify({
                    jsonrpc: '2.0',
                    id: parsedBody.id ?? 1,
                    result: {
                      error: 'HostError: Error(Auth, InvalidAction)',
                    },
                  }),
                  { status: 200 }
                );
              }
            }
            return new Response(
              JSON.stringify({
                jsonrpc: '2.0',
                id: parsedBody.id ?? 1,
                result: { results: [{ xdr: 'AAAA' }], latestLedger: currentLedger },
              }),
              { status: 200 }
            );
          }
          throw new Error(`Unexpected RPC method ${parsedBody.method}`);
        })
      );
    }

    // Age signatureExpirationLedger by 7,400 ledgers (~10.3 hours, matching Vini's 00:22Z -> 11:43Z reproduction)
    const deployerKp = getSharedOzKitDeployerKeypair();
    const origAuth = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
      fixture.pendingDeployPayload.auth[0],
      'base64'
    );
    if (origAuth.credentials.type !== 'sorobanCredentialsAddress') {
      throw new Error('Expected sorobanCredentialsAddress');
    }
    const expiredLedger = currentLedger - 7400;
    const origAddrCred = origAuth.credentials.address;
    const unsignedExpired = new StellarSdk.xdr.SorobanAuthorizationEntry({
      credentials:
        StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
          new StellarSdk.xdr.SorobanAddressCredentials({
            address: origAddrCred.address,
            nonce: origAddrCred.nonce,
            signatureExpirationLedger: expiredLedger,
            signature: StellarSdk.xdr.ScVal.scvVoid(),
          })
        ),
      rootInvocation: origAuth.rootInvocation,
    });
    const expiredPreimage = StellarSdk.buildAuthorizationEntryPreimage(
      unsignedExpired,
      expiredLedger,
      StellarSdk.Networks.TESTNET
    );
    const expiredSigScVal = StellarSdk.xdr.ScVal.scvVec([
      StellarSdk.xdr.ScVal.scvMap([
        new StellarSdk.xdr.ScMapEntry({
          key: StellarSdk.xdr.ScVal.scvSymbol('public_key'),
          val: StellarSdk.xdr.ScVal.scvBytes(deployerKp.rawPublicKey()),
        }),
        new StellarSdk.xdr.ScMapEntry({
          key: StellarSdk.xdr.ScVal.scvSymbol('signature'),
          val: StellarSdk.xdr.ScVal.scvBytes(
            deployerKp.sign(StellarSdk.hash(expiredPreimage.toXDR()))
          ),
        }),
      ]),
    ]);
    const signedExpired = new StellarSdk.xdr.SorobanAuthorizationEntry({
      credentials:
        StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
          new StellarSdk.xdr.SorobanAddressCredentials({
            address: origAddrCred.address,
            nonce: origAddrCred.nonce,
            signatureExpirationLedger: expiredLedger,
            signature: expiredSigScVal,
          })
        ),
      rootInvocation: origAuth.rootInvocation,
    });

    const stalePayload = {
      func: fixture.pendingDeployPayload.func,
      auth: [signedExpired.toXDR('base64')],
    };

    // 1. Confirm live Soroban Testnet `enforce` simulation rejects the stale payload with `HostError: Error(Auth, InvalidInput)`
    const dummyAcc = new StellarSdk.Account(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      '0'
    );
    const staleTx = new StellarSdk.TransactionBuilder(dummyAcc, {
      fee: '1000',
      networkPassphrase: StellarSdk.Networks.TESTNET,
    })
      .addOperation(
        StellarSdk.Operation.invokeHostFunction({
          func: StellarSdk.xdr.HostFunction.fromXDR(
            stalePayload.func,
            'base64'
          ),
          auth: [signedExpired],
        })
      )
      .setTimeout(60)
      .build();

    const staleSim = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'simulateTransaction',
        params: { transaction: staleTx.toXDR(), authMode: 'enforce' },
      }),
    }).then((r) => r.json());
    expect(staleSim?.result?.error).toContain(
      'HostError: Error(Auth, InvalidInput)'
    );

    // 2. Refresh expired shared-deployer auth entry and verify it passes live Soroban Testnet `enforce` simulation!
    const refreshed = refreshSharedDeployerPendingDeployPayload(
      stalePayload,
      currentLedger,
      fixture.contractId
    );
    expect(refreshed.wasRefreshed).toBe(true);
    expect(refreshed.previousExpirationLedger).toBe(expiredLedger);
    expect(refreshed.func).toBe(stalePayload.func);

    const freshTx = new StellarSdk.TransactionBuilder(dummyAcc, {
      fee: '1000',
      networkPassphrase: StellarSdk.Networks.TESTNET,
    })
      .addOperation(
        StellarSdk.Operation.invokeHostFunction({
          func: StellarSdk.xdr.HostFunction.fromXDR(
            refreshed.func,
            'base64'
          ),
          auth: refreshed.auth.map((a) =>
            StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
          ),
        })
      )
      .setTimeout(60)
      .build();

    const freshSim = await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'simulateTransaction',
        params: { transaction: freshTx.toXDR(), authMode: 'enforce' },
      }),
    }).then((r) => r.json());
    expect(freshSim?.result?.error).toBeUndefined();
    expect(Array.isArray(freshSim?.result?.results)).toBe(true);

    // 3. Negative Security Check: tampered deployer signature MUST be rejected (`403`), NEVER refreshed!
    const badSigScVal = StellarSdk.xdr.ScVal.scvVec([
      StellarSdk.xdr.ScVal.scvMap([
        new StellarSdk.xdr.ScMapEntry({
          key: StellarSdk.xdr.ScVal.scvSymbol('public_key'),
          val: StellarSdk.xdr.ScVal.scvBytes(deployerKp.rawPublicKey()),
        }),
        new StellarSdk.xdr.ScMapEntry({
          key: StellarSdk.xdr.ScVal.scvSymbol('signature'),
          val: StellarSdk.xdr.ScVal.scvBytes(Buffer.alloc(64, 0x7f)),
        }),
      ]),
    ]);
    const forgedAuth = new StellarSdk.xdr.SorobanAuthorizationEntry({
      credentials:
        StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
          new StellarSdk.xdr.SorobanAddressCredentials({
            address: origAddrCred.address,
            nonce: origAddrCred.nonce,
            signatureExpirationLedger: expiredLedger,
            signature: badSigScVal,
          })
        ),
      rootInvocation: origAuth.rootInvocation,
    });
    expect(() =>
      refreshSharedDeployerPendingDeployPayload(
        {
          func: stalePayload.func,
          auth: [forgedAuth.toXDR('base64')],
        },
        currentLedger,
        fixture.contractId
      )
    ).toThrowError(/PENDING_DEPLOY_INVALID_DEPLOYER_SIGNATURE|no es válida/);
  });

  it('reconnects an existing undeployed Lazy-Deploy Passkey account in 1 touch (rebuilding fresh pendingDeployPayload for the exact same C-address) and rejects tampered assertions', async () => {
    const fixture = await createLazyPasskeyFixture(0x62);
    const localStore = new Map<string, string>();

    let tamperNextAssertion = false;
    let promptCalls = 0;

    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
      navigator: {
        credentials: {
          get: async (opts: CredentialRequestOptions) => {
            promptCalls++;
            const challengeBytes = new Uint8Array(
              opts.publicKey!.challenge as ArrayBuffer
            );
            const signed = buildDerSignedAssertion({
              privateKey: fixture.privateKey,
              challengeBytes,
              tamper: tamperNextAssertion,
            });
            expect(derEcdsaToP1363(signed.signatureDer).length).toBe(64);
            return {
              id: fixture.credentialId,
              rawId: base64UrlToUint8Array(fixture.credentialId).buffer,
              type: 'public-key',
              response: {
                authenticatorData: signed.authenticatorData.buffer,
                clientDataJSON: signed.clientDataJSON.buffer,
                signature: signed.signatureDer.buffer,
              },
            };
          },
        },
      },
    });

    const origFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('/api/smart-accounts/register')) {
          return new Response(
            JSON.stringify({
              contractId: fixture.contractId,
              isDeployedOnChain: false,
              wasmHash: null,
              verifiedBirth: null,
              signers: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return origFetch(input, init);
      })
    );

    const adapter = new PasskeySmartAccountAdapter();
    vi.spyOn(
      adapter as unknown as { getStorage: () => MemoryStorage },
      'getStorage'
    ).mockReturnValue(fixture.storage);
    vi.spyOn(
      adapter as unknown as { getKit: () => SmartAccountKit },
      'getKit'
    ).mockReturnValue(fixture.kit);

    // 1. Tampered signature during reconnect MUST be rejected (`403 INVALID_WEBAUTHN_P256_SIGNATURE`)
    tamperNextAssertion = true;
    await expect(adapter.connectExistingPasskey()).rejects.toMatchObject({
      code: 'INVALID_WEBAUTHN_P256_SIGNATURE',
      httpStatus: 403,
    });

    // 2. Genuine biometric/PIN assertion reconnects the exact same Lazy-Deploy Smart Account in 1 touch!
    tamperNextAssertion = false;
    promptCalls = 0;
    const reconnected = await adapter.connectExistingPasskey();
    expect(promptCalls).toBe(1);
    expect(reconnected.address).toBe(fixture.contractId);
    expect(reconnected.credentialId).toBe(fixture.credentialId);
    expect(reconnected.isDeployedOnChain).toBe(false);
    expect(reconnected.pendingDeployPayload?.func).toBe(
      fixture.pendingDeployPayload.func
    );
    expect(reconnected.pendingDeployPayload?.auth).toHaveLength(1);
  });

  it('passes `{ prompt: true }` when IndexedDB is empty (new device) and preserves original SmartAccountKit error codes & ES/EN messages', async () => {
    const emptyStorage = new MemoryStorage();
    const localStore = new Map<string, string>();
    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ signers: [] }),
      })
    );

    let capturedConnectOpts: Record<string, unknown> | undefined;
    const adapter = new PasskeySmartAccountAdapter();
    vi.spyOn(
      adapter as unknown as { getStorage: () => MemoryStorage },
      'getStorage'
    ).mockReturnValue(emptyStorage);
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
      connectWallet: async (opts) => {
        capturedConnectOpts = opts;
        return {
          contractId:
            'CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ',
          credentialId: 'DM-XM7S0DWe_46bx-OxV9Q',
        };
      },
    });

    const connected = await adapter.connectExistingPasskey();
    expect(capturedConnectOpts).toEqual({ prompt: true });
    expect(connected.address).toBe(
      'CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ'
    );

    // Verify original SmartAccountError code extraction (`#2005 WALLET_PROVENANCE_UNVERIFIED`) without secret exposure
    const provErr = new WalletProvenanceError(
      'CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ',
      'The indexer is stale',
      { reason: 'indexer_stale' }
    );
    const info = extractSmartAccountSdkErrorInfo(provErr);
    expect(info?.sdkCodeName).toBe('WALLET_PROVENANCE_UNVERIFIED');
    expect(info?.sdkNumericCode).toBe(2005);
    expect(info?.safeSummary).toContain('#2005');
    expect(info?.safeSummary).toContain('reason=indexer_stale');

    const esRelayer = translateRecoverableError(
      new Error(
        'Signed auth entry validation failed in enforce simulation: HostError: Error(Auth, InvalidInput)'
      ),
      'es',
      { code: 'OZ_RELAYER_REJECTED', fundsSafeVerified: true }
    );
    const enRelayer = translateRecoverableError(
      new Error(
        'Signed auth entry validation failed in enforce simulation: HostError: Error(Auth, InvalidInput)'
      ),
      'en',
      { code: 'OZ_RELAYER_REJECTED', fundsSafeVerified: true }
    );
    expect(esRelayer.title).toContain('expiró');
    expect(esRelayer.detail).toContain('Tus fondos están seguros');
    expect(enRelayer.title).toContain('expired');
    expect(enRelayer.detail).toContain('Your funds are safe');
  });
});
