export type EscrowIntegrationRoute =
  | 'trustless-work-sdk-v2'
  | 'soroban-rpc-direct';

export type EscrowOperationType =
  | 'deploy_escrow'
  | 'fund_escrow'
  | 'milestone_checkin'
  | 'milestone_evidence'
  | 'milestone_approve'
  | 'milestone_release'
  | 'milestone_approve_and_release'
  | 'milestone_dispute'
  | 'dispute_resolve'
  | 'withdraw_remaining_funds';

export interface EscrowMilestoneDefinition {
  index: number;
  description: string;
  amountUsdc: string;
  receiverAddress: string;
}

export interface ProvisionEscrowInput {
  engagementId: string;
  slug?: string;
  title: string;
  agreementCommitmentHash: string;
  clientAddress: string;
  providerAddress: string;
  arbiterAddress?: string | null;
  platformFeeBps?: number;
  milestones: [EscrowMilestoneDefinition, EscrowMilestoneDefinition];
}

export interface ProvisionedEscrowResult {
  contractId: string;
  adminAddress: string;
  resolverAddress: string;
  protocolFeeAddress: string | null;
  deployTxHash: string;
  deployLedger: number;
  initTxHash?: string;
  initLedger?: number;
  deployFeeChargedStroops?: string;
  deployMaxFeeStroops?: string;
  usedOfficialFactory?: boolean;
  routeUsed: EscrowIntegrationRoute;
}

export interface PreparedEscrowTx {
  signingMode?: 'classic_tx' | 'soroban_auth_entry';
  unsignedXdr: string;
  funcXdr?: string;
  authEntriesXdr?: string[];
  expirationLedger?: number;
  estimatedFeeStroops?: string;
  prepareToken?: string;
  contractId: string;
  /**
   * Contract invoked directly by `InvokeHostFunction` in `unsignedXdr`.
   * Equal to `contractId` for all operations except SDK Factory `deploy_escrow`
   * (where the invoked contract is the official Trustless Work V2 Factory).
   */
  invocationTargetContractId: string;
  operationType: EscrowOperationType;
  expectedSigner: string;
  routeUsed: EscrowIntegrationRoute;
  adminAddress?: string;
  resolverAddress?: string;
  extractedProtocolFeeAddress?: string | null;
}

export interface SubmittedEscrowReceipt {
  txHash: string;
  ledger: number;
  contractId: string;
  feeSponsored: boolean;
  onChainBalanceUsdc: string;
  routeUsed: EscrowIntegrationRoute;
  indexerLagging?: boolean;
  alreadyConfirmedOnChain?: boolean;
  extractedProtocolFeeAddress?: string | null;
  feeChargedStroops?: string;
  maxFeeBidStroops?: string;
  inFlightRequiredStroops?: string;
  providerUsed?: string;
  poolUsed?: string;
}

export interface OfficialIndexerSnapshot {
  available: boolean;
  indexedInBackofficeMine: boolean;
  status: string | null;
  balanceUsdc: string | null;
  eventsCount: number;
  engagementId: string | null;
}

export interface OnChainEscrowState {
  contractId: string;
  engagementId: string;
  balanceUsdc: string;
  platformFeeBps?: number;
  viewerUrl: string;
  milestones: Array<{
    index: number;
    amountUsdc: string;
    status: string;
    evidence: string;
    approvalCount: number;
    approvalsTarget: number;
    disputed?: boolean;
    disputeReason?: string;
    disputeResolved?: boolean;
    released: boolean;
    receiver: string;
  }>;
  officialIndexer?: OfficialIndexerSnapshot;
}

export interface EscrowDistributionShare {
  recipientAddress: string;
  amountUsdc: string;
}

export interface EscrowPort {
  isOfficialSdkConfigured(): boolean;
  prepareDeployEscrow?(input: ProvisionEscrowInput): Promise<PreparedEscrowTx>;
  ensureEscrowDeployed(input: ProvisionEscrowInput): Promise<ProvisionedEscrowResult>;
  prepareFundEscrow(params: {
    contractId: string;
    signerAddress: string;
    amountUsdc: string;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareUpdateMilestoneStatus(params: {
    contractId: string;
    serviceProviderAddress: string;
    milestoneIndex: number;
    newStatus: string;
    evidenceCommitmentHash: string;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareApproveMilestone(params: {
    contractId: string;
    approverAddress: string;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareApproveAndReleaseMilestone(params: {
    contractId: string;
    signerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareDisputeMilestone?(params: {
    contractId: string;
    signerAddress: string;
    milestoneIndex: number;
    reason: string;
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareResolveDispute?(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndices: number[];
    distributions: EscrowDistributionShare[];
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  prepareWithdrawRemainingFunds?(params: {
    contractId: string;
    disputeResolverAddress: string;
    protocolFeeAddress?: string | null;
    distributions: EscrowDistributionShare[];
    forceDirectSoroban?: boolean;
  }): Promise<PreparedEscrowTx>;
  submitSignedTransaction(params: {
    signedXdr?: string;
    funcXdr?: string;
    signedAuthEntriesXdr?: string[];
    contractId: string;
    invocationTargetContractId?: string;
    operationType?: EscrowOperationType;
    expectedSigner: string;
    preferOfficialSdkSubmit?: boolean;
    forceDirectSoroban?: boolean;
  }): Promise<SubmittedEscrowReceipt>;
  getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState>;
}
