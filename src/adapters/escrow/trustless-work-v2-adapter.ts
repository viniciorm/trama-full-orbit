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
import {
  DomainRuleError,
  formatStroopsToUsdc,
  isValidClassicStellarAddress,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type {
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
export const TW_MR_V2_WASM_HASH =
  process.env.TW_MULTI_RELEASE_V2_WASM_HASH ||
  '3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c';

const MIN_XLM_FOR_SELF_GAS = 2.0;

export interface TestnetRoleInfraKeys {
  adminSecret: string;
  adminPublic: string;
  platformPublic: string;
  resolverSecret: string;
  resolverPublic: string;
}

let cachedSpecPromise: Promise<StellarSdk.contract.Spec> | null = null;
let cachedInfraPromise: Promise<TestnetRoleInfraKeys> | null = null;
let learnedOfficialTestnetFeeAddress: string | null = null;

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
      functionName === 'approve_and_release_milestones') &&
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
  rpc: StellarSdk.rpc.Server
): Promise<StellarSdk.contract.Spec> {
  if (!cachedSpecPromise) {
    cachedSpecPromise = (async () => {
      const key = StellarSdk.xdr.LedgerKey.contractCode(
        new StellarSdk.xdr.LedgerKeyContractCode({
          hash: Buffer.from(TW_MR_V2_WASM_HASH, 'hex'),
        })
      );
      const res = await rpc.getLedgerEntries(key);
      if (!res.entries || res.entries.length === 0) {
        throw new Error(
          `Official Trustless Work Multi-Release V2 WASM (${TW_MR_V2_WASM_HASH}) not found on RPC.`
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
  }
  return cachedSpecPromise;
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

    const cacheDir =
      process.env.VERCEL === '1'
        ? path.join(os.tmpdir(), 'trama-stellar')
        : path.join(process.cwd(), '.stellar');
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
  })();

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

  return {
    txHash: sendRes.hash,
    ledger: poll.ledger,
    returnValue: poll.returnValue,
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
    const infra = await getOrBootstrapTramaRoleInfra();
    const spec = await getTwMultiReleaseV2Spec(this.rpc);
    const acc = await this.rpc.getAccount(infra.adminPublic);
    const contract = new StellarSdk.Contract(contractId);
    const tx = new StellarSdk.TransactionBuilder(acc, {
      fee: '100',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call('get_escrow'))
      .setTimeout(30)
      .build();

    const sim = await this.rpc.simulateTransaction(tx);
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
      const infra = await getOrBootstrapTramaRoleInfra();
      const acc = await this.rpc.getAccount(infra.adminPublic);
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

      const sim = await this.rpc.simulateTransaction(tx);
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
    const [clientCheck, providerCheck, infra, spec] = await Promise.all([
      inspectTestnetAccount(input.clientAddress),
      inspectTestnetAccount(input.providerAddress),
      getOrBootstrapTramaRoleInfra(),
      getTwMultiReleaseV2Spec(this.rpc),
    ]);

    if (!clientCheck.existsOnNetwork || !clientCheck.hasUsdcTrustline) {
      throw new DomainRuleError(
        'CLIENT_TRUSTLINE_MISSING',
        'La cuenta del contratante necesita estar activa en Testnet y tener habilitado USDC antes de iniciar la custodia.',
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

    if (
      infra.adminPublic === input.clientAddress ||
      infra.adminPublic === input.providerAddress ||
      infra.resolverPublic === input.clientAddress ||
      infra.resolverPublic === input.providerAddress ||
      infra.resolverPublic === infra.platformPublic
    ) {
      throw new DomainRuleError(
        'ROLE_CONFLICT',
        'Conflicto de roles con cuentas administrativas de infraestructura.',
        422
      );
    }

    const feeConfig = resolveConfiguredTramaPlatformFee();
    const platformFeeBps = input.platformFeeBps ?? feeConfig.bps;

    const adminKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);
    const adminAcc = await this.rpc.getAccount(adminKp.publicKey());

    const deployOp = StellarSdk.Operation.createCustomContract({
      address: new StellarSdk.Address(adminKp.publicKey()),
      wasmHash: Buffer.from(TW_MR_V2_WASM_HASH, 'hex'),
      salt: crypto.randomBytes(32),
      constructorArgs: [
        new StellarSdk.Address(adminKp.publicKey()).toScVal(),
        StellarSdk.xdr.ScVal.scvBytes(Buffer.from(TW_MR_V2_WASM_HASH, 'hex')),
      ],
    });

    let deployTx = new StellarSdk.TransactionBuilder(adminAcc, {
      fee: '100000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(deployOp)
      .setTimeout(60)
      .build();

    deployTx = await this.rpc.prepareTransaction(deployTx);
    deployTx.sign(adminKp);
    const deployReceipt = await submitAndConfirmRpc(
      this.rpc,
      deployTx,
      'deploy_escrow'
    );

    if (!deployReceipt.returnValue) {
      throw new Error('Deploy transaction returned no contract address.');
    }
    const contractId = StellarSdk.Address.fromScVal(
      deployReceipt.returnValue
    ).toString();

    const escrowProperties = {
      engagement_id: truncateUtf8Bytes(input.engagementId, 96),
      title: truncateUtf8Bytes(input.title, 90),
      description: input.agreementCommitmentHash,
      platform_fee: platformFeeBps,
      receiver_memo: 0,
      roles: {
        admin: infra.adminPublic,
        approvers: [input.clientAddress],
        service_providers: [input.providerAddress],
        platform: infra.platformPublic,
        release_signers: [input.clientAddress],
        dispute_resolvers: [infra.resolverPublic],
        observers: [],
      },
      trustline: {
        address: USDC_SAC,
      },
      milestones: input.milestones.map((m) => ({
        description: truncateUtf8Bytes(
          m.description || `Hito ${m.index + 1}`,
          90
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

    const adminAcc2 = await this.rpc.getAccount(adminKp.publicKey());
    const contract = new StellarSdk.Contract(contractId);
    const initArgs = spec.funcArgsToScVals('initialize_escrow', {
      escrow_properties: escrowProperties,
    });

    let initTx = new StellarSdk.TransactionBuilder(adminAcc2, {
      fee: '100000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call('initialize_escrow', ...initArgs))
      .setTimeout(60)
      .build();

    initTx = await this.rpc.prepareTransaction(initTx);
    initTx.sign(adminKp);
    const initReceipt = await submitAndConfirmRpc(
      this.rpc,
      initTx,
      'initialize_escrow'
    );

    let knownProtocolFeeAddress: string | null = null;
    try {
      knownProtocolFeeAddress = resolveOfficialProtocolFeeAddress(null);
    } catch {
      knownProtocolFeeAddress = null;
    }

    return {
      contractId,
      adminAddress: infra.adminPublic,
      resolverAddress: infra.resolverPublic,
      protocolFeeAddress: knownProtocolFeeAddress,
      deployTxHash: deployReceipt.txHash,
      deployLedger: deployReceipt.ledger,
      initTxHash: initReceipt.txHash,
      initLedger: initReceipt.ledger,
      routeUsed: 'soroban-rpc-direct',
    };
  }

  private async buildPreparedSorobanTx(params: {
    contractId: string;
    signerAddress: string;
    fnName: string;
    argsObj: Record<string, unknown>;
    operationType: EscrowOperationType;
    extractedProtocolFeeAddress?: string | null;
  }): Promise<PreparedEscrowTx> {
    const [spec, signerAcc] = await Promise.all([
      getTwMultiReleaseV2Spec(this.rpc),
      this.rpc.getAccount(params.signerAddress),
    ]);

    const contract = new StellarSdk.Contract(params.contractId);
    const scArgs = spec.funcArgsToScVals(params.fnName, params.argsObj);

    const rawTx = new StellarSdk.TransactionBuilder(signerAcc, {
      fee: '100000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call(params.fnName, ...scArgs))
      .setTimeout(180)
      .build();

    const sim = await this.rpc.simulateTransaction(rawTx);
    if (StellarSdk.rpc.Api.isSimulationError(sim)) {
      throw new DomainRuleError(
        'SOROBAN_SIMULATION_REJECTED',
        `Operación rechazada por el contrato inteligente: ${sim.error}`,
        422
      );
    }

    const prepared = StellarSdk.rpc.assembleTransaction(rawTx, sim).build();
    return {
      unsignedXdr: prepared.toXDR(),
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

    if (isValidClassicStellarAddress(params.signerAddress)) {
      const clientCheck = await inspectTestnetAccount(params.signerAddress);
      if (
        !clientCheck.hasUsdcTrustline ||
        Number(clientCheck.usdcBalance) <= 0 ||
        parseUsdcToStroops(Number(clientCheck.usdcBalance)) < amountStroops
      ) {
        throw new DomainRuleError(
          'INSUFFICIENT_USDC_BALANCE',
          `Saldo USDC insuficiente en tu billetera (${clientCheck.usdcBalance} USDC disponibles; se requieren ${params.amountUsdc} USDC). Usa el asistente Testnet para obtener USDC de prueba.`,
          422
        );
      }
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

  async submitSignedTransaction(params: {
    signedXdr: string;
    contractId: string;
    invocationTargetContractId?: string;
    operationType?: EscrowOperationType;
    expectedSigner: string;
  }): Promise<SubmittedEscrowReceipt> {
    const targetContract =
      params.invocationTargetContractId || params.contractId;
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

    if (
      !(verified.parsed instanceof StellarSdk.FeeBumpTransaction) &&
      (await this.shouldSponsorGasForSigner(params.expectedSigner))
    ) {
      const infra = await getOrBootstrapTramaRoleInfra();
      const sponsorKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);
      const sponsoredHashCandidate = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(
        sponsorKp,
        '20000000',
        verified.innerTx,
        NETWORK_PASSPHRASE
      );
      sponsoredHashCandidate.sign(sponsorKp);
      txToSend = sponsoredHashCandidate;
      feeSponsored = true;
    }

    const receipt = await submitAndConfirmRpc(
      this.rpc,
      txToSend,
      params.operationType || 'submit_escrow_operation'
    );
    const balanceStroops = await this.readUsdcContractBalanceStroops(
      params.contractId
    );

    return {
      txHash: receipt.txHash,
      ledger: receipt.ledger,
      contractId: params.contractId,
      feeSponsored,
      onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
      routeUsed: 'soroban-rpc-direct',
      extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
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
        return {
          index: idx,
          amountUsdc: formatStroopsToUsdc(BigInt(String(m.amount ?? 0))),
          status: String(m.status ?? 'pending'),
          evidence: String(m.evidence ?? ''),
          approvalCount: Number(approvals.approval_count ?? 0),
          approvalsTarget: Number(approvals.target ?? 1),
          released: Boolean(m.released),
          receiver: String(m.receiver ?? ''),
        };
      }),
    };
  }
}

export const sorobanDirectEscrowAdapter =
  new TrustlessWorkMultiReleaseV2Adapter();
