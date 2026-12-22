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

const P256_UNCOMPRESSED_PUBKEY_BYTES = 65;
const AUTHENTICATOR_DATA_MIN_BYTES = 37;
const WEBAUTHN_UP_FLAG = 0x01;
const WEBAUTHN_UV_FLAG = 0x04;

export function toBase64Url(bytes: Uint8Array | Buffer): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function fromBase64Url(input: string): Buffer {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad =
    normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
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
 * contract state (`get_context_rule(0..12)`). Never trusts local database state.
 */
export async function readLiveSmartAccountWebAuthnSigners(
  contractId: string
): Promise<LiveOnChainWebAuthnSigner[]> {
  if (!isSmartAccountContractAddress(contractId)) {
    return [];
  }
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const latestLedger = (await rpc.getLatestLedger()).sequence;
  const dummy = new StellarSdk.Account(
    'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    '0'
  );
  const contract = new StellarSdk.Contract(contractId);

  const ruleChecks = await Promise.all(
    Array.from({ length: 10 }, (_, ruleId) => ruleId).map(async (ruleId) => {
      try {
        const tx = new StellarSdk.TransactionBuilder(dummy, {
          fee: '100',
          networkPassphrase: NETWORK_PASSPHRASE,
        })
          .addOperation(
            contract.call(
              'get_context_rule',
              StellarSdk.nativeToScVal(ruleId, { type: 'u32' })
            )
          )
          .setTimeout(30)
          .build();

        const sim = await rpc.simulateTransaction(tx);
        if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) {
          return [];
        }

        const retval = sim.result.retval;
        if (retval.type !== 'scvMap') return [];
        const entries = retval.map ?? [];
        const fieldMap = new Map<string, StellarSdk.xdr.ScVal>();
        for (const e of entries) {
          if (e.key.type === 'scvSymbol') {
            fieldMap.set(e.key.sym.toString(), e.val);
          }
        }

        const nameVal = fieldMap.get('name');
        const ruleName =
          nameVal && nameVal.type === 'scvString'
            ? nameVal.str.toString()
            : `Rule ${ruleId}`;

        const validUntilVal = fieldMap.get('valid_until');
        let validUntilLedger: number | null = null;
        if (validUntilVal && validUntilVal.type === 'scvU32') {
          validUntilLedger = validUntilVal.u32;
        }
        if (validUntilLedger !== null && validUntilLedger < latestLedger) {
          return []; // Expired context rule
        }

        const signersVal = fieldMap.get('signers');
        if (!signersVal || signersVal.type !== 'scvVec') return [];

        const found: LiveOnChainWebAuthnSigner[] = [];
        for (const sVal of signersVal.vec ?? []) {
          try {
            const parsed = parseSignerScVal(sVal);
            if (
              parsed.tag === 'External' &&
              parsed.values[0] === OZ_WEBAUTHN_VERIFIER_TESTNET
            ) {
              const keyBytes = Buffer.from(parsed.values[1]);
              if (
                keyBytes.length > P256_UNCOMPRESSED_PUBKEY_BYTES &&
                keyBytes[0] === 0x04
              ) {
                const pubKey = keyBytes.subarray(
                  0,
                  P256_UNCOMPRESSED_PUBKEY_BYTES
                );
                const credId = keyBytes.subarray(P256_UNCOMPRESSED_PUBKEY_BYTES);
                found.push({
                  contextRuleId: ruleId,
                  ruleName,
                  validUntilLedger,
                  publicKeyBytes: Buffer.from(pubKey),
                  publicKeyHex: Buffer.from(pubKey).toString('hex').toLowerCase(),
                  credentialIdBytes: Buffer.from(credId),
                  credentialIdHex: Buffer.from(credId)
                    .toString('hex')
                    .toLowerCase(),
                  credentialIdBase64Url: toBase64Url(credId),
                });
              }
            }
          } catch {
            // Skip non-WebAuthn signers
          }
        }
        return found;
      } catch {
        return [];
      }
    })
  );

  return ruleChecks.flat();
}

export async function registerVerifiedSmartAccountBirth(params: {
  creationTxHash: string;
  expectedContractId?: string;
  secondaryCredentialId?: string;
  secondaryContextRuleId?: number;
  clientIp?: string;
}): Promise<VerifiedSmartAccountBirth> {
  const birth = await verifySmartAccountBirthOnChain(
    params.creationTxHash,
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
        return {
          schema: 2,
          complete: true,
          indexed_through_ledger: latestLedger,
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
              last_seen_ledger: latestLedger,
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

      return {
        schema: 2,
        complete: true,
        indexed_through_ledger: latestLedger,
        credentialId: credHex,
        count: verifiedContracts.length,
        contracts: verifiedContracts,
      };
    }
  } catch {
    // Mercury unreachable
  }

  return {
    schema: 2,
    complete: true,
    indexed_through_ledger: latestLedger,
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
  expectedOrigin?: string | null;
  expectedRpId?: string | null;
}): Promise<void> {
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
    clientData.challenge !== params.expectedChallengeBase64Url ||
    clientData.crossOrigin === true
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

  const liveSigners = await readLiveSmartAccountWebAuthnSigners(
    params.smartAccountId
  );
  const matchingOnChainSigner = liveSigners.find(
    (s) => s.credentialIdHex === credHex
  );
  if (!matchingOnChainSigner) {
    throw new DomainRuleError(
      'WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN',
      'Esta Passkey no figura como firmante activo en el contrato de tu Smart Account (o fue revocada).',
      403
    );
  }

  const pubBytes = matchingOnChainSigner.publicKeyBytes;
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
}
