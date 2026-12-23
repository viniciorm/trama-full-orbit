import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export type AgreementStatus =
  | 'awaiting_acceptance'
  | 'accepted_awaiting_funding'
  | 'funded_active'
  | 'milestone_1_released'
  | 'disputed'
  | 'dispute_resolved'
  | 'completed'
  | 'cancelled';

export type AgreementInitiatorRole = 'client' | 'provider';

export type MilestoneStatus =
  | 'pending'
  | 'evidence_submitted'
  | 'approved'
  | 'disputed'
  | 'resolved'
  | 'released';

export type MilestoneVerificationType =
  | 'checkin_pin_qr'
  | 'deliverable_evidence';

export const agreements = pgTable(
  'agreements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull(),
    engagementId: text('engagement_id').notNull(),
    category: text('category').notNull().default('event_photography'),
    initiatorRole: text('initiator_role')
      .$type<AgreementInitiatorRole>()
      .notNull()
      .default('client'),
    title: text('title').notNull(),
    eventName: text('event_name').notNull(),
    eventDate: text('event_date').notNull(),
    eventLocation: text('event_location').notNull(),
    serviceScope: text('service_scope').notNull(),
    clientLabel: text('client_label').notNull(),
    providerLabel: text('provider_label').notNull(),
    clientAddress: text('client_address').notNull(),
    providerAddress: text('provider_address'),
    arbiterAddress: text('arbiter_address'),
    totalAmountUsdc: text('total_amount_usdc').notNull(),
    platformFeeBps: integer('platform_fee_bps').notNull().default(0),
    referenceClpRate: text('reference_clp_rate'),
    agreementCommitmentHash: text('agreement_commitment_hash').notNull(),
    agreementSalt: text('agreement_salt').notNull(),
    checkinPinEncrypted: text('checkin_pin_encrypted').notNull(),
    checkinPinHash: text('checkin_pin_hash').notNull(),
    checkinPinSalt: text('checkin_pin_salt').notNull(),
    failedCheckinAttempts: integer('failed_checkin_attempts').notNull().default(0),
    checkinLockedUntil: timestamp('checkin_locked_until', { withTimezone: true }),
    sponsoredOpsCount: integer('sponsored_ops_count').notNull().default(0),
    status: text('status')
      .$type<AgreementStatus>()
      .notNull()
      .default('awaiting_acceptance'),
    escrowContractId: text('escrow_contract_id'),
    escrowIntegrationMode: text('escrow_integration_mode')
      .notNull()
      .default('soroban-rpc-direct'),
    escrowAdminAddress: text('escrow_admin_address'),
    escrowResolverAddress: text('escrow_resolver_address'),
    escrowProtocolFeeAddress: text('escrow_protocol_fee_address'),
    organizerTokenHash: text('organizer_token_hash'),
    pendingInitiatorDeployEncrypted: text('pending_initiator_deploy_encrypted'),
    isDemo: boolean('is_demo').notNull().default(false),
    isSandbox: boolean('is_sandbox').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agreements_slug_idx').on(table.slug),
    uniqueIndex('agreements_engagement_id_idx').on(table.engagementId),
  ]
);

export const milestones = pgTable(
  'milestones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    agreementId: uuid('agreement_id')
      .notNull()
      .references(() => agreements.id, { onDelete: 'cascade' }),
    index: integer('index').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    verificationType: text('verification_type')
      .$type<MilestoneVerificationType>()
      .notNull(),
    amountUsdc: text('amount_usdc').notNull(),
    dueDate: text('due_date'),
    status: text('status').$type<MilestoneStatus>().notNull().default('pending'),
    evidenceCommitmentHash: text('evidence_commitment_hash'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    releasedNetAmountUsdc: text('released_net_amount_usdc'),
    disputeReason: text('dispute_reason'),
    disputedByAddress: text('disputed_by_address'),
    disputedAt: timestamp('disputed_at', { withTimezone: true }),
    resolutionReasonOffChain: text('resolution_reason_offchain'),
    resolvedClientGrossUsdc: text('resolved_client_gross_usdc'),
    resolvedProviderGrossUsdc: text('resolved_provider_gross_usdc'),
    resolvedClientNetUsdc: text('resolved_client_net_usdc'),
    resolvedProviderNetUsdc: text('resolved_provider_net_usdc'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('milestones_agreement_index_idx').on(table.agreementId, table.index),
  ]
);

export const evidenceRecords = pgTable('evidence_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  agreementId: uuid('agreement_id')
    .notNull()
    .references(() => agreements.id, { onDelete: 'cascade' }),
  milestoneIndex: integer('milestone_index').notNull(),
  submittedByAddress: text('submitted_by_address').notNull(),
  verificationMethod: text('verification_method').notNull(),
  summary: text('summary').notNull(),
  deliveryUrl: text('delivery_url'),
  deliverableCount: integer('deliverable_count'),
  canonicalPayload: text('canonical_payload').notNull(),
  salt: text('salt').notNull(),
  sha256Commitment: text('sha256_commitment').notNull(),
  onChainTxHash: text('on_chain_tx_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const escrowTransactions = pgTable(
  'escrow_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    agreementId: uuid('agreement_id')
      .notNull()
      .references(() => agreements.id, { onDelete: 'cascade' }),
    contractId: text('contract_id').notNull(),
    txHash: text('tx_hash').notNull(),
    ledger: integer('ledger').notNull(),
    operationType: text('operation_type').notNull(),
    milestoneIndex: integer('milestone_index'),
    signerAddress: text('signer_address').notNull(),
    amountUsdc: text('amount_usdc'),
    feeSponsored: boolean('fee_sponsored').notNull().default(false),
    network: text('network').notNull().default('testnet'),
    receiptSummaryJson: text('receipt_summary_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('escrow_transactions_tx_hash_idx').on(table.txHash)]
);

export const rateLimitWindows = pgTable('rate_limit_windows', {
  bucketKey: text('bucket_key').primaryKey(),
  hitCount: integer('hit_count').notNull().default(1),
  windowStart: timestamp('window_start', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const registeredSmartAccounts = pgTable('registered_smart_accounts', {
  contractId: text('contract_id').primaryKey(),
  primaryCredentialId: text('primary_credential_id').notNull(),
  wasmHash: text('wasm_hash').notNull(),
  creationTxHash: text('creation_tx_hash'),
  creationLedger: integer('creation_ledger'),
  birthConstructorArgsHash: text('birth_constructor_args_hash'),
  createdByIp: text('created_by_ip'),
  mutationsSponsored: integer('mutations_sponsored').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const smartAccountCredentials = pgTable('smart_account_credentials', {
  credentialIdHex: text('credential_id_hex').primaryKey(),
  contractId: text('contract_id')
    .notNull()
    .references(() => registeredSmartAccounts.contractId, { onDelete: 'cascade' }),
  contextRuleId: integer('context_rule_id').notNull().default(0),
  isPrimary: boolean('is_primary').notNull().default(true),
  publicKeyHex: text('public_key_hex'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type SponsorshipPoolId = 'A' | 'B' | 'C';

export const sponsorshipLedger = pgTable(
  'sponsorship_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    txHash: text('tx_hash').notNull(),
    pool: text('pool').$type<SponsorshipPoolId>().notNull(),
    operationType: text('operation_type').notNull(),
    agreementId: uuid('agreement_id').references(() => agreements.id, {
      onDelete: 'set null',
    }),
    actorAddress: text('actor_address').notNull(),
    clientIpSubnet: text('client_ip_subnet'),
    isNewAccount: boolean('is_new_account').notNull().default(false),
    isRetry: boolean('is_retry').notNull().default(false),
    isDispute: boolean('is_dispute').notNull().default(false),
    providerUsed: text('provider_used').notNull(),
    estimatedFeeStroops: text('estimated_fee_stroops').notNull(),
    declaredMaxFeeStroops: text('declared_max_fee_stroops').notNull(),
    inFlightRequiredStroops: text('in_flight_required_stroops').notNull(),
    actualNetFeeStroops: text('actual_net_fee_stroops').notNull(),
    refundStroops: text('refund_stroops').notNull().default('0'),
    estimationDeltaStroops: text('estimation_delta_stroops').notNull().default('0'),
    rentRatePer1KbStroops: text('rent_rate_per_1kb_stroops').notNull().default('1'),
    network: text('network').notNull().default('testnet'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('sponsorship_ledger_tx_hash_idx').on(table.txHash)]
);

export const sponsorshipReservations = pgTable('sponsorship_reservations', {
  agreementId: uuid('agreement_id')
    .primaryKey()
    .references(() => agreements.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  pendingMilestonesCount: integer('pending_milestones_count').notNull().default(2),
  reservedStroops: text('reserved_stroops').notNull(),
  consumedStroops: text('consumed_stroops').notNull().default('0'),
  rentRateSnapshotStroops: text('rent_rate_snapshot_stroops').notNull(),
  status: text('status')
    .$type<'active' | 'settled' | 'released'>()
    .notNull()
    .default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const egressVouchers = pgTable('egress_vouchers', {
  contractId: text('contract_id').primaryKey(),
  remainingTransfers: integer('remaining_transfers').notNull().default(0),
  totalGranted: integer('total_granted').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type MilestoneExtensionStatus = 'pending' | 'accepted' | 'rejected';

export const milestoneExtensionRequests = pgTable(
  'milestone_extension_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    agreementId: uuid('agreement_id')
      .notNull()
      .references(() => agreements.id, { onDelete: 'cascade' }),
    milestoneIndex: integer('milestone_index').notNull(),
    requestedByAddress: text('requested_by_address').notNull(),
    requestedByRole: text('requested_by_role')
      .$type<'client' | 'provider'>()
      .notNull(),
    previousDueDate: text('previous_due_date'),
    proposedDueDate: text('proposed_due_date').notNull(),
    reason: text('reason').notNull(),
    status: text('status')
      .$type<MilestoneExtensionStatus>()
      .notNull()
      .default('pending'),
    respondedByAddress: text('responded_by_address'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  }
);

export const demoSandboxSessions = pgTable('demo_sandbox_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull(),
  templateId: text('template_id').notNull().default('event_photography'),
  clientAddress: text('client_address').notNull(),
  providerAddress: text('provider_address').notNull(),
  arbitratorAddress: text('arbitrator_address'),
  agreementSlug: text('agreement_slug'),
  opsExecuted: integer('ops_executed').notNull().default(0),
  clientIpSubnet: text('client_ip_subnet'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type AgreementRow = typeof agreements.$inferSelect;
export type MilestoneRow = typeof milestones.$inferSelect;
export type EvidenceRecordRow = typeof evidenceRecords.$inferSelect;
export type EscrowTransactionRow = typeof escrowTransactions.$inferSelect;
export type SponsorshipLedgerRow = typeof sponsorshipLedger.$inferSelect;
export type SponsorshipReservationRow = typeof sponsorshipReservations.$inferSelect;
export type MilestoneExtensionRequestRow =
  typeof milestoneExtensionRequests.$inferSelect;
export type DemoSandboxSessionRow = typeof demoSandboxSessions.$inferSelect;
