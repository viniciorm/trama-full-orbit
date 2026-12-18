export interface EscrowMilestoneDefinition {
  index: number;
  description: string;
  amountUsdc: string;
  receiverAddress: string;
}

export interface ProvisionEscrowInput {
  engagementId: string;
  title: string;
  agreementCommitmentHash: string;
  clientAddress: string;
  providerAddress: string;
  milestones: [EscrowMilestoneDefinition, EscrowMilestoneDefinition];
}

export interface ProvisionedEscrowResult {
  contractId: string;
  adminAddress: string;
  resolverAddress: string;
  protocolFeeAddress: string;
  deployTxHash: string;
  deployLedger: number;
  initTxHash?: string;
  initLedger?: number;
}

export interface PreparedEscrowTx {
  unsignedXdr: string;
  contractId: string;
  operationType:
    | 'fund_escrow'
    | 'milestone_checkin'
    | 'milestone_evidence'
    | 'milestone_approve'
    | 'milestone_release';
  expectedSigner: string;
}

export interface SubmittedEscrowReceipt {
  txHash: string;
  ledger: number;
  contractId: string;
  feeSponsored: boolean;
  onChainBalanceUsdc: string;
}

export interface OnChainEscrowState {
  contractId: string;
  engagementId: string;
  balanceUsdc: string;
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
}

export interface EscrowPort {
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
  prepareReleaseMilestone(params: {
    contractId: string;
    releaseSignerAddress: string;
    protocolFeeAddress: string;
    milestoneIndex: number;
  }): Promise<PreparedEscrowTx>;
  submitSignedTransaction(params: {
    signedXdr: string;
    contractId: string;
    expectedSigner: string;
  }): Promise<SubmittedEscrowReceipt>;
  getOnChainEscrowState(contractId: string): Promise<OnChainEscrowState>;
}
