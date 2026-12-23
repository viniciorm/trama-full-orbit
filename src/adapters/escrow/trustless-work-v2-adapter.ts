import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  TW_MAINNET_PROTOCOL_FEE_ADDRESS,
  getTrustlessWorkViewerUrl,
  resolveConfiguredTramaPlatformFee,
} from '@/core/domain/fees';
import { compactOnChainLabel } from '@/core/domain/hashing';
import {
  buildOptimalFeeBumpTransaction,
  estimateOperationFeeStroops,
  evaluateSponsoredFeeTolerance,
  getLiveSorobanCostRegime,
  recordSponsoredOperationMetric,
  type EconomicOperationKind,
} from '@/adapters/stellar/soroban-economics-guard';
import {
  DomainRuleError,
  formatStroopsToUsdc,
  isSmartAccountContractAddress,
  isValidClassicStellarAddress,
  isValidStellarAddress,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type {
  EscrowDistributionShare,
  EscrowOperationType,
  EscrowPort,
  OnChainEscrowState,
  PreparedEscrowTx,
  ProvisionEscrowInput,
  ProvisionedEscrowResult,
  SubmittedEscrowReceipt,
} from '@/core/ports/escrow-port';
import {
  TESTNET_USDC_ASSET,
  inspectTestnetAccount,
} from '@/adapters/stellar/testnet-account-helper';

export const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
export const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ||
  'https://horizon-testnet.stellar.org';
export const NETWORK_PASSPHRASE: string = StellarSdk.Networks.TESTNET;

export function assertTestnetOnlyEnvironment(): void {
  const configuredPassphrase =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE?.trim();
  if (
    configuredPassphrase &&
    configuredPassphrase !== StellarSdk.Networks.TESTNET
  ) {
    throw new DomainRuleError(
      'NON_TESTNET_FORBIDDEN',
      'Esta versión de TRAMA opera exclusivamente sobre Stellar Testnet.',
      403
    );
  }
}
export const USDC_SAC =
  process.env.NEXT_PUBLIC_USDC_SAC ||
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
export const TW_MR_V2_LATEST_WASM_HASH =
  'e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf';
export const TW_MR_V2_LEGACY_WASM_HASH =
  '3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c';
export const TW_MR_V2_WASM_HASH = TW_MR_V2_LATEST_WASM_HASH;
export const TW_OFFICIAL_TESTNET_PROTOCOL_FEE_ADDRESS =
  'GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF';

const MIN_XLM_FOR_SELF_GAS = 2.0;
// Testnet ceiling on the FeeBump *max fee bid*. Measured Ola 2 (Dec 2026): first-write Soroban ops on Testnet
// charge 13–42 XLM (e.g. fund_escrow fee_charged=423,438,628 stroops), so the former 0.50 XLM cap would block users.
const MAX_FEE_BUMP_STROOPS =
  process.env.TRAMA_FEE_BUMP_MAX_FEE_STROOPS?.trim() || '600000000';

export interface TestnetRoleInfraKeys {
  adminSecret: string;
  adminPublic: string;
  platformPublic: string;
  resolverSecret: string;
  resolverPublic: string;
}

const cachedSpecsByWasmHash = new Map<string, Promise<StellarSdk.contract.Spec>>();
let cachedInfraPromise: Promise<TestnetRoleInfraKeys> | null = null;
let learnedOfficialTestnetFeeAddress: string | null = null;

async function simulateWithRpcRetry(
  rpc: StellarSdk.rpc.Server,
  tx: StellarSdk.Transaction
): Promise<StellarSdk.rpc.Api.SimulateTransactionResponse> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await rpc.simulateTransaction(tx);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : JSON.stringify(err);
      const code = (err as { code?: number })?.code;
      if (
        attempt < 3 &&
        (code === -32004 ||
          msg.includes('preflight queue full') ||
          msg.includes('503') ||
          msg.includes('429'))
      ) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  return rpc.simulateTransaction(tx);
}

/**
 * Records the official Trustless Work Testnet protocol-fee wallet extracted
 * from an authentic Core API v2 unsigned XDR so direct Soroban RPC fallbacks
 * never guess or generate random accounts.
 */
export function recordLearnedOfficialProtocolFeeAddress(address: string): void {
  if (isValidClassicStellarAddress(address)) {
    learnedOfficialTestnetFeeAddress = address;
  }
}

/**
 * Resolves the official Trustless Work protocol fee destination address.
 * NEVER generates a random fallback account.
 */
export function resolveOfficialProtocolFeeAddress(
  explicitFromAgreement?: string | null
): string {
  if (NETWORK_PASSPHRASE === StellarSdk.Networks.PUBLIC) {
    return TW_MAINNET_PROTOCOL_FEE_ADDRESS;
  }

  const fromEnv =
    process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS?.trim() ||
    process.env.TRAMA_TESTNET_PROTOCOL_FEE_ADDRESS?.trim();

  if (fromEnv) {
    if (!isValidClassicStellarAddress(fromEnv)) {
      throw new DomainRuleError(
        'INVALID_PROTOCOL_FEE_ADDRESS',
        'La dirección TW_TESTNET_PROTOCOL_FEE_ADDRESS configurada no es una cuenta Stellar G... válida.',
        500
      );
    }
    return fromEnv;
  }

  if (learnedOfficialTestnetFeeAddress) {
    return learnedOfficialTestnetFeeAddress;
  }

  if (
    explicitFromAgreement &&
    isValidClassicStellarAddress(explicitFromAgreement)
  ) {
    return explicitFromAgreement;
  }

  throw new DomainRuleError(
    'OFFICIAL_PROTOCOL_FEE_ADDRESS_REQUIRED',
    'No se encontró la dirección oficial de comisiones de Trustless Work. Utiliza la ruta principal mediante @trustless-work/escrow-js (TRUSTLESS_WORK_API_KEY) o configura TW_TESTNET_PROTOCOL_FEE_ADDRESS con la cuenta oficial de Trustless Work (nunca cuentas aleatorias).',
    422
  );
}

/**
 * Truncates a string safely so its UTF-8 byte length never exceeds `maxBytes`
 * (Soroban `MAX_SHORT_STRING` on-chain is 100 UTF-8 bytes).
 */
export function truncateUtf8Bytes(input: string, maxBytes: number): string {
  const trimmed = input.trim();
  if (Buffer.byteLength(trimmed, 'utf8') <= maxBytes) {
    return trimmed;
  }
  let out = '';
  for (const ch of trimmed) {
    if (Buffer.byteLength(out + ch, 'utf8') > maxBytes) {
      break;
    }
    out += ch;
  }
  return out.trim();
}

/**
 * Normalizes Spanish labels sent into Soroban `String` fields to clean printable ASCII
 * so external XDR viewers (such as Trustless Work Escrow Viewer) never display raw
 * `\xc3\xa1` UTF-8 hex escapes, while full Spanish accents remain preserved in TRAMA's DB.
 */
export function toCleanSorobanAscii(input: string, maxBytes = 90): string {
  const ascii = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[—–]/g, '-')
    .replace(/[·•]/g, '-')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return truncateUtf8Bytes(ascii || 'TRAMA Escrow', maxBytes);
}

const ALLOWED_SOROBAN_FUNCTIONS_BY_OP: Partial<
  Record<EscrowOperationType, ReadonlyArray<string>>
> = {
  deploy_escrow: [
    'tw_new_multi_release_escrow',
    'tw_new_single_release_escrow',
    'deploy',
    'deploy_escrow',
    'deploy_multi_release',
    'deploy_multi_release_escrow',
    'create_escrow',
    'initialize_escrow',
  ],
  fund_escrow: ['fund_escrow'],
  milestone_checkin: ['change_milestone_status'],
  milestone_evidence: ['change_milestone_status'],
  milestone_approve: [
    'approve_milestone',
    'approve_milestones',
    'change_milestone_approved_flag',
  ],
  milestone_approve_and_release: ['approve_and_release_milestones'],
  milestone_release: ['release_funds', 'release_milestones'],
  milestone_dispute: ['dispute_milestone', 'dispute_milestones'],
  dispute_resolve: ['resolve_dispute'],
  withdraw_remaining_funds: ['withdraw_remaining_funds'],
};

/**
 * Extracts the invoked target contract ID and (for `release_funds` /
 * `approve_and_release_milestones`) the official `trustless_work_address`
 * (`args[1]`) from an unsigned or signed Soroban XDR.
 */
export function inspectSorobanInvokeXdr(xdrBase64: string): {
  sourceAccount: string;
  invokedContractId: string;
  functionName: string;
  extractedProtocolFeeAddress: string | null;
} {
  const parsed = StellarSdk.TransactionBuilder.fromXDR(
    xdrBase64,
    NETWORK_PASSPHRASE
  );
  const innerTx =
    parsed instanceof StellarSdk.FeeBumpTransaction
      ? parsed.innerTransaction
      : parsed;

  if (
    innerTx.operations.length !== 1 ||
    innerTx.operations[0].type !== 'invokeHostFunction'
  ) {
    throw new DomainRuleError(
      'XDR_OPERATION_FORBIDDEN',
      'La transacción XDR no corresponde a una invocación Soroban única.',
      403
    );
  }

  const invokeOp = innerTx.operations[0] as StellarSdk.Operation.InvokeHostFunction;
  if (invokeOp.func.type !== 'hostFunctionTypeInvokeContract') {
    throw new DomainRuleError(
      'XDR_OPERATION_FORBIDDEN',
      'La operación Soroban no es una invocación de contrato.',
      403
    );
  }

  const invokeArgs = invokeOp.func.value;
  const invokedContractId = StellarSdk.Address.fromScAddress(
    invokeArgs.contractAddress
  ).toString();
  const functionName = invokeArgs.functionName.toString();

  let extractedProtocolFeeAddress: string | null = null;
  if (
    (functionName === 'release_funds' ||
      functionName === 'approve_and_release_milestones' ||
      functionName === 'resolve_dispute' ||
      functionName === 'withdraw_remaining_funds') &&
    invokeArgs.args.length >= 2
  ) {
    try {
      const addr = StellarSdk.Address.fromScVal(invokeArgs.args[1]).toString();
      if (isValidClassicStellarAddress(addr)) {
        extractedProtocolFeeAddress = addr;
        recordLearnedOfficialProtocolFeeAddress(addr);
      }
    } catch {
      extractedProtocolFeeAddress = null;
    }
  }

  return {
    sourceAccount: innerTx.source,
    invokedContractId,
    functionName,
    extractedProtocolFeeAddress,
  };
}

/**
 * Cryptographic XDR Firewall: validates outer/inner transaction structure,
 * `sourceAccount`, Ed25519 signature (for classic `G...` accounts), and target
 * Soroban contract address before broadcasting to Trustless Work API or RPC.
 */
export function verifySignedEscrowXdrFirewall(params: {
  signedXdr: string;
  expectedSigner: string;
  expectedTargetContractId: string;
  expectedOperationType?: EscrowOperationType;
}): {
  parsed: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction;
  innerTx: StellarSdk.Transaction;
  outerTxHash: string;
  innerTxHash: string;
  functionName: string;
  extractedProtocolFeeAddress: string | null;
} {
  assertTestnetOnlyEnvironment();
  const parsed = StellarSdk.TransactionBuilder.fromXDR(
    params.signedXdr,
    NETWORK_PASSPHRASE
  );
  const innerTx =
    parsed instanceof StellarSdk.FeeBumpTransaction
      ? parsed.innerTransaction
      : parsed;

  if (isValidClassicStellarAddress(params.expectedSigner)) {
    if (innerTx.source !== params.expectedSigner) {
      throw new DomainRuleError(
        'XDR_SOURCE_MISMATCH',
        'La cuenta de origen de la transacción firmada no coincide con el actor autorizado.',
        403
      );
    }

    const expectedKeypair = StellarSdk.Keypair.fromPublicKey(
      params.expectedSigner
    );
    const txHashBytes = innerTx.hash();
    const hasValidSig = innerTx.signatures.some((sig) => {
      try {
        return expectedKeypair.verify(
          Buffer.from(txHashBytes),
          Buffer.from(sig.signature.value)
        );
      } catch {
        return false;
      }
    });

    if (!hasValidSig) {
      throw new DomainRuleError(
        'INVALID_TRANSACTION_SIGNATURE',
        'La firma criptográfica de la transacción no corresponde a la identidad autorizada.',
        403
      );
    }
  } else if (isSmartAccountContractAddress(params.expectedSigner)) {
    // SEC-02 Fix: Enforce strict SorobanAuthorizationEntry verification for Smart Accounts (`C...`)
    // supporting both V1 (`sorobanCredentialsAddress`) and Protocol 27 CAP-0071-02 (`sorobanCredentialsAddressV2`),
    // while strictly forbidding `sorobanCredentialsSourceAccount` (anti-sponsor-hijack invariant).
    const invokeOp = innerTx
      .operations[0] as StellarSdk.Operation.InvokeHostFunction;
    const authEntries = invokeOp?.auth ?? [];

    const hasSourceAccountAuth = authEntries.some(
      (entry) => entry.credentials.type === 'sorobanCredentialsSourceAccount'
    );
    if (hasSourceAccountAuth) {
      throw new DomainRuleError(
        'XDR_SPONSOR_SOURCE_AUTH_FORBIDDEN',
        'Transacción bloqueada: una operación de Smart Account no puede requerir autorización de la cuenta patrocinadora externa.',
        403
      );
    }

    const hasMatchingSignedSmartAuth = authEntries.some((entry) => {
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
      if (!addrCreds) return false;
      const entryAddr = StellarSdk.Address.fromScAddress(
        addrCreds.address
      ).toString();
      if (entryAddr !== params.expectedSigner) return false;
      if (addrCreds.signature.type === 'scvVoid') return false;
      const rootFn = entry.rootInvocation.function;
      if (rootFn.type !== 'sorobanAuthorizedFunctionTypeContractFn') {
        return false;
      }
      const authTargetContract = StellarSdk.Address.fromScAddress(
        rootFn.contractFn.contractAddress
      ).toString();
      return authTargetContract === params.expectedTargetContractId;
    });

    if (!hasMatchingSignedSmartAuth) {
      throw new DomainRuleError(
        'INVALID_SMART_ACCOUNT_AUTHORIZATION',
        'Falta la firma de autorización Soroban (Passkey / Smart Account) correspondiente al actor autorizado.',
        403
      );
    }
  } else {
    throw new DomainRuleError(
      'INVALID_EXPECTED_SIGNER',
      'Identidad firmante inválida en validación de firewall XDR.',
      403
    );
  }

  const meta = inspectSorobanInvokeXdr(params.signedXdr);
  if (meta.invokedContractId !== params.expectedTargetContractId) {
    throw new DomainRuleError(
      'XDR_TARGET_CONTRACT_MISMATCH',
      'La transacción intenta invocar un contrato distinto al esperado para esta operación.',
      403
    );
  }

  if (params.expectedOperationType) {
    const allowedFns =
      ALLOWED_SOROBAN_FUNCTIONS_BY_OP[params.expectedOperationType];
    if (allowedFns && !allowedFns.includes(meta.functionName)) {
      throw new DomainRuleError(
        'XDR_FUNCTION_MISMATCH',
        `La función Soroban firmada (${meta.functionName}) no corresponde a la operación autorizada (${params.expectedOperationType}).`,
        403
      );
    }
  }

  return {
    parsed,
    innerTx,
    outerTxHash: Buffer.from(parsed.hash()).toString('hex'),
    innerTxHash: Buffer.from(innerTx.hash()).toString('hex'),
    functionName: meta.functionName,
    extractedProtocolFeeAddress: meta.extractedProtocolFeeAddress,
  };
}

async function getTwMultiReleaseV2Spec(
  rpc: StellarSdk.rpc.Server,
  wasmHashHex: string = TW_MR_V2_WASM_HASH
): Promise<StellarSdk.contract.Spec> {
  const normalizedHash = wasmHashHex.toLowerCase();
  let existing = cachedSpecsByWasmHash.get(normalizedHash);
  if (!existing) {
    existing = (async () => {
      const key = StellarSdk.xdr.LedgerKey.contractCode(
        new StellarSdk.xdr.LedgerKeyContractCode({
          hash: Buffer.from(normalizedHash, 'hex'),
        })
      );
      const res = await rpc.getLedgerEntries(key);
      if (!res.entries || res.entries.length === 0) {
        throw new Error(
          `Official Trustless Work Multi-Release V2 WASM (${normalizedHash}) not found on RPC.`
        );
      }
      const entryVal = res.entries[0].val as unknown as {
        value?: { code: Uint8Array };
        contractCode?: () => { code: () => Uint8Array };
      };
      const rawCode =
        entryVal.value?.code ?? entryVal.contractCode?.().code();
      if (!rawCode) {
        throw new Error('Could not decode ContractCode bytes from RPC response.');
      }
      return StellarSdk.contract.Spec.fromWasm(Buffer.from(rawCode));
    })();
    cachedSpecsByWasmHash.set(normalizedHash, existing);
  }
  return existing;
}

const contractInstanceWasmCache = new Map<string, string>();

export const TW_MR_V2_FACTORY_TESTNET =
  process.env.TW_V2_FACTORY_CONTRACT_ID?.trim() ||
  'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W';

async function resolveContractInstanceSpec(
  rpc: StellarSdk.rpc.Server,
  contractId: string
): Promise<StellarSdk.contract.Spec> {
  const cachedHex = contractInstanceWasmCache.get(contractId);
  if (cachedHex) {
    return getTwMultiReleaseV2Spec(rpc, cachedHex);
  }
  try {
    const instanceEntry = await rpc.getContractData(
      contractId,
      StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance()
    );
    const rawVal = instanceEntry.val as unknown as {
      type?: string;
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
    const rawBytes =
      wasmField &&
      typeof (wasmField as { toBytes?: () => Uint8Array }).toBytes ===
        'function'
        ? (wasmField as { toBytes: () => Uint8Array }).toBytes()
        : (wasmField as Uint8Array | Buffer | undefined);
    if (rawBytes) {
      const hex = Buffer.from(rawBytes).toString('hex').toLowerCase();
      contractInstanceWasmCache.set(contractId, hex);
      return getTwMultiReleaseV2Spec(rpc, hex);
    }
  } catch {
    // Fallback to configured default WASM hash
  }
  return getTwMultiReleaseV2Spec(rpc, TW_MR_V2_WASM_HASH);
}

async function ensureClassicTestnetAccountWithUsdcTrustline(
  kp: StellarSdk.Keypair
): Promise<void> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const readiness = await inspectTestnetAccount(kp.publicKey());
  if (!readiness.existsOnNetwork) {
    const res = await fetch(
      `https://friendbot.stellar.org?addr=${kp.publicKey()}`
    );
    if (!res.ok) {
      throw new Error(`Friendbot failed for infra account ${kp.publicKey()}`);
    }
  }
  const afterFund = await inspectTestnetAccount(kp.publicKey());
  if (!afterFund.hasUsdcTrustline) {
    const acc = await horizon.loadAccount(kp.publicKey());
    const tx = new StellarSdk.TransactionBuilder(acc, {
      fee: '10000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        StellarSdk.Operation.changeTrust({ asset: TESTNET_USDC_ASSET })
      )
      .setTimeout(60)
      .build();
    tx.sign(kp);
    await horizon.submitTransaction(tx);
  }
}

/**
 * Loads or initializes TRAMA's own platform role accounts (`admin`, `platform`,
 * and `disputeResolver`) on Testnet.
 * IMPORTANT: Never generates a random protocol-fee account for Trustless Work.
 */
export async function getOrBootstrapTramaRoleInfra(): Promise<TestnetRoleInfraKeys> {
  if (cachedInfraPromise) return cachedInfraPromise;

  cachedInfraPromise = (async () => {
    const envAdmin = process.env.TRAMA_TESTNET_ADMIN_SECRET?.trim();
    const envResolver = process.env.TRAMA_TESTNET_RESOLVER_SECRET?.trim();
    const envPlatformPub =
      process.env.TRAMA_PLATFORM_FEE_RECEIVER_ADDRESS?.trim();

    if (envAdmin && envResolver) {
      const adminKp = StellarSdk.Keypair.fromSecret(envAdmin);
      const resolverKp = StellarSdk.Keypair.fromSecret(envResolver);
      await Promise.all([
        ensureClassicTestnetAccountWithUsdcTrustline(adminKp),
        ensureClassicTestnetAccountWithUsdcTrustline(resolverKp),
      ]);
      const platformPublic =
        envPlatformPub && isValidClassicStellarAddress(envPlatformPub)
          ? envPlatformPub
          : adminKp.publicKey();
      return {
        adminSecret: adminKp.secret(),
        adminPublic: adminKp.publicKey(),
        platformPublic,
        resolverSecret: resolverKp.secret(),
        resolverPublic: resolverKp.publicKey(),
      };
    }

    // SEC-03 Fix: Never generate ephemeral keys in `/tmp` on Vercel / production serverless runtimes.
    const isStrictServerless =
      process.env.VERCEL === '1' ||
      (process.env.NODE_ENV === 'production' &&
        process.env.TRAMA_ALLOW_EPHEMERAL_TESTNET_INFRA !== 'true');
    if (isStrictServerless) {
      throw new DomainRuleError(
        'SERVER_INFRA_SECRETS_REQUIRED',
        'Configuración incompleta en servidor: TRAMA_TESTNET_ADMIN_SECRET y TRAMA_TESTNET_RESOLVER_SECRET deben estar definidas en variables de entorno (se prohíbe generar llaves efímeras en /tmp).',
        503
      );
    }

    const cacheDir = path.join(process.cwd(), '.stellar');
    const cacheFile = path.join(cacheDir, 'testnet-infra.json');

    let stored: Partial<TestnetRoleInfraKeys> = {};
    try {
      if (fs.existsSync(cacheFile)) {
        stored = JSON.parse(
          fs.readFileSync(cacheFile, 'utf8')
        ) as Partial<TestnetRoleInfraKeys>;
      }
    } catch {
      stored = {};
    }

    const adminKp = stored.adminSecret
      ? StellarSdk.Keypair.fromSecret(stored.adminSecret)
      : StellarSdk.Keypair.random();
    const resolverKp = stored.resolverSecret
      ? StellarSdk.Keypair.fromSecret(stored.resolverSecret)
      : StellarSdk.Keypair.random();

    const platformPublic =
      envPlatformPub && isValidClassicStellarAddress(envPlatformPub)
        ? envPlatformPub
        : adminKp.publicKey();

    const cleanRecord: TestnetRoleInfraKeys = {
      adminSecret: adminKp.secret(),
      adminPublic: adminKp.publicKey(),
      platformPublic,
      resolverSecret: resolverKp.secret(),
      resolverPublic: resolverKp.publicKey(),
    };

    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify(cleanRecord, null, 2), {
        mode: 0o600,
      });
    } catch {
      // Read-only serverless filesystem fallback: keys remain cached in memory
    }

    await Promise.all([
      ensureClassicTestnetAccountWithUsdcTrustline(adminKp),
      ensureClassicTestnetAccountWithUsdcTrustline(resolverKp),
    ]);

    return cleanRecord;
  })().catch((err) => {
    cachedInfraPromise = null;
    throw err;
  });

  return cachedInfraPromise;
}

async function submitAndConfirmRpc(
  rpc: StellarSdk.rpc.Server,
  signedTx: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction,
  contextLabel: string
): Promise<{
  txHash: string;
  ledger: number;
  returnValue?: StellarSdk.xdr.ScVal;
  feeChargedStroops?: string;
}> {
  let sendRes = await rpc.sendTransaction(signedTx);
  for (let i = 0; sendRes.status === 'TRY_AGAIN_LATER' && i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    sendRes = await rpc.sendTransaction(signedTx);
  }
  if (sendRes.status === 'ERROR') {
    throw new DomainRuleError(
      'STELLAR_TX_REJECTED',
      `La red Stellar rechazó la transacción (${contextLabel}).`,
      422
    );
  }

  const poll = await rpc.pollTransaction(sendRes.hash, { attempts: 35 });
  if (poll.status !== 'SUCCESS') {
    throw new DomainRuleError(
      'STELLAR_TX_FAILED',
      `La transacción ${sendRes.hash} falló al ejecutarse en Soroban (${poll.status}).`,
      422
    );
  }

  const feeChargedStroops = (
    poll as unknown as { resultXdr?: StellarSdk.xdr.TransactionResult }
  ).resultXdr?.feeCharged?.toString();

  return {
    txHash: sendRes.hash,
    ledger: poll.ledger,
    returnValue: poll.returnValue,
    feeChargedStroops,
  };
}

/**
 * Direct Soroban RPC engine for Trustless Work Multi-Release V2:
 * - Independent on-chain state & balance verification (`get_escrow`, SAC `balance`).
 * - Read-only transaction status lookup (`findTransactionOnChain`) to prevent duplicate writes.
 * - `FeeBumpTransaction` gas sponsorship when user accounts lack XLM.
 * - Direct contract invocation capability for Smart Accounts (`C...`).
 */
export class TrustlessWorkMultiReleaseV2Adapter implements EscrowPort {
  public readonly rpc = new StellarSdk.rpc.Server(RPC_URL);

  isOfficialSdkConfigured(): boolean {
    return false;
  }

  /**
   * Read-only lookup on Soroban RPC to check whether a signed transaction hash
   * already landed on-chain without broadcasting anything.
   */
  async findTransactionOnChain(txHash: string): Promise<{
    status: 'SUCCESS' | 'FAILED' | 'NOT_FOUND';
    ledger?: number;
    returnValue?: StellarSdk.xdr.ScVal;
  }> {
    try {
      const txRes = await this.rpc.getTransaction(txHash);
      if (txRes.status === StellarSdk.rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          status: 'SUCCESS',
          ledger: txRes.ledger,
          returnValue: txRes.returnValue,
        };
      }
      if (txRes.status === StellarSdk.rpc.Api.GetTransactionStatus.FAILED) {
        return {
          status: 'FAILED',
          ledger: txRes.ledger,
        };
      }
      return { status: 'NOT_FOUND' };
    } catch {
      return { status: 'NOT_FOUND' };
    }
  }

  /**
   * Read-only polling of an already-submitted transaction hash (used when Core API
   * returns `STELLAR_TX_SUBMITTED_INDEXER_LAGGING` or experiences an HTTP timeout).
   * Never broadcasts any transaction.
   */
  async waitForExistingTransactionOnChain(
    txHash: string,
    attempts = 8,
    intervalMs = 1500
  ): Promise<{
    status: 'SUCCESS' | 'FAILED' | 'NOT_FOUND';
    ledger?: number;
    returnValue?: StellarSdk.xdr.ScVal;
  }> {
    for (let i = 0; i < attempts; i++) {
      const found = await this.findTransactionOnChain(txHash);
      if (found.status !== 'NOT_FOUND') {
        return found;
      }
      if (i < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }
    return { status: 'NOT_FOUND' };
  }

  async readRawEscrowStruct(
    contractId: string
  ): Promise<Record<string, unknown>> {
    const spec = await resolveContractInstanceSpec(this.rpc, contractId);
    const acc = new StellarSdk.Account(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      '0'
    );
    const contract = new StellarSdk.Contract(contractId);
    const tx = new StellarSdk.TransactionBuilder(acc, {
      fee: '100',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call('get_escrow'))
      .setTimeout(30)
      .build();

    const sim = await simulateWithRpcRetry(this.rpc, tx);
    if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) {
      throw new DomainRuleError(
        'ESCROW_READ_FAILED',
        `No fue posible consultar el estado del contrato ${contractId} en Stellar RPC.`,
        502
      );
    }
    const decoded = spec.funcResToNative('get_escrow', sim.result.retval) as {
      unwrap?: () => Record<string, unknown>;
    } & Record<string, unknown>;
    return typeof decoded.unwrap === 'function' ? decoded.unwrap() : decoded;
  }

  async readUsdcContractBalanceStroops(contractId: string): Promise<bigint> {
    try {
      const acc = new StellarSdk.Account(
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        '0'
      );
      const sac = new StellarSdk.Contract(USDC_SAC);
      const tx = new StellarSdk.TransactionBuilder(acc, {
        fee: '100',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          sac.call('balance', new StellarSdk.Address(contractId).toScVal())
        )
        .setTimeout(30)
        .build();

      const sim = await simulateWithRpcRetry(this.rpc, tx);
      if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) {
        return 0n;
      }
      return BigInt(StellarSdk.scValToNative(sim.result.retval));
    } catch {
      return 0n;
    }
  }

  async ensureEscrowDeployed(
    input: ProvisionEscrowInput
  ): Promise<ProvisionedEscrowResult> {
    const [clientCheck, providerCheck, infra, spec, regime] = await Promise.all([
      inspectTestnetAccount(input.clientAddress),
      inspectTestnetAccount(input.providerAddress),
      getOrBootstrapTramaRoleInfra(),
      getTwMultiReleaseV2Spec(this.rpc, TW_MR_V2_LATEST_WASM_HASH),
      getLiveSorobanCostRegime(),
    ]);

    if (!clientCheck.existsOnNetwork || !clientCheck.hasUsdcTrustline) {
      throw new DomainRuleError(
        'CLIENT_TRUSTLINE_MISSING',
        'La cuenta del contratante necesita estar activa en Testnet y tener habilitado USDC antes de iniciar la custodia.',
        422
      );
    }

    // Vector V3 closed: Verify the client holds the full required USDC balance BEFORE
    // spending any treasury gas deploying an escrow contract (for BOTH G... and C... accounts!)
    const requiredTotalStroops = input.milestones.reduce(
      (sum, m) => sum + parseUsdcToStroops(m.amountUsdc),
      0n
    );
    const availableClientUsdcStroops = parseUsdcToStroops(
      Number(clientCheck.usdcBalance || '0')
    );
    if (availableClientUsdcStroops < requiredTotalStroops) {
      throw new DomainRuleError(
        'INSUFFICIENT_USDC_BALANCE',
        `Saldo USDC insuficiente para activar custodia (${clientCheck.usdcBalance} USDC disponibles vs ${(Number(requiredTotalStroops) / 1e7).toFixed(2)} USDC requeridos).`,
        422
      );
    }

    if (!providerCheck.existsOnNetwork || !providerCheck.hasUsdcTrustline) {
      throw new DomainRuleError(
        'PROVIDER_TRUSTLINE_MISSING',
        'La cuenta del prestador debe estar activa en Testnet y tener habilitado USDC para recibir liberaciones del contrato.',
        422
      );
    }

    const designatedResolver =
      input.arbiterAddress && isValidStellarAddress(input.arbiterAddress)
        ? input.arbiterAddress
        : infra.resolverPublic;

    if (
      infra.adminPublic === input.clientAddress ||
      infra.adminPublic === input.providerAddress ||
      designatedResolver === input.clientAddress ||
      designatedResolver === input.providerAddress ||
      designatedResolver === infra.platformPublic
    ) {
      throw new DomainRuleError(
        'ROLE_CONFLICT',
        'Conflicto de roles: el árbitro designado o las cuentas administrativas no pueden coincidir con contratante o prestador.',
        422
      );
    }

    const feeConfig = resolveConfiguredTramaPlatformFee();
    const platformFeeBps = input.platformFeeBps ?? feeConfig.bps;

    const escrowProperties = {
      engagement_id: truncateUtf8Bytes(input.engagementId, 64),
      title: compactOnChainLabel(input.title, 42),
      description: input.agreementCommitmentHash,
      platform_fee: platformFeeBps,
      receiver_memo: 0,
      roles: {
        admin: infra.adminPublic,
        approvers: [input.clientAddress],
        service_providers: [input.providerAddress],
        platform: infra.platformPublic,
        release_signers: [input.clientAddress],
        dispute_resolvers: [designatedResolver],
        observers: [],
      },
      trustline: {
        address: USDC_SAC,
      },
      milestones: input.milestones.map((m) => ({
        description: compactOnChainLabel(
          m.description || `Hito ${m.index + 1}`,
          38
        ),
        status: 'pending',
        evidence: '',
        amount: parseUsdcToStroops(m.amountUsdc),
        receiver: m.receiverAddress,
        approvals: {
          target: 1,
          approval_count: 0,
          approved_by: [],
        },
        dispute: {
          is_disputed: false,
          reason: '',
          resolved: false,
        },
        released: false,
      })),
    };

    const adminKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);
    const adminAcc = await this.rpc.getAccount(adminKp.publicKey());
    const initArgs = spec.funcArgsToScVals('initialize_escrow', {
      escrow_properties: escrowProperties,
    });

    // Verify official Trustless Work V2 Factory provenance on-chain before 1-tx atomic invocation
    const factoryContractId = TW_MR_V2_FACTORY_TESTNET;
    const factoryInst = await this.rpc.getContractData(
      factoryContractId,
      StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance()
    );
    const rawFactoryExec = (
      factoryInst.val as unknown as {
        contractData?: {
          val?: {
            instance?: {
              executable?: {
                wasmHash?: { toBytes?: () => Uint8Array } | Uint8Array | Buffer;
              };
            };
          };
        };
      }
    ).contractData?.val?.instance?.executable?.wasmHash;
    const factoryBytes =
      rawFactoryExec &&
      typeof (rawFactoryExec as { toBytes?: () => Uint8Array }).toBytes ===
        'function'
        ? (rawFactoryExec as { toBytes: () => Uint8Array }).toBytes()
        : (rawFactoryExec as Uint8Array | Buffer | undefined);
    const factoryWasmHex = factoryBytes
      ? Buffer.from(factoryBytes).toString('hex').toLowerCase()
      : '';

    if (
      factoryWasmHex !== TW_MR_V2_LATEST_WASM_HASH.toLowerCase() &&
      factoryWasmHex !== TW_MR_V2_LEGACY_WASM_HASH.toLowerCase()
    ) {
      throw new DomainRuleError(
        'UNVERIFIED_TW_FACTORY_WASM',
        `El contrato Factory configurado (${factoryContractId}) no coincide con el WASM oficial de Trustless Work V2.`,
        403
      );
    }

    const escrowWasmBytes = Buffer.from(factoryWasmHex, 'hex');
    const factoryContract = new StellarSdk.Contract(factoryContractId);

    const simulateFactoryDeployOnce = async (
      targetRegime: Awaited<ReturnType<typeof getLiveSorobanCostRegime>>
    ) => {
      const freshAdminAcc = await this.rpc.getAccount(adminKp.publicKey());
      const inclusionBid =
        targetRegime.recommendedInclusionBaseFeeStroops.toString();
      const candidateCallTx = new StellarSdk.TransactionBuilder(freshAdminAcc, {
        fee: inclusionBid,
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          factoryContract.call(
            'tw_new_multi_release_escrow',
            new StellarSdk.Address(adminKp.publicKey()).toScVal(),
            StellarSdk.xdr.ScVal.scvBytes(escrowWasmBytes),
            StellarSdk.xdr.ScVal.scvBytes(crypto.randomBytes(32)),
            StellarSdk.xdr.ScVal.scvSymbol('initialize_escrow'),
            StellarSdk.xdr.ScVal.scvVec(initArgs),
            StellarSdk.xdr.ScVal.scvVec([
              new StellarSdk.Address(adminKp.publicKey()).toScVal(),
              StellarSdk.xdr.ScVal.scvBytes(escrowWasmBytes),
            ])
          )
        )
        .setTimeout(90)
        .build();

      const simRes = await simulateWithRpcRetry(this.rpc, candidateCallTx);
      if (StellarSdk.rpc.Api.isSimulationError(simRes)) {
        throw new DomainRuleError(
          'FACTORY_DEPLOY_SIMULATION_FAILED',
          `La Factory oficial de Trustless Work V2 rechazó la inicialización atómica: ${simRes.error}`,
          422
        );
      }

      const assembledTx = StellarSdk.rpc
        .assembleTransaction(candidateCallTx, simRes)
        .build();
      return { simFactory: simRes, preparedFactoryTx: assembledTx };
    };

    const initialSim = await simulateFactoryDeployOnce(regime);
    let simFactory = initialSim.simFactory;
    let preparedFactoryTx = initialSim.preparedFactoryTx;

    const feeDecision = await evaluateSponsoredFeeTolerance({
      operationKind: 'deploy_escrow_factory',
      declaredMaxFeeStroops: BigInt(preparedFactoryTx.fee),
      regime,
      milestoneCount: input.milestones.length,
      simLatestLedger: simFactory.latestLedger,
      fundsSafeVerified: true,
      resimulateOnceFn: async (freshRegime) => {
        const rerun = await simulateFactoryDeployOnce(freshRegime);
        return {
          declaredMaxFeeStroops: BigInt(rerun.preparedFactoryTx.fee),
          simLatestLedger: rerun.simFactory.latestLedger,
          preparedArtifact: rerun,
        };
      },
    });

    if (feeDecision.preparedArtifact) {
      simFactory = feeDecision.preparedArtifact.simFactory;
      preparedFactoryTx = feeDecision.preparedArtifact.preparedFactoryTx;
    }

    preparedFactoryTx.sign(adminKp);
    const factoryReceipt = await submitAndConfirmRpc(
      this.rpc,
      preparedFactoryTx,
      'deploy_escrow_factory_v2'
    );

    if (
      !factoryReceipt.returnValue ||
      factoryReceipt.returnValue.type !== 'scvVec' ||
      !factoryReceipt.returnValue.vec ||
      factoryReceipt.returnValue.vec.length < 1
    ) {
      throw new Error(
        'Official Trustless Work V2 Factory returned no deployed contract address.'
      );
    }

    const contractId = StellarSdk.Address.fromScVal(
      factoryReceipt.returnValue.vec[0]
    ).toString();
    contractInstanceWasmCache.set(contractId, factoryWasmHex);

    await recordSponsoredOperationMetric({
      txHash: factoryReceipt.txHash,
      operationKind: 'deploy_escrow_factory',
      actorAddress: input.clientAddress,
      providerUsed: 'trama-admin-factory-v2-1tx',
      estimatedFeeStroops: simFactory.minResourceFee || '0',
      declaredMaxFeeStroops: preparedFactoryTx.fee,
      inFlightRequiredStroops: preparedFactoryTx.fee,
      actualNetFeeStroops:
        factoryReceipt.feeChargedStroops || simFactory.minResourceFee || '0',
      regime: feeDecision.regime,
    }).catch(() => {});

    let knownProtocolFeeAddress: string | null = null;
    try {
      knownProtocolFeeAddress = resolveOfficialProtocolFeeAddress(null);
    } catch {
      knownProtocolFeeAddress = null;
    }

    return {
      contractId,
      adminAddress: infra.adminPublic,
      resolverAddress: designatedResolver,
      protocolFeeAddress: knownProtocolFeeAddress,
      deployTxHash: factoryReceipt.txHash,
      deployLedger: factoryReceipt.ledger,
      deployFeeChargedStroops: factoryReceipt.feeChargedStroops,
      deployMaxFeeStroops: preparedFactoryTx.fee,
      usedOfficialFactory: true,
      routeUsed: 'soroban-rpc-direct',
    };
  }

  private async buildPreparedSorobanTx(params: {
    contractId: string;
    signerAddress: string;
    fnName: string;
    argsObj?: Record<string, unknown>;
    explicitScArgs?: StellarSdk.xdr.ScVal[];
    operationType: EscrowOperationType;
    extractedProtocolFeeAddress?: string | null;
  }): Promise<PreparedEscrowTx> {
    const isSmartAccount = isSmartAccountContractAddress(params.signerAddress);
    const [spec, signerAcc, regime] = await Promise.all([
      resolveContractInstanceSpec(this.rpc, params.contractId),
      isSmartAccount
        ? Promise.resolve(
            new StellarSdk.Account(
              'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
              '0'
            )
          )
        : this.rpc.getAccount(params.signerAddress),
      getLiveSorobanCostRegime(),
    ]);

    const contract = new StellarSdk.Contract(params.contractId);
    const scArgs =
      params.explicitScArgs ??
      spec.funcArgsToScVals(params.fnName, params.argsObj ?? {});

    const rawTx = new StellarSdk.TransactionBuilder(signerAcc, {
      fee: regime.recommendedInclusionBaseFeeStroops.toString(),
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call(params.fnName, ...scArgs))
      .setTimeout(180)
      .build();

    const sim = await simulateWithRpcRetry(this.rpc, rawTx);
    if (StellarSdk.rpc.Api.isSimulationError(sim)) {
      throw new DomainRuleError(
        'SOROBAN_SIMULATION_REJECTED',
        `Operación rechazada por el contrato inteligente: ${sim.error}`,
        422
      );
    }

    if (isSmartAccount) {
      const invokeOp = rawTx
        .operations[0] as StellarSdk.Operation.InvokeHostFunction;
      const latestLedger = sim.latestLedger || 0;
      return {
        signingMode: 'soroban_auth_entry',
        unsignedXdr: rawTx.toXDR(),
        funcXdr: invokeOp.func.toXDR('base64'),
        authEntriesXdr: (sim.result?.auth ?? []).map((e) => e.toXDR('base64')),
        expirationLedger: latestLedger + 240,
        estimatedFeeStroops: sim.minResourceFee,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: params.operationType,
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
        extractedProtocolFeeAddress: params.extractedProtocolFeeAddress ?? null,
      };
    }

    const prepared = StellarSdk.rpc.assembleTransaction(rawTx, sim).build();
    return {
      signingMode: 'classic_tx',
      unsignedXdr: prepared.toXDR(),
      estimatedFeeStroops: prepared.fee,
      contractId: params.contractId,
      invocationTargetContractId: params.contractId,
      operationType: params.operationType,
      expectedSigner: params.signerAddress,
      routeUsed: 'soroban-rpc-direct',
      extractedProtocolFeeAddress: params.extractedProtocolFeeAddress ?? null,
    };
  }

  async prepareFundEscrow(params: {
    contractId: string;
    signerAddress: string;
    amountUsdc: string;
  }): Promise<PreparedEscrowTx> {
    const currentEscrow = await this.readRawEscrowStruct(params.contractId);
    const amountStroops = parseUsdcToStroops(params.amountUsdc);

    const clientCheck = await inspectTestnetAccount(params.signerAddress);
    if (
      !clientCheck.hasUsdcTrustline ||
      Number(clientCheck.usdcBalance) <= 0 ||
      parseUsdcToStroops(Number(clientCheck.usdcBalance)) < amountStroops
    ) {
      throw new DomainRuleError(
        'INSUFFICIENT_USDC_BALANCE',
        `Saldo USDC insuficiente en tu cuenta (${clientCheck.usdcBalance} USDC disponibles; se requieren ${params.amountUsdc} USDC). Usa el asistente Testnet para obtener USDC de prueba.`,
        422
      );
    }

    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.signerAddress,
      fnName: 'fund_escrow',
      argsObj: {
        signer: params.signerAddress,
        expected_escrow: currentEscrow,
        amount: amountStroops,
      },
      operationType: 'fund_escrow',
    });
  }

  async prepareUpdateMilestoneStatus(params: {
    contractId: string;
    serviceProviderAddress: string;
    milestoneIndex: number;
    newStatus: string;
    evidenceCommitmentHash: string;
  }): Promise<PreparedEscrowTx> {
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.serviceProviderAddress,
      fnName: 'change_milestone_status',
      argsObj: {
        updates: [
          {
            milestone_index: params.milestoneIndex,
            new_status: params.newStatus.slice(0, 48),
            new_evidence: params.evidenceCommitmentHash.slice(0, 200),
          },
        ],
        service_provider: params.serviceProviderAddress,
      },
      operationType:
        params.milestoneIndex === 0 ? 'milestone_checkin' : 'milestone_evidence',
    });
  }

  async prepareApproveMilestone(params: {
    contractId: string;
    approverAddress: string;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx> {
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.approverAddress,
      fnName: 'approve_milestones',
      argsObj: {
        milestone_indices: [params.milestoneIndex],
        approver: params.approverAddress,
      },
      operationType: 'milestone_approve',
    });
  }

  async prepareApproveAndReleaseMilestone(params: {
    contractId: string;
    signerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx> {
    const officialFeeAddr = resolveOfficialProtocolFeeAddress(
      params.protocolFeeAddress
    );
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.signerAddress,
      fnName: 'approve_and_release_milestones',
      argsObj: {
        signer: params.signerAddress,
        trustless_work_address: officialFeeAddr,
        milestone_indices: [params.milestoneIndex],
      },
      operationType: 'milestone_approve_and_release',
      extractedProtocolFeeAddress: officialFeeAddr,
    });
  }

  async prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx> {
    const officialFeeAddr = resolveOfficialProtocolFeeAddress(
      params.protocolFeeAddress
    );
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.releaseSignerAddress,
      fnName: 'release_funds',
      argsObj: {
        release_signer: params.releaseSignerAddress,
        trustless_work_address: officialFeeAddr,
        milestone_indices: [params.milestoneIndex],
      },
      operationType: 'milestone_release',
      extractedProtocolFeeAddress: officialFeeAddr,
    });
  }

  private buildCanonicalDistributionScMap(
    distributions: EscrowDistributionShare[]
  ): StellarSdk.xdr.ScVal {
    const mergedByRecipient = new Map<string, bigint>();
    for (const share of distributions) {
      const addr = share.recipientAddress.trim();
      if (!isValidStellarAddress(addr)) {
        throw new DomainRuleError(
          'INVALID_DISTRIBUTION_RECIPIENT',
          `Dirección de distribución inválida: ${addr}.`,
          400
        );
      }
      const stroops = parseUsdcToStroops(share.amountUsdc);
      mergedByRecipient.set(addr, (mergedByRecipient.get(addr) ?? 0n) + stroops);
    }

    const entries = [...mergedByRecipient.entries()].map(
      ([addr, stroops]) =>
        new StellarSdk.xdr.ScMapEntry({
          key: new StellarSdk.Address(addr).toScVal(),
          val: StellarSdk.nativeToScVal(stroops, { type: 'i128' }),
        })
    );
    // Soroban requires canonical XDR byte ordering on ScMap keys (`G...` before `C...`)
    entries.sort((left, right) =>
      Buffer.compare(
        Buffer.from(left.key.toXDR()),
        Buffer.from(right.key.toXDR())
      )
    );
    return StellarSdk.xdr.ScVal.scvMap(entries);
  }

  async prepareDisputeMilestone(params: {
    contractId: string;
    signerAddress: string;
    milestoneIndex: number;
    reason: string;
  }): Promise<PreparedEscrowTx> {
    const cleanReason = toCleanSorobanAscii(
      params.reason || 'Disputa formal abierta en TRAMA',
      90
    );
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.signerAddress,
      fnName: 'dispute_milestones',
      argsObj: {
        signer: params.signerAddress,
        milestone_indices: [params.milestoneIndex],
        reason: cleanReason,
      },
      operationType: 'milestone_dispute',
    });
  }

  async prepareResolveDispute(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndices: number[];
    distributions: EscrowDistributionShare[];
  }): Promise<PreparedEscrowTx> {
    // Section 9: Independent live Soroban RPC verification of authorized on-chain dispute_resolver
    const rawEscrow = await this.readRawEscrowStruct(params.contractId);
    const rawRoles = (rawEscrow.roles as Record<string, unknown>) || {};
    const onChainResolvers = Array.isArray(rawRoles.dispute_resolvers)
      ? (rawRoles.dispute_resolvers as unknown[]).map((r) => String(r))
      : rawRoles.dispute_resolver
        ? [String(rawRoles.dispute_resolver)]
        : [];
    if (
      onChainResolvers.length > 0 &&
      !onChainResolvers.includes(params.disputeResolverAddress)
    ) {
      throw new DomainRuleError(
        'ONCHAIN_DISPUTE_RESOLVER_MISMATCH',
        'Verificación on-chain rechazada: la cuenta solicitante no coincide con el dispute_resolver autorizado en el contrato Trustless Work V2.',
        403
      );
    }

    const officialFeeAddr = resolveOfficialProtocolFeeAddress(
      params.protocolFeeAddress
    );
    const distributionsMap = this.buildCanonicalDistributionScMap(
      params.distributions
    );
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.disputeResolverAddress,
      fnName: 'resolve_dispute',
      explicitScArgs: [
        new StellarSdk.Address(params.disputeResolverAddress).toScVal(),
        new StellarSdk.Address(officialFeeAddr).toScVal(),
        StellarSdk.xdr.ScVal.scvVec(
          params.milestoneIndices.map((idx) =>
            StellarSdk.nativeToScVal(idx, { type: 'u32' })
          )
        ),
        distributionsMap,
      ],
      operationType: 'dispute_resolve',
      extractedProtocolFeeAddress: officialFeeAddr,
    });
  }

  async prepareWithdrawRemainingFunds(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    distributions: EscrowDistributionShare[];
  }): Promise<PreparedEscrowTx> {
    const officialFeeAddr = resolveOfficialProtocolFeeAddress(
      params.protocolFeeAddress
    );
    const distributionsMap = this.buildCanonicalDistributionScMap(
      params.distributions
    );
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.disputeResolverAddress,
      fnName: 'withdraw_remaining_funds',
      explicitScArgs: [
        new StellarSdk.Address(params.disputeResolverAddress).toScVal(),
        new StellarSdk.Address(officialFeeAddr).toScVal(),
        distributionsMap,
      ],
      operationType: 'withdraw_remaining_funds',
      extractedProtocolFeeAddress: officialFeeAddr,
    });
  }

  async shouldSponsorGasForSigner(signerAddress: string): Promise<boolean> {
    if (!isValidClassicStellarAddress(signerAddress)) {
      return true;
    }
    try {
      const readiness = await inspectTestnetAccount(signerAddress);
      return Number(readiness.xlmBalance || '0') < MIN_XLM_FOR_SELF_GAS;
    } catch {
      return true;
    }
  }

  private async readUsdcBalancePostConfirm(
    contractId: string,
    operationType?: EscrowOperationType
  ): Promise<bigint> {
    let bal = await this.readUsdcContractBalanceStroops(contractId);
    if (operationType === 'fund_escrow' && bal === 0n) {
      // Guard against load-balanced Soroban RPC replicas lagging by 1 ledger right after pollTransaction(SUCCESS)
      for (let retry = 0; retry < 5 && bal === 0n; retry++) {
        await new Promise((r) => setTimeout(r, 800 * (retry + 1)));
        bal = await this.readUsdcContractBalanceStroops(contractId);
      }
    }
    return bal;
  }

  async submitSignedTransaction(params: {
    signedXdr?: string;
    funcXdr?: string;
    signedAuthEntriesXdr?: string[];
    contractId: string;
    invocationTargetContractId?: string;
    operationType?: EscrowOperationType;
    expectedSigner: string;
  }): Promise<SubmittedEscrowReceipt> {
    const targetContract =
      params.invocationTargetContractId || params.contractId;

    // Path A: Smart Account (`C...`) signed Soroban authorization entries submitted via Relayer
    if (params.funcXdr && Array.isArray(params.signedAuthEntriesXdr)) {
      const dummyAcc = new StellarSdk.Account(
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        '0'
      );
      const hostFunc = StellarSdk.xdr.HostFunction.fromXDR(
        params.funcXdr,
        'base64'
      );
      const authEntries = params.signedAuthEntriesXdr.map((a) =>
        StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
      );
      const envelopeForFirewall = new StellarSdk.TransactionBuilder(dummyAcc, {
        fee: '10000',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          StellarSdk.Operation.invokeHostFunction({
            func: hostFunc,
            auth: authEntries,
          })
        )
        .setTimeout(60)
        .build()
        .toXDR();

      const verifiedAuth = verifySignedEscrowXdrFirewall({
        signedXdr: envelopeForFirewall,
        expectedSigner: params.expectedSigner,
        expectedTargetContractId: targetContract,
        expectedOperationType: params.operationType,
      });

      const { ozRelayerService } = await import(
        '@/adapters/stellar/oz-relayer-service'
      );
      const relayerReceipt = await ozRelayerService.sponsorAndSubmitFuncAuth({
        funcXdr: params.funcXdr,
        authEntriesXdr: params.signedAuthEntriesXdr,
        expectedActorAddress: params.expectedSigner,
      });

      const balanceStroops = await this.readUsdcBalancePostConfirm(
        params.contractId,
        params.operationType
      );

      return {
        txHash: relayerReceipt.txHash,
        ledger: relayerReceipt.ledger,
        contractId: params.contractId,
        feeSponsored: true,
        onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
        routeUsed: 'soroban-rpc-direct',
        extractedProtocolFeeAddress: verifiedAuth.extractedProtocolFeeAddress,
        feeChargedStroops: relayerReceipt.feeChargedStroops,
        maxFeeBidStroops: relayerReceipt.maxFeeBidStroops,
        inFlightRequiredStroops: relayerReceipt.inFlightRequiredStroops,
        providerUsed: relayerReceipt.providerUsed,
        poolUsed: relayerReceipt.poolUsed,
      };
    }

    if (!params.signedXdr) {
      throw new DomainRuleError(
        'MISSING_SIGNED_TRANSACTION',
        'Falta la transacción o autorización Soroban firmada.',
        400
      );
    }

    const verified = verifySignedEscrowXdrFirewall({
      signedXdr: params.signedXdr,
      expectedSigner: params.expectedSigner,
      expectedTargetContractId: targetContract,
      expectedOperationType: params.operationType,
    });

    // Pre-broadcast on-chain idempotency check: never duplicate an already confirmed tx
    const existingOuter = await this.findTransactionOnChain(
      verified.outerTxHash
    );
    if (existingOuter.status === 'SUCCESS') {
      const balanceStroops = await this.readUsdcContractBalanceStroops(
        params.contractId
      );
      return {
        txHash: verified.outerTxHash,
        ledger: existingOuter.ledger ?? 0,
        contractId: params.contractId,
        feeSponsored: verified.parsed instanceof StellarSdk.FeeBumpTransaction,
        onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
        routeUsed: 'soroban-rpc-direct',
        alreadyConfirmedOnChain: true,
        extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
      };
    }

    let txToSend: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction =
      verified.parsed;
    let feeSponsored = verified.parsed instanceof StellarSdk.FeeBumpTransaction;
    let declaredMaxFeeStroops = verified.parsed.fee;
    let inFlightRequiredStroops = verified.parsed.fee;
    const mappedEconOp: EconomicOperationKind =
      (params.operationType === 'deploy_escrow'
        ? 'deploy_escrow_factory'
        : params.operationType) || 'milestone_evidence';

    if (
      !(verified.parsed instanceof StellarSdk.FeeBumpTransaction) &&
      (await this.shouldSponsorGasForSigner(params.expectedSigner))
    ) {
      const [infra, initialRegime] = await Promise.all([
        getOrBootstrapTramaRoleInfra(),
        getLiveSorobanCostRegime(),
      ]);
      const sponsorKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);
      let optimalBump: ReturnType<typeof buildOptimalFeeBumpTransaction>;
      try {
        optimalBump = buildOptimalFeeBumpTransaction({
          sponsorKeypair: sponsorKp,
          innerTx: verified.innerTx,
          networkPassphrase: NETWORK_PASSPHRASE,
          operationKind: mappedEconOp,
          regime: initialRegime,
        });
      } catch (err) {
        if (
          err instanceof DomainRuleError &&
          err.code === 'FEE_BUMP_CEILING_EXCEEDED'
        ) {
          // Level-2 evaluation on fee rise between simulation and broadcast (no tx sent yet!)
          const innerOpsCount = BigInt(
            Math.max(1, verified.innerTx.operations.length)
          );
          const candidateRequired =
            initialRegime.recommendedInclusionBaseFeeStroops *
              (innerOpsCount + 1n) +
            BigInt(verified.innerTx.fee);
          const l2 = await evaluateSponsoredFeeTolerance({
            operationKind: mappedEconOp,
            declaredMaxFeeStroops: candidateRequired,
            regime: initialRegime,
            fundsSafeVerified: true,
          });
          optimalBump = buildOptimalFeeBumpTransaction({
            sponsorKeypair: sponsorKp,
            innerTx: verified.innerTx,
            networkPassphrase: NETWORK_PASSPHRASE,
            operationKind: mappedEconOp,
            regime: l2.regime,
            allowLevel2Variance: true,
          });
        } else {
          throw err;
        }
      }
      txToSend = optimalBump.feeBumpTx;
      feeSponsored = true;
      declaredMaxFeeStroops = optimalBump.declaredMaxFeeStroops;
      inFlightRequiredStroops = optimalBump.inFlightRequiredStroops;
    }

    const receipt = await submitAndConfirmRpc(
      this.rpc,
      txToSend,
      params.operationType || 'submit_escrow_operation'
    );

    if (feeSponsored) {
      await recordSponsoredOperationMetric({
        txHash: receipt.txHash,
        operationKind: mappedEconOp,
        actorAddress: params.expectedSigner,
        isDispute:
          mappedEconOp === 'milestone_dispute' ||
          mappedEconOp === 'dispute_resolve',
        providerUsed: 'trama-feebump-sponsor',
        declaredMaxFeeStroops,
        inFlightRequiredStroops,
        actualNetFeeStroops: receipt.feeChargedStroops || declaredMaxFeeStroops,
      }).catch(() => {});
    }

    const balanceStroops = await this.readUsdcBalancePostConfirm(
      params.contractId,
      params.operationType
    );

    return {
      txHash: receipt.txHash,
      ledger: receipt.ledger,
      contractId: params.contractId,
      feeSponsored,
      onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
      routeUsed: 'soroban-rpc-direct',
      extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
      feeChargedStroops: receipt.feeChargedStroops,
      maxFeeBidStroops: declaredMaxFeeStroops,
      inFlightRequiredStroops,
      providerUsed: feeSponsored ? 'trama-feebump-sponsor' : 'user-self-funded',
    };
  }

  async getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState> {
    const [rawEscrow, balanceStroops] = await Promise.all([
      this.readRawEscrowStruct(contractId),
      this.readUsdcContractBalanceStroops(contractId),
    ]);

    const rawMilestones =
      (rawEscrow.milestones as Array<Record<string, unknown>>) || [];

    return {
      contractId,
      engagementId: String(rawEscrow.engagement_id ?? ''),
      balanceUsdc: formatStroopsToUsdc(balanceStroops),
      platformFeeBps:
        rawEscrow.platform_fee !== undefined
          ? Number(rawEscrow.platform_fee)
          : undefined,
      viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
      milestones: rawMilestones.map((m, idx) => {
        const approvals = (m.approvals as Record<string, unknown>) || {};
        const dispute = (m.dispute as Record<string, unknown>) || {};
        return {
          index: idx,
          amountUsdc: formatStroopsToUsdc(BigInt(String(m.amount ?? 0))),
          status: String(m.status ?? 'pending'),
          evidence: String(m.evidence ?? ''),
          approvalCount: Number(approvals.approval_count ?? 0),
          approvalsTarget: Number(approvals.target ?? 1),
          disputed: Boolean(dispute.is_disputed),
          disputeReason: String(dispute.reason ?? ''),
          disputeResolved: Boolean(dispute.resolved),
          released: Boolean(m.released),
          receiver: String(m.receiver ?? ''),
        };
      }),
    };
  }
}

export const sorobanDirectEscrowAdapter =
  new TrustlessWorkMultiReleaseV2Adapter();
