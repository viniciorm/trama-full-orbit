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
  | 'milestone_approve_and_release';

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
  routeUsed: EscrowIntegrationRoute;
}

export interface PreparedEscrowTx {
  signingMode?: 'classic_tx' | 'soroban_auth_entry';
  unsignedXdr: string;
  funcXdr?: string;
  authEntriesXdr?: string[];
  expirationLedger?: number;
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
    released: boolean;
    receiver: string;
  }>;
  officialIndexer?: OfficialIndexerSnapshot;
}

export interface EscrowPort {
  isOfficialSdkConfigured(): boolean;
  prepareDeployEscrow?(input: ProvisionEscrowInput): Promise<PreparedEscrowTx>;
  ensureEscrowDeployed(input: ProvisionEscrowInput): Promise<ProvisionedEscrowResult>;
  prepareFundEscrow(params: {
    contractId: string;
    signerAddress: string;
    amountUsdc: string;
  }): Promise<PreparedEscrowTx>;
  prepareUpdateMilestoneStatus(params: {
    contractId: string;
    serviceProviderAddress: string;
    milestoneIndex: number;
    newStatus: string;
    evidenceCommitmentHash: string;
  }): Promise<PreparedEscrowTx>;
  prepareApproveMilestone(params: {
    contractId: string;
    approverAddress: string;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx>;
  prepareApproveAndReleaseMilestone(params: {
    contractId: string;
    signerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx>;
  prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress?: string | null;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx>;
  submitSignedTransaction(params: {
    signedXdr: string;
    contractId: string;
    invocationTargetContractId?: string;
    operationType?: EscrowOperationType;
    expectedSigner: string;
    preferOfficialSdkSubmit?: boolean;
  }): Promise<SubmittedEscrowReceipt>;
  getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState>;
}
