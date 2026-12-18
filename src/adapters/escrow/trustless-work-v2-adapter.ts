import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  DomainRuleError,
  formatStroopsToUsdc,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type {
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

const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ||
  'https://horizon-testnet.stellar.org';
const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  StellarSdk.Networks.TESTNET;
const USDC_SAC =
  process.env.NEXT_PUBLIC_USDC_SAC ||
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
const TW_MR_V2_WASM_HASH =
  process.env.TW_MULTI_RELEASE_V2_WASM_HASH ||
  '3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c';
const PLATFORM_FEE_BPS = Number(process.env.TRAMA_PLATFORM_FEE_BPS || '100');

interface TestnetInfraKeys {
  adminSecret: string;
  adminPublic: string;
  resolverSecret: string;
  resolverPublic: string;
  protocolFeeSecret: string;
  protocolFeePublic: string;
}

let cachedSpecPromise: Promise<StellarSdk.contract.Spec> | null = null;
let cachedInfraPromise: Promise<TestnetInfraKeys> | null = null;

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
    const res = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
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

async function getOrBootstrapTestnetInfra(): Promise<TestnetInfraKeys> {
  if (cachedInfraPromise) return cachedInfraPromise;

  cachedInfraPromise = (async () => {
    const envAdmin = process.env.TRAMA_TESTNET_ADMIN_SECRET?.trim();
    const envResolver = process.env.TRAMA_TESTNET_RESOLVER_SECRET?.trim();
    const envFeeAddr = process.env.TRAMA_TESTNET_PROTOCOL_FEE_ADDRESS?.trim();

    if (envAdmin && envResolver && envFeeAddr) {
      const adminKp = StellarSdk.Keypair.fromSecret(envAdmin);
      const resolverKp = StellarSdk.Keypair.fromSecret(envResolver);
      await Promise.all([
        ensureClassicTestnetAccountWithUsdcTrustline(adminKp),
        ensureClassicTestnetAccountWithUsdcTrustline(resolverKp),
      ]);
      return {
        adminSecret: adminKp.secret(),
        adminPublic: adminKp.publicKey(),
        resolverSecret: resolverKp.secret(),
        resolverPublic: resolverKp.publicKey(),
        protocolFeeSecret: '',
        protocolFeePublic: envFeeAddr,
      };
    }

    const cacheDir = path.join(process.cwd(), '.stellar');
    const cacheFile = path.join(cacheDir, 'testnet-infra.json');

    let keys: TestnetInfraKeys;
    if (fs.existsSync(cacheFile)) {
      keys = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as TestnetInfraKeys;
    } else {
      const adminKp = StellarSdk.Keypair.random();
      const resolverKp = StellarSdk.Keypair.random();
      const feeKp = StellarSdk.Keypair.random();
      keys = {
        adminSecret: adminKp.secret(),
        adminPublic: adminKp.publicKey(),
        resolverSecret: resolverKp.secret(),
        resolverPublic: resolverKp.publicKey(),
        protocolFeeSecret: feeKp.secret(),
        protocolFeePublic: feeKp.publicKey(),
      };
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify(keys, null, 2), { mode: 0o600 });
    }

    const adminKp = StellarSdk.Keypair.fromSecret(keys.adminSecret);
    const resolverKp = StellarSdk.Keypair.fromSecret(keys.resolverSecret);
    const feeKp = keys.protocolFeeSecret
      ? StellarSdk.Keypair.fromSecret(keys.protocolFeeSecret)
      : null;

    await Promise.all([
      ensureClassicTestnetAccountWithUsdcTrustline(adminKp),
      ensureClassicTestnetAccountWithUsdcTrustline(resolverKp),
      feeKp
        ? ensureClassicTestnetAccountWithUsdcTrustline(feeKp)
        : Promise.resolve(),
    ]);

    return keys;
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

export class TrustlessWorkMultiReleaseV2Adapter implements EscrowPort {
  private readonly rpc = new StellarSdk.rpc.Server(RPC_URL);

  private async readRawEscrowStruct(contractId: string): Promise<Record<string, unknown>> {
    const infra = await getOrBootstrapTestnetInfra();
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

  private async readUsdcContractBalanceStroops(contractId: string): Promise<bigint> {
    const infra = await getOrBootstrapTestnetInfra();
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
  }

  async ensureEscrowDeployed(
    input: ProvisionEscrowInput
  ): Promise<ProvisionedEscrowResult> {
    const [clientCheck, providerCheck, infra, spec] = await Promise.all([
      inspectTestnetAccount(input.clientAddress),
      inspectTestnetAccount(input.providerAddress),
      getOrBootstrapTestnetInfra(),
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

    // Enforce Trustless Work V2 strict non-overlap invariants
    if (
      infra.adminPublic === input.clientAddress ||
      infra.adminPublic === input.providerAddress ||
      infra.resolverPublic === input.clientAddress ||
      infra.resolverPublic === input.providerAddress
    ) {
      throw new DomainRuleError(
        'ROLE_CONFLICT',
        'Conflicto de roles con cuentas administrativas de infraestructura.',
        422
      );
    }

    const adminKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);
    const adminAcc = await this.rpc.getAccount(adminKp.publicKey());

    // 1. Deploy official Trustless Work Multi-Release V2 WASM instance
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

    // 2. Initialize Escrow with 2 milestones & zero PII (only engagementId + SHA-256 commitment)
    const escrowProperties = {
      engagement_id: input.engagementId.slice(0, 100),
      title: input.title.slice(0, 180),
      description: input.agreementCommitmentHash,
      platform_fee: PLATFORM_FEE_BPS,
      receiver_memo: 0,
      roles: {
        admin: infra.adminPublic,
        approvers: [input.clientAddress],
        service_providers: [input.providerAddress],
        platform: infra.adminPublic,
        release_signers: [input.clientAddress],
        dispute_resolvers: [infra.resolverPublic],
        observers: [],
      },
      trustline: {
        address: USDC_SAC,
      },
      milestones: input.milestones.map((m) => ({
        description: `Hito ${m.index + 1}`.slice(0, 100),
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

    return {
      contractId,
      adminAddress: infra.adminPublic,
      resolverAddress: infra.resolverPublic,
      protocolFeeAddress: infra.protocolFeePublic,
      deployTxHash: deployReceipt.txHash,
      deployLedger: deployReceipt.ledger,
      initTxHash: initReceipt.txHash,
      initLedger: initReceipt.ledger,
    };
  }

  private async buildPreparedSorobanTx(params: {
    contractId: string;
    signerAddress: string;
    fnName: string;
    argsObj: Record<string, unknown>;
    operationType: PreparedEscrowTx['operationType'];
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
      operationType: params.operationType,
      expectedSigner: params.signerAddress,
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
      parseUsdcToStroops(Number(clientCheck.usdcBalance) || 0.0000001) <
        amountStroops ||
      Number(clientCheck.usdcBalance) <= 0
    ) {
      throw new DomainRuleError(
        'INSUFFICIENT_USDC_BALANCE',
        `Saldo USDC insuficiente en tu billetera (${clientCheck.usdcBalance} USDC disponibles; se requieren ${params.amountUsdc} USDC). Usa el asistente Testnet para obtener USDC de prueba.`,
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

  async prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress: string;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx> {
    return this.buildPreparedSorobanTx({
      contractId: params.contractId,
      signerAddress: params.releaseSignerAddress,
      fnName: 'release_funds',
      argsObj: {
        release_signer: params.releaseSignerAddress,
        trustless_work_address: params.protocolFeeAddress,
        milestone_indices: [params.milestoneIndex],
      },
      operationType: 'milestone_release',
    });
  }

  async submitSignedTransaction(params: {
    signedXdr: string;
    contractId: string;
    expectedSigner: string;
  }): Promise<SubmittedEscrowReceipt> {
    const parsed = StellarSdk.TransactionBuilder.fromXDR(
      params.signedXdr,
      NETWORK_PASSPHRASE
    );

    const innerTx =
      parsed instanceof StellarSdk.FeeBumpTransaction
        ? parsed.innerTransaction
        : parsed;

    // 1. Strict sourceAccount & cryptographic signature verification (XDR Firewall)
    if (innerTx.source !== params.expectedSigner) {
      throw new DomainRuleError(
        'XDR_SOURCE_MISMATCH',
        'La cuenta de origen de la transacción firmada no coincide con el actor autorizado.',
        403
      );
    }
    if (innerTx.operations.length !== 1 || innerTx.operations[0].type !== 'invokeHostFunction') {
      throw new DomainRuleError(
        'XDR_OPERATION_FORBIDDEN',
        'La transacción contiene operaciones no permitidas.',
        403
      );
    }

    const expectedKeypair = StellarSdk.Keypair.fromPublicKey(params.expectedSigner);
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

    // Verify target contract inside InvokeHostFunction matches this agreement's escrowContractId
    const invokeOp = innerTx.operations[0] as StellarSdk.Operation.InvokeHostFunction;
    if (invokeOp.func.type !== 'hostFunctionTypeInvokeContract') {
      throw new DomainRuleError(
        'XDR_OPERATION_FORBIDDEN',
        'Solo se permiten invocaciones al contrato de custodia del acuerdo.',
        403
      );
    }
    const invokedContractId = StellarSdk.Address.fromScAddress(
      invokeOp.func.value.contractAddress
    ).toString();

    if (invokedContractId !== params.contractId) {
      throw new DomainRuleError(
        'XDR_TARGET_CONTRACT_MISMATCH',
        'La transacción intenta invocar un contrato distinto al escrow de este acuerdo.',
        403
      );
    }

    // 2. Wrap in FeeBumpTransaction sponsored by Testnet infra account so users never fail due to XLM gas spikes
    const infra = await getOrBootstrapTestnetInfra();
    const sponsorKp = StellarSdk.Keypair.fromSecret(infra.adminSecret);

    let txToSend: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction = parsed;
    let feeSponsored = false;

    if (!(parsed instanceof StellarSdk.FeeBumpTransaction)) {
      const feeBump = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(
        sponsorKp,
        '20000000', // up to 2 XLM sponsored resource fee ceiling on Testnet
        innerTx,
        NETWORK_PASSPHRASE
      );
      feeBump.sign(sponsorKp);
      txToSend = feeBump;
      feeSponsored = true;
    }

    const receipt = await submitAndConfirmRpc(
      this.rpc,
      txToSend,
      'submit_escrow_operation'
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
    };
  }

  async getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState> {
    const [rawEscrow, balanceStroops] = await Promise.all([
      this.readRawEscrowStruct(contractId),
      this.readUsdcContractBalanceStroops(contractId),
    ]);

    const rawMilestones = (rawEscrow.milestones as Array<Record<string, unknown>>) || [];

    return {
      contractId,
      engagementId: String(rawEscrow.engagement_id ?? ''),
      balanceUsdc: formatStroopsToUsdc(balanceStroops),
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

export const escrowPortAdapter = new TrustlessWorkMultiReleaseV2Adapter();
