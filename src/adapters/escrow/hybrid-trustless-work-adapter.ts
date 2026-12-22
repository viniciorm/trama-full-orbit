import {
  TrustlessWorkApiError,
  TrustlessWorkClient,
  TrustlessWorkNetworkError,
} from '@trustless-work/escrow-js';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  bpsToApiV2IntegerPercent,
  resolveConfiguredTramaPlatformFee,
} from '@/core/domain/fees';
import {
  DomainRuleError,
  formatStroopsToUsdc,
  isValidClassicStellarAddress,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type {
  EscrowDistributionShare,
  EscrowOperationType,
  EscrowPort,
  OfficialIndexerSnapshot,
  OnChainEscrowState,
  PreparedEscrowTx,
  ProvisionEscrowInput,
  ProvisionedEscrowResult,
  SubmittedEscrowReceipt,
} from '@/core/ports/escrow-port';
import { inspectTestnetAccount } from '@/adapters/stellar/testnet-account-helper';
import {
  TrustlessWorkMultiReleaseV2Adapter,
  USDC_SAC,
  getOrBootstrapTramaRoleInfra,
  inspectSorobanInvokeXdr,
  sorobanDirectEscrowAdapter,
  toCleanSorobanAscii,
  truncateUtf8Bytes,
  verifySignedEscrowXdrFirewall,
} from '@/adapters/escrow/trustless-work-v2-adapter';

const DEFAULT_TW_V2_BASE_URL = 'https://beta.api.trustlesswork.com';

function resolveServerTwApiKey(): string | null {
  const raw = process.env.TRUSTLESS_WORK_API_KEY?.trim() || '';
  if (!raw || raw.includes('your_') || raw.includes('paste')) {
    return null;
  }
  return raw;
}

function mapTrustlessWorkSdkError(error: unknown, operationLabel: string): never {
  if (error instanceof DomainRuleError) {
    throw error;
  }
  if (error instanceof TrustlessWorkApiError) {
    const status =
      error.status >= 400 && error.status < 600 ? error.status : 422;
    throw new DomainRuleError(
      String(error.code || 'TRUSTLESS_WORK_API_ERROR'),
      `Trustless Work (${operationLabel}): ${error.detail || error.title}`,
      status
    );
  }
  if (error instanceof TrustlessWorkNetworkError) {
    throw new DomainRuleError(
      'TRUSTLESS_WORK_NETWORK_ERROR',
      `Error de red comunicándose con Trustless Work Core API v2 (${operationLabel}, HTTP ${error.status}).`,
      502
    );
  }
  const msg = error instanceof Error ? error.message : String(error);
  throw new DomainRuleError(
    'TRUSTLESS_WORK_UNEXPECTED_ERROR',
    `Error inesperado en integración Trustless Work (${operationLabel}): ${msg}`,
    502
  );
}

/**
 * Primary TRAMA Escrow Adapter (Hybrid Architecture):
 * 1. Primary path: `@trustless-work/escrow-js` against Trustless Work Core API v2
 *    (`https://beta.api.trustlesswork.com`) with server-only `TRUSTLESS_WORK_API_KEY`,
 *    platform attribution headers (`X-TW-Platform`), official TW fee recipient,
 *    and official Read Model / BackOffice visibility (`scope: "mine"`).
 * 2. Secondary path (`TrustlessWorkMultiReleaseV2Adapter` on Soroban RPC):
 *    Independent on-chain verification (`get_escrow`, SAC `USDC` balance, `getTransaction`),
 *    `FeeBumpTransaction` gas sponsorship when user XLM balance is insufficient,
 *    and direct Soroban contract execution for `C...` Smart Accounts.
 */
export class HybridTrustlessWorkV2Adapter implements EscrowPort {
  constructor(
    private readonly sorobanEngine: TrustlessWorkMultiReleaseV2Adapter = sorobanDirectEscrowAdapter
  ) {}

  isOfficialSdkConfigured(): boolean {
    return resolveServerTwApiKey() !== null;
  }

  private getSdkClient(): TrustlessWorkClient {
    const apiKey = resolveServerTwApiKey();
    if (!apiKey) {
      throw new DomainRuleError(
        'TRUSTLESS_WORK_API_KEY_MISSING',
        'TRUSTLESS_WORK_API_KEY no está configurada en el servidor (.env). Configúrala para operar por la ruta oficial @trustless-work/escrow-js.',
        503
      );
    }
    const baseURL =
      process.env.TRUSTLESS_WORK_API_BASE_URL?.trim() || DEFAULT_TW_V2_BASE_URL;
    return new TrustlessWorkClient({
      baseURL,
      apiKey,
      timeoutMs: 25_000,
    });
  }

  private isDirectRpcFallbackAllowedWithoutKey(): boolean {
    return process.env.TRAMA_ALLOW_DIRECT_RPC_WITHOUT_API_KEY === 'true';
  }

  /**
   * Builds an atomic 1-transaction Factory deployment via `@trustless-work/escrow-js`
   * (`POST /escrow/multi-release/v2/deploy`), tagging the escrow with TRAMA's
   * platform attribution so it appears directly in Trustless Work BackOffice.
   */
  async prepareDeployEscrow(
    input: ProvisionEscrowInput
  ): Promise<PreparedEscrowTx> {
    if (
      !isValidClassicStellarAddress(input.clientAddress) ||
      !isValidClassicStellarAddress(input.providerAddress)
    ) {
      throw new DomainRuleError(
        'SMART_ACCOUNT_REQUIRES_DIRECT_DEPLOY',
        'Core API v2 exige cuentas clásicas G... en deploy REST; las Smart Accounts C... utilizan despliegue directo en Soroban RPC.',
        422
      );
    }

    const [clientCheck, providerCheck, infra] = await Promise.all([
      inspectTestnetAccount(input.clientAddress),
      inspectTestnetAccount(input.providerAddress),
      getOrBootstrapTramaRoleInfra(),
    ]);

    if (!clientCheck.existsOnNetwork || !clientCheck.hasUsdcTrustline) {
      throw new DomainRuleError(
        'CLIENT_TRUSTLINE_MISSING',
        'La cuenta del contratante debe estar activa en Testnet y tener habilitado USDC antes de desplegar la custodia.',
        422
      );
    }
    if (!providerCheck.existsOnNetwork || !providerCheck.hasUsdcTrustline) {
      throw new DomainRuleError(
        'PROVIDER_TRUSTLINE_MISSING',
        'La cuenta del prestador debe estar activa en Testnet y tener habilitado USDC para superar la validación oficial del receptor.',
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
        'Conflicto de roles entre participantes del acuerdo y cuentas administrativas de plataforma.',
        422
      );
    }

    const configuredFee = resolveConfiguredTramaPlatformFee();
    const platformFeeBps = input.platformFeeBps ?? configuredFee.bps;
    // Strict lossless conversion from bps (e.g. 100) to Core API v2 integer percent (e.g. 1)
    const platformFeePercent = bpsToApiV2IntegerPercent(platformFeeBps);

    const client = this.getSdkClient();
    const platformId = process.env.TRAMA_TW_PLATFORM_ID?.trim() || 'trama';

    try {
      const deployRes = await client.rest.deployEscrow(
        {
          signer: input.clientAddress,
          engagementId: truncateUtf8Bytes(input.engagementId, 96),
          title: toCleanSorobanAscii(input.title, 90),
          description: input.agreementCommitmentHash,
          platformFee: platformFeePercent,
          roles: {
            admin: infra.adminPublic,
            platform: infra.platformPublic,
            approvers: [input.clientAddress],
            releaseSigners: [input.clientAddress],
            serviceProviders: [input.providerAddress],
            disputeResolvers: [infra.resolverPublic],
            observers: [],
          },
          trustline: {
            contractId: USDC_SAC,
            symbol: 'USDC',
          },
          milestones: input.milestones.map((m) => ({
            description: toCleanSorobanAscii(
              m.description || `Hito ${m.index + 1}`,
              90
            ),
            amount: Number(m.amountUsdc),
            receiver: m.receiverAddress,
            approvalsTarget: 1,
          })),
        },
        'multi-release',
        {
          platformId,
          subjectId: input.slug || input.engagementId,
        }
      );

      const xdrMeta = inspectSorobanInvokeXdr(deployRes.unsignedXdr);

      return {
        unsignedXdr: deployRes.unsignedXdr,
        contractId: deployRes.contractId,
        invocationTargetContractId: xdrMeta.invokedContractId,
        operationType: 'deploy_escrow',
        expectedSigner: input.clientAddress,
        routeUsed: 'trustless-work-sdk-v2',
        adminAddress: infra.adminPublic,
        resolverAddress: infra.resolverPublic,
        extractedProtocolFeeAddress: null,
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'deployEscrow');
    }
  }

  async ensureEscrowDeployed(
    input: ProvisionEscrowInput
  ): Promise<ProvisionedEscrowResult> {
    return this.sorobanEngine.ensureEscrowDeployed(input);
  }

  async prepareFundEscrow(params: {
    contractId: string;
    signerAddress: string;
    amountUsdc: string;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx> {
    if (
      params.forceDirectSoroban ||
      !isValidClassicStellarAddress(params.signerAddress) ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.prepareFundEscrow(params);
    }

    const amountStroops = parseUsdcToStroops(params.amountUsdc);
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

    const client = this.getSdkClient();
    try {
      const built = await client.rest.fundEscrow(
        {
          contractId: params.contractId,
          signer: params.signerAddress,
          amount: Number(params.amountUsdc),
        },
        'multi-release'
      );

      return {
        unsignedXdr: built.unsignedXdr,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'fundEscrow');
    }
  }

  async prepareUpdateMilestoneStatus(params: {
    contractId: string;
    serviceProviderAddress: string;
    milestoneIndex: number;
    newStatus: string;
    evidenceCommitmentHash: string;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx> {
    if (
      params.forceDirectSoroban ||
      !isValidClassicStellarAddress(params.serviceProviderAddress) ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.prepareUpdateMilestoneStatus(params);
    }

    const client = this.getSdkClient();
    try {
      const built = await client.rest.changeMilestoneStatus(
        {
          contractId: params.contractId,
          serviceProvider: params.serviceProviderAddress,
          updates: [
            {
              index: params.milestoneIndex,
              newStatus: params.newStatus.slice(0, 48),
              newEvidence: params.evidenceCommitmentHash.slice(0, 200),
            },
          ],
        },
        'multi-release'
      );

      return {
        unsignedXdr: built.unsignedXdr,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'changeMilestoneStatus');
    }
  }

  async prepareApproveMilestone(params: {
    contractId: string;
    approverAddress: string;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx> {
    if (
      params.forceDirectSoroban ||
      !isValidClassicStellarAddress(params.approverAddress) ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.prepareApproveMilestone(params);
    }

    const client = this.getSdkClient();
    try {
      const built = await client.rest.approveMilestones(
        {
          contractId: params.contractId,
          approver: params.approverAddress,
          milestoneIndexes: [params.milestoneIndex],
        },
        'multi-release'
      );

      return {
        unsignedXdr: built.unsignedXdr,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'approveMilestones');
    }
  }

  async prepareApproveAndReleaseMilestone(params: {
    contractId: string;
    signerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx> {
    if (
      params.forceDirectSoroban ||
      !isValidClassicStellarAddress(params.signerAddress) ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.prepareApproveAndReleaseMilestone(params);
    }

    // Independent on-chain verification before critical release action (Constitution Article II.3)
    const liveChain = await this.sorobanEngine.getOnChainEscrowState(
      params.contractId
    );
    const liveMilestone = liveChain.milestones.find(
      (m) => m.index === params.milestoneIndex
    );
    if (liveMilestone?.released) {
      throw new DomainRuleError(
        'DUPLICATE_RELEASE_FORBIDDEN',
        'Verificación on-chain: este hito ya fue liberado en Soroban.',
        409
      );
    }

    const client = this.getSdkClient();
    try {
      const built = await client.rest.approveAndReleaseMilestones({
        contractId: params.contractId,
        signer: params.signerAddress,
        milestoneIndexes: [params.milestoneIndex],
      });

      const xdrMeta = inspectSorobanInvokeXdr(built.unsignedXdr);

      return {
        unsignedXdr: built.unsignedXdr,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress: xdrMeta.extractedProtocolFeeAddress,
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'approveAndReleaseMilestones');
    }
  }

  async prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx> {
    if (
      params.forceDirectSoroban ||
      !isValidClassicStellarAddress(params.releaseSignerAddress) ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.prepareReleaseMilestone(params);
    }

    // Independent on-chain verification before critical release action (Constitution Article II.3)
    const liveChain = await this.sorobanEngine.getOnChainEscrowState(
      params.contractId
    );
    const liveMilestone = liveChain.milestones.find(
      (m) => m.index === params.milestoneIndex
    );
    if (liveMilestone?.released) {
      throw new DomainRuleError(
        'DUPLICATE_RELEASE_FORBIDDEN',
        'Verificación on-chain: este hito ya fue liberado en Soroban.',
        409
      );
    }

    const client = this.getSdkClient();
    try {
      const built = await client.rest.releaseMilestones({
        contractId: params.contractId,
        releaseSigner: params.releaseSignerAddress,
        milestoneIndexes: [params.milestoneIndex],
      });

      const xdrMeta = inspectSorobanInvokeXdr(built.unsignedXdr);

      return {
        unsignedXdr: built.unsignedXdr,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress: xdrMeta.extractedProtocolFeeAddress,
      };
    } catch (error) {
      mapTrustlessWorkSdkError(error, 'releaseMilestones');
    }
  }

  async prepareDisputeMilestone(params: {
    contractId: string;
    signerAddress: string;
    milestoneIndex: number;
    reason: string;
  }): Promise<PreparedEscrowTx> {
    return this.sorobanEngine.prepareDisputeMilestone(params);
  }

  async prepareResolveDispute(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndices: number[];
    distributions: EscrowDistributionShare[];
  }): Promise<PreparedEscrowTx> {
    return this.sorobanEngine.prepareResolveDispute(params);
  }

  async prepareWithdrawRemainingFunds(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    distributions: EscrowDistributionShare[];
  }): Promise<PreparedEscrowTx> {
    return this.sorobanEngine.prepareWithdrawRemainingFunds(params);
  }

  /**
   * Broadcasts a client-signed XDR with strict duplicate-prevention guarantees:
   * 1. Validates XDR Firewall (source, signature, target contract).
   * 2. Checks Soroban RPC read-only (`findTransactionOnChain`) first; if already
   *    confirmed, returns immediately without re-broadcasting.
   * 3. Uses `FeeBumpTransaction` via Soroban RPC ONLY when signer lacks XLM gas
   *    or is a `C...` Smart Account.
   * 4. Otherwise submits via `@trustless-work/escrow-js` `sendTransaction`
   *    (`POST /stellar/send-transaction`), treating `STELLAR_TX_SUBMITTED_INDEXER_LAGGING`
   *    as a confirmed success (never retrying!) and verifying final state on Soroban RPC.
   * 5. On network/timeout errors during `sendTransaction`, polls read-only Soroban RPC
   *    to check whether the transaction already landed — NEVER firing an automatic
   *    second operation on Soroban RPC.
   */
  async submitSignedTransaction(params: {
    signedXdr?: string;
    funcXdr?: string;
    signedAuthEntriesXdr?: string[];
    contractId: string;
    invocationTargetContractId?: string;
    operationType?: EscrowOperationType;
    expectedSigner: string;
    preferOfficialSdkSubmit?: boolean;
    forceDirectSoroban?: boolean;
  }): Promise<SubmittedEscrowReceipt> {
    if (
      params.forceDirectSoroban ||
      (params.funcXdr && Array.isArray(params.signedAuthEntriesXdr)) ||
      !isValidClassicStellarAddress(params.expectedSigner)
    ) {
      return this.sorobanEngine.submitSignedTransaction(params);
    }

    if (!params.signedXdr) {
      throw new DomainRuleError(
        'MISSING_SIGNED_TRANSACTION',
        'Falta la transacción XDR firmada.',
        400
      );
    }

    const targetContract =
      params.invocationTargetContractId || params.contractId;
    const verified = verifySignedEscrowXdrFirewall({
      signedXdr: params.signedXdr,
      expectedSigner: params.expectedSigner,
      expectedTargetContractId: targetContract,
      expectedOperationType: params.operationType,
    });

    // 1. Pre-broadcast idempotency check on Soroban RPC (read-only)
    const alreadyOnChain = await this.sorobanEngine.findTransactionOnChain(
      verified.outerTxHash
    );
    if (alreadyOnChain.status === 'SUCCESS') {
      const resolvedContractId =
        params.operationType === 'deploy_escrow' && alreadyOnChain.returnValue
          ? this.extractDeployedContractIdFromReturnVal(
              alreadyOnChain.returnValue,
              params.contractId
            )
          : params.contractId;
      const balanceStroops =
        await this.sorobanEngine.readUsdcContractBalanceStroops(
          resolvedContractId
        );
      return {
        txHash: verified.outerTxHash,
        ledger: alreadyOnChain.ledger ?? 0,
        contractId: resolvedContractId,
        feeSponsored: verified.parsed instanceof StellarSdk.FeeBumpTransaction,
        onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
        routeUsed: this.isOfficialSdkConfigured()
          ? 'trustless-work-sdk-v2'
          : 'soroban-rpc-direct',
        alreadyConfirmedOnChain: true,
        extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
      };
    }

    // 2. Determine whether Soroban RPC sponsorship / Smart Account submission is required
    const needsGasSponsorship =
      params.operationType !== 'deploy_escrow' &&
      (await this.sorobanEngine.shouldSponsorGasForSigner(
        params.expectedSigner
      ));

    if (
      !isValidClassicStellarAddress(params.expectedSigner) ||
      verified.parsed instanceof StellarSdk.FeeBumpTransaction ||
      needsGasSponsorship ||
      (!this.isOfficialSdkConfigured() &&
        this.isDirectRpcFallbackAllowedWithoutKey())
    ) {
      return this.sorobanEngine.submitSignedTransaction(params);
    }

    // 3. Primary submission path: `@trustless-work/escrow-js` `sendTransaction`
    const client = this.getSdkClient();
    try {
      const res = await client.rest.sendTransaction(params.signedXdr!);
      const isLagging = res.code === 'STELLAR_TX_SUBMITTED_INDEXER_LAGGING';
      const confirmedTxHash = res.txHash || verified.outerTxHash;

      let resolvedContractId = res.contractId || params.contractId;
      let resolvedLedger = res.ledger || 0;

      // Read-only Soroban RPC confirmation when indexer lags (NEVER re-submits!)
      if (isLagging || !resolvedLedger) {
        const rpcCheck =
          await this.sorobanEngine.waitForExistingTransactionOnChain(
            confirmedTxHash,
            10,
            1200
          );
        if (rpcCheck.status === 'SUCCESS') {
          resolvedLedger = rpcCheck.ledger ?? resolvedLedger;
          if (
            params.operationType === 'deploy_escrow' &&
            !res.contractId &&
            rpcCheck.returnValue
          ) {
            resolvedContractId = this.extractDeployedContractIdFromReturnVal(
              rpcCheck.returnValue,
              params.contractId
            );
          }
        }
      }

      const balanceStroops =
        await this.sorobanEngine.readUsdcContractBalanceStroops(
          resolvedContractId
        );

      return {
        txHash: confirmedTxHash,
        ledger: resolvedLedger,
        contractId: resolvedContractId,
        feeSponsored: false,
        onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
        routeUsed: 'trustless-work-sdk-v2',
        indexerLagging: isLagging,
        extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
      };
    } catch (error) {
      // CRITICAL ANTI-DUPLICATE GUARD:
      // Before reporting failure or taking any other action, check read-only on Soroban RPC
      // whether Core API v2 already broadcast the transaction to Stellar before timing out!
      const rpcAfterErr =
        await this.sorobanEngine.waitForExistingTransactionOnChain(
          verified.outerTxHash,
          6,
          1500
        );

      if (rpcAfterErr.status === 'SUCCESS') {
        const resolvedContractId =
          params.operationType === 'deploy_escrow' && rpcAfterErr.returnValue
            ? this.extractDeployedContractIdFromReturnVal(
                rpcAfterErr.returnValue,
                params.contractId
              )
            : params.contractId;
        const balanceStroops =
          await this.sorobanEngine.readUsdcContractBalanceStroops(
            resolvedContractId
          );
        return {
          txHash: verified.outerTxHash,
          ledger: rpcAfterErr.ledger ?? 0,
          contractId: resolvedContractId,
          feeSponsored: false,
          onChainBalanceUsdc: formatStroopsToUsdc(balanceStroops),
          routeUsed: 'trustless-work-sdk-v2',
          indexerLagging: true,
          alreadyConfirmedOnChain: true,
          extractedProtocolFeeAddress: verified.extractedProtocolFeeAddress,
        };
      }

      if (rpcAfterErr.status === 'FAILED') {
        throw new DomainRuleError(
          'STELLAR_TX_FAILED',
          `La transacción ${verified.outerTxHash} fue rechazada en ejecución on-chain.`,
          422
        );
      }

      // Never execute an automatic second operation on Soroban RPC; fail closed cleanly.
      mapTrustlessWorkSdkError(error, 'sendTransaction');
    }
  }

  private extractDeployedContractIdFromReturnVal(
    returnVal: StellarSdk.xdr.ScVal,
    fallbackContractId: string
  ): string {
    try {
      const native = StellarSdk.scValToNative(returnVal);
      if (typeof native === 'string' && native.startsWith('C')) {
        return native;
      }
      if (Array.isArray(native) && typeof native[0] === 'string' && native[0].startsWith('C')) {
        return native[0];
      }
      return fallbackContractId;
    } catch {
      return fallbackContractId;
    }
  }

  /**
   * Queries Trustless Work's official Read Model (`GET /escrows/:contractId` and
   * `GET /escrows?scope=mine`) to verify BackOffice attribution without blocking
   * on indexer lag.
   */
  async getOfficialIndexerSnapshot(
    contractId: string
  ): Promise<OfficialIndexerSnapshot> {
    if (!this.isOfficialSdkConfigured()) {
      return {
        available: false,
        indexedInBackofficeMine: false,
        status: null,
        balanceUsdc: null,
        eventsCount: 0,
        engagementId: null,
      };
    }

    try {
      const client = this.getSdkClient();
      const [detailRes, mineRes] = await Promise.all([
        client.rest.getEscrow(contractId).catch(() => null),
        client.rest
          .listEscrows({
            scope: 'mine',
            contractIds: [contractId],
            limit: 5,
          })
          .catch(() => null),
      ]);

      const inMine = Boolean(
        mineRes?.data?.some((row) => row.contractId === contractId)
      );

      if (!detailRes?.escrow) {
        return {
          available: true,
          indexedInBackofficeMine: inMine,
          status: null,
          balanceUsdc: null,
          eventsCount: 0,
          engagementId: null,
        };
      }

      return {
        available: true,
        indexedInBackofficeMine: inMine,
        status: detailRes.escrow.status ?? null,
        balanceUsdc: detailRes.escrow.balance ?? null,
        eventsCount: detailRes.events?.length ?? 0,
        engagementId: detailRes.escrow.engagementId ?? null,
      };
    } catch {
      return {
        available: false,
        indexedInBackofficeMine: false,
        status: null,
        balanceUsdc: null,
        eventsCount: 0,
        engagementId: null,
      };
    }
  }

  async getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState> {
    const [chainState, officialIndexer] = await Promise.all([
      this.sorobanEngine.getOnChainEscrowState(contractId),
      this.getOfficialIndexerSnapshot(contractId),
    ]);

    return {
      ...chainState,
      officialIndexer,
    };
  }
}

export const escrowPortAdapter = new HybridTrustlessWorkV2Adapter();
