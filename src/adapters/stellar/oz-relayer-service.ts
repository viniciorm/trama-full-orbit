import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { parseSignerScVal } from 'smart-account-kit';
import { eq } from 'drizzle-orm';
import {
  HORIZON_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
  TW_MR_V2_LATEST_WASM_HASH,
  TW_MR_V2_LEGACY_WASM_HASH,
  USDC_SAC,
  assertTestnetOnlyEnvironment,
  getOrBootstrapTramaRoleInfra,
} from '@/adapters/escrow/trustless-work-v2-adapter';
import {
  OZ_SMART_ACCOUNT_WASM_V080,
  OZ_WEBAUTHN_VERIFIER_TESTNET,
} from '@/adapters/stellar/smart-account-registry';
import {
  DomainRuleError,
  isSmartAccountContractAddress,
} from '@/core/domain/state-machine';
import { db, isDatabaseConfigured } from '@/db';
import { agreements } from '@/db/schema';

const DEFAULT_OZ_RELAYER_TESTNET_URL =
  'https://channels.openzeppelin.com/testnet';
const MAX_RELAYER_FEE_STROOPS =
  process.env.TRAMA_RELAYER_MAX_INVOKE_FEE_STROOPS?.trim() || '600000000'; // Testnet ceiling on *max* (refundable) fee bid per invocation
const MAX_RELAYER_DEPLOY_FEE_STROOPS =
  process.env.TRAMA_RELAYER_MAX_DEPLOY_FEE_STROOPS?.trim() || '600000000'; // Testnet ceiling for OZ Smart Account deploys
const CHANNEL_POOL_SIZE = 4;

const ALLOWED_ESCROW_FUNCTIONS = new Set([
  'fund_escrow',
  'change_milestone_status',
  'approve_milestone',
  'approve_milestones',
  'release_funds',
  'release_milestones',
  'approve_and_release_milestones',
  'dispute_milestone',
  'dispute_milestones',
  'resolve_dispute',
  'withdraw_remaining_funds',
]);

const ALLOWED_SMART_ACCOUNT_SELF_ADMIN_FUNCTIONS = new Set([
  'add_context_rule',
  'remove_context_rule',
  'update_context_rule_name',
  'update_context_rule_valid_until',
  'add_signer',
  'remove_signer',
  'add_policy',
  'remove_policy',
]);

const ALLOWED_TW_ESCROW_WASMS = new Set([
  TW_MR_V2_LATEST_WASM_HASH.toLowerCase(),
  TW_MR_V2_LEGACY_WASM_HASH.toLowerCase(),
]);

export interface RelayerSubmissionReceipt {
  txHash: string;
  ledger: number;
  providerUsed: 'openzeppelin-relayer-channels' | 'testnet-channel-pool-fallback';
  maxFeeBidStroops?: string;
  feeChargedStroops?: string;
}

interface ChannelWorker {
  keypair: StellarSdk.Keypair;
  queue: Promise<unknown>;
  funded: boolean;
}

let localTestnetChannelPool: ChannelWorker[] | null = null;
let localPoolInitPromise: Promise<ChannelWorker[]> | null = null;
let channelRoundRobin = 0;

// Short-lived in-flight & replay deduplication cache (keyed by SHA-256 of func+auth)
const recentSubmissionByDigest = new Map<
  string,
  { promise: Promise<RelayerSubmissionReceipt>; expiresAt: number }
>();

function resolveOzRelayerApiKey(): string | null {
  const key = process.env.OZ_RELAYER_API_KEY?.trim() || '';
  if (!key || key.includes('your_') || key.includes('paste')) {
    return null;
  }
  return key;
}

function resolveOzRelayerBaseUrl(): string {
  return (
    process.env.OZ_RELAYER_BASE_URL?.trim() || DEFAULT_OZ_RELAYER_TESTNET_URL
  ).replace(/\/+$/, '');
}

async function readContractWasmHashHex(
  rpc: StellarSdk.rpc.Server,
  contractId: string
): Promise<string | null> {
  try {
    const entry = await rpc.getContractData(
      contractId,
      StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance()
    );
    const rawVal = entry.val as unknown as {
      contractData?: {
        val?: {
          instance?: {
            executable?: {
              wasmHash?: { toBytes?: () => Uint8Array } | Uint8Array | Buffer;
            };
          };
        };
      };
    };
    const wasmField = rawVal.contractData?.val?.instance?.executable?.wasmHash;
    const bytes =
      wasmField &&
      typeof (wasmField as { toBytes?: () => Uint8Array }).toBytes ===
        'function'
        ? (wasmField as { toBytes: () => Uint8Array }).toBytes()
        : (wasmField as Uint8Array | Buffer | undefined);
    return bytes ? Buffer.from(bytes).toString('hex').toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Validates every `{ func, auth }` payload against TRAMA's 11 non-custodial
 * security invariants BEFORE forwarding to OpenZeppelin Relayer Channels or
 * Testnet channel pool fallback.
 *
 * Guarantees:
 * - Zero `sorobanCredentialsSourceAccount` entries (Relayer can NEVER dispose of funds).
 * - Strict contract & function allowlist (Smart Account deploy with pinned OZ v0.8.0 WASM,
 *   official TW Multi-Release V2 escrows, Smart Account self-admin, or user-signed USDC SAC transfer).
 * - Non-void cryptographic signature present on every Smart Account auth entry.
 */
export async function validateRelayerFuncAndAuthFirewall(params: {
  funcXdr: string;
  authEntriesXdr: string[];
  expectedActorAddress?: string;
}): Promise<{
  hostFunc: StellarSdk.xdr.HostFunction;
  authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  operationKind: 'smart_account_deploy' | 'contract_invoke';
  targetContractId: string | null;
  functionName: string | null;
  authorizedSmartAccounts: string[];
}> {
  assertTestnetOnlyEnvironment();

  let hostFunc: StellarSdk.xdr.HostFunction;
  let authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  try {
    hostFunc = StellarSdk.xdr.HostFunction.fromXDR(params.funcXdr, 'base64');
    authEntries = (params.authEntriesXdr || []).map((a) =>
      StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
    );
  } catch {
    throw new DomainRuleError(
      'RELAYER_INVALID_XDR',
      'No se pudo decodificar el payload XDR (func/auth) enviado al Relayer.',
      400
    );
  }

  for (const entry of authEntries) {
    if ((entry.credentials.type as string) === 'sorobanCredentialsSourceAccount') {
      throw new DomainRuleError(
        'RELAYER_SOURCE_ACCOUNT_AUTH_FORBIDDEN',
        'Operación bloqueada: el Relayer jamás autoriza operaciones con credenciales de sourceAccount.',
        403
      );
    }
  }

  const fnSwitch = hostFunc.type;

  // Case A: Smart Account creation (`CreateContractV2`)
  if (fnSwitch === 'hostFunctionTypeCreateContractV2') {
    const createV2 = hostFunc.createContractV2;
    const exec = createV2.executable;
    if (exec.type !== 'contractExecutableWasm') {
      throw new DomainRuleError(
        'RELAYER_DEPLOY_WASM_REQUIRED',
        'Despliegue bloqueado: se requiere contrato WASM.',
        403
      );
    }
    const wasmHex = Buffer.from(exec.wasmHash.toBytes())
      .toString('hex')
      .toLowerCase();
    if (wasmHex !== OZ_SMART_ACCOUNT_WASM_V080) {
      throw new DomainRuleError(
        'RELAYER_UNAPPROVED_ACCOUNT_WASM',
        'Despliegue bloqueado: el Relayer de TRAMA solo patrocina cuentas OpenZeppelin Smart Account v0.8.0 oficiales.',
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
        'RELAYER_INVALID_ACCOUNT_CONSTRUCTOR',
        'Constructor de Smart Account inválido.',
        403
      );
    }
    const parsedSigner = parseSignerScVal(signersVec[0]);
    if (
      parsedSigner.tag !== 'External' ||
      parsedSigner.values[0] !== OZ_WEBAUTHN_VERIFIER_TESTNET
    ) {
      throw new DomainRuleError(
        'RELAYER_UNAPPROVED_VERIFIER',
        'El firmante de la Smart Account debe utilizar el verificador WebAuthn oficial de Stellar Testnet.',
        403
      );
    }

    return {
      hostFunc,
      authEntries,
      operationKind: 'smart_account_deploy',
      targetContractId: null,
      functionName: 'create_contract_v2',
      authorizedSmartAccounts: [],
    };
  }

  // Case B: Contract invocation (`InvokeContract`)
  if (fnSwitch !== 'hostFunctionTypeInvokeContract') {
    throw new DomainRuleError(
      'RELAYER_HOST_FUNCTION_FORBIDDEN',
      'Tipo de HostFunction no permitido en el Relayer de TRAMA.',
      403
    );
  }

  const invokeArgs = hostFunc.invokeContract;
  const targetContractId = StellarSdk.Address.fromScAddress(
    invokeArgs.contractAddress
  ).toString();
  const functionName = invokeArgs.functionName.toString();

  const authorizedSmartAccounts: string[] = [];
  for (const entry of authEntries) {
    const credSwitch = entry.credentials.type as string;
    const rawCreds = entry.credentials as unknown as {
      address?: StellarSdk.xdr.SorobanAddressCredentials;
      addressV2?: StellarSdk.xdr.SorobanAddressCredentials;
    };
    const addrCreds =
      credSwitch === 'sorobanCredentialsAddress'
        ? rawCreds.address
        : credSwitch === 'sorobanCredentialsAddressV2'
          ? rawCreds.addressV2
          : null;
    if (!addrCreds) continue;

    if (addrCreds.signature.type === 'scvVoid') {
      throw new DomainRuleError(
        'RELAYER_UNSIGNED_AUTH_ENTRY',
        'Falta la firma criptográfica Passkey en la entrada de autorización Soroban.',
        403
      );
    }

    const signerAddr = StellarSdk.Address.fromScAddress(
      addrCreds.address
    ).toString();
    authorizedSmartAccounts.push(signerAddr);
  }

  if (authorizedSmartAccounts.length === 0) {
    throw new DomainRuleError(
      'RELAYER_AUTH_REQUIRED',
      'Toda invocación patrocinada debe incluir autorización explícita firmada por la cuenta del usuario.',
      403
    );
  }

  if (
    params.expectedActorAddress &&
    !authorizedSmartAccounts.includes(params.expectedActorAddress)
  ) {
    throw new DomainRuleError(
      'RELAYER_SIGNER_MISMATCH',
      'La autorización Soroban firmada no corresponde al actor esperado.',
      403
    );
  }

  const rpc = new StellarSdk.rpc.Server(RPC_URL);

  // Allowlist check 1: User-initiated USDC SAC transfer (only from the authenticated signer itself)
  if (targetContractId === USDC_SAC) {
    if (functionName !== 'transfer') {
      throw new DomainRuleError(
        'RELAYER_SAC_FUNCTION_FORBIDDEN',
        'Solo se permite patrocinar transferencias directas autorizadas por el titular en USDC SAC.',
        403
      );
    }
    const callArgs = invokeArgs.args;
    const fromAddr =
      callArgs.length >= 3
        ? StellarSdk.Address.fromScVal(callArgs[0]).toString()
        : '';
    if (!authorizedSmartAccounts.includes(fromAddr)) {
      throw new DomainRuleError(
        'RELAYER_SAC_FROM_MISMATCH',
        'El remitente de USDC debe coincidir exactamente con la Smart Account firmante.',
        403
      );
    }
  } else if (ALLOWED_SMART_ACCOUNT_SELF_ADMIN_FUNCTIONS.has(functionName)) {
    // Allowlist check 2: Self-administration of the user's own OZ v0.8.0 Smart Account (Rule 1 backup / revocation)
    if (!authorizedSmartAccounts.includes(targetContractId)) {
      throw new DomainRuleError(
        'RELAYER_SELF_ADMIN_MISMATCH',
        'Solo la propia Smart Account autorizada puede modificar sus reglas de acceso.',
        403
      );
    }
    const targetWasm = await readContractWasmHashHex(rpc, targetContractId);
    if (targetWasm !== OZ_SMART_ACCOUNT_WASM_V080) {
      throw new DomainRuleError(
        'RELAYER_SELF_ADMIN_UNVERIFIED_WASM',
        'El contrato objetivo no corresponde a una Smart Account OpenZeppelin v0.8.0 verificada.',
        403
      );
    }
  } else if (ALLOWED_ESCROW_FUNCTIONS.has(functionName)) {
    // Allowlist check 3: Official Trustless Work Multi-Release V2 escrow contract
    let isKnownTramaEscrow = false;
    if (isDatabaseConfigured()) {
      const [foundAg] = await db
        .select({ id: agreements.id })
        .from(agreements)
        .where(eq(agreements.escrowContractId, targetContractId))
        .limit(1);
      isKnownTramaEscrow = Boolean(foundAg);
    }
    if (!isKnownTramaEscrow) {
      const escrowWasm = await readContractWasmHashHex(rpc, targetContractId);
      if (!escrowWasm || !ALLOWED_TW_ESCROW_WASMS.has(escrowWasm)) {
        throw new DomainRuleError(
          'RELAYER_TARGET_CONTRACT_FORBIDDEN',
          'El contrato destino no es un escrow oficial Trustless Work Multi-Release V2 autorizado.',
          403
        );
      }
    }
  } else {
    throw new DomainRuleError(
      'RELAYER_FUNCTION_FORBIDDEN',
      `La función Soroban '${functionName}' no está permitida en la política de patrocinio de TRAMA.`,
      403
    );
  }

  return {
    hostFunc,
    authEntries,
    operationKind: 'contract_invoke',
    targetContractId,
    functionName,
    authorizedSmartAccounts,
  };
}

async function getOrInitTestnetChannelPool(): Promise<ChannelWorker[]> {
  assertTestnetOnlyEnvironment();
  if (localTestnetChannelPool) return localTestnetChannelPool;
  if (localPoolInitPromise) return localPoolInitPromise;

  localPoolInitPromise = (async () => {
    const infra = await getOrBootstrapTramaRoleInfra();
    const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
    const workers: ChannelWorker[] = [];

    for (let i = 0; i < CHANNEL_POOL_SIZE; i++) {
      const seed = Buffer.from(
        crypto.hkdfSync(
          'sha256',
          Buffer.from(infra.adminSecret, 'utf8'),
          Buffer.from('trama-testnet-relayer-channel-pool-v1', 'utf8'),
          Buffer.from(`channel-${i}`, 'utf8'),
          32
        )
      );
      const kp = StellarSdk.Keypair.fromRawEd25519Seed(seed);
      let funded = false;
      try {
        const acc = await horizon.loadAccount(kp.publicKey());
        const nativeBal = acc.balances.find((b) => b.asset_type === 'native');
        funded = Number(nativeBal?.balance || '0') >= 10;
      } catch {
        funded = false;
      }
      if (!funded) {
        const fb = await fetch(
          `https://friendbot.stellar.org?addr=${kp.publicKey()}`
        );
        funded = fb.ok;
      }
      workers.push({ keypair: kp, queue: Promise.resolve(), funded });
    }

    localTestnetChannelPool = workers;
    return workers;
  })().catch((err) => {
    localPoolInitPromise = null;
    throw err;
  });

  return localPoolInitPromise;
}

async function submitViaOpenZeppelinRelayerChannels(params: {
  funcXdr: string;
  authEntriesXdr: string[];
  apiKey: string;
}): Promise<RelayerSubmissionReceipt> {
  const baseUrl = resolveOzRelayerBaseUrl();
  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      func: params.funcXdr,
      auth: params.authEntriesXdr,
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    hash?: string;
    message?: string;
    error?: string;
    data?: { hash?: string; ledger?: number; status?: string };
  };

  const txHash = body.data?.hash || body.hash || '';
  if (!res.ok || body.success === false || !txHash) {
    throw new DomainRuleError(
      'OZ_RELAYER_REJECTED',
      body.message ||
        body.error ||
        `OpenZeppelin Relayer Channels rechazó la operación (HTTP ${res.status}).`,
      res.status >= 400 && res.status < 500 ? res.status : 502
    );
  }

  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  let ledger = body.data?.ledger || 0;
  if (!ledger) {
    const poll = await rpc.pollTransaction(txHash, { attempts: 25 });
    if (poll.status !== StellarSdk.rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new DomainRuleError(
        'OZ_RELAYER_TX_FAILED_ONCHAIN',
        `La transacción patrocinada ${txHash} no se confirmó con éxito en Soroban.`,
        422
      );
    }
    ledger = poll.ledger;
  }

  return {
    txHash,
    ledger,
    providerUsed: 'openzeppelin-relayer-channels',
  };
}

async function submitViaTestnetChannelPoolFallback(params: {
  hostFunc: StellarSdk.xdr.HostFunction;
  authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  operationKind: 'smart_account_deploy' | 'contract_invoke';
}): Promise<RelayerSubmissionReceipt> {
  const feeCap =
    params.operationKind === 'smart_account_deploy'
      ? MAX_RELAYER_DEPLOY_FEE_STROOPS
      : MAX_RELAYER_FEE_STROOPS;
  const pool = await getOrInitTestnetChannelPool();
  const worker = pool[channelRoundRobin % pool.length];
  channelRoundRobin = (channelRoundRobin + 1) % pool.length;

  const task = worker.queue
    .catch(() => {})
    .then(async (): Promise<RelayerSubmissionReceipt> => {
      const rpc = new StellarSdk.rpc.Server(RPC_URL);
      const channelAcc = await rpc.getAccount(worker.keypair.publicKey());

      const rawTx = new StellarSdk.TransactionBuilder(channelAcc, {
        fee: '100000',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          StellarSdk.Operation.invokeHostFunction({
            func: params.hostFunc,
            auth: params.authEntries,
          })
        )
        .setTimeout(120)
        .build();

      let sim: StellarSdk.rpc.Api.SimulateTransactionResponse | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          sim = await rpc.simulateTransaction(rawTx);
          break;
        } catch (err) {
          if (attempt === 3) throw err;
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        }
      }

      if (!sim || StellarSdk.rpc.Api.isSimulationError(sim)) {
        throw new DomainRuleError(
          'RELAYER_SIMULATION_FAILED',
          `Simulación Soroban rechazada antes de patrocinar: ${
            sim && 'error' in sim ? sim.error : 'sin respuesta'
          }`,
          422
        );
      }

      const assembled = StellarSdk.rpc.assembleTransaction(rawTx, sim).build();
      if (BigInt(assembled.fee) > BigInt(feeCap)) {
        throw new DomainRuleError(
          'RELAYER_FEE_CAP_EXCEEDED',
          `La comisión total Soroban (${assembled.fee} stroops) excede el máximo de seguridad permitido por operación patrocinada (${feeCap} stroops).`,
          422
        );
      }

      assembled.sign(worker.keypair);

      let sendRes = await rpc.sendTransaction(assembled);
      for (let i = 0; sendRes.status === 'TRY_AGAIN_LATER' && i < 5; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        sendRes = await rpc.sendTransaction(assembled);
      }
      if (sendRes.status === 'ERROR') {
        throw new DomainRuleError(
          'RELAYER_SEND_ERROR',
          'La red Stellar Testnet rechazó la transacción patrocinada.',
          422
        );
      }

      const poll = await rpc.pollTransaction(sendRes.hash, { attempts: 35 });
      if (poll.status !== StellarSdk.rpc.Api.GetTransactionStatus.SUCCESS) {
        throw new DomainRuleError(
          'RELAYER_ONCHAIN_FAILED',
          `La transacción patrocinada ${sendRes.hash} falló en ejecución Soroban (${poll.status}).`,
          422
        );
      }

      let feeChargedStroops: string | undefined;
      try {
        const pollWithResult = poll as unknown as {
          resultXdr?: StellarSdk.xdr.TransactionResult;
        };
        feeChargedStroops = pollWithResult.resultXdr?.feeCharged?.toString();
      } catch {
        feeChargedStroops = undefined;
      }
      console.info(
        `[relayer] ${sendRes.hash} maxFeeBid=${assembled.fee} feeCharged=${feeChargedStroops ?? 'n/a'}`
      );

      return {
        txHash: sendRes.hash,
        ledger: poll.ledger,
        providerUsed: 'testnet-channel-pool-fallback',
        maxFeeBidStroops: assembled.fee,
        feeChargedStroops,
      };
    });

  worker.queue = task;
  return task;
}

export class OpenZeppelinRelayerService {
  isOpenZeppelinChannelsConfigured(): boolean {
    return resolveOzRelayerApiKey() !== null;
  }

  async sponsorAndSubmitFuncAuth(params: {
    funcXdr: string;
    authEntriesXdr: string[];
    expectedActorAddress?: string;
  }): Promise<RelayerSubmissionReceipt> {
    const validated = await validateRelayerFuncAndAuthFirewall(params);

    const payloadDigest = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          func: params.funcXdr,
          auth: params.authEntriesXdr,
        }),
        'utf8'
      )
      .digest('hex');

    const now = Date.now();
    const cached = recentSubmissionByDigest.get(payloadDigest);
    if (cached && cached.expiresAt > now) {
      return cached.promise;
    }

    const executionPromise = (async () => {
      const ozKey = resolveOzRelayerApiKey();
      if (ozKey) {
        try {
          return await submitViaOpenZeppelinRelayerChannels({
            funcXdr: params.funcXdr,
            authEntriesXdr: params.authEntriesXdr,
            apiKey: ozKey,
          });
        } catch (err) {
          // Only fall back to audited Testnet pool on transient network/5xx capacity issues,
          // NEVER when OZ rejected invalid XDR/auth (4xx).
          if (
            err instanceof DomainRuleError &&
            err.httpStatus >= 400 &&
            err.httpStatus < 500
          ) {
            throw err;
          }
        }
      }

      return submitViaTestnetChannelPoolFallback({
        hostFunc: validated.hostFunc,
        authEntries: validated.authEntries,
        operationKind: validated.operationKind,
      });
    })();

    recentSubmissionByDigest.set(payloadDigest, {
      promise: executionPromise,
      expiresAt: now + 90_000,
    });

    executionPromise.catch(() => {
      recentSubmissionByDigest.delete(payloadDigest);
    });

    return executionPromise;
  }
}

export const ozRelayerService = new OpenZeppelinRelayerService();
