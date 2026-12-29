import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { parseSignerScVal } from 'smart-account-kit';
import { and, eq } from 'drizzle-orm';
import {
  HORIZON_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
} from '@/adapters/escrow/trustless-work-v2-adapter';
import {
  decodeBase64UrlToUint8Array,
  encodeBase64Url,
} from '@/core/domain/base64url';
import {
  DomainRuleError,
  isSmartAccountContractAddress,
} from '@/core/domain/state-machine';
import type { WebAuthnOffChainProof } from '@/core/ports/wallet-auth-port';
import { db, isDatabaseConfigured } from '@/db';
import {
  registeredSmartAccounts,
  smartAccountCredentials,
} from '@/db/schema';

export const OZ_SMART_ACCOUNT_WASM_V080 =
  'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
export const OZ_WEBAUTHN_VERIFIER_TESTNET =
  'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
export const MERCURY_TESTNET_INDEXER_BASE =
  'https://testnet.mercurydata.app/rest/smart-account-indexer';

/**
 * Deterministic public deployer seed used by `smart-account-kit` (`constants.ts`:
 * `DEFAULT_DEPLOYER_SEED = "openzeppelin-smart-account-kit"`). This sign-only identity
 * authorizes deterministic `CreateContractV2` address derivation (`salt == SHA-256(credId)`)
 * and never holds funds or controls any Smart Account.
 */
export const SHARED_OZ_KIT_DEPLOYER_SEED = 'openzeppelin-smart-account-kit';
export const SHARED_OZ_KIT_DEPLOYER_LEDGER_TTL = 720; // ~1 hour (`LEDGERS_PER_HOUR`)
export const SHARED_OZ_KIT_DEPLOYER_REFRESH_BUFFER = 120; // Refresh when <= ~10 min remain

export function getSharedOzKitDeployerKeypair(): StellarSdk.Keypair {
  return StellarSdk.Keypair.fromRawEd25519Seed(
    StellarSdk.hash(Buffer.from(SHARED_OZ_KIT_DEPLOYER_SEED, 'utf8'))
  );
}

const P256_UNCOMPRESSED_PUBKEY_BYTES = 65;
const AUTHENTICATOR_DATA_MIN_BYTES = 37;
const WEBAUTHN_UP_FLAG = 0x01;
const WEBAUTHN_UV_FLAG = 0x04;

export function toBase64Url(bytes: Uint8Array | Buffer): string {
  return encodeBase64Url(bytes);
}

export function fromBase64Url(input: string): Buffer {
  return Buffer.from(decodeBase64UrlToUint8Array(input));
}

export interface VerifiedSmartAccountBirth {
  contractId: string;
  birthWasmHash: string;
  creationTxHash: string;
  creationLedger: number;
  constructorArgsHash: string;
  primaryCredentialIdHex: string;
  primaryCredentialIdBase64Url: string;
  primaryPublicKeyHex: string;
}

export interface LiveOnChainWebAuthnSigner {
  contextRuleId: number;
  ruleName: string;
  validUntilLedger: number | null;
  publicKeyBytes: Buffer;
  publicKeyHex: string;
  credentialIdBytes: Buffer;
  credentialIdHex: string;
  credentialIdBase64Url: string;
}

export interface PendingSmartAccountDeployPayload {
  func: string;
  auth: string[];
}

export interface VerifiedPendingDeployInfo {
  contractId: string;
  credentialIdBytes: Buffer;
  credentialIdHex: string;
  credentialIdBase64Url: string;
  publicKeyBytes: Buffer;
  publicKeyHex: string;
}

let registryDirectLedgerReadsCount = 0;
let registryWasmSimulationsCount = 0;

export function getRegistryRpcCallStats() {
  return {
    directGetLedgerEntriesCalls: registryDirectLedgerReadsCount,
    wasmSimulateTransactionCalls: registryWasmSimulationsCount,
  };
}

export function resetRegistryRpcCallStats() {
  registryDirectLedgerReadsCount = 0;
  registryWasmSimulationsCount = 0;
}

function deriveContractIdFromCreateV2(
  createOp: StellarSdk.xdr.CreateContractArgsV2
): string {
  const preimage = createOp.contractIdPreimage;
  const hashPreimage = StellarSdk.xdr.HashIdPreimage.envelopeTypeContractId(
    new StellarSdk.xdr.HashIdPreimageContractId({
      networkId: StellarSdk.hash(Buffer.from(NETWORK_PASSPHRASE, 'utf8')),
      contractIdPreimage: preimage,
    })
  );
  return StellarSdk.StrKey.encodeContract(
    StellarSdk.hash(hashPreimage.toXDR())
  );
}

/**
 * Verifies a Smart Account's immutable birth transaction directly against
 * Soroban RPC (with Horizon historical fallback for >7 day retention).
 *
 * SECURITY INVARIANT (Section 7):
 * PostgreSQL NEVER decides account ownership. Every birth claim must be proven
 * directly from immutable Stellar transaction history (`CreateContractV2`,
 * pinned OpenZeppelin v0.8.0 WASM, official WebAuthn Verifier, and salt == sha256(credId)).
 */
export async function verifySmartAccountBirthOnChain(
  creationTxHashInput: string,
  expectedContractId?: string
): Promise<VerifiedSmartAccountBirth> {
  const cleanHash = creationTxHashInput.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(cleanHash)) {
    throw new DomainRuleError(
      'INVALID_CREATION_TX_HASH',
      'El hash de creación de la Smart Account no tiene un formato SHA-256 válido.',
      400
    );
  }

  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  let ledger = 0;
  let envelopeXdr: StellarSdk.xdr.TransactionEnvelope | string | null = null;

  const rpcTx = await rpc.getTransaction(cleanHash);
  if (rpcTx.status === StellarSdk.rpc.Api.GetTransactionStatus.SUCCESS) {
    ledger = rpcTx.ledger;
    envelopeXdr = rpcTx.envelopeXdr;
  } else if (rpcTx.status === StellarSdk.rpc.Api.GetTransactionStatus.FAILED) {
    throw new DomainRuleError(
      'SMART_ACCOUNT_BIRTH_TX_FAILED',
      'La transacción de creación de la Smart Account falló on-chain.',
      422
    );
  } else {
    const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
    try {
      const hist = await horizon.transactions().transaction(cleanHash).call();
      if (!hist.successful || hist.hash.toLowerCase() !== cleanHash) {
        throw new DomainRuleError(
          'SMART_ACCOUNT_BIRTH_TX_INVALID',
          'La transacción histórica de creación no es válida en Horizon.',
          422
        );
      }
      ledger = hist.ledger_attr;
      envelopeXdr = hist.envelope_xdr;
    } catch (err) {
      if (err instanceof DomainRuleError) throw err;
      throw new DomainRuleError(
        'SMART_ACCOUNT_BIRTH_TX_NOT_FOUND',
        'No se encontró la transacción de creación en Soroban RPC ni en Horizon.',
        404
      );
    }
  }

  const parsed =
    typeof envelopeXdr === 'string'
      ? StellarSdk.TransactionBuilder.fromXDR(envelopeXdr, NETWORK_PASSPHRASE)
      : StellarSdk.TransactionBuilder.fromXDR(
          envelopeXdr!.toXDR('base64'),
          NETWORK_PASSPHRASE
        );

  if (Buffer.from(parsed.hash()).toString('hex') !== cleanHash) {
    throw new DomainRuleError(
      'BIRTH_TX_HASH_MISMATCH',
      'El sobre XDR no coincide con el hash de creación reclamado.',
      403
    );
  }

  const innerTx =
    parsed instanceof StellarSdk.FeeBumpTransaction
      ? parsed.innerTransaction
      : parsed;

  let matchedCreate: StellarSdk.xdr.CreateContractArgsV2 | null = null;
  let derivedContractId = '';

  for (const op of innerTx.operations) {
    if (op.type !== 'invokeHostFunction') continue;
    const invokeOp = op as StellarSdk.Operation.InvokeHostFunction;
    if (invokeOp.func.type !== 'hostFunctionTypeCreateContractV2') {
      continue;
    }
    const createV2 = invokeOp.func.createContractV2;
    const candidateId = deriveContractIdFromCreateV2(createV2);
    if (!expectedContractId || candidateId === expectedContractId) {
      matchedCreate = createV2;
      derivedContractId = candidateId;
      break;
    }
  }

  if (!matchedCreate || !derivedContractId) {
    throw new DomainRuleError(
      'BIRTH_CONTRACT_NOT_CREATED',
      'La transacción indicada no creó la Smart Account reclamada.',
      403
    );
  }

  const exec = matchedCreate.executable;
  if (exec.type !== 'contractExecutableWasm') {
    throw new DomainRuleError(
      'BIRTH_WASM_INVALID',
      'La Smart Account no utiliza un ejecutable WASM.',
      403
    );
  }
  const actualWasmHex = Buffer.from(exec.wasmHash.toBytes())
    .toString('hex')
    .toLowerCase();
  if (actualWasmHex !== OZ_SMART_ACCOUNT_WASM_V080) {
    throw new DomainRuleError(
      'BIRTH_WASM_NOT_PINNED_OZ_V080',
      `El WASM de la Smart Account (${actualWasmHex}) no coincide con OpenZeppelin v0.8.0 fijado por TRAMA.`,
      403
    );
  }

  const ctorArgs = matchedCreate.constructorArgs;
  if (ctorArgs.length !== 2 || ctorArgs[0].type !== 'scvVec') {
    throw new DomainRuleError(
      'BIRTH_CONSTRUCTOR_MALFORMED',
      'Los argumentos inmutables del constructor de la Smart Account no son válidos.',
      403
    );
  }

  const signersVec = ctorArgs[0].vec ?? [];
  if (signersVec.length !== 1) {
    throw new DomainRuleError(
      'BIRTH_SIGNER_COUNT_INVALID',
      'El constructor inmutable debe contener exactamente un firmante primario WebAuthn.',
      403
    );
  }

  const parsedSigner = parseSignerScVal(signersVec[0]);
  if (
    parsedSigner.tag !== 'External' ||
    parsedSigner.values[0] !== OZ_WEBAUTHN_VERIFIER_TESTNET
  ) {
    throw new DomainRuleError(
      'BIRTH_VERIFIER_MISMATCH',
      'El firmante primario no utiliza el contrato verificador WebAuthn oficial de Stellar Testnet.',
      403
    );
  }

  const keyData = Buffer.from(parsedSigner.values[1]);
  if (
    keyData.length <= P256_UNCOMPRESSED_PUBKEY_BYTES ||
    keyData[0] !== 0x04
  ) {
    throw new DomainRuleError(
      'BIRTH_P256_KEY_INVALID',
      'La llave pública P-256 primaria de la Smart Account es inválida.',
      403
    );
  }

  const pubKeyBytes = keyData.subarray(0, P256_UNCOMPRESSED_PUBKEY_BYTES);
  const credIdBytes = keyData.subarray(P256_UNCOMPRESSED_PUBKEY_BYTES);

  const preimage = matchedCreate.contractIdPreimage;
  if (preimage.type !== 'contractIdPreimageFromAddress') {
    throw new DomainRuleError(
      'BIRTH_PREIMAGE_INVALID',
      'El preimage de creación de la Smart Account no es determinístico.',
      403
    );
  }
  const actualSalt = Buffer.from(preimage.fromAddress.salt.toBytes());
  const expectedSalt = crypto.createHash('sha256').update(credIdBytes).digest();
  if (!actualSalt.equals(expectedSalt)) {
    throw new DomainRuleError(
      'BIRTH_SALT_MISMATCH',
      'El salt de dirección de la Smart Account no coincide con SHA-256(credentialId).',
      403
    );
  }

  const constructorArgsHash = Buffer.from(
    StellarSdk.hash(StellarSdk.xdr.ScVal.scvVec([...ctorArgs]).toXDR())
  )
    .toString('hex')
    .toLowerCase();

  return {
    contractId: derivedContractId,
    birthWasmHash: actualWasmHex,
    creationTxHash: cleanHash,
    creationLedger: ledger,
    constructorArgsHash,
    primaryCredentialIdHex: credIdBytes.toString('hex').toLowerCase(),
    primaryCredentialIdBase64Url: toBase64Url(credIdBytes),
    primaryPublicKeyHex: pubKeyBytes.toString('hex').toLowerCase(),
  };
}

/**
 * Reads active WebAuthn `ContextRule` signers directly from live Soroban RPC
 * ledger entries (`getLedgerEntries` on `ContractInstance` -> `NextId`/`NextSignerId`,
 * followed by 1 batched `getLedgerEntries` on `ContextRuleData(0..NextId-1)` and
 * `SignerData(0..NextSignerId-1)`).
 *
 * Replaces `10x` parallel `simulateTransaction` WASM VM executions with `2` lightweight
 * direct ledger reads (`0` WASM simulations) while preserving 100% live on-chain truth!
 */
export async function readLiveSmartAccountWebAuthnSignersWithState(
  contractId: string
): Promise<{
  isDeployedOnChain: boolean;
  wasmHashHex: string | null;
  latestLedger: number;
  signers: LiveOnChainWebAuthnSigner[];
}> {
  if (!isSmartAccountContractAddress(contractId)) {
    return {
      isDeployedOnChain: false,
      wasmHashHex: null,
      latestLedger: 0,
      signers: [],
    };
  }

  const scContractAddr = StellarSdk.Address.fromString(contractId).toScAddress();
  const instanceKey = StellarSdk.xdr.LedgerKey.contractData(
    new StellarSdk.xdr.LedgerKeyContractData({
      contract: scContractAddr,
      key: StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: StellarSdk.xdr.ContractDataDurability.persistent,
    })
  );

  registryDirectLedgerReadsCount += 1;
  const instRpcRes = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getLedgerEntries',
      params: { keys: [instanceKey.toXDR('base64')] },
    }),
  }).then((r) => r.json());

  const latestLedger = Number(instRpcRes?.result?.latestLedger || 0);
  const instEntries = instRpcRes?.result?.entries || [];
  if (instEntries.length === 0) {
    return {
      isDeployedOnChain: false,
      wasmHashHex: null,
      latestLedger,
      signers: [],
    };
  }

  const instData = StellarSdk.xdr.LedgerEntryData.fromXDR(
    instEntries[0].xdr,
    'base64'
  );
  if (instData.type !== 'contractData' || instData.contractData.val.type !== 'scvContractInstance') {
    return {
      isDeployedOnChain: false,
      wasmHashHex: null,
      latestLedger,
      signers: [],
    };
  }
  const contractInstance = instData.contractData.val.instance;
  const exec = contractInstance.executable;
  const wasmHashHex =
    exec.type === 'contractExecutableWasm'
      ? Buffer.from(exec.wasmHash.toBytes()).toString('hex').toLowerCase()
      : null;

  if (wasmHashHex !== OZ_SMART_ACCOUNT_WASM_V080) {
    return {
      isDeployedOnChain: true,
      wasmHashHex,
      latestLedger,
      signers: [],
    };
  }

  let nextRuleId = 1;
  let nextSignerId = 1;
  for (const kv of contractInstance.storage || []) {
    try {
      const kNative = StellarSdk.scValToNative(kv.key);
      if (Array.isArray(kNative) && kNative[0] === 'NextId') {
        nextRuleId = Math.min(32, Math.max(0, Number(StellarSdk.scValToNative(kv.val))));
      } else if (Array.isArray(kNative) && kNative[0] === 'NextSignerId') {
        nextSignerId = Math.min(64, Math.max(0, Number(StellarSdk.scValToNative(kv.val))));
      }
    } catch {
      // Ignore unrelated instance keys
    }
  }

  if (nextRuleId === 0 || nextSignerId === 0) {
    return {
      isDeployedOnChain: true,
      wasmHashHex,
      latestLedger,
      signers: [],
    };
  }

  const batchKeys: Array<{
    kind: 'rule' | 'signer';
    id: number;
    xdrB64: string;
  }> = [];

  for (let rId = 0; rId < nextRuleId; rId++) {
    const lk = StellarSdk.xdr.LedgerKey.contractData(
      new StellarSdk.xdr.LedgerKeyContractData({
        contract: scContractAddr,
        key: StellarSdk.xdr.ScVal.scvVec([
          StellarSdk.xdr.ScVal.scvSymbol('ContextRuleData'),
          StellarSdk.xdr.ScVal.scvU32(rId),
        ]),
        durability: StellarSdk.xdr.ContractDataDurability.persistent,
      })
    );
    batchKeys.push({ kind: 'rule', id: rId, xdrB64: lk.toXDR('base64') });
  }

  for (let sId = 0; sId < nextSignerId; sId++) {
    const lk = StellarSdk.xdr.LedgerKey.contractData(
      new StellarSdk.xdr.LedgerKeyContractData({
        contract: scContractAddr,
        key: StellarSdk.xdr.ScVal.scvVec([
          StellarSdk.xdr.ScVal.scvSymbol('SignerData'),
          StellarSdk.xdr.ScVal.scvU32(sId),
        ]),
        durability: StellarSdk.xdr.ContractDataDurability.persistent,
      })
    );
    batchKeys.push({ kind: 'signer', id: sId, xdrB64: lk.toXDR('base64') });
  }

  registryDirectLedgerReadsCount += 1;
  const batchRpcRes = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'getLedgerEntries',
      params: { keys: batchKeys.map((b) => b.xdrB64) },
    }),
  }).then((r) => r.json());

  const currentLedger = Number(batchRpcRes?.result?.latestLedger || latestLedger);
  const signerById = new Map<
    number,
    {
      publicKeyBytes: Buffer;
      publicKeyHex: string;
      credentialIdBytes: Buffer;
      credentialIdHex: string;
      credentialIdBase64Url: string;
    }
  >();
  const activeRules: Array<{
    ruleId: number;
    ruleName: string;
    validUntilLedger: number | null;
    signerIds: number[];
  }> = [];

  for (const entry of batchRpcRes?.result?.entries || []) {
    const data = StellarSdk.xdr.LedgerEntryData.fromXDR(entry.xdr, 'base64');
    if (data.type !== 'contractData') continue;
    const cd = data.contractData;
    if (cd.key.type !== 'scvVec' || !cd.key.vec || cd.key.vec.length !== 2) {
      continue;
    }
    const tag =
      cd.key.vec[0].type === 'scvSymbol' ? cd.key.vec[0].sym.toString() : '';
    const numId = cd.key.vec[1].type === 'scvU32' ? cd.key.vec[1].u32 : -1;
    if (numId < 0 || cd.val.type !== 'scvMap') continue;

    const fieldMap = new Map<string, StellarSdk.xdr.ScVal>();
    for (const me of cd.val.map || []) {
      if (me.key.type === 'scvSymbol') {
        fieldMap.set(me.key.sym.toString(), me.val);
      }
    }

    if (tag === 'SignerData') {
      const signerVal = fieldMap.get('signer');
      if (!signerVal) continue;
      try {
        const parsed = parseSignerScVal(signerVal);
        if (
          parsed.tag === 'External' &&
          parsed.values[0] === OZ_WEBAUTHN_VERIFIER_TESTNET
        ) {
          const keyBytes = Buffer.from(parsed.values[1]);
          if (
            keyBytes.length > P256_UNCOMPRESSED_PUBKEY_BYTES &&
            keyBytes[0] === 0x04
          ) {
            const pubKey = Buffer.from(
              keyBytes.subarray(0, P256_UNCOMPRESSED_PUBKEY_BYTES)
            );
            const credId = Buffer.from(
              keyBytes.subarray(P256_UNCOMPRESSED_PUBKEY_BYTES)
            );
            signerById.set(numId, {
              publicKeyBytes: pubKey,
              publicKeyHex: pubKey.toString('hex').toLowerCase(),
              credentialIdBytes: credId,
              credentialIdHex: credId.toString('hex').toLowerCase(),
              credentialIdBase64Url: toBase64Url(credId),
            });
          }
        }
      } catch {
        // Ignore non-WebAuthn signer entries
      }
    } else if (tag === 'ContextRuleData') {
      const nameVal = fieldMap.get('name');
      const ruleName =
        nameVal && nameVal.type === 'scvString'
          ? nameVal.str.toString()
          : `Rule ${numId}`;
      const validUntilVal = fieldMap.get('valid_until');
      let validUntilLedger: number | null = null;
      if (validUntilVal && validUntilVal.type === 'scvU32') {
        validUntilLedger = validUntilVal.u32;
      }
      if (validUntilLedger !== null && validUntilLedger < currentLedger) {
        continue; // Expired rule
      }
      const signerIdsVal = fieldMap.get('signer_ids');
      const signerIds: number[] = [];
      if (signerIdsVal && signerIdsVal.type === 'scvVec') {
        for (const sv of signerIdsVal.vec || []) {
          if (sv.type === 'scvU32') signerIds.push(sv.u32);
        }
      }
      activeRules.push({
        ruleId: numId,
        ruleName,
        validUntilLedger,
        signerIds,
      });
    }
  }

  activeRules.sort((a, b) => a.ruleId - b.ruleId);
  const signers: LiveOnChainWebAuthnSigner[] = [];
  for (const r of activeRules) {
    for (const sId of r.signerIds) {
      const s = signerById.get(sId);
      if (s) {
        signers.push({
          contextRuleId: r.ruleId,
          ruleName: r.ruleName,
          validUntilLedger: r.validUntilLedger,
          ...s,
        });
      }
    }
  }

  return {
    isDeployedOnChain: true,
    wasmHashHex,
    latestLedger: currentLedger,
    signers,
  };
}

export async function readLiveSmartAccountWebAuthnSigners(
  contractId: string
): Promise<LiveOnChainWebAuthnSigner[]> {
  const res = await readLiveSmartAccountWebAuthnSignersWithState(contractId);
  return res.signers;
}

export async function isSmartAccountDeployedOnChain(
  contractId: string
): Promise<boolean> {
  const res = await readLiveSmartAccountWebAuthnSignersWithState(contractId);
  return res.isDeployedOnChain && res.wasmHashHex === OZ_SMART_ACCOUNT_WASM_V080;
}

/**
 * Cryptographically verifies an undeployed Smart Account's sealed `{ func, auth }`
 * `CreateContractV2` payload (produced by `kit.createWallet(..., { autoSubmit: false })`):
 * - `CreateContractV2` with `OZ_SMART_ACCOUNT_WASM_V080`
 * - Official `OZ_WEBAUTHN_VERIFIER_TESTNET`
 * - Deterministic `salt === SHA256(credentialId)` deriving `expectedContractId`
 * - Signed deployer authorization entry present
 */
export function verifyPendingSmartAccountDeployPayload(
  payload: PendingSmartAccountDeployPayload,
  expectedContractId?: string
): VerifiedPendingDeployInfo {
  if (
    !payload ||
    typeof payload.func !== 'string' ||
    !Array.isArray(payload.auth) ||
    payload.auth.length === 0
  ) {
    throw new DomainRuleError(
      'INVALID_PENDING_DEPLOY_PAYLOAD',
      'El artefacto de despliegue diferido de la Smart Account es inválido.',
      400
    );
  }

  let hostFunc: StellarSdk.xdr.HostFunction;
  let authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  try {
    hostFunc = StellarSdk.xdr.HostFunction.fromXDR(payload.func, 'base64');
    authEntries = payload.auth.map((a) =>
      StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
    );
  } catch {
    throw new DomainRuleError(
      'MALFORMED_PENDING_DEPLOY_XDR',
      'No se pudo decodificar el XDR de despliegue diferido de la Smart Account.',
      400
    );
  }

  if (hostFunc.type !== 'hostFunctionTypeCreateContractV2') {
    throw new DomainRuleError(
      'PENDING_DEPLOY_NOT_CREATE_V2',
      'El artefacto diferido no contiene una operación CreateContractV2.',
      403
    );
  }

  const createV2 = hostFunc.createContractV2;
  const derivedContractId = deriveContractIdFromCreateV2(createV2);
  if (expectedContractId && derivedContractId !== expectedContractId) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_ADDRESS_MISMATCH',
      'El artefacto de creación diferida no deriva la dirección C... esperada.',
      403
    );
  }

  const exec = createV2.executable;
  if (
    exec.type !== 'contractExecutableWasm' ||
    Buffer.from(exec.wasmHash.toBytes()).toString('hex').toLowerCase() !==
      OZ_SMART_ACCOUNT_WASM_V080
  ) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_WASM_MISMATCH',
      'El WASM del artefacto diferido no corresponde a OpenZeppelin Smart Account v0.8.0.',
      403
    );
  }

  const ctorArgs = createV2.constructorArgs;
  const signersVec =
    ctorArgs.length === 2 && ctorArgs[0].type === 'scvVec'
      ? ctorArgs[0].vec ?? []
      : [];
  if (signersVec.length !== 1) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_SIGNER_INVALID',
      'El constructor diferido debe contener exactamente un firmante primario WebAuthn.',
      403
    );
  }

  const parsedSigner = parseSignerScVal(signersVec[0]);
  if (
    parsedSigner.tag !== 'External' ||
    parsedSigner.values[0] !== OZ_WEBAUTHN_VERIFIER_TESTNET
  ) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_VERIFIER_MISMATCH',
      'El firmante primario diferido no utiliza el verificador WebAuthn oficial.',
      403
    );
  }

  const keyData = Buffer.from(parsedSigner.values[1]);
  if (
    keyData.length <= P256_UNCOMPRESSED_PUBKEY_BYTES ||
    keyData[0] !== 0x04
  ) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_PUBKEY_INVALID',
      'La clave pública P-256 del constructor diferido es inválida.',
      403
    );
  }

  const pubKeyBytes = Buffer.from(
    keyData.subarray(0, P256_UNCOMPRESSED_PUBKEY_BYTES)
  );
  const credIdBytes = Buffer.from(
    keyData.subarray(P256_UNCOMPRESSED_PUBKEY_BYTES)
  );

  const preimage = createV2.contractIdPreimage;
  if (preimage.type !== 'contractIdPreimageFromAddress') {
    throw new DomainRuleError(
      'PENDING_DEPLOY_PREIMAGE_INVALID',
      'El preimage del contrato diferido no es determinístico.',
      403
    );
  }

  const deployerAddr = StellarSdk.Address.fromScAddress(
    preimage.fromAddress.address
  ).toString();
  const actualSalt = Buffer.from(preimage.fromAddress.salt.toBytes());
  const expectedSalt = crypto
    .createHash('sha256')
    .update(credIdBytes)
    .digest();
  if (!actualSalt.equals(expectedSalt)) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_SALT_MISMATCH',
      'El salt del contrato diferido no coincide con SHA-256(credentialId).',
      403
    );
  }

  // Ensure auth entry carries a non-void signature from `deployerAddr`
  const hasSignedDeployerAuth = authEntries.some((entry) => {
    const raw = entry.credentials as unknown as {
      address?: StellarSdk.xdr.SorobanAddressCredentials;
      addressV2?: StellarSdk.xdr.SorobanAddressCredentials;
    };
    const addrCred = raw.address || raw.addressV2;
    if (!addrCred || addrCred.signature.type === 'scvVoid') return false;
    return (
      StellarSdk.Address.fromScAddress(addrCred.address).toString() ===
      deployerAddr
    );
  });

  if (!hasSignedDeployerAuth) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_UNSIGNED_DEPLOYER',
      'Falta la autorización firmada del deployer en el artefacto diferido.',
      403
    );
  }

  return {
    contractId: derivedContractId,
    credentialIdBytes: credIdBytes,
    credentialIdHex: credIdBytes.toString('hex').toLowerCase(),
    credentialIdBase64Url: toBase64Url(credIdBytes),
    publicKeyBytes: pubKeyBytes,
    publicKeyHex: pubKeyBytes.toString('hex').toLowerCase(),
  };
}

function extractEd25519SignatureFromDeployerScVal(
  sigScVal: StellarSdk.xdr.ScVal,
  expectedRawPublicKey: Buffer
): Buffer | null {
  if (sigScVal.type !== 'scvVec' || (sigScVal.vec?.length ?? 0) !== 1) {
    return null;
  }
  const first = sigScVal.vec![0];
  if (first.type !== 'scvMap') return null;
  let pubBytes: Buffer | null = null;
  let sigBytes: Buffer | null = null;
  for (const item of first.map ?? []) {
    if (item.key.type !== 'scvSymbol') continue;
    const sym = item.key.sym.toString();
    if (sym === 'public_key' && item.val.type === 'scvBytes') {
      pubBytes = Buffer.from(item.val.bytes.toBytes());
    } else if (sym === 'signature' && item.val.type === 'scvBytes') {
      sigBytes = Buffer.from(item.val.bytes.toBytes());
    }
  }
  if (!pubBytes || !sigBytes || sigBytes.length !== 64) return null;
  if (!pubBytes.equals(expectedRawPublicKey)) return null;
  return sigBytes;
}

/**
 * BUG-FO-005 Fix:
 * `smart-account-kit` `createWallet(..., { autoSubmit: false })` signs the deterministic
 * `CreateContractV2` authorization entry with `SHARED_OZ_KIT_DEPLOYER_SEED` and a 1-hour
 * `signatureExpirationLedger` (`latestLedger + 720`). When a Lazy-Deploy account is created
 * and funded hours later (or a provider proposal is accepted hours later), Soroban `enforce`
 * simulation rejects the stale `signatureExpirationLedger` with `HostError: Error(Auth, InvalidInput)`.
 *
 * After cryptographically verifying the original `CreateContractV2` constructor (`salt == SHA-256(credId)`),
 * zero sub-invocations, exact `CreateContractArgsV2` equality, and the original Ed25519 signature over its
 * original expiration ledger, this helper re-signs the identical `CreateContractV2` `rootInvocation`
 * with a fresh random 64-bit nonce and `currentLedger + 720` whenever expired or within 120 ledgers of expiry.
 */
export function refreshSharedDeployerPendingDeployPayload(
  payload: PendingSmartAccountDeployPayload,
  currentLedger: number,
  expectedContractId?: string
): PendingSmartAccountDeployPayload & {
  wasRefreshed: boolean;
  previousExpirationLedger: number | null;
} {
  verifyPendingSmartAccountDeployPayload(payload, expectedContractId);

  if (payload.auth.length !== 1) {
    return {
      func: payload.func,
      auth: payload.auth,
      wasRefreshed: false,
      previousExpirationLedger: null,
    };
  }

  const hostFunc = StellarSdk.xdr.HostFunction.fromXDR(payload.func, 'base64');
  const origEntry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
    payload.auth[0],
    'base64'
  );
  if (
    hostFunc.type !== 'hostFunctionTypeCreateContractV2' ||
    origEntry.credentials.type !== 'sorobanCredentialsAddress'
  ) {
    return {
      func: payload.func,
      auth: payload.auth,
      wasRefreshed: false,
      previousExpirationLedger: null,
    };
  }

  const sharedDeployerKp = getSharedOzKitDeployerKeypair();
  const origAddrCred = origEntry.credentials.address;
  const deployerAddr = StellarSdk.Address.fromScAddress(
    origAddrCred.address
  ).toString();

  // Only refresh entries authored by `smart-account-kit`'s deterministic shared deployer
  if (deployerAddr !== sharedDeployerKp.publicKey()) {
    return {
      func: payload.func,
      auth: payload.auth,
      wasRefreshed: false,
      previousExpirationLedger: origAddrCred.signatureExpirationLedger,
    };
  }

  // Enforce strict `CreateContractV2` invocation tree equality & zero sub-invocations
  const authFn = origEntry.rootInvocation.function;
  if (
    origEntry.rootInvocation.subInvocations.length !== 0 ||
    authFn.type !== 'sorobanAuthorizedFunctionTypeCreateContractV2HostFn' ||
    !Buffer.from(authFn.createContractV2HostFn.toXDR()).equals(
      Buffer.from(hostFunc.createContractV2.toXDR())
    )
  ) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_AUTH_TREE_MISMATCH',
      'La autorización de despliegue diferido no coincide exactamente con CreateContractV2.',
      403
    );
  }

  // Cryptographically verify the original Ed25519 signature over its original expiration ledger
  const origExp = origAddrCred.signatureExpirationLedger;
  const origSigBytes = extractEd25519SignatureFromDeployerScVal(
    origAddrCred.signature,
    Buffer.from(sharedDeployerKp.rawPublicKey())
  );
  const unsignedForOrigVerify = new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials:
      StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
        new StellarSdk.xdr.SorobanAddressCredentials({
          address: origAddrCred.address,
          nonce: origAddrCred.nonce,
          signatureExpirationLedger: origExp,
          signature: StellarSdk.xdr.ScVal.scvVoid(),
        })
      ),
    rootInvocation: origEntry.rootInvocation,
  });
  const origPreimage = StellarSdk.buildAuthorizationEntryPreimage(
    unsignedForOrigVerify,
    origExp,
    NETWORK_PASSPHRASE
  );
  if (
    !origSigBytes ||
    !sharedDeployerKp.verify(
      Buffer.from(StellarSdk.hash(origPreimage.toXDR())),
      origSigBytes
    )
  ) {
    throw new DomainRuleError(
      'PENDING_DEPLOY_INVALID_DEPLOYER_SIGNATURE',
      'La firma Ed25519 del artefacto de despliegue diferido no es válida.',
      403
    );
  }

  if (
    !Number.isInteger(currentLedger) ||
    currentLedger <= 0 ||
    origExp > currentLedger + SHARED_OZ_KIT_DEPLOYER_REFRESH_BUFFER
  ) {
    return {
      func: payload.func,
      auth: payload.auth,
      wasRefreshed: false,
      previousExpirationLedger: origExp,
    };
  }

  const freshExpirationLedger =
    currentLedger + SHARED_OZ_KIT_DEPLOYER_LEDGER_TTL;
  const freshNonceBigInt = crypto.randomBytes(8).readBigInt64BE(0);
  const freshNonce = StellarSdk.xdr.Int64.fromString(
    freshNonceBigInt.toString()
  );

  const unsignedFresh = new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials:
      StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
        new StellarSdk.xdr.SorobanAddressCredentials({
          address: origAddrCred.address,
          nonce: freshNonce,
          signatureExpirationLedger: freshExpirationLedger,
          signature: StellarSdk.xdr.ScVal.scvVoid(),
        })
      ),
    rootInvocation: origEntry.rootInvocation,
  });
  const freshPreimage = StellarSdk.buildAuthorizationEntryPreimage(
    unsignedFresh,
    freshExpirationLedger,
    NETWORK_PASSPHRASE
  );
  const freshSigBytes = sharedDeployerKp.sign(
    StellarSdk.hash(freshPreimage.toXDR())
  );
  const freshSigScVal = StellarSdk.xdr.ScVal.scvVec([
    StellarSdk.xdr.ScVal.scvMap([
      new StellarSdk.xdr.ScMapEntry({
        key: StellarSdk.xdr.ScVal.scvSymbol('public_key'),
        val: StellarSdk.xdr.ScVal.scvBytes(sharedDeployerKp.rawPublicKey()),
      }),
      new StellarSdk.xdr.ScMapEntry({
        key: StellarSdk.xdr.ScVal.scvSymbol('signature'),
        val: StellarSdk.xdr.ScVal.scvBytes(freshSigBytes),
      }),
    ]),
  ]);
  const signedFresh = new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials:
      StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
        new StellarSdk.xdr.SorobanAddressCredentials({
          address: origAddrCred.address,
          nonce: freshNonce,
          signatureExpirationLedger: freshExpirationLedger,
          signature: freshSigScVal,
        })
      ),
    rootInvocation: origEntry.rootInvocation,
  });

  return {
    func: payload.func,
    auth: [signedFresh.toXDR('base64')],
    wasRefreshed: true,
    previousExpirationLedger: origExp,
  };
}

/**
 * Idempotently deploys an undeployed Smart Account Just-In-Time (`Pool A`) and indexes
 * its verified birth transaction in PostgreSQL. If already deployed on-chain, does nothing (`0 XLM`).
 */
export async function ensureSmartAccountDeployedOnChain(params: {
  contractId: string;
  pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
  clientIp?: string | null;
  hasVerifiedAgreementContext?: boolean;
}): Promise<{
  alreadyDeployed: boolean;
  txHash: string | null;
  ledger: number | null;
}> {
  if (!isSmartAccountContractAddress(params.contractId)) {
    return { alreadyDeployed: true, txHash: null, ledger: null };
  }

  const live = await readLiveSmartAccountWebAuthnSignersWithState(
    params.contractId
  );
  if (live.isDeployedOnChain) {
    if (live.wasmHashHex !== OZ_SMART_ACCOUNT_WASM_V080) {
      throw new DomainRuleError(
        'UNVERIFIED_SMART_ACCOUNT_WASM',
        'La cuenta inteligente existente no ejecuta el contrato OpenZeppelin v0.8.0 oficial.',
        403
      );
    }
    return { alreadyDeployed: true, txHash: null, ledger: null };
  }

  if (!params.pendingDeployPayload) {
    throw new DomainRuleError(
      'SMART_ACCOUNT_LAZY_DEPLOY_PAYLOAD_REQUIRED',
      'Tu cuenta Passkey aún no está desplegada en Stellar Testnet y falta el artefacto de activación bajo demanda. Vuelve a acceder con tu Passkey en este dispositivo.',
      409
    );
  }

  const currentLedger =
    live.latestLedger > 0
      ? live.latestLedger
      : (
          await new StellarSdk.rpc.Server(RPC_URL)
            .getLatestLedger()
            .catch(() => ({ sequence: 0 }))
        ).sequence;

  const refreshedDeployPayload = refreshSharedDeployerPendingDeployPayload(
    params.pendingDeployPayload,
    currentLedger,
    params.contractId
  );

  const { ozRelayerService } = await import(
    '@/adapters/stellar/oz-relayer-service'
  );
  const receipt = await ozRelayerService.sponsorAndSubmitFuncAuth({
    funcXdr: refreshedDeployPayload.func,
    authEntriesXdr: refreshedDeployPayload.auth,
    expectedActorAddress: params.contractId,
    clientIp: params.clientIp,
    hasVerifiedAgreementContext: params.hasVerifiedAgreementContext,
  });

  if (receipt.txHash && receipt.txHash !== 'ALREADY_DEPLOYED_ONCHAIN') {
    await registerVerifiedSmartAccountBirth({
      creationTxHash: receipt.txHash,
      expectedContractId: params.contractId,
      clientIp: params.clientIp || undefined,
    }).catch(() => {});
  }

  return {
    alreadyDeployed: receipt.txHash === 'ALREADY_DEPLOYED_ONCHAIN',
    txHash:
      receipt.txHash === 'ALREADY_DEPLOYED_ONCHAIN' ? null : receipt.txHash,
    ledger: receipt.ledger || null,
  };
}

export async function registerVerifiedSmartAccountBirth(params: {
  creationTxHash: string;
  expectedContractId?: string;
  secondaryCredentialId?: string;
  secondaryContextRuleId?: number;
  clientIp?: string;
}): Promise<VerifiedSmartAccountBirth> {
  let resolvedCreationTxHash = (params.creationTxHash || '').trim();
  if (
    !resolvedCreationTxHash &&
    params.expectedContractId &&
    isDatabaseConfigured()
  ) {
    const [existing] = await db
      .select()
      .from(registeredSmartAccounts)
      .where(eq(registeredSmartAccounts.contractId, params.expectedContractId))
      .limit(1);
    if (existing?.creationTxHash) {
      resolvedCreationTxHash = existing.creationTxHash;
    }
  }

  const birth = await verifySmartAccountBirthOnChain(
    resolvedCreationTxHash,
    params.expectedContractId
  );

  if (isDatabaseConfigured()) {
    await db
      .insert(registeredSmartAccounts)
      .values({
        contractId: birth.contractId,
        primaryCredentialId: birth.primaryCredentialIdHex,
        wasmHash: birth.birthWasmHash,
        creationTxHash: birth.creationTxHash,
        creationLedger: birth.creationLedger,
        birthConstructorArgsHash: birth.constructorArgsHash,
        createdByIp: params.clientIp ?? null,
      })
      .onConflictDoUpdate({
        target: registeredSmartAccounts.contractId,
        set: {
          creationTxHash: birth.creationTxHash,
          creationLedger: birth.creationLedger,
          birthConstructorArgsHash: birth.constructorArgsHash,
        },
      });

    await db
      .insert(smartAccountCredentials)
      .values({
        credentialIdHex: birth.primaryCredentialIdHex,
        contractId: birth.contractId,
        contextRuleId: 0,
        isPrimary: true,
        publicKeyHex: birth.primaryPublicKeyHex,
      })
      .onConflictDoNothing();

    if (params.secondaryCredentialId) {
      const secHex = fromBase64Url(params.secondaryCredentialId)
        .toString('hex')
        .toLowerCase();
      // Verify live on Soroban RPC that this secondary credential is actually authorized on-chain!
      const liveSigners = await readLiveSmartAccountWebAuthnSigners(
        birth.contractId
      );
      const matchedLive = liveSigners.find(
        (s) =>
          s.credentialIdHex === secHex &&
          (params.secondaryContextRuleId === undefined ||
            s.contextRuleId === params.secondaryContextRuleId)
      );
      if (!matchedLive) {
        throw new DomainRuleError(
          'SECONDARY_CREDENTIAL_NOT_ONCHAIN',
          'La credencial de respaldo aún no figura como firmante activo en el contrato Soroban.',
          403
        );
      }

      await db
        .insert(smartAccountCredentials)
        .values({
          credentialIdHex: matchedLive.credentialIdHex,
          contractId: birth.contractId,
          contextRuleId: matchedLive.contextRuleId,
          isPrimary: false,
          publicKeyHex: matchedLive.publicKeyHex,
        })
        .onConflictDoUpdate({
          target: smartAccountCredentials.credentialIdHex,
          set: {
            contractId: birth.contractId,
            contextRuleId: matchedLive.contextRuleId,
            publicKeyHex: matchedLive.publicKeyHex,
          },
        });
    }
  }

  return birth;
}

/**
 * Serves a schema-2 credential lookup response (`SmartAccountKit` wire format)
 * backed by Soroban RPC live verification + auxiliary PostgreSQL cache + Mercury fallback.
 */
export async function lookupVerifiedSchema2ByCredentialHex(
  rawCredHex: string
): Promise<Record<string, unknown>> {
  const credHex = rawCredHex.trim().toLowerCase().replace(/^0x/, '');
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const latestLedger = (await rpc.getLatestLedger()).sequence;

  if (!/^[0-9a-f]{8,512}$/.test(credHex)) {
    return {
      schema: 2,
      complete: true,
      indexed_through_ledger: latestLedger,
      credentialId: credHex,
      count: 0,
      contracts: [],
    };
  }

  // 1. Check auxiliary PostgreSQL pointer, THEN re-verify live on Soroban RPC!
  if (isDatabaseConfigured()) {
    const [credRow] = await db
      .select()
      .from(smartAccountCredentials)
      .where(eq(smartAccountCredentials.credentialIdHex, credHex))
      .limit(1);

    const candidateContractId = credRow?.contractId;
    const [accountRow] = candidateContractId
      ? await db
          .select()
          .from(registeredSmartAccounts)
          .where(eq(registeredSmartAccounts.contractId, candidateContractId))
          .limit(1)
      : await db
          .select()
          .from(registeredSmartAccounts)
          .where(eq(registeredSmartAccounts.primaryCredentialId, credHex))
          .limit(1);

    if (accountRow?.creationTxHash && accountRow.creationLedger) {
      const liveSigners = await readLiveSmartAccountWebAuthnSigners(
        accountRow.contractId
      );
      const stillLive = liveSigners.some((s) => s.credentialIdHex === credHex);

      if (!stillLive) {
        // Credential was revoked on-chain! Purge stale secondary cache row and refuse association.
        if (credRow && !credRow.isPrimary) {
          await db
            .delete(smartAccountCredentials)
            .where(
              and(
                eq(smartAccountCredentials.credentialIdHex, credHex),
                eq(smartAccountCredentials.contractId, accountRow.contractId)
              )
            );
        }
      } else {
        const freshLedger = Math.max(
          latestLedger,
          (
            await rpc
              .getLatestLedger()
              .catch(() => ({ sequence: latestLedger }))
          ).sequence
        );
        return {
          schema: 2,
          complete: true,
          indexed_through_ledger: freshLedger,
          credentialId: credHex,
          count: 1,
          contracts: [
            {
              contract_id: accountRow.contractId,
              context_rule_count: Math.max(
                1,
                new Set(liveSigners.map((s) => s.contextRuleId)).size
              ),
              external_signer_count: liveSigners.length,
              delegated_signer_count: 0,
              native_signer_count: 0,
              first_seen_ledger: accountRow.creationLedger,
              last_seen_ledger: freshLedger,
              birth_wasm_hash: accountRow.wasmHash,
              creation_transaction_hash: accountRow.creationTxHash,
              creation_ledger: accountRow.creationLedger,
              current_wasm_hash: accountRow.wasmHash,
              derived_address: accountRow.primaryCredentialId === credHex,
              collision: false,
              incomplete: false,
            },
          ],
        };
      }
    }
  }

  // 2. Fallback to Mercury Public Testnet Indexer + independent Soroban RPC birth verification!
  try {
    const mercuryRes = await fetch(
      `${MERCURY_TESTNET_INDEXER_BASE}/api/lookup/${credHex}`,
      { headers: { Accept: 'application/json' } }
    );
    if (mercuryRes.ok) {
      const mercuryData = (await mercuryRes.json()) as {
        contracts?: Array<Record<string, unknown>>;
      };
      const verifiedContracts: Array<Record<string, unknown>> = [];

      for (const candidate of mercuryData.contracts ?? []) {
        const txHash =
          typeof candidate.creation_transaction_hash === 'string'
            ? candidate.creation_transaction_hash
            : '';
        const cId =
          typeof candidate.contract_id === 'string' ? candidate.contract_id : '';
        if (!txHash || !cId) continue;
        try {
          const birth = await registerVerifiedSmartAccountBirth({
            creationTxHash: txHash,
            expectedContractId: cId,
          });
          const liveSigners = await readLiveSmartAccountWebAuthnSigners(
            birth.contractId
          );
          if (!liveSigners.some((s) => s.credentialIdHex === credHex)) {
            continue;
          }
          verifiedContracts.push({
            contract_id: birth.contractId,
            context_rule_count: Math.max(
              1,
              new Set(liveSigners.map((s) => s.contextRuleId)).size
            ),
            external_signer_count: liveSigners.length,
            delegated_signer_count: 0,
            native_signer_count: 0,
            first_seen_ledger: birth.creationLedger,
            last_seen_ledger: latestLedger,
            birth_wasm_hash: birth.birthWasmHash,
            creation_transaction_hash: birth.creationTxHash,
            creation_ledger: birth.creationLedger,
            current_wasm_hash: birth.birthWasmHash,
            derived_address: birth.primaryCredentialIdHex === credHex,
            collision: false,
            incomplete: false,
          });
        } catch {
          // Reject any Mercury candidate whose immutable birth fails Soroban RPC verification
        }
      }

      const freshMercuryLedger = Math.max(
        latestLedger,
        (
          await rpc
            .getLatestLedger()
            .catch(() => ({ sequence: latestLedger }))
        ).sequence
      );
      return {
        schema: 2,
        complete: true,
        indexed_through_ledger: freshMercuryLedger,
        credentialId: credHex,
        count: verifiedContracts.length,
        contracts: verifiedContracts,
      };
    }
  } catch {
    // Mercury unreachable
  }

  const finalLedger = Math.max(
    latestLedger,
    (
      await rpc.getLatestLedger().catch(() => ({ sequence: latestLedger }))
    ).sequence
  );
  return {
    schema: 2,
    complete: true,
    indexed_through_ledger: finalLedger,
    credentialId: credHex,
    count: 0,
    contracts: [],
  };
}

/**
 * Verifies a domain-separated WebAuthn P-256 (`secp256r1`) signature for off-chain
 * Smart Account actions (`SEC-01` agreement acceptance & organizer PIN/QR reveal)
 * strictly against the Smart Account's LIVE on-chain `ContextRule` signers on Soroban RPC.
 */
export async function verifySmartAccountWebAuthnOffChainProof(params: {
  smartAccountId: string;
  expectedChallengeBase64Url: string;
  proof: WebAuthnOffChainProof;
  pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
  expectedOrigin?: string | null;
  expectedRpId?: string | null;
}): Promise<{ wasAlreadyDeployedOnChain: boolean }> {
  if (!isSmartAccountContractAddress(params.smartAccountId)) {
    throw new DomainRuleError(
      'INVALID_SMART_ACCOUNT_ADDRESS',
      'La dirección indicada no corresponde a una Smart Account C... válida.',
      400
    );
  }

  const clientDataBytes = fromBase64Url(params.proof.clientDataJSON);
  const authDataBytes = fromBase64Url(params.proof.authenticatorData);
  const sigBytes = fromBase64Url(params.proof.signature);
  const credHex = fromBase64Url(params.proof.credentialId)
    .toString('hex')
    .toLowerCase();

  if (authDataBytes.length < AUTHENTICATOR_DATA_MIN_BYTES) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_AUTH_DATA',
      'Datos de autenticador WebAuthn incompletos.',
      403
    );
  }

  let clientData: {
    type?: string;
    challenge?: string;
    origin?: string;
    crossOrigin?: boolean;
  };
  try {
    clientData = JSON.parse(clientDataBytes.toString('utf8'));
  } catch {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_CLIENT_DATA',
      'No se pudo decodificar clientDataJSON de WebAuthn.',
      403
    );
  }

  if (
    clientData.type !== 'webauthn.get' ||
    typeof clientData.challenge !== 'string' ||
    clientData.crossOrigin === true
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_CHALLENGE_MISMATCH',
      'El desafío WebAuthn firmado no coincide con la operación solicitada.',
      403
    );
  }

  let actualChallengeBytes: Buffer;
  let expectedChallengeBytes: Buffer;
  try {
    actualChallengeBytes = fromBase64Url(clientData.challenge);
    expectedChallengeBytes = fromBase64Url(params.expectedChallengeBase64Url);
  } catch {
    throw new DomainRuleError(
      'WEBAUTHN_CHALLENGE_MISMATCH',
      'El desafío WebAuthn firmado tiene una codificación inválida o no coincide.',
      403
    );
  }

  if (
    actualChallengeBytes.length !== expectedChallengeBytes.length ||
    !crypto.timingSafeEqual(actualChallengeBytes, expectedChallengeBytes)
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_CHALLENGE_MISMATCH',
      'El desafío WebAuthn firmado no coincide con la operación solicitada.',
      403
    );
  }

  if (params.expectedOrigin && clientData.origin !== params.expectedOrigin) {
    throw new DomainRuleError(
      'WEBAUTHN_ORIGIN_MISMATCH',
      'El origen WebAuthn no coincide con el dominio autorizado de TRAMA.',
      403
    );
  }

  const flags = authDataBytes[32];
  if (
    (flags & WEBAUTHN_UP_FLAG) === 0 ||
    (flags & WEBAUTHN_UV_FLAG) === 0
  ) {
    throw new DomainRuleError(
      'WEBAUTHN_USER_VERIFICATION_REQUIRED',
      'Se requiere verificación biométrica o PIN del dispositivo (UV/UP) para confirmar esta acción.',
      403
    );
  }

  if (params.expectedRpId) {
    const expectedRpHash = crypto
      .createHash('sha256')
      .update(params.expectedRpId, 'utf8')
      .digest();
    const actualRpHash = authDataBytes.subarray(0, 32);
    if (!actualRpHash.equals(expectedRpHash)) {
      throw new DomainRuleError(
        'WEBAUTHN_RPID_MISMATCH',
        'El rpId del autenticador Passkey no coincide con el dominio de TRAMA.',
        403
      );
    }
  }

  const liveState = await readLiveSmartAccountWebAuthnSignersWithState(
    params.smartAccountId
  );

  let pubBytes: Buffer;
  if (liveState.isDeployedOnChain) {
    // SECURITY INVARIANT (`SEC-01`): Once a Smart Account exists on-chain, NEVER trust
    // any off-chain `pendingDeployPayload`. Only live on-chain `ContextRule` signers are valid!
    const matchingOnChainSigner = liveState.signers.find(
      (s) => s.credentialIdHex === credHex
    );
    if (!matchingOnChainSigner) {
      throw new DomainRuleError(
        'WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN',
        'Esta Passkey no figura como firmante activo en el contrato de tu Smart Account (o fue revocada).',
        403
      );
    }
    pubBytes = matchingOnChainSigner.publicKeyBytes;
  } else {
    // Undeployed Lazy-Deploy Smart Account: verify strictly against the sealed
    // `CreateContractV2` constructor whose `salt === sha256(credId)` derives `smartAccountId`!
    if (!params.pendingDeployPayload) {
      throw new DomainRuleError(
        'WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN',
        'Esta Smart Account aún no existe en la red y no se adjuntó una prueba válida de creación determinística.',
        403
      );
    }
    const verifiedPending = verifyPendingSmartAccountDeployPayload(
      params.pendingDeployPayload,
      params.smartAccountId
    );
    if (verifiedPending.credentialIdHex !== credHex) {
      throw new DomainRuleError(
        'WEBAUTHN_LAZY_CREDENTIAL_MISMATCH',
        'La credencial Passkey firmante no coincide con el constructor determinístico de la Smart Account.',
        403
      );
    }
    pubBytes = verifiedPending.publicKeyBytes;
  }

  const jwkKey = {
    kty: 'EC' as const,
    crv: 'P-256' as const,
    x: toBase64Url(pubBytes.subarray(1, 33)),
    y: toBase64Url(pubBytes.subarray(33, 65)),
  };
  const publicKeyObj = crypto.createPublicKey({ key: jwkKey, format: 'jwk' });
  const clientDataHash = crypto
    .createHash('sha256')
    .update(clientDataBytes)
    .digest();
  const signedPayload = Buffer.concat([authDataBytes, clientDataHash]);

  // WebAuthn signatures are ASN.1 DER; smart-account-kit may also normalize or keep DER.
  let isValid = false;
  if (sigBytes.length === 64) {
    isValid = crypto.verify(
      'sha256',
      signedPayload,
      { key: publicKeyObj, dsaEncoding: 'ieee-p1363' },
      sigBytes
    );
  } else {
    isValid = crypto.verify('sha256', signedPayload, publicKeyObj, sigBytes);
  }

  if (!isValid) {
    throw new DomainRuleError(
      'INVALID_WEBAUTHN_P256_SIGNATURE',
      'La firma criptográfica Passkey (P-256) no es válida.',
      403
    );
  }

  return { wasAlreadyDeployedOnChain: liveState.isDeployedOnChain };
}
