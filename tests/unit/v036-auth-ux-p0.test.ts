import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  MemoryStorage,
  SmartAccountKit,
  WalletProvenanceError,
  createWebAuthnSigner,
  signerToScVal,
} from 'smart-account-kit';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as economicsGuard from '@/adapters/stellar/soroban-economics-guard';
import * as smartAccountRegistry from '@/adapters/stellar/smart-account-registry';
import * as testnetAccountHelper from '@/adapters/stellar/testnet-account-helper';
import {
  ozRelayerService,
  validateRelayerFuncAndAuthFirewall,
} from '@/adapters/stellar/oz-relayer-service';
import { PasskeySmartAccountAdapter } from '@/adapters/wallet/passkey-smart-account-adapter';
import { encodeBase64Url } from '@/core/domain/base64url';
import {
  DomainRuleError,
  requiresExplicitPreSignModal,
} from '@/core/domain/state-machine';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { sponsorshipLedger } from '@/db/schema';
import { translateRecoverableError } from '@/lib/i18n';

const TEST_ORIGIN = 'https://trama-full-orbit.vercel.app';
const TEST_RP_ID = 'trama-full-orbit.vercel.app';
const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';

/**
 * Builds an authentic P-256 WebAuthn Passkey fixture and a complete offline Soroban RPC + Schema-2
 * Indexer mock returning real XDR ledger entries (`ContractInstance`), real `CreateContractV2`
 * birth transaction XDR, and real `get_context_rule` simulation results so `SmartAccountKit`'s
 * internal `assertAcceptedCode`, `verifyWalletBirth`, `signerMatchesCredential`, `readContextRule`,
 * and `verifyFreshAssertion` execute 100% unmodified!
 */
async function createPasskeyWithSimulatedSorobanChain(options?: {
  seedByte?: number;
  tamperBirthWasmHex?: string;
  revokeCredentialOnChain?: boolean;
}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const rawPublicKey65 = Buffer.concat([
    Buffer.from([0x04]),
    smartAccountRegistry.fromBase64Url(jwk.x),
    smartAccountRegistry.fromBase64Url(jwk.y),
  ]);

  const credBytes = Buffer.alloc(32);
  credBytes[0] = 0xa6;
  credBytes[1] = (options?.seedByte ?? 0x01) & 0xff;
  crypto.randomFillSync(credBytes, 2, 30);
  const credentialId = encodeBase64Url(credBytes);
  const credentialHex = credBytes.toString('hex').toLowerCase();

  let registrationCount = 0;
  let authenticationCount = 0;

  const makeWebAuthnProvider = () => ({
    async startRegistration({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string };
    }) {
      registrationCount++;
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
    async startAuthentication({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string; rpId?: string };
    }) {
      authenticationCount++;
      const rpHash = crypto
        .createHash('sha256')
        .update(optionsJSON.rpId || TEST_RP_ID, 'utf8')
        .digest();
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x05]), // UP | UV
        Buffer.from([0, 0, 0, 1]),
      ]);
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: optionsJSON.challenge,
          origin: TEST_ORIGIN,
          crossOrigin: false,
        }),
        'utf8'
      );
      const sigDer = crypto.sign(
        'sha256',
        Buffer.concat([
          authData,
          crypto.createHash('sha256').update(clientDataJSON).digest(),
        ]),
        { key: privateKey, dsaEncoding: 'der' }
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: {},
        response: {
          authenticatorData: encodeBase64Url(authData),
          clientDataJSON: encodeBase64Url(clientDataJSON),
          signature: encodeBase64Url(sigDer),
        },
      };
    },
  });

  const creatorStorage = new MemoryStorage();
  const creatorKit = new SmartAccountKit({
    rpcUrl: RPC_URL,
    horizonUrl: HORIZON_URL,
    networkPassphrase: StellarSdk.Networks.TESTNET,
    accountWasmHash: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
    acceptedWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
    acceptedBirthWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
    webauthnVerifierAddress:
      smartAccountRegistry.OZ_WEBAUTHN_VERIFIER_TESTNET,
    indexerUrl: `${TEST_ORIGIN}/api/smart-accounts/indexer`,
    rpId: TEST_RP_ID,
    rpName: 'TRAMA',
    allowedOrigins: [TEST_ORIGIN],
    storage: creatorStorage,
    webAuthn: makeWebAuthnProvider() as never,
  });

  const created = await creatorKit.createWallet('TRAMA', 'Device A', {
    autoSubmit: false,
  });
  const contractId = created.contractId;
  const deployFuncXdr = created.relayerPayload!.func;
  const deployAuthXdr = created.relayerPayload!.auth[0];

  const hostFn = StellarSdk.xdr.HostFunction.fromXDR(deployFuncXdr, 'base64');
  if (hostFn.type !== 'hostFunctionTypeCreateContractV2') {
    throw new Error('Expected hostFunctionTypeCreateContractV2');
  }
  const ctorArgs = [...hostFn.createContractV2.constructorArgs];
  const constructorArgsHash = Buffer.from(
    StellarSdk.hash(StellarSdk.xdr.ScVal.scvVec(ctorArgs).toXDR())
  )
    .toString('hex')
    .toLowerCase();

  const sponsorKp = StellarSdk.Keypair.random();
  const birthWasmHex =
    options?.tamperBirthWasmHex ||
    smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080;
  const birthHostFn = options?.tamperBirthWasmHex
    ? StellarSdk.xdr.HostFunction.hostFunctionTypeCreateContractV2(
        new StellarSdk.xdr.CreateContractArgsV2({
          contractIdPreimage: hostFn.createContractV2.contractIdPreimage,
          executable: StellarSdk.xdr.ContractExecutable.contractExecutableWasm(
            Buffer.from(birthWasmHex, 'hex')
          ),
          constructorArgs: ctorArgs,
        })
      )
    : hostFn;

  const birthTx = new StellarSdk.TransactionBuilder(
    new StellarSdk.Account(sponsorKp.publicKey(), '100'),
    {
      fee: '1000',
      networkPassphrase: StellarSdk.Networks.TESTNET,
    }
  )
    .addOperation(
      StellarSdk.Operation.invokeHostFunction({
        func: birthHostFn,
        auth: [
          StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
            deployAuthXdr,
            'base64'
          ),
        ],
      })
    )
    .setTimeout(60)
    .build();
  birthTx.sign(sponsorKp);
  const creationTxHash = Buffer.from(birthTx.hash()).toString('hex');
  const creationLedger = 1_520_100;
  const currentChainLedger = creationLedger + 50;

  const returnValScVal = new StellarSdk.Address(contractId).toScVal();
  const returnValHash = StellarSdk.hash(returnValScVal.toXDR());
  const txResultSuccessXdr = new StellarSdk.xdr.TransactionResult({
    feeCharged: StellarSdk.xdr.Int64.fromString('1000'),
    result: StellarSdk.xdr.TransactionResultResult.txSuccess([
      StellarSdk.xdr.OperationResult.opInner(
        StellarSdk.xdr.OperationResultTr.invokeHostFunction(
          StellarSdk.xdr.InvokeHostFunctionResult.invokeHostFunctionSuccess(
            returnValHash
          )
        )
      ),
    ]),
    ext: StellarSdk.xdr.TransactionResultExt.v0(),
  }).toXDR('base64');

  const txResultMetaXdr = StellarSdk.xdr.TransactionMeta.v3(
    new StellarSdk.xdr.TransactionMetaV3({
      ext: StellarSdk.xdr.ExtensionPoint.v0(),
      txChangesBefore: [],
      operations: [
        new StellarSdk.xdr.OperationMeta({ changes: [] }),
      ],
      txChangesAfter: [],
      sorobanMeta: new StellarSdk.xdr.SorobanTransactionMeta({
        ext: StellarSdk.xdr.SorobanTransactionMetaExt.v0(),
        events: [],
        returnValue: returnValScVal,
        diagnosticEvents: [],
      }),
    })
  ).toXDR('base64');

  const contractScAddr = StellarSdk.Address.fromString(contractId).toScAddress();
  const instanceDataXdr = StellarSdk.xdr.LedgerEntryData.contractData(
    new StellarSdk.xdr.ContractDataEntry({
      ext: StellarSdk.xdr.ExtensionPoint.v0(),
      contract: contractScAddr,
      key: StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: StellarSdk.xdr.ContractDataDurability.persistent,
      val: StellarSdk.xdr.ScVal.scvContractInstance(
        new StellarSdk.xdr.ScContractInstance({
          executable: StellarSdk.xdr.ContractExecutable.contractExecutableWasm(
            Buffer.from(
              smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
              'hex'
            )
          ),
          storage: null,
        })
      ),
    })
  ).toXDR('base64');

  const webAuthnContractSigner = createWebAuthnSigner(
    smartAccountRegistry.OZ_WEBAUTHN_VERIFIER_TESTNET,
    rawPublicKey65,
    credBytes
  );
  const activeSignersScVec = options?.revokeCredentialOnChain
    ? []
    : [signerToScVal(webAuthnContractSigner)];

  // `get_context_rule(0)` ScVal return value matching `SmartAccountClient` contract spec (`ContextRule` struct, sorted keys!)
  const contextRule0RetvalXdr = StellarSdk.xdr.ScVal.scvMap([
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('context_type'),
      val: StellarSdk.xdr.ScVal.scvVec([
        StellarSdk.xdr.ScVal.scvSymbol('Default'),
      ]),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('id'),
      val: StellarSdk.xdr.ScVal.scvU32(0),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('name'),
      val: StellarSdk.xdr.ScVal.scvString('Device A'),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('policies'),
      val: StellarSdk.xdr.ScVal.scvVec([]),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('policy_ids'),
      val: StellarSdk.xdr.ScVal.scvVec([]),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('signer_ids'),
      val: StellarSdk.xdr.ScVal.scvVec(
        options?.revokeCredentialOnChain
          ? []
          : [StellarSdk.xdr.ScVal.scvU32(0)]
      ),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('signers'),
      val: StellarSdk.xdr.ScVal.scvVec(activeSignersScVec),
    }),
    new StellarSdk.xdr.ScMapEntry({
      key: StellarSdk.xdr.ScVal.scvSymbol('valid_until'),
      val: StellarSdk.xdr.ScVal.scvVoid(),
    }),
  ]).toXDR('base64');

  const sampleHeaderXdr =
    'AAAAHukjRdLxLKOZV3VnxGrrzAySpeQGtYmkyQjorv73/tJs+9DxbklY5ysC17ePaBHuBys01/TdOjv/AbipaqmGZxcAAAAAazUeOQAAAAAAAAADAAABosd+D98AAAAA1XJp2WJQ90ltB5vi6DUSNu//6NOcLga/q7FCHxf8ZxwAAABAARzu5v18Hxe/2j0wDDkNmlxOdjCVnOct8h4ixw2Lb/eqYAaLbgytSg8xuI3/2Eq6OlKSWdDRlqXeZUjAR3tMAEMETCve4i087K7gGKwrdyQNwofISTyTcIl000Kp/4Vp5bHGVrTOZB6tDzHDKvUsnwtYepYFczqCPyG6igKih7sAY4wPDeC2s6dkAAAAAHWjfC9MjwAAAAAAAAAAABcw9AAAAGQATEtAAAAAyOPHHXWzD3flRXjIFkdgDRIGGcIXjewLIgqAGQXXQctysnxXP1caAmAaNif9UCQhIJCIJ0K7EGOQMuThMwlzLqXHl7r4JOtdrtxoWv8NVTOMS8YCiLtvaSApjWBbhbw5kNagLr30gwHyZqrZeJzjR4hxJnYj1fqpC48clitFun9VAAAAAA==';
  const parsedHeader = StellarSdk.xdr.LedgerHeader.fromXDR(
    sampleHeaderXdr,
    'base64'
  );
  const sampleMetadataXdr = StellarSdk.xdr.LedgerCloseMeta.v0(
    new StellarSdk.xdr.LedgerCloseMetaV0({
      ledgerHeader: new StellarSdk.xdr.LedgerHeaderHistoryEntry({
        hash: Buffer.alloc(32, 1),
        header: parsedHeader,
        ext: StellarSdk.xdr.LedgerHeaderHistoryEntryExt.v0(),
      }),
      txSet: new StellarSdk.xdr.TransactionSet({
        previousLedgerHash: Buffer.alloc(32, 2),
        txs: [],
      }),
      txProcessing: [],
      upgradesProcessing: [],
      scpInfo: [],
    })
  ).toXDR('base64');

  const installSimulatedFetch = () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        if (url.includes('/api/smart-accounts/indexer/api/lookup')) {
          return new Response(
            JSON.stringify({
              schema: 2,
              complete: true,
              indexed_through_ledger: currentChainLedger,
              credentialId: credentialHex,
              count: 1,
              contracts: [
                {
                  contract_id: contractId,
                  context_rule_count: 1,
                  external_signer_count: 1,
                  delegated_signer_count: 0,
                  native_signer_count: 0,
                  first_seen_ledger: creationLedger,
                  last_seen_ledger: currentChainLedger,
                  birth_wasm_hash: birthWasmHex,
                  creation_transaction_hash: creationTxHash,
                  creation_ledger: creationLedger,
                  current_wasm_hash:
                    smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
                  derived_address: true,
                  collision: false,
                  incomplete: false,
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.startsWith('/api/smart-accounts/register')) {
          return new Response(
            JSON.stringify({
              ok: true,
              contractId,
              isDeployedOnChain: true,
              wasmHash: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
              verifiedBirth: {
                creationTxHash,
                creationLedger,
                birthWasmHash: birthWasmHex,
                constructorArgsHash,
              },
              signers: options?.revokeCredentialOnChain
                ? []
                : [
                    {
                      contextRuleId: 0,
                      credentialId,
                      publicKeyBase64Url: encodeBase64Url(rawPublicKey65),
                    },
                  ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.startsWith(RPC_URL)) {
          const rawBody =
            typeof init?.body === 'string'
              ? init.body
              : input instanceof Request
                ? await input.text()
                : '{}';
          const body = JSON.parse(rawBody || '{}') as {
            id?: number;
            method?: string;
            params?: {
              hash?: string;
              keys?: string[];
              transaction?: string;
            };
          };
          if (body.method === 'getLatestLedger') {
            return new Response(
              JSON.stringify({
                jsonrpc: '2.0',
                id: body.id ?? 1,
                result: {
                  id: '32d8e6558a7e87e27e3c8c179889d5d9da977e410be5d9d6d3a3e7fb726f15db',
                  protocolVersion: 30,
                  sequence: currentChainLedger,
                  closeTime: '1798643257',
                  headerXdr: sampleHeaderXdr,
                  metadataXdr: sampleMetadataXdr,
                },
              }),
              { status: 200 }
            );
          }
          if (body.method === 'getTransaction') {
            return new Response(
              JSON.stringify({
                jsonrpc: '2.0',
                id: body.id ?? 1,
                result: {
                  status: 'SUCCESS',
                  ledger: creationLedger,
                  createdAt: Math.floor(Date.now() / 1000),
                  applicationOrder: 1,
                  feeBump: false,
                  envelopeXdr: birthTx.toXDR(),
                  resultXdr: txResultSuccessXdr,
                  resultMetaXdr: txResultMetaXdr,
                },
              }),
              { status: 200 }
            );
          }
          if (body.method === 'getLedgerEntries') {
            const entries = (body.params?.keys || []).map((keyB64) => {
              const lk = StellarSdk.xdr.LedgerKey.fromXDR(keyB64, 'base64');
              const entryXdr =
                lk.type === 'contractCode'
                  ? StellarSdk.xdr.LedgerEntryData.contractCode(
                      new StellarSdk.xdr.ContractCodeEntry({
                        ext: StellarSdk.xdr.ContractCodeEntryExt.v0(),
                        hash: lk.contractCode.hash,
                        code: Buffer.from([
                          0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
                        ]),
                      })
                    ).toXDR('base64')
                  : instanceDataXdr;
              return {
                key: keyB64,
                xdr: entryXdr,
                lastModifiedLedgerSeq: creationLedger,
                liveUntilLedgerSeq: creationLedger + 500_000,
              };
            });
            return new Response(
              JSON.stringify({
                jsonrpc: '2.0',
                id: body.id ?? 1,
                result: { entries, latestLedger: currentChainLedger },
              }),
              { status: 200 }
            );
          }
          if (body.method === 'simulateTransaction') {
            const dummySorobanData = new StellarSdk.SorobanDataBuilder().build();
            const simCost = {
              cpuInsns: '50000',
              memBytes: '40000',
            };
            return new Response(
              JSON.stringify({
                jsonrpc: '2.0',
                id: body.id ?? 1,
                result: {
                  transactionData: dummySorobanData.toXDR('base64'),
                  minResourceFee: '100',
                  cost: simCost,
                  events: [],
                  results: [
                    {
                      auth: [],
                      xdr: contextRule0RetvalXdr,
                    },
                  ],
                  latestLedger: currentChainLedger,
                },
              }),
              { status: 200 }
            );
          }
        }
        throw new Error(`Unhandled fetch URL in test: ${url}`);
      })
    );
  };

  return {
    contractId,
    credentialId,
    rawPublicKey65,
    privateKey,
    creatorStorage,
    creatorKit,
    creationTxHash,
    creationLedger,
    constructorArgsHash,
    makeWebAuthnProvider,
    installSimulatedFetch,
    getRegistrationCount: () => registrationCount,
    getAuthenticationCount: () => authenticationCount,
    resetCounts: () => {
      registrationCount = 0;
      authenticationCount = 0;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TRAMA v0.3.6 — Scoped Authorization Friction Reduction (P0.2 & Partial P0.3)', () => {
  it('[P0.2] omits Pre-Sign confirmation modals ONLY for non-financial evidence anchors while preserving mandatory modals for every financial/approval/dispute step', () => {
    expect(requiresExplicitPreSignModal('milestone_checkin')).toBe(false);
    expect(requiresExplicitPreSignModal('milestone_evidence')).toBe(false);

    const mandatoryModalOperations = [
      'fund_escrow',
      'milestone_approve',
      'milestone_release',
      'milestone_approve_and_release',
      'milestone_dispute',
      'dispute_resolve',
      'withdraw_remaining_funds',
      'unknown_future_operation',
    ];
    for (const op of mandatoryModalOperations) {
      expect(
        requiresExplicitPreSignModal(op),
        `Operation ${op} must require an explicit Pre-Sign confirmation modal`
      ).toBe(true);
    }
  });

  it('[P0.3] reconnects a Passkey Smart Account across empty local storage (second device/browser) AND deployed local storage in strictly 1 WebAuthn prompt with full verifyWalletBirth provenance', async () => {
    const fixture = await createPasskeyWithSimulatedSorobanChain({
      seedByte: 0x11,
    });
    fixture.installSimulatedFetch();

    const localStore = new Map<string, string>();
    let rawNavigatorGetCalls = 0;
    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
      navigator: {
        credentials: {
          get: async () => {
            rawNavigatorGetCalls++;
            throw new Error(
              'Should not call redundant manual navigator.credentials.get when storage has no pending credential'
            );
          },
        },
      },
    });

    // Scenario A: Brand-new device / browser with completely empty MemoryStorage & empty localStorage
    const secondDeviceStorage = new MemoryStorage();
    const secondDeviceKit = new SmartAccountKit({
      rpcUrl: RPC_URL,
      horizonUrl: HORIZON_URL,
      networkPassphrase: StellarSdk.Networks.TESTNET,
      accountWasmHash: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
      acceptedWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      acceptedBirthWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      webauthnVerifierAddress:
        smartAccountRegistry.OZ_WEBAUTHN_VERIFIER_TESTNET,
      indexerUrl: `${TEST_ORIGIN}/api/smart-accounts/indexer`,
      rpId: TEST_RP_ID,
      rpName: 'TRAMA',
      allowedOrigins: [TEST_ORIGIN],
      storage: secondDeviceStorage,
      webAuthn: fixture.makeWebAuthnProvider() as never,
    });

    const secondDeviceAdapter = new PasskeySmartAccountAdapter();
    vi.spyOn(
      secondDeviceAdapter as unknown as { getStorage: () => MemoryStorage },
      'getStorage'
    ).mockReturnValue(secondDeviceStorage);
    vi.spyOn(
      secondDeviceAdapter as unknown as { getKit: () => SmartAccountKit },
      'getKit'
    ).mockReturnValue(secondDeviceKit);

    fixture.resetCounts();
    const sessionFromEmptyStorage =
      await secondDeviceAdapter.connectExistingPasskey();

    expect(rawNavigatorGetCalls).toBe(0);
    expect(fixture.getAuthenticationCount()).toBe(1);
    expect(sessionFromEmptyStorage.address).toBe(fixture.contractId);
    expect(sessionFromEmptyStorage.credentialId).toBe(fixture.credentialId);
    expect(sessionFromEmptyStorage.isDeployedOnChain).toBe(true);

    // Verify SmartAccountKit populated verified birth provenance in second-device storage
    const hydratedCred = await secondDeviceStorage.get(fixture.credentialId);
    expect(hydratedCred?.birthWasmHash).toBe(
      smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080
    );
    expect(hydratedCred?.birthConstructorArgsHash).toBe(
      fixture.constructorArgsHash
    );

    // Scenario B: Signing out and clicking "Sign in with existing Passkey" on a browser whose IndexedDB
    // already holds the deployed credential MUST require strictly 1 fresh WebAuthn prompt (never 2, never 0!)
    await secondDeviceAdapter.disconnect();
    fixture.resetCounts();
    const reconnectedAfterSignout =
      await secondDeviceAdapter.connectExistingPasskey();
    expect(rawNavigatorGetCalls).toBe(0);
    expect(fixture.getAuthenticationCount()).toBe(1);
    expect(reconnectedAfterSignout.address).toBe(fixture.contractId);

    // Scenario C: Once signed in with hydrated birthConstructorArgsHash, internal `kit.connectWallet({ credentialId, contractId })`
    // (used by `ensureKitConnectedForAddress` right before `kit.signAuthEntry`) triggers 0 redundant extra prompts!
    await secondDeviceKit.disconnect();
    fixture.resetCounts();
    const silentPreSignConnect = await secondDeviceKit.connectWallet({
      credentialId: fixture.credentialId,
      contractId: fixture.contractId,
    });
    expect(silentPreSignConnect?.contractId).toBe(fixture.contractId);
    expect(fixture.getAuthenticationCount()).toBe(0);
  });

  it('[P0.3 Security Invariant] strictly rejects Smart Accounts with unapproved birth WASM provenance or revoked on-chain credentials', async () => {
    const localStore = new Map<string, string>();
    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
    });

    // Build both fixtures before stubbing global fetch so `createWallet({ autoSubmit: false })` uses unmodified fetch
    const rogueBirthWasm = 'aa'.repeat(32);
    const tamperedFixture = await createPasskeyWithSimulatedSorobanChain({
      seedByte: 0x22,
      tamperBirthWasmHex: rogueBirthWasm,
    });
    const revokedFixture = await createPasskeyWithSimulatedSorobanChain({
      seedByte: 0x33,
      revokeCredentialOnChain: true,
    });

    // 1. Tampered Birth WASM Hash -> SmartAccountKit verifyWalletBirth MUST reject with WalletProvenanceError!
    tamperedFixture.installSimulatedFetch();

    const emptyStorageA = new MemoryStorage();
    const kitA = new SmartAccountKit({
      rpcUrl: RPC_URL,
      horizonUrl: HORIZON_URL,
      networkPassphrase: StellarSdk.Networks.TESTNET,
      accountWasmHash: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
      acceptedWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      acceptedBirthWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      webauthnVerifierAddress:
        smartAccountRegistry.OZ_WEBAUTHN_VERIFIER_TESTNET,
      indexerUrl: `${TEST_ORIGIN}/api/smart-accounts/indexer`,
      rpId: TEST_RP_ID,
      rpName: 'TRAMA',
      allowedOrigins: [TEST_ORIGIN],
      storage: emptyStorageA,
      webAuthn: tamperedFixture.makeWebAuthnProvider() as never,
    });
    const adapterA = new PasskeySmartAccountAdapter();
    vi.spyOn(
      adapterA as unknown as { getStorage: () => MemoryStorage },
      'getStorage'
    ).mockReturnValue(emptyStorageA);
    vi.spyOn(
      adapterA as unknown as { getKit: () => SmartAccountKit },
      'getKit'
    ).mockReturnValue(kitA);

    await expect(kitA.connectWallet({ prompt: true })).rejects.toBeInstanceOf(
      WalletProvenanceError
    );
    await expect(adapterA.connectExistingPasskey()).rejects.toThrow(
      /unverified birth provenance|WALLET_PROVENANCE_UNVERIFIED|not accepted|procedencia/i
    );

    // 2. Revoked On-Chain Credential -> live ContextRule scan MUST reject!
    revokedFixture.installSimulatedFetch();

    const emptyStorageB = new MemoryStorage();
    const kitB = new SmartAccountKit({
      rpcUrl: RPC_URL,
      horizonUrl: HORIZON_URL,
      networkPassphrase: StellarSdk.Networks.TESTNET,
      accountWasmHash: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
      acceptedWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      acceptedBirthWasmHashes: [smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080],
      webauthnVerifierAddress:
        smartAccountRegistry.OZ_WEBAUTHN_VERIFIER_TESTNET,
      indexerUrl: `${TEST_ORIGIN}/api/smart-accounts/indexer`,
      rpId: TEST_RP_ID,
      rpName: 'TRAMA',
      allowedOrigins: [TEST_ORIGIN],
      storage: emptyStorageB,
      webAuthn: revokedFixture.makeWebAuthnProvider() as never,
    });
    const adapterB = new PasskeySmartAccountAdapter();
    vi.spyOn(
      adapterB as unknown as { getStorage: () => MemoryStorage },
      'getStorage'
    ).mockReturnValue(emptyStorageB);
    vi.spyOn(
      adapterB as unknown as { getKit: () => SmartAccountKit },
      'getKit'
    ).mockReturnValue(kitB);

    await expect(adapterB.connectExistingPasskey()).rejects.toThrow(
      /WALLET_OWNERSHIP_UNVERIFIED|not one exact live signer|procedencia/i
    );
  });

  it('[P0.3] pre-verifies USDC withdrawal sponsorship BEFORE WebAuthn signing, enables Client leftover withdrawals after funding, and blocks unauthorized/abusive/revoked withdrawals with 0 WebAuthn prompts', async () => {
    const clientSmartAddr = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    const unfundedAttackerAddr = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    const validRecipientG = StellarSdk.Keypair.random().publicKey();
    const noTrustlineG = StellarSdk.Keypair.random().publicKey();
    const uninitializedG = StellarSdk.Keypair.random().publicKey();
    const recipientSmartC = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );

    let circuitBreakerLevel: economicsGuard.CircuitBreakerLevel = 'OK';
    vi.spyOn(
      economicsGuard,
      'evaluateTreasuryCircuitBreaker'
    ).mockImplementation(async () => ({
      level: circuitBreakerLevel,
      dailyBudgetStroops: '250000000',
      spentLast24hPoolABStroops: '100000',
      spentLast24hPoolCStroops: '0',
      utilizationRatio: 0.0004,
      activeReservedPoolCStroops: '0',
      alerts: [],
    }));

    vi.spyOn(
      smartAccountRegistry,
      'readLiveSmartAccountWebAuthnSignersWithState'
    ).mockImplementation(async (addr: string) => ({
      isDeployedOnChain: true,
      wasmHashHex: smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080,
      latestLedger: 1_520_200,
      signers: [
        {
          contextRuleId: 0,
          ruleName: 'Device A',
          validUntilLedger: null,
          publicKeyBytes: Buffer.alloc(65, 0x04),
          publicKeyHex: '04'.repeat(65).slice(0, 130),
          credentialIdBytes: Buffer.alloc(32, 0x01),
          credentialIdHex: '01'.repeat(32),
          credentialIdBase64Url: `cred_active_for_${addr.slice(0, 8)}`,
        },
      ],
    }));

    vi.spyOn(testnetAccountHelper, 'inspectTestnetAccount').mockImplementation(
      async (addr: string) => {
        if (addr === clientSmartAddr || addr === unfundedAttackerAddr) {
          return {
            address: addr,
            accountType: 'smart_c',
            existsOnNetwork: true,
            xlmBalance: '0.0000000',
            hasUsdcTrustline: true,
            usdcBalance: '3.5000000',
          };
        }
        if (addr === validRecipientG) {
          return {
            address: addr,
            accountType: 'classic_g',
            existsOnNetwork: true,
            xlmBalance: '10.0000000',
            hasUsdcTrustline: true,
            usdcBalance: '0.0000000',
          };
        }
        if (addr === noTrustlineG) {
          return {
            address: addr,
            accountType: 'classic_g',
            existsOnNetwork: true,
            xlmBalance: '10.0000000',
            hasUsdcTrustline: false,
            usdcBalance: '0.0000000',
          };
        }
        return {
          address: addr,
          accountType: 'classic_g',
          existsOnNetwork: false,
          xlmBalance: '0',
          hasUsdcTrustline: false,
          usdcBalance: '0',
        };
      }
    );

    // 1. Unfunded Smart Account (`0` vouchers) is rejected BEFORE any signature (`403 USDC_EGRESS_VOUCHER_REQUIRED`)
    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: unfundedAttackerAddr,
        destinationAddress: validRecipientG,
        amountUsdc: '1.00',
      })
    ).rejects.toMatchObject({
      code: 'USDC_EGRESS_VOUCHER_REQUIRED',
      httpStatus: 403,
    });

    // Verify `PasskeySmartAccountAdapter.transferUsdcGasless` halts on preflight rejection with ZERO WebAuthn calls!
    const localStore = new Map<string, string>();
    localStore.set(
      'trama_passkey_session_v1',
      JSON.stringify({
        address: unfundedAttackerAddr,
        accountType: 'smart_c',
        providerKind: 'passkey_smart_c',
        walletName: 'Passkey',
        credentialId: `cred_active_for_${unfundedAttackerAddr.slice(0, 8)}`,
        contextRuleId: 0,
        isDeployedOnChain: true,
        networkPassphrase: StellarSdk.Networks.TESTNET,
      })
    );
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
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: false,
            eligible: false,
            code: 'USDC_EGRESS_VOUCHER_REQUIRED',
            message: 'Patrocinio reservado para acuerdos verificados.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const guardAdapter = new PasskeySmartAccountAdapter();
    const connectSpy = vi.fn();
    vi.spyOn(
      guardAdapter as unknown as {
        ensureKitConnectedForAddress: () => Promise<unknown>;
      },
      'ensureKitConnectedForAddress'
    ).mockImplementation(connectSpy);

    await expect(
      guardAdapter.transferUsdcGasless(validRecipientG, 1)
    ).rejects.toMatchObject({
      code: 'USDC_EGRESS_VOUCHER_REQUIRED',
      httpStatus: 403,
    });
    expect(connectSpy).not.toHaveBeenCalled();

    // 2. Grant `2` egress vouchers to Client Smart Account (matching `AgreementService` post-SEC-02 `fund_escrow` grant)
    await economicsGuard.grantEgressVouchersOnSettlement(clientSmartAddr, 2);
    const status =
      await ozRelayerService.getUsdcEgressVoucherStatus(clientSmartAddr);
    expect(status.remainingVouchers).toBe(2);

    // 3. Valid Client leftover withdrawal to classic G... passes preflight & flags MEMO warning
    const okG = await ozRelayerService.preflightUsdcEgressSponsorship({
      contractId: clientSmartAddr,
      destinationAddress: validRecipientG,
      amountUsdc: '1.25',
      credentialId: `cred_active_for_${clientSmartAddr.slice(0, 8)}`,
    });
    expect(okG.eligible).toBe(true);
    expect(okG.destinationKind).toBe('classic_g');
    expect(okG.requiresMemoWarning).toBe(true);
    expect(okG.amountUsdc).toBe('1.25');
    expect(okG.remainingVouchers).toBe(2);

    // Valid withdrawal to Smart Account C... passes preflight with `requiresMemoWarning: false`
    const okC = await ozRelayerService.preflightUsdcEgressSponsorship({
      contractId: clientSmartAddr,
      destinationAddress: recipientSmartC,
      amountUsdc: '0.50',
      credentialId: `cred_active_for_${clientSmartAddr.slice(0, 8)}`,
    });
    expect(okC.eligible).toBe(true);
    expect(okC.destinationKind).toBe('smart_c');
    expect(okC.requiresMemoWarning).toBe(false);

    // 4. Abuse & Invalid Parameter Rejections (all caught BEFORE signature!)
    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: clientSmartAddr,
        amountUsdc: '0.50',
      })
    ).rejects.toMatchObject({ code: 'SELF_TRANSFER_REDUNDANT', httpStatus: 400 });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: 'NOT_A_STELLAR_ADDRESS',
        amountUsdc: '0.50',
      })
    ).rejects.toMatchObject({
      code: 'INVALID_DESTINATION_ADDRESS',
      httpStatus: 400,
    });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: validRecipientG,
        amountUsdc: '0.005',
      })
    ).rejects.toMatchObject({
      code: 'USDC_EGRESS_AMOUNT_TOO_SMALL',
      httpStatus: 403,
    });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: validRecipientG,
        amountUsdc: '9.00',
      })
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_USDC_BALANCE',
      httpStatus: 422,
    });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: noTrustlineG,
        amountUsdc: '0.50',
      })
    ).rejects.toMatchObject({
      code: 'DESTINATION_USDC_TRUSTLINE_MISSING',
      httpStatus: 422,
    });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: uninitializedG,
        amountUsdc: '0.50',
      })
    ).rejects.toMatchObject({
      code: 'DESTINATION_ACCOUNT_NOT_FOUND',
      httpStatus: 422,
    });

    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: validRecipientG,
        amountUsdc: '0.50',
        credentialId: 'cred_revoked_999',
      })
    ).rejects.toMatchObject({
      code: 'PASSKEY_CREDENTIAL_REVOKED_OR_INVALID',
      httpStatus: 403,
    });

    // 5. Pool B RED Circuit Breaker blocks both preflight and voucher consumption
    circuitBreakerLevel = 'RED';
    await expect(
      ozRelayerService.preflightUsdcEgressSponsorship({
        contractId: clientSmartAddr,
        destinationAddress: validRecipientG,
        amountUsdc: '0.50',
      })
    ).rejects.toMatchObject({
      code: 'POOL_B_CIRCUIT_BREAKER_RED',
      httpStatus: 503,
    });

    const cbTestTxHash = `v036_cb_red_test_${Date.now()}`;
    const prevDailyBudgetEnv = process.env.TRAMA_DAILY_SPONSOR_BUDGET_XLM;
    process.env.TRAMA_DAILY_SPONSOR_BUDGET_XLM = '0.00001'; // 100 stroops cap
    await db.insert(sponsorshipLedger).values({
      txHash: cbTestTxHash,
      pool: 'B',
      operationType: 'usdc_egress_transfer',
      actorAddress: clientSmartAddr,
      providerUsed: 'test',
      estimatedFeeStroops: '500',
      declaredMaxFeeStroops: '500',
      inFlightRequiredStroops: '500',
      actualNetFeeStroops: '500',
      refundStroops: '0',
      estimationDeltaStroops: '0',
      rentRatePer1KbStroops: '1000',
      network: 'testnet',
    });
    try {
      await expect(
        economicsGuard.consumeEgressVoucherForUsdcTransfer({
          contractId: clientSmartAddr,
          amountStroops: 5_000_000n,
          regime: {
            network: 'testnet',
            fetchedAtMs: Date.now(),
            writeRentRatePer1KbStroops: 1_000n,
            sorobanInclusionP90Stroops: 100n,
            recommendedInclusionBaseFeeStroops: 1_000n,
            avgLiveSorobanStateBytes: 1_000_000_000n,
            sorobanStateTargetSizeBytes: 7_000_000_000n,
            isStateAboveTarget: false,
          },
        })
      ).rejects.toMatchObject({
        code: 'POOL_B_CIRCUIT_BREAKER_RED',
        httpStatus: 503,
      });
    } finally {
      if (prevDailyBudgetEnv === undefined) {
        delete process.env.TRAMA_DAILY_SPONSOR_BUDGET_XLM;
      } else {
        process.env.TRAMA_DAILY_SPONSOR_BUDGET_XLM = prevDailyBudgetEnv;
      }
      await db
        .delete(sponsorshipLedger)
        .where(eq(sponsorshipLedger.txHash, cbTestTxHash));
    }

    // 6. Bilingual ES/EN human-readable translations for preflight errors
    const esVoucher = translateRecoverableError(
      new DomainRuleError('USDC_EGRESS_VOUCHER_REQUIRED', 'Reserved', 403),
      'es'
    );
    const enVoucher = translateRecoverableError(
      new DomainRuleError('USDC_EGRESS_VOUCHER_REQUIRED', 'Reserved', 403),
      'en'
    );
    expect(esVoucher.title).toContain('Retiro patrocinado');
    expect(enVoucher.title).toContain('Sponsored withdrawal');

    const esTrust = translateRecoverableError(
      new DomainRuleError(
        'DESTINATION_USDC_TRUSTLINE_MISSING',
        'Missing trustline',
        422
      ),
      'es'
    );
    const enTrust = translateRecoverableError(
      new DomainRuleError(
        'DESTINATION_USDC_TRUSTLINE_MISSING',
        'Missing trustline',
        422
      ),
      'en'
    );
    expect(esTrust.title).toContain('cuenta destino');
    expect(enTrust.title).toContain('Recipient Stellar account');
  });

  it('[v0.3.6 Release Gate Controls] guarantees idempotent voucher grants per txHash, atomic PostgreSQL concurrency without overdraft, authoritative submit re-validation when preflight is bypassed, and exact decimal summary-to-transfer binding', async () => {
    const USDC_SAC_ADDR =
      'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

    // --- Control 1: Strict Idempotency of Voucher Grant on Duplicate / Replayed `fund_escrow` txHash ---
    const idempotentClientC = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    const idempotentProviderG = StellarSdk.Keypair.random().publicKey();
    const fakeEscrowId = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    const fixedFundTxHash = `idemp_fund_tx_${Date.now()}_${crypto
      .randomBytes(4)
      .toString('hex')}`;

    const mockEscrowPort: EscrowPort = {
      isOfficialSdkConfigured: () => false,
      async ensureEscrowDeployed() {
        return {
          contractId: fakeEscrowId,
          adminAddress: StellarSdk.Keypair.random().publicKey(),
          resolverAddress: StellarSdk.Keypair.random().publicKey(),
          protocolFeeAddress: StellarSdk.Keypair.random().publicKey(),
          deployTxHash: `deploy_${fixedFundTxHash}`,
          deployLedger: 6_524_500,
          routeUsed: 'soroban-rpc-direct',
        };
      },
      async prepareFundEscrow(p) {
        return {
          contractId: p.contractId,
          invocationTargetContractId: p.contractId,
          unsignedXdr: 'UNSIGNED_FUND',
          funcXdr: 'FUNC_FUND',
          authEntriesXdr: ['AUTH_FUND'],
          signingMode: 'soroban_auth_entry',
          operationType: 'fund_escrow',
          expectedSigner: p.signerAddress,
          routeUsed: 'soroban-rpc-direct',
        };
      },
      async prepareUpdateMilestoneStatus() {
        throw new Error('unused');
      },
      async prepareApproveMilestone() {
        throw new Error('unused');
      },
      async prepareApproveAndReleaseMilestone() {
        throw new Error('unused');
      },
      async prepareReleaseMilestone() {
        throw new Error('unused');
      },
      async prepareDisputeMilestone() {
        throw new Error('unused');
      },
      async prepareResolveDispute() {
        throw new Error('unused');
      },
      async submitSignedTransaction() {
        return {
          contractId: fakeEscrowId,
          txHash: fixedFundTxHash,
          ledger: 6_524_501,
          routeUsed: 'soroban-rpc-direct',
          feeSponsored: true,
          onChainBalanceUsdc: '1.0000000',
        };
      },
      async getOnChainEscrowState() {
        return {
          contractId: fakeEscrowId,
          engagementId: 'ENG-IDEMP',
          balanceUsdc: '1.0000000',
          viewerUrl: `https://viewer.trustlesswork.com/testnet/v2/${fakeEscrowId}`,
          milestones: [
            {
              index: 0,
              amountUsdc: '0.40',
              status: 'pending',
              evidence: '',
              released: false,
              disputed: false,
              receiver: idempotentProviderG,
              approvalCount: 0,
              approvalsTarget: 1,
            },
            {
              index: 1,
              amountUsdc: '0.60',
              status: 'pending',
              evidence: '',
              released: false,
              disputed: false,
              receiver: idempotentProviderG,
              approvalCount: 0,
              approvalsTarget: 1,
            },
          ],
        };
      },
    };

    vi.spyOn(
      smartAccountRegistry,
      'ensureSmartAccountDeployedOnChain'
    ).mockResolvedValue({
      alreadyDeployed: true,
      txHash: null,
      ledger: null,
    });
    vi.spyOn(
      testnetAccountHelper,
      'inspectTestnetAccount'
    ).mockImplementation(async (addr: string) => ({
      address: addr,
      accountType: addr.startsWith('C') ? 'smart_c' : 'classic_g',
      existsOnNetwork: true,
      xlmBalance: '10.0000000',
      hasUsdcTrustline: true,
      usdcBalance: '5.0000000',
    }));

    const service = new AgreementService(mockEscrowPort, {
      enforceLiveNetworkPrechecks: false,
    });
    const created = await service.createAgreement({
      title: 'Idempotent Voucher Funding Check',
      eventName: 'Sesión Idempotencia v0.3.6',
      eventDate: '2027-03-01',
      eventLocation: 'Santiago',
      serviceScope: 'Prueba de idempotencia estricta de vouchers por txHash.',
      clientLabel: 'Cliente C',
      providerLabel: 'Prestador G',
      initiatorRole: 'client',
      initiatorAddress: idempotentClientC,
      milestones: [
        {
          title: 'Hito 1',
          description: 'Inicio',
          amountUsdc: '0.40',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Hito 2',
          description: 'Entrega',
          amountUsdc: '0.60',
          verificationType: 'deliverable_evidence',
        },
      ],
    });
    await service.acceptAgreement(
      created.agreement.slug,
      idempotentProviderG
    );
    const prep = await service.prepareFundingTransaction(
      created.agreement.slug,
      idempotentClientC
    );

    // Execute THREE concurrent racing `confirmAndPersistSignedOperation` calls with the exact same `fixedFundTxHash`
    // while `agreement.status === 'accepted_awaiting_funding'`, PLUS a sequential post-funded replay!
    await Promise.all([
      service.confirmAndPersistSignedOperation({
        slug: created.agreement.slug,
        actorAddress: idempotentClientC,
        signedXdr: 'SIGNED_FUND_XDR',
        operationType: 'fund_escrow',
        prepareToken: prep.prepareToken,
        predictedContractId: prep.contractId,
        invocationTargetContractId: prep.invocationTargetContractId,
      }),
      service.confirmAndPersistSignedOperation({
        slug: created.agreement.slug,
        actorAddress: idempotentClientC,
        signedXdr: 'SIGNED_FUND_XDR',
        operationType: 'fund_escrow',
        prepareToken: prep.prepareToken,
        predictedContractId: prep.contractId,
        invocationTargetContractId: prep.invocationTargetContractId,
      }),
      service.confirmAndPersistSignedOperation({
        slug: created.agreement.slug,
        actorAddress: idempotentClientC,
        signedXdr: 'SIGNED_FUND_XDR',
        operationType: 'fund_escrow',
        prepareToken: prep.prepareToken,
        predictedContractId: prep.contractId,
        invocationTargetContractId: prep.invocationTargetContractId,
      }),
    ]);

    await expect(
      service.confirmAndPersistSignedOperation({
        slug: created.agreement.slug,
        actorAddress: idempotentClientC,
        signedXdr: 'SIGNED_FUND_XDR',
        operationType: 'fund_escrow',
        prepareToken: prep.prepareToken,
        predictedContractId: prep.contractId,
        invocationTargetContractId: prep.invocationTargetContractId,
      })
    ).rejects.toMatchObject({
      code: 'ESCROW_ALREADY_FUNDED',
      httpStatus: 409,
    });

    const quotaAfterReplays = await economicsGuard.getEgressVoucherQuota(
      idempotentClientC
    );
    expect(quotaAfterReplays.remainingTransfers).toBe(2);
    expect(quotaAfterReplays.totalGranted).toBe(2);

    // --- Control 2: PostgreSQL Concurrency — Max Cap (`<= 6`) & Atomic Consumption Without Overdraft ---
    const concurrentCapAddr = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    await Promise.all(
      Array.from({ length: 6 }, () =>
        economicsGuard.grantEgressVouchersOnSettlement(concurrentCapAddr, 2)
      )
    );
    const cappedQuota =
      await economicsGuard.getEgressVoucherQuota(concurrentCapAddr);
    expect(cappedQuota.remainingTransfers).toBe(6);

    const concurrentSpendAddr = StellarSdk.StrKey.encodeContract(
      crypto.randomBytes(32)
    );
    await economicsGuard.grantEgressVouchersOnSettlement(
      concurrentSpendAddr,
      2
    );

    const lowRentRegime: economicsGuard.LiveSorobanCostRegime = {
      network: 'testnet',
      fetchedAtMs: Date.now(),
      writeRentRatePer1KbStroops: 1_000n,
      sorobanInclusionP90Stroops: 100n,
      recommendedInclusionBaseFeeStroops: 1_000n,
      avgLiveSorobanStateBytes: 1_000_000_000n,
      sorobanStateTargetSizeBytes: 7_000_000_000n,
      isStateAboveTarget: false,
    };

    const spendOutcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        economicsGuard.consumeEgressVoucherForUsdcTransfer({
          contractId: concurrentSpendAddr,
          amountStroops: 2_500_000n,
          regime: lowRentRegime,
        })
      )
    );
    const fulfilledCount = spendOutcomes.filter(
      (o) => o.status === 'fulfilled'
    ).length;
    const rejectedCount = spendOutcomes.filter(
      (o) =>
        o.status === 'rejected' &&
        (o.reason as { code?: string })?.code === 'USDC_EGRESS_VOUCHER_REQUIRED'
    ).length;
    expect(fulfilledCount).toBe(2);
    expect(rejectedCount).toBe(3);
    const postConcurrentQuota =
      await economicsGuard.getEgressVoucherQuota(concurrentSpendAddr);
    expect(postConcurrentQuota.remainingTransfers).toBe(0);

    // --- Control 3: Authoritative Submit Re-Validation When Preflight Is Bypassed + In-Flight Deduplication ---
    const senderC = StellarSdk.StrKey.encodeContract(crypto.randomBytes(32));
    const validDestG = StellarSdk.Keypair.random().publicKey();
    const noTrustDestG = StellarSdk.Keypair.random().publicKey();
    const otherDestG = StellarSdk.Keypair.random().publicKey();

    const buildTransferFuncAndAuth = (params: {
      from: string;
      to: string;
      amountStroops: bigint;
      authToOverride?: string;
      authAmtOverride?: bigint;
      nonce?: bigint;
    }) => {
      const fn = StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
        new StellarSdk.xdr.InvokeContractArgs({
          contractAddress:
            StellarSdk.Address.fromString(USDC_SAC_ADDR).toScAddress(),
          functionName: 'transfer',
          args: [
            new StellarSdk.Address(params.from).toScVal(),
            new StellarSdk.Address(params.to).toScVal(),
            StellarSdk.nativeToScVal(params.amountStroops, { type: 'i128' }),
          ],
        })
      );
      const auth = new StellarSdk.xdr.SorobanAuthorizationEntry({
        credentials: StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
          new StellarSdk.xdr.SorobanAddressCredentials({
            address: StellarSdk.Address.fromString(params.from).toScAddress(),
            nonce: params.nonce ?? 777n,
            signatureExpirationLedger: 9_999_999,
            signature: StellarSdk.xdr.ScVal.scvBytes(crypto.randomBytes(64)),
          })
        ),
        rootInvocation: new StellarSdk.xdr.SorobanAuthorizedInvocation({
          function:
            StellarSdk.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
              new StellarSdk.xdr.InvokeContractArgs({
                contractAddress:
                  StellarSdk.Address.fromString(USDC_SAC_ADDR).toScAddress(),
                functionName: 'transfer',
                args: [
                  new StellarSdk.Address(params.from).toScVal(),
                  new StellarSdk.Address(
                    params.authToOverride ?? params.to
                  ).toScVal(),
                  StellarSdk.nativeToScVal(
                    params.authAmtOverride ?? params.amountStroops,
                    { type: 'i128' }
                  ),
                ],
              })
            ),
          subInvocations: [],
        }),
      });
      return {
        funcXdr: fn.toXDR('base64'),
        authEntriesXdr: [auth.toXDR('base64')],
      };
    };

    // 3a. Self-transfer (`to === from`) blocked at firewall even if preflight was bypassed
    const selfPayload = buildTransferFuncAndAuth({
      from: senderC,
      to: senderC,
      amountStroops: 5_000_000n,
    });
    await expect(
      validateRelayerFuncAndAuthFirewall(selfPayload)
    ).rejects.toMatchObject({
      code: 'SELF_TRANSFER_REDUNDANT',
      httpStatus: 400,
    });

    // 3b. Signed auth entry recipient/amount mismatch vs transmitted invokeContract args blocked at firewall
    const swappedRecipientPayload = buildTransferFuncAndAuth({
      from: senderC,
      to: otherDestG,
      authToOverride: validDestG,
      amountStroops: 5_000_000n,
    });
    await expect(
      validateRelayerFuncAndAuthFirewall(swappedRecipientPayload)
    ).rejects.toMatchObject({
      code: 'RELAYER_SAC_AUTH_INVOCATION_MISMATCH',
      httpStatus: 403,
    });

    const swappedAmountPayload = buildTransferFuncAndAuth({
      from: senderC,
      to: validDestG,
      amountStroops: 9_000_000n,
      authAmtOverride: 1_000_000n,
    });
    await expect(
      validateRelayerFuncAndAuthFirewall(swappedAmountPayload)
    ).rejects.toMatchObject({
      code: 'RELAYER_SAC_AUTH_INVOCATION_MISMATCH',
      httpStatus: 403,
    });

    // 3c. Authoritative submit re-checks WASM provenance, destination trustline, and vouchers even without preflight
    vi.spyOn(
      economicsGuard,
      'getLiveSorobanCostRegime'
    ).mockResolvedValue(lowRentRegime);

    let mockSenderWasm = 'bb'.repeat(32);
    vi.spyOn(
      smartAccountRegistry,
      'readLiveSmartAccountWebAuthnSignersWithState'
    ).mockImplementation(async () => ({
      isDeployedOnChain: true,
      wasmHashHex: mockSenderWasm,
      latestLedger: 6_524_600,
      signers: [],
    }));
    vi.spyOn(
      testnetAccountHelper,
      'inspectTestnetAccount'
    ).mockImplementation(async (addr: string) => ({
      address: addr,
      accountType: 'classic_g',
      existsOnNetwork: true,
      xlmBalance: '5.0000000',
      hasUsdcTrustline: addr !== noTrustDestG,
      usdcBalance: '0.0000000',
    }));

    const rogueWasmSubmit = buildTransferFuncAndAuth({
      from: senderC,
      to: validDestG,
      amountStroops: 2_500_000n,
      nonce: 101n,
    });
    await expect(
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...rogueWasmSubmit,
        callerContext: 'public_http',
      })
    ).rejects.toMatchObject({
      code: 'RELAYER_SELF_ADMIN_UNVERIFIED_WASM',
      httpStatus: 403,
    });

    mockSenderWasm = smartAccountRegistry.OZ_SMART_ACCOUNT_WASM_V080;

    const noTrustSubmit = buildTransferFuncAndAuth({
      from: senderC,
      to: noTrustDestG,
      amountStroops: 2_500_000n,
      nonce: 102n,
    });
    await expect(
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...noTrustSubmit,
        callerContext: 'public_http',
      })
    ).rejects.toMatchObject({
      code: 'DESTINATION_USDC_TRUSTLINE_MISSING',
      httpStatus: 422,
    });

    const zeroVoucherSubmit = buildTransferFuncAndAuth({
      from: senderC,
      to: validDestG,
      amountStroops: 2_500_000n,
      nonce: 103n,
    });
    await expect(
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...zeroVoucherSubmit,
        callerContext: 'public_http',
      })
    ).rejects.toMatchObject({
      code: 'USDC_EGRESS_VOUCHER_REQUIRED',
      httpStatus: 403,
    });

    // 3d. Duplicate concurrent submissions of the exact same signed `{ func, auth }` payload consume strictly 1 voucher!
    await economicsGuard.grantEgressVouchersOnSettlement(senderC, 2);
    const dedupPayload = buildTransferFuncAndAuth({
      from: senderC,
      to: validDestG,
      amountStroops: 2_500_000n,
      nonce: 104n,
    });
    const fakeOzFetch = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            hash: `oz_dedup_tx_${Date.now()}`,
            ledger: 6_524_610,
            status: 'SUCCESS',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const [r1, r2, r3] = await Promise.all([
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...dedupPayload,
        callerContext: 'public_http',
        ozApiKeyOverride: 'test_oz_key',
        ozFetchOverride: fakeOzFetch,
      }),
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...dedupPayload,
        callerContext: 'public_http',
        ozApiKeyOverride: 'test_oz_key',
        ozFetchOverride: fakeOzFetch,
      }),
      ozRelayerService.sponsorAndSubmitFuncAuth({
        ...dedupPayload,
        callerContext: 'public_http',
        ozApiKeyOverride: 'test_oz_key',
        ozFetchOverride: fakeOzFetch,
      }),
    ]);
    expect(r1.txHash).toBe(r2.txHash);
    expect(r2.txHash).toBe(r3.txHash);
    expect(fakeOzFetch).toHaveBeenCalledTimes(1);
    const afterDedupQuota =
      await economicsGuard.getEgressVoucherQuota(senderC);
    expect(afterDedupQuota.remainingTransfers).toBe(1);

    // --- Control 4: Exact Summary-to-Operation Decimal String & Recipient Binding (Zero Float Drift) ---
    const localStore = new Map<string, string>();
    localStore.set(
      'trama_passkey_session_v1',
      JSON.stringify({
        address: senderC,
        accountType: 'smart_c',
        providerKind: 'passkey_smart_c',
        walletName: 'Passkey',
        credentialId: 'cred_binding_001',
        contextRuleId: 0,
        isDeployedOnChain: true,
        networkPassphrase: StellarSdk.Networks.TESTNET,
      })
    );
    vi.stubGlobal('window', {
      location: { origin: TEST_ORIGIN, hostname: TEST_RP_ID },
      localStorage: {
        getItem: (k: string) => localStore.get(k) ?? null,
        setItem: (k: string, v: string) => localStore.set(k, v),
        removeItem: (k: string) => localStore.delete(k),
      },
    });

    let capturedTransferCall: {
      token: string;
      dest: string;
      amount: unknown;
    } | null = null;
    const bindingAdapter = new PasskeySmartAccountAdapter();
    vi.spyOn(
      bindingAdapter as unknown as {
        ensureKitConnectedForAddress: () => Promise<{
          kit: {
            transfer: (
              token: string,
              dest: string,
              amount: unknown
            ) => Promise<{ success: boolean; hash: string }>;
          };
          session: unknown;
        }>;
      },
      'ensureKitConnectedForAddress'
    ).mockResolvedValue({
      kit: {
        transfer: async (token, dest, amount) => {
          capturedTransferCall = { token, dest, amount };
          return { success: true, hash: 'tx_exact_binding_ok' };
        },
      },
      session: {},
    });

    // Mismatched preflight response MUST reject before `kit.transfer` (`WITHDRAWAL_SUMMARY_MISMATCH`)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            eligible: true,
            destinationAddress: otherDestG,
            amountUsdc: '0.29',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    await expect(
      bindingAdapter.transferUsdcGasless(validDestG, '0.29')
    ).rejects.toMatchObject({
      code: 'WITHDRAWAL_SUMMARY_MISMATCH',
      httpStatus: 409,
    });
    expect(capturedTransferCall).toBeNull();

    // Matching preflight passes exact decimal string `'0.29'` (not float `number`) and exact `validDestG`
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            eligible: true,
            destinationAddress: validDestG,
            amountUsdc: '0.29',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const txOut = await bindingAdapter.transferUsdcGasless(validDestG, '0.29');
    expect(txOut).toBe('tx_exact_binding_ok');
    expect(capturedTransferCall).toEqual({
      token: USDC_SAC_ADDR,
      dest: validDestG,
      amount: 0.29,
    });
  });
});
