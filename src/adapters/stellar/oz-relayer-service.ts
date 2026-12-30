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
  readLiveSmartAccountWebAuthnSignersWithState,
  refreshSharedDeployerPendingDeployPayload,
} from '@/adapters/stellar/smart-account-registry';
import {
  consumeEgressVoucherForUsdcTransfer,
  enforcePoolAOnboardingGuard,
  estimateOperationFeeStroops,
  evaluateSponsoredFeeTolerance,
  evaluateTreasuryCircuitBreaker,
  getEgressVoucherQuota,
  getLiveSorobanCostRegime,
  incrementSponsoredAccountMutation,
  recordSponsoredOperationMetric,
  type CircuitBreakerLevel,
  type EconomicOperationKind,
} from '@/adapters/stellar/soroban-economics-guard';
import {
  DomainRuleError,
  formatExactStroopsToUsdc,
  isSmartAccountContractAddress,
  isValidClassicStellarAddress,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import { inspectTestnetAccount } from '@/adapters/stellar/testnet-account-helper';
import { db, isDatabaseConfigured } from '@/db';
import { agreements } from '@/db/schema';
import type { SponsorshipPoolId } from '@/db/schema';

const DEFAULT_OZ_RELAYER_TESTNET_URL =
  'https://channels.openzeppelin.com/testnet';
const CHANNEL_POOL_SIZE = 4; // Channels 0..2: Pool A & B; Channel 3: Dedicated Protected Pool C Vault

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
  providerUsed:
    | 'openzeppelin-relayer-channels'
    | 'testnet-channel-pool-fallback'
    | 'testnet-pool-c-settlement-vault';
  poolUsed?: SponsorshipPoolId;
  estimatedFeeStroops?: string;
  maxFeeBidStroops?: string;
  inFlightRequiredStroops?: string;
  feeChargedStroops?: string;
  refundStroops?: string;
  failoverTriggered?: boolean;
}

interface ChannelWorker {
  index: number;
  poolRole: 'AB' | 'C';
  keypair: StellarSdk.Keypair;
  queue: Promise<unknown>;
  funded: boolean;
}

let localTestnetChannelPool: ChannelWorker[] | null = null;
let localPoolInitPromise: Promise<ChannelWorker[]> | null = null;
let abChannelRoundRobin = 0;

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

function mapToEconomicOperationKind(params: {
  operationKind: 'smart_account_deploy' | 'contract_invoke';
  targetContractId: string | null;
  functionName: string | null;
}): EconomicOperationKind {
  if (params.operationKind === 'smart_account_deploy') {
    return 'smart_account_deploy';
  }
  if (params.targetContractId === USDC_SAC) {
    return 'usdc_egress_transfer';
  }
  const fn = params.functionName || '';
  if (ALLOWED_SMART_ACCOUNT_SELF_ADMIN_FUNCTIONS.has(fn)) {
    return 'self_admin';
  }
  if (fn === 'fund_escrow') return 'fund_escrow';
  if (fn === 'change_milestone_status') return 'milestone_checkin';
  if (fn === 'approve_milestone' || fn === 'approve_milestones') {
    return 'milestone_approve';
  }
  if (fn === 'approve_and_release_milestones') {
    return 'milestone_approve_and_release';
  }
  if (fn === 'release_funds' || fn === 'release_milestones') {
    return 'milestone_release';
  }
  if (fn === 'dispute_milestone' || fn === 'dispute_milestones') {
    return 'milestone_dispute';
  }
  if (fn === 'resolve_dispute') return 'dispute_resolve';
  if (fn === 'withdraw_remaining_funds') return 'withdraw_remaining_funds';
  return 'milestone_evidence';
}

/**
 * Validates every `{ func, auth }` payload against TRAMA's non-custodial
 * security & economic invariants BEFORE forwarding to OpenZeppelin Relayer Channels
 * or the pool-isolated Testnet fallback.
 */
export type RelayerCallerContext =
  | 'public_http'
  | 'internal_agreement_service';

export async function validateRelayerFuncAndAuthFirewall(params: {
  funcXdr: string;
  authEntriesXdr: string[];
  expectedActorAddress?: string;
  callerContext?: RelayerCallerContext;
}): Promise<{
  hostFunc: StellarSdk.xdr.HostFunction;
  authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  operationKind: 'smart_account_deploy' | 'contract_invoke';
  economicKind: EconomicOperationKind;
  targetContractId: string | null;
  derivedDeployContractId: string | null;
  matchedAgreementId: string | null;
  usdcTransferAmountStroops: bigint | null;
  usdcTransferDestinationAddress: string | null;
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
    if (
      (entry.credentials.type as string) === 'sorobanCredentialsSourceAccount'
    ) {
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

    // Verify deterministic salt == sha256(credentialId) to block malformed/spoofed deploys
    const keyData = Buffer.from(parsedSigner.values[1]);
    if (keyData.length <= 65 || keyData[0] !== 0x04) {
      throw new DomainRuleError(
        'RELAYER_INVALID_P256_KEYDATA',
        'Datos de llave pública WebAuthn P-256 inválidos en CreateContractV2.',
        403
      );
    }
    const credIdBytes = keyData.subarray(65);
    const preimage = createV2.contractIdPreimage;
    if (preimage.type !== 'contractIdPreimageFromAddress') {
      throw new DomainRuleError(
        'RELAYER_DEPLOY_PREIMAGE_INVALID',
        'Preimage de dirección Smart Account inválido.',
        403
      );
    }
    const actualSalt = Buffer.from(preimage.fromAddress.salt.toBytes());
    const expectedSalt = crypto
      .createHash('sha256')
      .update(credIdBytes)
      .digest();
    if (!actualSalt.equals(expectedSalt)) {
      throw new DomainRuleError(
        'RELAYER_DEPLOY_SALT_MISMATCH',
        'El salt de CreateContractV2 no coincide con SHA-256(credentialId).',
        403
      );
    }

    const derivedDeployContractId = deriveContractIdFromCreateV2(createV2);

    return {
      hostFunc,
      authEntries,
      operationKind: 'smart_account_deploy',
      economicKind: 'smart_account_deploy',
      targetContractId: null,
      derivedDeployContractId,
      matchedAgreementId: null,
      usdcTransferAmountStroops: null,
      usdcTransferDestinationAddress: null,
      functionName: 'create_contract_v2',
      authorizedSmartAccounts: [derivedDeployContractId],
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
  let matchedAgreementId: string | null = null;
  let usdcTransferAmountStroops: bigint | null = null;
  let usdcTransferDestinationAddress: string | null = null;

  // Allowlist check 1: User-initiated USDC SAC transfer (only from the authenticated signer itself, amount >= 0.01 USDC, valid external recipient)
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
    const toAddr =
      callArgs.length >= 3
        ? StellarSdk.Address.fromScVal(callArgs[1]).toString()
        : '';
    if (
      !fromAddr ||
      authorizedSmartAccounts.length !== 1 ||
      authorizedSmartAccounts[0] !== fromAddr
    ) {
      throw new DomainRuleError(
        'RELAYER_SAC_FROM_MISMATCH',
        'El remitente de USDC debe coincidir exactamente con la única Smart Account firmante.',
        403
      );
    }
    if (
      !toAddr ||
      (!isValidClassicStellarAddress(toAddr) &&
        !isSmartAccountContractAddress(toAddr))
    ) {
      throw new DomainRuleError(
        'INVALID_DESTINATION_ADDRESS',
        'La dirección Stellar destino de la transferencia USDC no es válida.',
        400
      );
    }
    if (toAddr === fromAddr) {
      throw new DomainRuleError(
        'SELF_TRANSFER_REDUNDANT',
        'Transferencia USDC hacia la misma cuenta remitente bloqueada por política anti-abuso.',
        400
      );
    }
    usdcTransferDestinationAddress = toAddr;
    try {
      usdcTransferAmountStroops = BigInt(
        StellarSdk.scValToNative(callArgs[2]).toString()
      );
    } catch {
      usdcTransferAmountStroops = 0n;
    }
    if (usdcTransferAmountStroops <= 0n) {
      throw new DomainRuleError(
        'RELAYER_SAC_ZERO_AMOUNT_FORBIDDEN',
        'Transferencia USDC de monto cero o negativo bloqueada por política anti-abuso.',
        403
      );
    }
    if (usdcTransferAmountStroops < 100_000n) {
      throw new DomainRuleError(
        'RELAYER_SAC_DUST_AMOUNT_FORBIDDEN',
        'El retiro patrocinado de USDC requiere un monto mínimo de 0.01 USDC para evitar abuso de gas.',
        403
      );
    }

    // Verify signed auth entry rootInvocation binds the exact same contract, function, recipient & amount when args are present
    const authRootFn = authEntries[0]?.rootInvocation?.function;
    if (authRootFn?.type === 'sorobanAuthorizedFunctionTypeContractFn') {
      const authFn = authRootFn.contractFn;
      const authContract = StellarSdk.Address.fromScAddress(
        authFn.contractAddress
      ).toString();
      const authFnName = authFn.functionName.toString();
      if (authContract !== USDC_SAC || authFnName !== 'transfer') {
        throw new DomainRuleError(
          'RELAYER_SAC_AUTH_INVOCATION_MISMATCH',
          'La entrada de autorización firmada no coincide con la transferencia USDC SAC solicitada.',
          403
        );
      }
      if (authFn.args.length >= 3) {
        const authFrom = StellarSdk.Address.fromScVal(authFn.args[0]).toString();
        const authTo = StellarSdk.Address.fromScVal(authFn.args[1]).toString();
        const authAmt = BigInt(
          StellarSdk.scValToNative(authFn.args[2]).toString()
        );
        if (
          authFrom !== fromAddr ||
          authTo !== toAddr ||
          authAmt !== usdcTransferAmountStroops
        ) {
          throw new DomainRuleError(
            'RELAYER_SAC_AUTH_INVOCATION_MISMATCH',
            'El destinatario o monto en la firma Passkey no coincide exactamente con la operación transmitida.',
            403
          );
        }
      }
    }
  } else if (ALLOWED_SMART_ACCOUNT_SELF_ADMIN_FUNCTIONS.has(functionName)) {
    // Allowlist check 2: Self-administration of the user's own OZ v0.8.0 Smart Account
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
    const callerContext = params.callerContext ?? 'public_http';
    if (callerContext !== 'internal_agreement_service') {
      throw new DomainRuleError(
        'RELAYER_DIRECT_ESCROW_BYPASS_FORBIDDEN',
        'Las operaciones sobre contratos de custodia deben prepararse y validarse a través de AgreementService (/tx/prepare y /tx/submit).',
        403
      );
    }

    // Allowlist check 3 (`V2c` closed): Must be an official TW Multi-Release V2 escrow REGISTERED in TRAMA,
    // and the signing Smart Account must belong to an authorized participant/arbiter of that agreement!
    if (isDatabaseConfigured()) {
      const [foundAg] = await db
        .select({
          id: agreements.id,
          clientAddress: agreements.clientAddress,
          providerAddress: agreements.providerAddress,
          arbiterAddress: agreements.arbiterAddress,
          escrowResolverAddress: agreements.escrowResolverAddress,
        })
        .from(agreements)
        .where(eq(agreements.escrowContractId, targetContractId))
        .limit(1);
      if (!foundAg) {
        throw new DomainRuleError(
          'RELAYER_EXTERNAL_ESCROW_FORBIDDEN',
          'El Relayer de TRAMA solo patrocina acuerdos registrados en la plataforma.',
          403
        );
      }
      const allowedParticipants = new Set(
        [
          foundAg.clientAddress,
          foundAg.providerAddress,
          foundAg.arbiterAddress,
          foundAg.escrowResolverAddress,
        ].filter((addr): addr is string => Boolean(addr))
      );
      if (
        allowedParticipants.size > 0 &&
        !authorizedSmartAccounts.some((addr) => allowedParticipants.has(addr))
      ) {
        throw new DomainRuleError(
          'RELAYER_ESCROW_PARTICIPANT_MISMATCH',
          'La cuenta firmante no figura como participante o árbitro autorizado de este acuerdo.',
          403
        );
      }
      matchedAgreementId = foundAg.id;
    } else {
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

  const economicKind = mapToEconomicOperationKind({
    operationKind: 'contract_invoke',
    targetContractId,
    functionName,
  });

  return {
    hostFunc,
    authEntries,
    operationKind: 'contract_invoke',
    economicKind,
    targetContractId,
    derivedDeployContractId: null,
    matchedAgreementId,
    usdcTransferAmountStroops,
    usdcTransferDestinationAddress,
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
        funded = Number(nativeBal?.balance || '0') >= 150;
      } catch {
        funded = false;
      }
      if (!funded) {
        const fb = await fetch(
          `https://friendbot.stellar.org?addr=${kp.publicKey()}`
        );
        funded = fb.ok;
      }
      workers.push({
        index: i,
        poolRole: i === CHANNEL_POOL_SIZE - 1 ? 'C' : 'AB',
        keypair: kp,
        queue: Promise.resolve(),
        funded,
      });
    }

    localTestnetChannelPool = workers;
    return workers;
  })().catch((err) => {
    localPoolInitPromise = null;
    throw err;
  });

  return localPoolInitPromise;
}

/**
 * Queries the live XLM balance (in stroops) of the dedicated `Pool C` Settlement Vault
 * sponsor account (`worker[3]`) so pre-funding reservations verify real backing capacity.
 */
export async function getAvailablePoolCSponsorBalanceStroops(): Promise<bigint> {
  try {
    const pool = await getOrInitTestnetChannelPool();
    const vaultWorker =
      pool.find((w) => w.poolRole === 'C') || pool[pool.length - 1];
    const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
    const acc = await horizon.loadAccount(vaultWorker.keypair.publicKey());
    const native = acc.balances.find((b) => b.asset_type === 'native');
    return BigInt(Math.round(Number(native?.balance || '0') * 1e7));
  } catch {
    return 0n;
  }
}

/**
 * Determines whether an OpenZeppelin Relayer Channels error represents a quota,
 * rate-limit (`HTTP 429`), fee-limit (`FEE_LIMIT_EXCEEDED`), or upstream outage
 * eligible for immediate automatic failover to TRAMA's pool-isolated fallback.
 */
export function isEligibleForRelayerFailover(err: unknown): boolean {
  if (err instanceof DomainRuleError) {
    if (err.httpStatus === 429 || err.httpStatus >= 500 || err.httpStatus === 408) {
      return true;
    }
    const upper = `${err.code} ${err.message}`.toUpperCase();
    if (
      upper.includes('FEE_LIMIT') ||
      upper.includes('RATE_LIMIT') ||
      upper.includes('QUOTA') ||
      upper.includes('MAX_FEE') ||
      upper.includes('INSUFFICIENT_BALANCE') ||
      upper.includes('CHANNEL')
    ) {
      return true;
    }
    return false;
  }
  return true; // Network/fetch timeout errors trigger reconciliation + failover
}

async function submitViaOpenZeppelinRelayerChannels(params: {
  funcXdr: string;
  authEntriesXdr: string[];
  apiKey: string;
  baseUrlOverride?: string;
  fetchImpl?: typeof fetch;
}): Promise<RelayerSubmissionReceipt> {
  const baseUrl = (params.baseUrlOverride || resolveOzRelayerBaseUrl()).replace(
    /\/+$/,
    ''
  );
  const fetchFn = params.fetchImpl || fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 18_000);

  let res: Response;
  try {
    res = await fetchFn(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        func: params.funcXdr,
        auth: params.authEntriesXdr,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    throw new DomainRuleError(
      'OZ_RELAYER_NETWORK_TIMEOUT',
      err instanceof Error
        ? err.message
        : 'Timeout de red al contactar OpenZeppelin Relayer Channels.',
      504
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    hash?: string;
    code?: string;
    message?: string;
    error?: string;
    data?: { hash?: string; ledger?: number; status?: string };
  };

  const txHash = body.data?.hash || body.hash || '';
  if (!res.ok || body.success === false || !txHash) {
    const errText = [body.code, body.message, body.error]
      .filter(Boolean)
      .join(' · ');
    throw new DomainRuleError(
      body.code === 'FEE_LIMIT_EXCEEDED'
        ? 'FEE_LIMIT_EXCEEDED'
        : 'OZ_RELAYER_REJECTED',
      errText ||
        `OpenZeppelin Relayer Channels rechazó la operación (HTTP ${res.status}).`,
      res.status >= 400 && res.status < 600 ? res.status : 502
    );
  }

  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  let ledger = body.data?.ledger || 0;
  let feeChargedStroops: string | undefined;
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
    feeChargedStroops = (
      poll as unknown as { resultXdr?: StellarSdk.xdr.TransactionResult }
    ).resultXdr?.feeCharged?.toString();
  }

  return {
    txHash,
    ledger,
    providerUsed: 'openzeppelin-relayer-channels',
    feeChargedStroops,
  };
}

/**
 * Before retrying via fallback after an ambiguous upstream timeout (`502`/`504`),
 * checks on-chain whether a `CreateContractV2` already deployed the contract so we
 * never waste fees or fail with duplicate deployment.
 */
async function reconcileAmbiguousCreateBeforeFallback(
  derivedContractId: string | null
): Promise<boolean> {
  if (!derivedContractId) return false;
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const wasm = await readContractWasmHashHex(rpc, derivedContractId);
  return wasm === OZ_SMART_ACCOUNT_WASM_V080;
}

async function submitViaTestnetChannelPoolFallback(params: {
  hostFunc: StellarSdk.xdr.HostFunction;
  authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  economicKind: EconomicOperationKind;
  pool: SponsorshipPoolId;
  matchedAgreementId?: string | null;
  failoverTriggered?: boolean;
}): Promise<RelayerSubmissionReceipt> {
  const initialRegime = await getLiveSorobanCostRegime();
  const envOverrideCap =
    params.economicKind === 'smart_account_deploy'
      ? process.env.TRAMA_RELAYER_MAX_DEPLOY_FEE_STROOPS?.trim()
      : process.env.TRAMA_RELAYER_MAX_INVOKE_FEE_STROOPS?.trim();
  const explicitOverrideStroops = envOverrideCap
    ? BigInt(envOverrideCap)
    : null;

  const poolWorkers = await getOrInitTestnetChannelPool();
  let worker: ChannelWorker;
  if (params.pool === 'C') {
    worker =
      poolWorkers.find((w) => w.poolRole === 'C') ||
      poolWorkers[poolWorkers.length - 1];
  } else {
    const abWorkers = poolWorkers.filter((w) => w.poolRole === 'AB');
    worker = abWorkers[abChannelRoundRobin % abWorkers.length];
    abChannelRoundRobin = (abChannelRoundRobin + 1) % abWorkers.length;
  }

  const task = worker.queue
    .catch(() => {})
    .then(async (): Promise<RelayerSubmissionReceipt> => {
      const rpc = new StellarSdk.rpc.Server(RPC_URL);

      const simulateChannelTxOnce = async (
        targetRegime: Awaited<ReturnType<typeof getLiveSorobanCostRegime>>
      ) => {
        const channelAcc = await rpc.getAccount(worker.keypair.publicKey());
        const inclusionBaseBid =
          targetRegime.recommendedInclusionBaseFeeStroops.toString();

        const candidateRawTx = new StellarSdk.TransactionBuilder(channelAcc, {
          fee: inclusionBaseBid,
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

        let simRes: StellarSdk.rpc.Api.SimulateTransactionResponse | null =
          null;
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            simRes = await rpc.simulateTransaction(candidateRawTx);
            break;
          } catch (err) {
            if (attempt === 3) throw err;
            await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          }
        }

        if (!simRes || StellarSdk.rpc.Api.isSimulationError(simRes)) {
          throw new DomainRuleError(
            'RELAYER_SIMULATION_FAILED',
            `Simulación Soroban rechazada antes de patrocinar: ${
              simRes && 'error' in simRes ? simRes.error : 'sin respuesta'
            }`,
            422
          );
        }

        const candidateAssembled = StellarSdk.rpc
          .assembleTransaction(candidateRawTx, simRes)
          .build();
        return { sim: simRes, assembled: candidateAssembled };
      };

      const firstSim = await simulateChannelTxOnce(initialRegime);
      let sim = firstSim.sim;
      let assembled = firstSim.assembled;

      const tolerance = await evaluateSponsoredFeeTolerance({
        operationKind: params.economicKind,
        declaredMaxFeeStroops: BigInt(assembled.fee),
        regime: initialRegime,
        agreementId: params.matchedAgreementId,
        simLatestLedger: sim.latestLedger,
        fundsSafeVerified: true,
        explicitMaxCapOverrideStroops: explicitOverrideStroops,
        resimulateOnceFn: async (freshRegime) => {
          const rerun = await simulateChannelTxOnce(freshRegime);
          return {
            declaredMaxFeeStroops: BigInt(rerun.assembled.fee),
            simLatestLedger: rerun.sim.latestLedger,
            preparedArtifact: rerun,
          };
        },
      });

      if (tolerance.preparedArtifact) {
        sim = tolerance.preparedArtifact.sim;
        assembled = tolerance.preparedArtifact.assembled;
      }

      const activeRegime = tolerance.regime;
      const est = tolerance.estimate;
      const declaredResourceFee = BigInt(sim.minResourceFee || '0');
      const initialValidatorCollect =
        activeRegime.sorobanInclusionP90Stroops + declaredResourceFee;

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

      const actualNet = BigInt(
        feeChargedStroops || est.estimatedNetStroops.toString()
      );
      const refundStroops =
        initialValidatorCollect > actualNet
          ? (initialValidatorCollect - actualNet).toString()
          : '0';

      console.info(
        `[relayer][Pool-${params.pool}] ${sendRes.hash} maxBid=${assembled.fee} netCharged=${actualNet} refund=${refundStroops}`
      );

      return {
        txHash: sendRes.hash,
        ledger: poll.ledger,
        providerUsed:
          params.pool === 'C'
            ? 'testnet-pool-c-settlement-vault'
            : 'testnet-channel-pool-fallback',
        poolUsed: params.pool,
        estimatedFeeStroops: est.estimatedNetStroops.toString(),
        maxFeeBidStroops: assembled.fee,
        inFlightRequiredStroops: assembled.fee,
        feeChargedStroops: actualNet.toString(),
        refundStroops,
        failoverTriggered: Boolean(params.failoverTriggered),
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
    callerContext?: RelayerCallerContext;
    clientIp?: string | null;
    hasVerifiedAgreementContext?: boolean;
    ozFetchOverride?: typeof fetch;
    ozApiKeyOverride?: string;
    ozBaseUrlOverride?: string;
  }): Promise<RelayerSubmissionReceipt> {
    const validated = await validateRelayerFuncAndAuthFirewall(params);
    const regime = await getLiveSorobanCostRegime();
    const est = estimateOperationFeeStroops(validated.economicKind, regime);
    const actor =
      params.expectedActorAddress ||
      validated.authorizedSmartAccounts[0] ||
      'unknown';

    let effectiveAuthEntriesXdr = params.authEntriesXdr;
    let effectiveAuthEntries = validated.authEntries;

    // Idempotent check if Smart Account is already deployed on-chain before charging Pool A,
    // plus BUG-FO-005 automatic refresh of expired deterministic shared-deployer CreateContractV2 auth
    if (
      validated.operationKind === 'smart_account_deploy' &&
      validated.derivedDeployContractId
    ) {
      const alreadyLive = await reconcileAmbiguousCreateBeforeFallback(
        validated.derivedDeployContractId
      );
      if (alreadyLive) {
        return {
          txHash: 'ALREADY_DEPLOYED_ONCHAIN',
          ledger: 0,
          providerUsed: 'testnet-channel-pool-fallback',
          poolUsed: 'A',
          feeChargedStroops: '0',
        };
      }

      const currentLedger =
        (
          await new StellarSdk.rpc.Server(RPC_URL)
            .getLatestLedger()
            .catch(() => ({ sequence: 0 }))
        ).sequence;
      const refreshed = refreshSharedDeployerPendingDeployPayload(
        {
          func: params.funcXdr,
          auth: params.authEntriesXdr,
        },
        currentLedger,
        validated.derivedDeployContractId
      );
      if (refreshed.wasRefreshed) {
        effectiveAuthEntriesXdr = refreshed.auth;
        effectiveAuthEntries = refreshed.auth.map((a) =>
          StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
        );
      }
    }

    const payloadDigest = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          func: params.funcXdr,
          auth: effectiveAuthEntriesXdr,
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
      // Authoritative re-verification of Pool A / Pool B anti-abuse, WASM provenance,
      // destination readiness & atomic voucher consumption on signed submit (preflight is advisory only!)
      if (
        validated.economicKind === 'smart_account_deploy' ||
        validated.economicKind === 'self_admin'
      ) {
        await enforcePoolAOnboardingGuard({
          operationKind: validated.economicKind,
          actorAddress: actor,
          clientIp: params.clientIp,
          hasVerifiedAgreementContext: params.hasVerifiedAgreementContext,
          regime,
        });
      } else if (
        validated.economicKind === 'usdc_egress_transfer' &&
        validated.usdcTransferAmountStroops !== null
      ) {
        const liveSender = await readLiveSmartAccountWebAuthnSignersWithState(
          actor
        );
        if (
          !liveSender.isDeployedOnChain ||
          liveSender.wasmHashHex !== OZ_SMART_ACCOUNT_WASM_V080
        ) {
          throw new DomainRuleError(
            'RELAYER_SELF_ADMIN_UNVERIFIED_WASM',
            'La cuenta remitente no corresponde a una Smart Account OpenZeppelin v0.8.0 verificada.',
            403
          );
        }
        if (
          validated.usdcTransferDestinationAddress &&
          isValidClassicStellarAddress(validated.usdcTransferDestinationAddress)
        ) {
          const destReadiness = await inspectTestnetAccount(
            validated.usdcTransferDestinationAddress
          );
          if (!destReadiness.existsOnNetwork) {
            throw new DomainRuleError(
              'DESTINATION_ACCOUNT_NOT_FOUND',
              'La cuenta clásica G... destino aún no existe en Stellar Testnet.',
              422
            );
          }
          if (!destReadiness.hasUsdcTrustline) {
            throw new DomainRuleError(
              'DESTINATION_USDC_TRUSTLINE_MISSING',
              'La cuenta clásica G... destino no tiene habilitada la línea de confianza (trustline) para recibir USDC en Stellar Testnet.',
              422
            );
          }
        }
        await consumeEgressVoucherForUsdcTransfer({
          contractId: actor,
          amountStroops: validated.usdcTransferAmountStroops,
          regime,
        });
      }

      const ozKey = params.ozApiKeyOverride || resolveOzRelayerApiKey();
      let failoverTriggered = false;
      let receipt: RelayerSubmissionReceipt | null = null;

      if (ozKey) {
        try {
          receipt = await submitViaOpenZeppelinRelayerChannels({
            funcXdr: params.funcXdr,
            authEntriesXdr: effectiveAuthEntriesXdr,
            apiKey: ozKey,
            baseUrlOverride: params.ozBaseUrlOverride,
            fetchImpl: params.ozFetchOverride,
          });
          receipt.poolUsed = est.pool;
        } catch (err) {
          if (!isEligibleForRelayerFailover(err)) {
            throw err;
          }
          failoverTriggered = true;
          console.warn(
            `[relayer] OpenZeppelin Channels quota/outage (${
              err instanceof Error ? err.message : String(err)
            }); failing over safely to Pool ${est.pool}.`
          );

          // Reconcile on-chain state before fallback on ambiguous network timeouts
          if (
            err instanceof DomainRuleError &&
            err.httpStatus >= 500 &&
            validated.operationKind === 'smart_account_deploy' &&
            (await reconcileAmbiguousCreateBeforeFallback(
              validated.derivedDeployContractId
            ))
          ) {
            return {
              txHash: 'ALREADY_DEPLOYED_ONCHAIN',
              ledger: 0,
              providerUsed: 'openzeppelin-relayer-channels' as const,
              poolUsed: 'A' as const,
              feeChargedStroops: '0',
              failoverTriggered: false,
            };
          }
        }
      }

      if (!receipt) {
        receipt = await submitViaTestnetChannelPoolFallback({
          hostFunc: validated.hostFunc,
          authEntries: effectiveAuthEntries,
          economicKind: validated.economicKind,
          pool: est.pool,
          matchedAgreementId: validated.matchedAgreementId,
          failoverTriggered,
        });
      }

      if (validated.economicKind === 'self_admin') {
        await incrementSponsoredAccountMutation(actor);
      }

      if (receipt.txHash && receipt.txHash !== 'ALREADY_DEPLOYED_ONCHAIN') {
        await recordSponsoredOperationMetric({
          txHash: receipt.txHash,
          operationKind: validated.economicKind,
          agreementId: validated.matchedAgreementId,
          actorAddress: actor,
          clientIp: params.clientIp,
          isNewAccount: validated.economicKind === 'smart_account_deploy',
          isDispute:
            validated.economicKind === 'milestone_dispute' ||
            validated.economicKind === 'dispute_resolve',
          providerUsed: receipt.providerUsed,
          estimatedFeeStroops:
            receipt.estimatedFeeStroops || est.estimatedNetStroops.toString(),
          declaredMaxFeeStroops:
            receipt.maxFeeBidStroops || est.dynamicCeilingStroops.toString(),
          inFlightRequiredStroops:
            receipt.inFlightRequiredStroops ||
            receipt.maxFeeBidStroops ||
            est.dynamicCeilingStroops.toString(),
          actualNetFeeStroops:
            receipt.feeChargedStroops || est.estimatedNetStroops.toString(),
          regime,
        }).catch(() => {});
      }

      return receipt;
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

  /**
   * Read-only voucher & circuit-breaker snapshot for UI display before withdrawal.
   */
  async getUsdcEgressVoucherStatus(contractId: string): Promise<{
    contractId: string;
    remainingVouchers: number;
    totalGranted: number;
    circuitBreakerLevel: CircuitBreakerLevel;
  }> {
    const cleanContractId = contractId.trim();
    if (!isSmartAccountContractAddress(cleanContractId)) {
      throw new DomainRuleError(
        'INVALID_SMART_ACCOUNT',
        'Se requiere una dirección Smart Account C... válida.',
        400
      );
    }
    const [quota, cb] = await Promise.all([
      getEgressVoucherQuota(cleanContractId),
      evaluateTreasuryCircuitBreaker(),
    ]);
    return {
      contractId: cleanContractId,
      remainingVouchers: quota.remainingTransfers,
      totalGranted: quota.totalGranted,
      circuitBreakerLevel: cb.level,
    };
  }

  /**
   * P0.3: Pre-verifies sponsorship eligibility, live credential status, recipient
   * validity/trustline, and available USDC balance BEFORE the client requests any
   * WebAuthn signature, eliminating wasted biometric prompts that would fail on submit.
   */
  async preflightUsdcEgressSponsorship(params: {
    contractId: string;
    destinationAddress: string;
    amountUsdc: string | number;
    credentialId?: string | null;
  }): Promise<{
    eligible: true;
    contractId: string;
    destinationAddress: string;
    destinationKind: 'classic_g' | 'smart_c';
    requiresMemoWarning: boolean;
    amountUsdc: string;
    availableBalanceUsdc: string;
    remainingVouchers: number;
    circuitBreakerLevel: CircuitBreakerLevel;
  }> {
    assertTestnetOnlyEnvironment();
    const cleanSource = params.contractId.trim();
    const cleanDest = params.destinationAddress.trim();

    if (!isSmartAccountContractAddress(cleanSource)) {
      throw new DomainRuleError(
        'INVALID_SMART_ACCOUNT',
        'Se requiere una cuenta inteligente Passkey (C...) válida para el retiro patrocinado.',
        400
      );
    }

    const isDestClassicG = isValidClassicStellarAddress(cleanDest);
    const isDestSmartC = isSmartAccountContractAddress(cleanDest);
    if (!isDestClassicG && !isDestSmartC) {
      throw new DomainRuleError(
        'INVALID_DESTINATION_ADDRESS',
        'La dirección Stellar destino no es válida. Ingresa una cuenta personal G... o C... válida.',
        400
      );
    }

    if (cleanDest === cleanSource) {
      throw new DomainRuleError(
        'SELF_TRANSFER_REDUNDANT',
        'La dirección destino coincide con tu propia cuenta actual. Ingresa una cuenta externa distinta.',
        400
      );
    }

    let amountStroops: bigint;
    try {
      amountStroops = parseUsdcToStroops(params.amountUsdc);
    } catch {
      throw new DomainRuleError(
        'INVALID_USDC_AMOUNT',
        'Ingresa un monto en USDC válido mayor que cero.',
        400
      );
    }

    if (amountStroops < 100_000n) {
      throw new DomainRuleError(
        'USDC_EGRESS_AMOUNT_TOO_SMALL',
        'El retiro patrocinado de USDC requiere un monto mínimo de 0.01 USDC.',
        403
      );
    }

    const [quota, cb, liveAccountState, sourceReadiness, destReadiness] =
      await Promise.all([
        getEgressVoucherQuota(cleanSource),
        evaluateTreasuryCircuitBreaker(),
        readLiveSmartAccountWebAuthnSignersWithState(cleanSource),
        inspectTestnetAccount(cleanSource),
        isDestClassicG
          ? inspectTestnetAccount(cleanDest)
          : Promise.resolve(null),
      ]);

    if (cb.level === 'RED') {
      throw new DomainRuleError(
        'POOL_B_CIRCUIT_BREAKER_RED',
        'El patrocinio de retiros está temporalmente pausado por límite preventivo diario. Tus fondos permanecen seguros en tu cuenta.',
        503
      );
    }

    if (quota.remainingTransfers <= 0) {
      throw new DomainRuleError(
        'USDC_EGRESS_VOUCHER_REQUIRED',
        'El patrocinio gratuito de transferencias salientes de USDC está reservado para cuentas que hayan fondeado o recibido pagos en acuerdos verificados de TRAMA.',
        403
      );
    }

    if (liveAccountState.isDeployedOnChain) {
      if (
        liveAccountState.wasmHashHex &&
        liveAccountState.wasmHashHex.toLowerCase() !==
          OZ_SMART_ACCOUNT_WASM_V080.toLowerCase()
      ) {
        throw new DomainRuleError(
          'RELAYER_SELF_ADMIN_UNVERIFIED_WASM',
          'La cuenta origen no corresponde a una Smart Account OpenZeppelin v0.8.0 verificada.',
          403
        );
      }
      const cleanCredId = params.credentialId?.trim();
      if (cleanCredId) {
        const activeMatch = liveAccountState.signers.some(
          (s) => s.credentialIdBase64Url === cleanCredId
        );
        if (!activeMatch) {
          throw new DomainRuleError(
            'PASSKEY_CREDENTIAL_REVOKED_OR_INVALID',
            'La credencial Passkey activa en este navegador no figura autorizada on-chain o fue revocada. Reconecta una credencial vigente.',
            403
          );
        }
      }
    }

    const availableStroops =
      Number(sourceReadiness.usdcBalance) > 0
        ? parseUsdcToStroops(sourceReadiness.usdcBalance)
        : 0n;
    if (availableStroops < amountStroops) {
      throw new DomainRuleError(
        'INSUFFICIENT_USDC_BALANCE',
        `Saldo USDC insuficiente para este retiro (disponible: ${sourceReadiness.usdcBalance} USDC · solicitado: ${formatExactStroopsToUsdc(amountStroops)} USDC).`,
        422
      );
    }

    if (isDestClassicG && destReadiness) {
      if (!destReadiness.existsOnNetwork) {
        throw new DomainRuleError(
          'DESTINATION_ACCOUNT_NOT_FOUND',
          'La cuenta clásica G... destino aún no existe en Stellar Testnet.',
          422
        );
      }
      if (!destReadiness.hasUsdcTrustline) {
        throw new DomainRuleError(
          'DESTINATION_USDC_TRUSTLINE_MISSING',
          'La cuenta clásica G... destino no tiene habilitada la línea de confianza (trustline) para recibir USDC en Stellar Testnet.',
          422
        );
      }
    }

    return {
      eligible: true,
      contractId: cleanSource,
      destinationAddress: cleanDest,
      destinationKind: isDestClassicG ? 'classic_g' : 'smart_c',
      requiresMemoWarning: isDestClassicG,
      amountUsdc: formatExactStroopsToUsdc(amountStroops),
      availableBalanceUsdc: sourceReadiness.usdcBalance,
      remainingVouchers: quota.remainingTransfers,
      circuitBreakerLevel: cb.level,
    };
  }
}

export const ozRelayerService = new OpenZeppelinRelayerService();
