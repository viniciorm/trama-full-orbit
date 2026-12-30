import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, isDatabaseConfigured } from '@/db';
import {
  agreements,
  escrowTransactions,
  evidenceRecords,
  milestoneExtensionRequests,
  milestones,
  sponsorshipReservations,
  type AgreementRow,
  type EscrowTransactionRow,
  type EvidenceRecordRow,
  type MilestoneExtensionRequestRow,
  type MilestoneRow,
} from '@/db/schema';
import {
  SMART_BRIEF_TEMPLATE_IDS,
  type SmartBriefTemplateId,
} from '@/core/domain/smart-brief-templates';
import fullOrbitShowcase from '@/db/full-orbit-showcase.json';
import publicDemoShowcase from '@/db/public-demo-showcase.json';
import {
  classifyDeliverableUrl,
  validateSubmittedDeliverableUrl,
} from '@/core/domain/deliverable-url';
import {
  calculateDisputeResolutionBreakdown,
  calculateEscrowFeeBreakdown,
  getTrustlessWorkViewerUrl,
  resolveConfiguredTramaPlatformFee,
} from '@/core/domain/fees';
import {
  createChallengeMac,
  createCheckinQrToken,
  createParticipantViewToken,
  createPrepareOperationToken,
  createSaltedCommitment,
  decryptCheckinPinAtRest,
  decryptPendingDeployAtRest,
  encryptCheckinPinAtRest,
  encryptPendingDeployAtRest,
  generateCheckinPin,
  generateOrganizerAccessToken,
  verifyCheckinPin,
  verifyCheckinQrToken,
  verifyOrganizerAccessToken,
  verifyParticipantViewToken,
  verifyPrepareOperationToken,
  verifySaltedCommitment,
} from '@/core/domain/hashing';
import {
  DomainRuleError,
  PENDING_CLIENT_PLACEHOLDER,
  assertCanAcceptAgreement,
  assertCanApproveAndReleaseMilestone,
  assertCanApproveMilestone,
  assertCanDeployAgreementEscrow,
  assertCanDisputeMilestone,
  assertCanFundAgreement,
  assertCanReleaseMilestone,
  assertCanRequestMilestoneExtension,
  assertCanResolveDispute,
  assertCanRespondMilestoneExtension,
  assertCanSubmitMilestoneEvidence,
  assertCanWithdrawRemainingFunds,
  computeAgreementGuidance,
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
} from '@/core/ports/escrow-port';
import type {
  PendingSmartAccountDeployPayload,
  WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
import { escrowPortAdapter } from '@/adapters/escrow/hybrid-trustless-work-adapter';
import { NETWORK_PASSPHRASE } from '@/adapters/escrow/trustless-work-v2-adapter';
import { getAvailablePoolCSponsorBalanceStroops } from '@/adapters/stellar/oz-relayer-service';
import {
  grantEgressVouchersOnSettlement,
  recordSponsoredOperationMetric,
  releaseUnfundedPoolCReservation,
  reservePoolCForAgreement,
} from '@/adapters/stellar/soroban-economics-guard';
import {
  ensureSmartAccountDeployedOnChain,
  toBase64Url,
  verifyPendingSmartAccountDeployPayload,
  verifySmartAccountWebAuthnOffChainProof,
} from '@/adapters/stellar/smart-account-registry';
import { inspectTestnetAccount } from '@/adapters/stellar/testnet-account-helper';

const pendingDeployPayloadSchema = z.object({
  func: z.string().trim().min(10),
  auth: z.array(z.string().trim()).default([]),
});

const milestoneDraftSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(6).max(500),
  amountUsdc: z.string().trim(),
  dueDate: z.string().trim().max(40).optional(),
  verificationType: z
    .enum(['checkin_pin_qr', 'deliverable_evidence'])
    .optional()
    .default('deliverable_evidence'),
});

export const createAgreementSchema = z
  .object({
    category: z
      .enum(SMART_BRIEF_TEMPLATE_IDS)
      .optional()
      .default('event_photography'),
    isSandbox: z.boolean().optional().default(false),
    title: z.string().trim().min(5).max(160),
    eventName: z.string().trim().min(3).max(140),
    eventDate: z.string().trim().min(4).max(40),
    eventLocation: z.string().trim().min(3).max(160),
    serviceScope: z.string().trim().min(10).max(1500),
    clientLabel: z.string().trim().min(2).max(100),
    providerLabel: z.string().trim().min(2).max(100),
    initiatorRole: z.enum(['client', 'provider']).optional().default('client'),
    initiatorAddress: z.string().trim().optional(),
    clientAddress: z.string().trim().optional(),
    arbiterAddress: z.string().trim().optional(),
    pendingDeployPayload: pendingDeployPayloadSchema.optional(),
    milestones: z.array(milestoneDraftSchema).min(2).max(5).optional(),
    milestone1Title: z.string().trim().min(3).max(140).optional(),
    milestone1Description: z.string().trim().min(6).max(500).optional(),
    milestone1AmountUsdc: z.string().trim().optional(),
    milestone1DueDate: z.string().trim().max(40).optional(),
    milestone2Title: z.string().trim().min(3).max(140).optional(),
    milestone2Description: z.string().trim().min(6).max(500).optional(),
    milestone2AmountUsdc: z.string().trim().optional(),
    milestone2DueDate: z.string().trim().max(40).optional(),
    referenceClpRate: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    const hasArray = Array.isArray(val.milestones) && val.milestones.length >= 2;
    const hasLegacyPair =
      Boolean(val.milestone1Title) &&
      Boolean(val.milestone1Description) &&
      Boolean(val.milestone1AmountUsdc) &&
      Boolean(val.milestone2Title) &&
      Boolean(val.milestone2Description) &&
      Boolean(val.milestone2AmountUsdc);
    if (!hasArray && !hasLegacyPair) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Debes definir entre 2 y 5 hitos verificables para crear el acuerdo.',
        path: ['milestones'],
      });
    }
  });

export type CreateAgreementInput = z.input<typeof createAgreementSchema>;

function slugifyTitle(title: string): string {
  const clean = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  // SEC-01: 64 bits of CSPRNG entropy prevents slug brute-force / enumeration
  const suffix = crypto.randomBytes(8).toString('hex');
  return `${clean || 'acuerdo'}-${suffix}`;
}

function tryComputeSignedTxHash(signedXdr: string): string | null {
  try {
    const parsed = StellarSdk.TransactionBuilder.fromXDR(
      signedXdr,
      NETWORK_PASSPHRASE
    );
    return Buffer.from(parsed.hash()).toString('hex');
  } catch {
    return null;
  }
}

export interface AgreementViewAuthOptions {
  viewerAddress?: string | null;
  organizerAccessToken?: string | null;
  participantViewToken?: string | null;
  verifiedWalletProof?: boolean;
}

function assertNotReadOnlyDemo(agreement: { isDemo: boolean; slug: string }): void {
  if (agreement.isDemo) {
    throw new DomainRuleError(
      'DEMO_AGREEMENT_READ_ONLY',
      'Este acuerdo forma parte de la demostración pública verificable de TRAMA y es de solo lectura. Crea un nuevo acuerdo para probar el flujo interactivo con tu propia cuenta.',
      403
    );
  }
}

function assertDatabaseAvailableForWrite(): void {
  if (!isDatabaseConfigured()) {
    throw new DomainRuleError(
      'CLOUD_DATABASE_PENDING',
      'La persistencia PostgreSQL en la nube está pendiente de vinculación (DATABASE_URL) para registrar nuevos acuerdos en esta URL pública. Puedes explorar todos los acuerdos reales verificables de la Experiencia A o probar la creación interactiva en el entorno local.',
      503
    );
  }
}

function loadStaticShowcaseRows() {
  const combinedAgreements = [
    ...fullOrbitShowcase.agreements,
    ...publicDemoShowcase.agreements,
  ];
  const combinedMilestones = [
    ...fullOrbitShowcase.milestones,
    ...publicDemoShowcase.milestones,
  ];
  const combinedEvidences = [
    ...fullOrbitShowcase.evidences,
    ...publicDemoShowcase.evidences,
  ];
  const combinedTransactions = [
    ...fullOrbitShowcase.transactions,
    ...publicDemoShowcase.transactions,
  ];

  const agreementRows: AgreementRow[] = combinedAgreements.map(
    (ag) => ({
      ...ag,
      initiatorRole:
        'initiatorRole' in ag && ag.initiatorRole === 'provider'
          ? 'provider'
          : 'client',
      arbiterAddress:
        'arbiterAddress' in ag ? (ag.arbiterAddress ?? null) : null,
      failedCheckinAttempts: 0,
      checkinLockedUntil: null,
      sponsoredOpsCount: 0,
      pendingInitiatorDeployEncrypted: null,
      isSandbox: false,
      checkinPinEncrypted:
        'checkinPinEncrypted' in ag && typeof ag.checkinPinEncrypted === 'string'
          ? ag.checkinPinEncrypted
          : 'REDACTED_READONLY_DEMO',
      status: ag.status as AgreementRow['status'],
      organizerTokenHash: null,
      isDemo: true,
      createdAt: new Date(ag.createdAt),
      updatedAt: new Date(ag.updatedAt),
    })
  );
  const milestoneRows: MilestoneRow[] = combinedMilestones.map(
    (m) => ({
      ...m,
      dueDate: 'dueDate' in m ? (m.dueDate ?? null) : null,
      verificationType: m.verificationType as MilestoneRow['verificationType'],
      status: m.status as MilestoneRow['status'],
      approvedAt: m.approvedAt ? new Date(m.approvedAt) : null,
      releasedAt: m.releasedAt ? new Date(m.releasedAt) : null,
      disputeReason: 'disputeReason' in m ? (m.disputeReason ?? null) : null,
      disputedByAddress:
        'disputedByAddress' in m ? (m.disputedByAddress ?? null) : null,
      disputedAt:
        'disputedAt' in m && m.disputedAt ? new Date(m.disputedAt) : null,
      resolutionReasonOffChain:
        'resolutionReasonOffChain' in m
          ? (m.resolutionReasonOffChain ?? null)
          : null,
      resolvedClientGrossUsdc:
        'resolvedClientGrossUsdc' in m
          ? (m.resolvedClientGrossUsdc ?? null)
          : null,
      resolvedProviderGrossUsdc:
        'resolvedProviderGrossUsdc' in m
          ? (m.resolvedProviderGrossUsdc ?? null)
          : null,
      resolvedClientNetUsdc:
        'resolvedClientNetUsdc' in m ? (m.resolvedClientNetUsdc ?? null) : null,
      resolvedProviderNetUsdc:
        'resolvedProviderNetUsdc' in m
          ? (m.resolvedProviderNetUsdc ?? null)
          : null,
      createdAt: new Date(m.createdAt),
    })
  );
  const evidenceRows: EvidenceRecordRow[] = combinedEvidences.map(
    (ev) => ({
      ...ev,
      createdAt: new Date(ev.createdAt),
    })
  );
  const txRows: EscrowTransactionRow[] = combinedTransactions.map(
    (tx) => ({
      ...tx,
      createdAt: new Date(tx.createdAt),
    })
  );
  return { agreementRows, milestoneRows, evidenceRows, txRows };
}

function requiresDirectSorobanRoute(agreement: {
  escrowIntegrationMode?: string | null;
  clientAddress: string;
  providerAddress: string | null;
  arbiterAddress?: string | null;
}): boolean {
  return (
    agreement.escrowIntegrationMode === 'soroban-rpc-direct' ||
    Boolean(agreement.arbiterAddress) ||
    !isValidClassicStellarAddress(agreement.clientAddress) ||
    Boolean(
      agreement.providerAddress &&
        !isValidClassicStellarAddress(agreement.providerAddress)
    )
  );
}

function buildOffChainWebAuthnChallengeBase64Url(params: {
  domain:
    | 'organizer-reveal'
    | 'accept-agreement'
    | 'extension-mutation'
    | 'deliverable-reveal'
    | 'cancel-unfunded';
  slug: string;
  actorAddress: string;
  issuedAt: number;
  mac: string;
}): string {
  const domainPayload = `TRAMA-OFFCHAIN-AUTH-V1:${params.domain}:${params.slug}:${params.actorAddress}:${params.issuedAt}:${params.mac}`;
  const digest = crypto
    .createHash('sha256')
    .update(domainPayload, 'utf8')
    .digest();
  return toBase64Url(digest);
}

const fundingPreparationLocks = new Map<string, Promise<unknown>>();

async function withSerializedFundingPreparation<T>(
  slug: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = fundingPreparationLocks.get(slug) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  fundingPreparationLocks.set(slug, next);
  try {
    return await next;
  } finally {
    if (fundingPreparationLocks.get(slug) === next) {
      fundingPreparationLocks.delete(slug);
    }
  }
}

export class AgreementService {
  private readonly enforceLiveNetworkPrechecks: boolean;

  constructor(
    private readonly escrowPort: EscrowPort = escrowPortAdapter,
    options?: { enforceLiveNetworkPrechecks?: boolean }
  ) {
    this.enforceLiveNetworkPrechecks =
      options?.enforceLiveNetworkPrechecks ?? escrowPort === escrowPortAdapter;
  }

  async createAgreement(rawInput: CreateAgreementInput) {
    assertDatabaseAvailableForWrite();
    const input = createAgreementSchema.parse(rawInput);

    const initiatorRole = input.initiatorRole ?? 'client';
    const actorAddress = (input.initiatorAddress || input.clientAddress || '').trim();

    if (!isValidStellarAddress(actorAddress)) {
      throw new DomainRuleError(
        'INVALID_INITIATOR_ADDRESS',
        'Conecta una cuenta Stellar válida (G... o Smart Account C...) para crear el acuerdo.',
        400
      );
    }

    const cleanArbiter = input.arbiterAddress?.trim() || null;
    if (cleanArbiter) {
      if (!isValidStellarAddress(cleanArbiter)) {
        throw new DomainRuleError(
          'INVALID_ARBITER_ADDRESS',
          'La cuenta árbitro no custodial debe ser una dirección Stellar válida (Passkey Smart Account C... o billetera G...).',
          400
        );
      }
      if (cleanArbiter === actorAddress) {
        throw new DomainRuleError(
          'ARBITER_CONFLICT_OF_INTEREST',
          'El árbitro no custodial no puede ser la misma cuenta que origina el acuerdo.',
          400
        );
      }
    }

    const resolvedClientAddress =
      initiatorRole === 'provider' ? PENDING_CLIENT_PLACEHOLDER : actorAddress;
    const resolvedProviderAddress =
      initiatorRole === 'provider' ? actorAddress : null;

    const rawDraftMilestones =
      input.milestones && input.milestones.length >= 2
        ? input.milestones
        : [
            {
              title: input.milestone1Title!,
              description: input.milestone1Description!,
              amountUsdc: input.milestone1AmountUsdc!,
              dueDate: input.milestone1DueDate,
              verificationType: 'checkin_pin_qr' as const,
            },
            {
              title: input.milestone2Title!,
              description: input.milestone2Description!,
              amountUsdc: input.milestone2AmountUsdc!,
              dueDate: input.milestone2DueDate,
              verificationType: 'deliverable_evidence' as const,
            },
          ];

    const normalizedMilestones = rawDraftMilestones.map((m, idx) => {
      const stroops = parseUsdcToStroops(m.amountUsdc);
      return {
        index: idx,
        title: m.title.trim(),
        description: m.description.trim(),
        dueDate: m.dueDate?.trim() || null,
        verificationType: m.verificationType,
        stroops,
        amountFormatted: formatStroopsToUsdc(stroops),
      };
    });

    const totalStroops = normalizedMilestones.reduce(
      (acc, item) => acc + item.stroops,
      0n
    );
    const totalFormatted = formatStroopsToUsdc(totalStroops);

    const configuredFee = resolveConfiguredTramaPlatformFee();
    const resolvedCategory: SmartBriefTemplateId =
      input.category ?? 'event_photography';

    const slug = slugifyTitle(input.eventName);
    const engagementId = `TRAMA-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const agreementCommitment = createSaltedCommitment({
      engagementId,
      category: resolvedCategory,
      title: input.title,
      eventDate: input.eventDate,
      initiatorRole,
      initiatorAddress: actorAddress,
      arbiterAddress: cleanArbiter,
      totalAmountUsdc: totalFormatted,
      platformFeeBps: configuredFee.bps,
      milestones: normalizedMilestones.map((m) => ({
        index: m.index,
        amountUsdc: m.amountFormatted,
        verificationType: m.verificationType,
      })),
    });

    const pinData = generateCheckinPin();
    const encryptedPin = encryptCheckinPinAtRest(pinData.pin);
    const organizerAccess =
      initiatorRole === 'client' ? generateOrganizerAccessToken() : null;

    // Safe Lazy Deploy (`autoSubmit: false`): when either a provider OR a client originates an
    // agreement with an undeployed `C...` Smart Account, verify the deterministic sealed
    // `CreateContractV2` constructor (`0` txs / `0 XLM` spent at draft creation!) and encrypt it
    // at rest so it can be deployed JIT even if the user later continues from a second device.
    let pendingInitiatorDeployEncrypted: string | null = null;
    const initiatorSmartAccountAddress =
      initiatorRole === 'provider'
        ? resolvedProviderAddress
        : resolvedClientAddress;
    if (
      initiatorSmartAccountAddress &&
      isSmartAccountContractAddress(initiatorSmartAccountAddress) &&
      input.pendingDeployPayload
    ) {
      verifyPendingSmartAccountDeployPayload(
        input.pendingDeployPayload,
        initiatorSmartAccountAddress
      );
      pendingInitiatorDeployEncrypted = encryptPendingDeployAtRest(
        JSON.stringify(input.pendingDeployPayload)
      );
    }

    const created = await db.transaction(async (tx) => {
      const [agreement] = await tx
        .insert(agreements)
        .values({
          slug,
          engagementId,
          category: resolvedCategory,
          initiatorRole,
          title: input.title,
          eventName: input.eventName,
          eventDate: input.eventDate,
          eventLocation: input.eventLocation,
          serviceScope: input.serviceScope,
          clientLabel: input.clientLabel,
          providerLabel: input.providerLabel,
          clientAddress: resolvedClientAddress,
          providerAddress: resolvedProviderAddress,
          arbiterAddress: cleanArbiter,
          totalAmountUsdc: totalFormatted,
          platformFeeBps: configuredFee.bps,
          referenceClpRate: input.referenceClpRate ?? null,
          agreementCommitmentHash: agreementCommitment.commitment,
          agreementSalt: agreementCommitment.salt,
          checkinPinEncrypted: encryptedPin,
          checkinPinHash: pinData.pinHash,
          checkinPinSalt: pinData.salt,
          organizerTokenHash: organizerAccess?.tokenHash ?? null,
          pendingInitiatorDeployEncrypted,
          isDemo: false,
          isSandbox: Boolean(input.isSandbox),
          status: 'awaiting_acceptance',
          escrowIntegrationMode: this.escrowPort.isOfficialSdkConfigured()
            ? 'trustless-work-sdk-v2'
            : 'soroban-rpc-direct',
        })
        .returning();

      const insertedMilestones = await tx
        .insert(milestones)
        .values(
          normalizedMilestones.map((m) => ({
            agreementId: agreement.id,
            index: m.index,
            title: m.title,
            description: m.description,
            dueDate: m.dueDate,
            verificationType: m.verificationType,
            amountUsdc: m.amountFormatted,
            status: 'pending' as const,
          }))
        )
        .returning();

      return { agreement, milestones: insertedMilestones };
    });

    const view = await this.getAgreementPublicView(created.agreement.slug, {
      viewerAddress: actorAddress,
      organizerAccessToken: organizerAccess?.token ?? null,
    });
    return {
      ...view,
      organizerAccessToken: organizerAccess?.token ?? null,
    };
  }

  async listRecentAgreements(limit = 10) {
    let rows: AgreementRow[];
    if (isDatabaseConfigured()) {
      try {
        // SEC-01: Public directory lists ONLY curated read-only demo agreements;
        // private user agreements are reachable strictly via their 64-bit random shareable slug.
        rows = await db
          .select()
          .from(agreements)
          .where(eq(agreements.isDemo, true))
          .orderBy(desc(agreements.createdAt))
          .limit(limit);
        if (rows.length === 0) {
          rows = loadStaticShowcaseRows()
            .agreementRows.sort(
              (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
            )
            .slice(0, limit);
        }
      } catch {
        rows = loadStaticShowcaseRows()
          .agreementRows.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
          )
          .slice(0, limit);
      }
    } else {
      rows = loadStaticShowcaseRows()
        .agreementRows.sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        )
        .slice(0, limit);
    }

    return rows.map((row) => ({
      slug: row.slug,
      engagementId: row.engagementId,
      title: row.title,
      eventName: row.eventName,
      eventDate: row.eventDate,
      totalAmountUsdc: row.totalAmountUsdc,
      status: row.status,
      isDemo: row.isDemo,
      escrowContractId: row.escrowContractId,
      escrowIntegrationMode: row.escrowIntegrationMode,
      trustlessWorkViewerUrl: row.escrowContractId
        ? getTrustlessWorkViewerUrl(row.escrowContractId, 'testnet', 'v2')
        : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getAgreementPublicView(
    slug: string,
    viewerOrOptions?: string | null | AgreementViewAuthOptions
  ) {
    const authOpts: AgreementViewAuthOptions =
      typeof viewerOrOptions === 'string' || viewerOrOptions == null
        ? { viewerAddress: viewerOrOptions }
        : viewerOrOptions;
    let agreement: AgreementRow | undefined;
    let milestoneRows: MilestoneRow[] = [];
    let evidenceRows: EvidenceRecordRow[] = [];
    let txRows: EscrowTransactionRow[] = [];
    let extensionRows: MilestoneExtensionRequestRow[] = [];

    let loadedFromDb = false;
    if (isDatabaseConfigured()) {
      try {
        const [found] = await db
          .select()
          .from(agreements)
          .where(eq(agreements.slug, slug))
          .limit(1);
        if (found) {
          agreement = found;
          [milestoneRows, evidenceRows, txRows, extensionRows] =
            await Promise.all([
              db
                .select()
                .from(milestones)
                .where(eq(milestones.agreementId, agreement.id))
                .orderBy(asc(milestones.index)),
              db
                .select()
                .from(evidenceRecords)
                .where(eq(evidenceRecords.agreementId, agreement.id))
                .orderBy(asc(evidenceRecords.createdAt)),
              db
                .select()
                .from(escrowTransactions)
                .where(eq(escrowTransactions.agreementId, agreement.id))
                .orderBy(asc(escrowTransactions.createdAt)),
              db
                .select()
                .from(milestoneExtensionRequests)
                .where(eq(milestoneExtensionRequests.agreementId, agreement.id))
                .orderBy(desc(milestoneExtensionRequests.createdAt))
                .catch(() => [] as MilestoneExtensionRequestRow[]),
            ]);
          loadedFromDb = true;
        }
      } catch (err) {
        if (err instanceof DomainRuleError) {
          throw err;
        }
        loadedFromDb = false;
      }
    }

    if (!loadedFromDb) {
      const staticData = loadStaticShowcaseRows();
      agreement = staticData.agreementRows.find((a) => a.slug === slug);
      if (!agreement) {
        throw new DomainRuleError(
          'AGREEMENT_NOT_FOUND',
          'No se encontró el acuerdo solicitado.',
          404
        );
      }
      milestoneRows = staticData.milestoneRows
        .filter((m) => m.agreementId === agreement!.id)
        .sort((a, b) => a.index - b.index);
      evidenceRows = staticData.evidenceRows
        .filter((e) => e.agreementId === agreement!.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      txRows = staticData.txRows
        .filter((t) => t.agreementId === agreement!.id)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    }

    if (!agreement) {
      throw new DomainRuleError(
        'AGREEMENT_NOT_FOUND',
        'No se encontró el acuerdo solicitado.',
        404
      );
    }

    const guidance = computeAgreementGuidance(agreement, milestoneRows);
    const totalFeeBreakdown = calculateEscrowFeeBreakdown(
      agreement.totalAmountUsdc,
      agreement.platformFeeBps
    );
    const hasValidOrganizerToken = verifyOrganizerAccessToken(
      authOpts.organizerAccessToken,
      agreement.organizerTokenHash
    );
    const verifiedParticipantTokenActor = verifyParticipantViewToken(
      authOpts.participantViewToken,
      agreement.slug
    );
    const effectiveResolverForAuth =
      agreement.arbiterAddress || agreement.escrowResolverAddress || null;
    const isAgreementParticipantRole = (addr?: string | null): boolean =>
      Boolean(
        addr &&
          addr !== PENDING_CLIENT_PLACEHOLDER &&
          (addr === agreement!.clientAddress ||
            addr === agreement!.providerAddress ||
            (effectiveResolverForAuth && addr === effectiveResolverForAuth))
      );
    const isAuthenticatedParticipant =
      hasValidOrganizerToken ||
      (Boolean(authOpts.verifiedWalletProof) &&
        isAgreementParticipantRole(authOpts.viewerAddress)) ||
      isAgreementParticipantRole(verifiedParticipantTokenActor);

    const hasVerifiedWalletProof =
      (Boolean(authOpts.verifiedWalletProof) &&
        Boolean(authOpts.viewerAddress) &&
        authOpts.viewerAddress === agreement.clientAddress) ||
      (Boolean(verifiedParticipantTokenActor) &&
        verifiedParticipantTokenActor === agreement.clientAddress);

    const hasPendingCheckinMilestone = milestoneRows.some(
      (m) => m.verificationType === 'checkin_pin_qr' && m.status === 'pending'
    );

    const canRevealCheckinCredentials =
      !agreement.isDemo &&
      (hasValidOrganizerToken || hasVerifiedWalletProof) &&
      (agreement.status === 'funded_active' ||
        agreement.status === 'milestone_1_released') &&
      hasPendingCheckinMilestone;

    const plainCheckinPin = canRevealCheckinCredentials
      ? decryptCheckinPinAtRest(agreement.checkinPinEncrypted)
      : null;

    const organizerCheckinCredentials =
      canRevealCheckinCredentials && plainCheckinPin
        ? {
            pin: plainCheckinPin,
            qrToken: createCheckinQrToken(
              agreement.slug,
              plainCheckinPin,
              agreement.checkinPinSalt
            ),
          }
        : null;

    return {
      agreement: {
        id: agreement.id,
        slug: agreement.slug,
        engagementId: agreement.engagementId,
        category: agreement.category,
        initiatorRole: agreement.initiatorRole ?? 'client',
        title: agreement.title,
        eventName: agreement.eventName,
        eventDate: agreement.eventDate,
        eventLocation: agreement.eventLocation,
        serviceScope: agreement.serviceScope,
        clientLabel: agreement.clientLabel,
        providerLabel: agreement.providerLabel,
        clientAddress: agreement.clientAddress,
        providerAddress: agreement.providerAddress,
        arbiterAddress: agreement.arbiterAddress ?? null,
        escrowResolverAddress: agreement.escrowResolverAddress ?? null,
        totalAmountUsdc: agreement.totalAmountUsdc,
        platformFeeBps: agreement.platformFeeBps,
        referenceClpRate: agreement.referenceClpRate,
        agreementCommitmentHash: agreement.agreementCommitmentHash,
        status: agreement.status,
        isDemo: agreement.isDemo,
        isSandbox: Boolean(agreement.isSandbox),
        escrowContractId: agreement.escrowContractId,
        escrowIntegrationMode: agreement.escrowIntegrationMode,
        escrowProtocolFeeAddress: agreement.escrowProtocolFeeAddress,
        trustlessWorkViewerUrl: agreement.escrowContractId
          ? getTrustlessWorkViewerUrl(agreement.escrowContractId, 'testnet', 'v2')
          : null,
        contractExplorerUrl: agreement.escrowContractId
          ? `https://stellar.expert/explorer/testnet/contract/${agreement.escrowContractId}`
          : null,
        createdAt: agreement.createdAt.toISOString(),
        updatedAt: agreement.updatedAt.toISOString(),
      },
      feePolicy: {
        protocolFeePercentLabel: totalFeeBreakdown.protocolFeePercentLabel,
        protocolFeeBps: totalFeeBreakdown.protocolFeeBps,
        protocolFeeTotalUsdc: totalFeeBreakdown.protocolFeeUsdc,
        platformFeePercentLabel: totalFeeBreakdown.platformFeePercentLabel,
        platformFeeBps: totalFeeBreakdown.platformFeeBps,
        platformFeeTotalUsdc: totalFeeBreakdown.platformFeeUsdc,
        estimatedNetProviderTotalUsdc: totalFeeBreakdown.netReceiverUsdc,
        isTestReferenceValue: true,
      },
      milestones: milestoneRows.map((m) => {
        const mFee = calculateEscrowFeeBreakdown(
          m.amountUsdc,
          agreement.platformFeeBps
        );
        return {
          id: m.id,
          index: m.index,
          title: m.title,
          description: m.description,
          dueDate: m.dueDate ?? null,
          verificationType: m.verificationType,
          amountUsdc: m.amountUsdc,
          estimatedNetUsdc: mFee.netReceiverUsdc,
          protocolFeeUsdc: mFee.protocolFeeUsdc,
          platformFeeUsdc: mFee.platformFeeUsdc,
          status: m.status,
          evidenceCommitmentHash: m.evidenceCommitmentHash,
          approvedAt: m.approvedAt?.toISOString() ?? null,
          releasedAt: m.releasedAt?.toISOString() ?? null,
          releasedNetAmountUsdc: m.releasedNetAmountUsdc,
          disputeReason: m.disputeReason ?? null,
          disputedByAddress: m.disputedByAddress ?? null,
          disputedAt: m.disputedAt?.toISOString() ?? null,
          resolutionReasonOffChain: m.resolutionReasonOffChain ?? null,
          resolvedClientGrossUsdc: m.resolvedClientGrossUsdc ?? null,
          resolvedProviderGrossUsdc: m.resolvedProviderGrossUsdc ?? null,
          resolvedClientNetUsdc: m.resolvedClientNetUsdc ?? null,
          resolvedProviderNetUsdc: m.resolvedProviderNetUsdc ?? null,
        };
      }),
      evidences: evidenceRows.map((ev) => {
        const urlClass = classifyDeliverableUrl(ev.deliveryUrl, {
          slug: agreement!.slug,
          milestoneNumber: ev.milestoneIndex + 1,
          isGuidedDemoOrShowcase: Boolean(
            agreement!.isDemo || agreement!.isSandbox
          ),
        });
        const requiresParticipantPrivacyGate =
          !agreement!.isDemo &&
          !agreement!.isSandbox &&
          urlClass.kind === 'external_https';
        const canExposeDeliveryUrl =
          !requiresParticipantPrivacyGate || isAuthenticatedParticipant;

        return {
          id: ev.id,
          milestoneIndex: ev.milestoneIndex,
          submittedByAddress: ev.submittedByAddress,
          verificationMethod: ev.verificationMethod,
          summary: ev.summary,
          deliveryUrl: canExposeDeliveryUrl ? ev.deliveryUrl : null,
          deliveryUrlProtected:
            requiresParticipantPrivacyGate && !isAuthenticatedParticipant,
          deliverableCount: ev.deliverableCount,
          sha256Commitment: ev.sha256Commitment,
          integrityVerified: verifySaltedCommitment(
            ev.canonicalPayload,
            ev.salt,
            ev.sha256Commitment
          ),
          onChainTxHash: ev.onChainTxHash,
          createdAt: ev.createdAt.toISOString(),
        };
      }),
      transactions: txRows.map((tx) => {
        let parsedSummary: Record<string, unknown> = {};
        try {
          parsedSummary = JSON.parse(tx.receiptSummaryJson) as Record<
            string,
            unknown
          >;
        } catch {
          parsedSummary = {};
        }
        return {
          id: tx.id,
          contractId: tx.contractId,
          txHash: tx.txHash,
          ledger: tx.ledger,
          operationType: tx.operationType,
          milestoneIndex: tx.milestoneIndex,
          signerAddress: tx.signerAddress,
          amountUsdc: tx.amountUsdc,
          feeSponsored: tx.feeSponsored,
          feeChargedStroops:
            typeof parsedSummary.feeChargedStroops === 'string'
              ? parsedSummary.feeChargedStroops
              : null,
          maxFeeBidStroops:
            typeof parsedSummary.maxFeeBidStroops === 'string'
              ? parsedSummary.maxFeeBidStroops
              : null,
          providerUsed:
            typeof parsedSummary.providerUsed === 'string'
              ? parsedSummary.providerUsed
              : null,
          poolUsed:
            typeof parsedSummary.poolUsed === 'string'
              ? parsedSummary.poolUsed
              : null,
          network: tx.network,
          routeUsed:
            typeof parsedSummary.routeUsed === 'string'
              ? parsedSummary.routeUsed
              : agreement.escrowIntegrationMode,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${tx.txHash}`,
          contractExplorerUrl: `https://stellar.expert/explorer/testnet/contract/${tx.contractId}`,
          trustlessWorkViewerUrl: getTrustlessWorkViewerUrl(
            tx.contractId,
            'testnet',
            'v2'
          ),
          createdAt: tx.createdAt.toISOString(),
        };
      }),
      guidance,
      organizerCheckinCredentials,
      extensionRequests: extensionRows.map((ext) => ({
        id: ext.id,
        milestoneIndex: ext.milestoneIndex,
        requestedByAddress: ext.requestedByAddress,
        requestedByRole: ext.requestedByRole,
        previousDueDate: ext.previousDueDate,
        proposedDueDate: ext.proposedDueDate,
        reason: ext.reason,
        status: ext.status,
        respondedByAddress: ext.respondedByAddress,
        respondedAt: ext.respondedAt?.toISOString() ?? null,
        createdAt: ext.createdAt.toISOString(),
      })),
    };
  }

  buildOrganizerRevealChallenge(params: {
    slug: string;
    actorAddress: string;
  }): {
    challengeType: 'classic_sep10' | 'webauthn_p256';
    challengeXdr: string;
    challengeBase64Url?: string;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expiresInSeconds: number;
  } {
    if (!isValidStellarAddress(params.actorAddress)) {
      throw new DomainRuleError(
        'INVALID_ADDRESS',
        'Cuenta Stellar inválida (se espera G... o Smart Account C...).',
        400
      );
    }
    const issuedAt = Math.floor(Date.now() / 1000);
    const mac = createChallengeMac(
      params.slug,
      params.actorAddress,
      issuedAt,
      'organizer-reveal'
    );

    if (isSmartAccountContractAddress(params.actorAddress)) {
      const challengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
        domain: 'organizer-reveal',
        slug: params.slug,
        actorAddress: params.actorAddress,
        issuedAt,
        mac,
      });
      return {
        challengeType: 'webauthn_p256',
        challengeXdr: '',
        challengeBase64Url,
        challengeIssuedAt: issuedAt,
        challengeMac: mac,
        expiresInSeconds: 300,
      };
    }

    // Sequence "0" ensures this challenge XDR can NEVER be broadcast on-chain (SEP-10 pattern)
    const challengeAccount = new StellarSdk.Account(params.actorAddress, '0');
    const tx = new StellarSdk.TransactionBuilder(challengeAccount, {
      fee: '0',
      networkPassphrase: NETWORK_PASSPHRASE,
      timebounds: {
        minTime: issuedAt - 30,
        maxTime: issuedAt + 300,
      },
    })
      .addOperation(
        StellarSdk.Operation.manageData({
          name: 'trama_checkin_auth',
          value: `${issuedAt}:${mac}`,
        })
      )
      .build();

    return {
      challengeType: 'classic_sep10',
      challengeXdr: tx.toXDR(),
      expiresInSeconds: 300,
    };
  }

  async revealOrganizerCheckinCredentialsWithChallenge(params: {
    slug: string;
    actorAddress: string;
    signedChallengeXdr?: string;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);

    if (params.actorAddress !== agreement.clientAddress) {
      throw new DomainRuleError(
        'UNAUTHORIZED_ORGANIZER',
        'Solo la cuenta contratante del acuerdo puede revelar las credenciales de Check-in.',
        403
      );
    }

    if (
      agreement.status !== 'funded_active' &&
      agreement.status !== 'milestone_1_released' &&
      agreement.status !== 'disputed'
    ) {
      throw new DomainRuleError(
        'CHECKIN_ALREADY_COMPLETED_OR_CLOSED',
        'Las credenciales presenciales de Check-in solo están disponibles mientras el acuerdo se encuentra en ejecución activa.',
        409
      );
    }

    const milestoneRowsForCheckin = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const hasPendingCheckin = milestoneRowsForCheckin.some(
      (m) => m.verificationType === 'checkin_pin_qr' && m.status === 'pending'
    );
    if (!hasPendingCheckin) {
      throw new DomainRuleError(
        'CHECKIN_ALREADY_COMPLETED_OR_CLOSED',
        'El hito de Check-in presencial ya fue completado, por lo que el PIN/QR dejó de estar activo.',
        409
      );
    }

    if (isSmartAccountContractAddress(agreement.clientAddress)) {
      if (
        !params.webAuthnProof ||
        !Number.isInteger(params.challengeIssuedAt) ||
        !params.challengeMac
      ) {
        throw new DomainRuleError(
          'WEBAUTHN_PROOF_REQUIRED',
          'Confirma con tu Passkey para revelar el PIN y QR del evento.',
          401
        );
      }
      const issuedAt = Number(params.challengeIssuedAt);
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - issuedAt) > 330) {
        throw new DomainRuleError(
          'CHALLENGE_EXPIRED',
          'El desafío de verificación expiró. Intenta nuevamente.',
          403
        );
      }
      const expectedMac = createChallengeMac(
        agreement.slug,
        agreement.clientAddress,
        issuedAt,
        'organizer-reveal'
      );
      if (
        params.challengeMac.length !== expectedMac.length ||
        !crypto.timingSafeEqual(
          Buffer.from(params.challengeMac, 'utf8'),
          Buffer.from(expectedMac, 'utf8')
        )
      ) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_MAC',
          'El código de desafío no corresponde a este acuerdo.',
          403
        );
      }

      const expectedChallengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
        domain: 'organizer-reveal',
        slug: agreement.slug,
        actorAddress: agreement.clientAddress,
        issuedAt,
        mac: expectedMac,
      });

      await verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: agreement.clientAddress,
        expectedChallengeBase64Url,
        proof: params.webAuthnProof,
        expectedOrigin: params.expectedOrigin,
        expectedRpId: params.expectedRpId,
        pendingDeployPayload: params.pendingDeployPayload ?? null,
      });
    } else {
      const parsed = StellarSdk.TransactionBuilder.fromXDR(
        params.signedChallengeXdr || '',
        NETWORK_PASSPHRASE
      );
      if (
        parsed instanceof StellarSdk.FeeBumpTransaction ||
        parsed.sequence !== '1' ||
        parsed.source !== agreement.clientAddress ||
        parsed.operations.length !== 1 ||
        parsed.operations[0].type !== 'manageData'
      ) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_STRUCTURE',
          'El desafío de verificación firmado no es válido.',
          403
        );
      }

      const op = parsed.operations[0];
      if (op.name !== 'trama_checkin_auth' || !op.value) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_PAYLOAD',
          'Datos de verificación inválidos.',
          403
        );
      }

      const decodedVal = Buffer.from(op.value).toString('utf8');
      const [issuedStr, mac] = decodedVal.split(':');
      const issuedAt = Number(issuedStr);
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        !Number.isInteger(issuedAt) ||
        Math.abs(nowSec - issuedAt) > 330 ||
        !mac
      ) {
        throw new DomainRuleError(
          'CHALLENGE_EXPIRED',
          'El desafío de verificación expiró. Intenta nuevamente.',
          403
        );
      }

      const expectedMac = createChallengeMac(
        agreement.slug,
        agreement.clientAddress,
        issuedAt
      );
      if (
        mac.length !== expectedMac.length ||
        !crypto.timingSafeEqual(
          Buffer.from(mac, 'utf8'),
          Buffer.from(expectedMac, 'utf8')
        )
      ) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_MAC',
          'El código de desafío no corresponde a este acuerdo.',
          403
        );
      }

      const kp = StellarSdk.Keypair.fromPublicKey(agreement.clientAddress);
      const txHash = Buffer.from(parsed.hash());
      const validSig = parsed.signatures.some((sig) => {
        try {
          return kp.verify(txHash, Buffer.from(sig.signature.value));
        } catch {
          return false;
        }
      });
      if (!validSig) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_SIGNATURE',
          'La firma no corresponde a la billetera contratante del acuerdo.',
          403
        );
      }
    }

    // Rotate/issue fresh organizer token hash so subsequent loads on this device stay authenticated
    const freshAccess = generateOrganizerAccessToken();
    await db
      .update(agreements)
      .set({
        organizerTokenHash: freshAccess.tokenHash,
        updatedAt: new Date(),
      })
      .where(eq(agreements.id, agreement.id));

    const plainPin = decryptCheckinPinAtRest(agreement.checkinPinEncrypted);
    return {
      organizerAccessToken: freshAccess.token,
      organizerCheckinCredentials: {
        pin: plainPin,
        qrToken: createCheckinQrToken(
          agreement.slug,
          plainPin,
          agreement.checkinPinSalt
        ),
      },
    };
  }

  async buildAcceptanceChallenge(params: {
    slug: string;
    actorAddress: string;
  }): Promise<{
    challengeType: 'classic_sep10' | 'webauthn_p256';
    challengeXdr: string;
    challengeBase64Url?: string;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expiresInSeconds: number;
  }> {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);
    assertCanAcceptAgreement(agreement, params.actorAddress);

    if (
      agreement.arbiterAddress &&
      agreement.arbiterAddress === params.actorAddress
    ) {
      throw new DomainRuleError(
        'ARBITER_CONFLICT_OF_INTEREST',
        'La cuenta que acepta el acuerdo no puede ser la misma cuenta designada como árbitro.',
        400
      );
    }

    const issuedAt = Math.floor(Date.now() / 1000);
    const mac = createChallengeMac(
      params.slug,
      params.actorAddress,
      issuedAt,
      'accept-agreement'
    );

    if (isSmartAccountContractAddress(params.actorAddress)) {
      const challengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
        domain: 'accept-agreement',
        slug: params.slug,
        actorAddress: params.actorAddress,
        issuedAt,
        mac,
      });
      return {
        challengeType: 'webauthn_p256',
        challengeXdr: '',
        challengeBase64Url,
        challengeIssuedAt: issuedAt,
        challengeMac: mac,
        expiresInSeconds: 300,
      };
    }

    // Sequence "0" ensures this SEP-10 challenge XDR can NEVER be broadcast on-chain
    const challengeAccount = new StellarSdk.Account(params.actorAddress, '0');
    const tx = new StellarSdk.TransactionBuilder(challengeAccount, {
      fee: '0',
      networkPassphrase: NETWORK_PASSPHRASE,
      timebounds: {
        minTime: issuedAt - 30,
        maxTime: issuedAt + 300,
      },
    })
      .addOperation(
        StellarSdk.Operation.manageData({
          name: 'trama_accept_auth',
          value: `${issuedAt}:${mac}`,
        })
      )
      .build();

    return {
      challengeType: 'classic_sep10',
      challengeXdr: tx.toXDR(),
      expiresInSeconds: 300,
    };
  }

  private verifyClassicAcceptanceSignature(params: {
    slug: string;
    actorAddress: string;
    signedChallengeXdr: string;
  }): void {
    let parsed: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction;
    try {
      parsed = StellarSdk.TransactionBuilder.fromXDR(
        params.signedChallengeXdr,
        NETWORK_PASSPHRASE
      );
    } catch {
      throw new DomainRuleError(
        'INVALID_ACCEPTANCE_CHALLENGE_XDR',
        'No se pudo decodificar la firma criptográfica de aceptación.',
        403
      );
    }

    if (
      parsed instanceof StellarSdk.FeeBumpTransaction ||
      parsed.sequence !== '1' ||
      parsed.source !== params.actorAddress ||
      parsed.operations.length !== 1 ||
      parsed.operations[0].type !== 'manageData'
    ) {
      throw new DomainRuleError(
        'INVALID_ACCEPTANCE_CHALLENGE_STRUCTURE',
        'La estructura del desafío de aceptación firmado no es válida.',
        403
      );
    }

    const op = parsed.operations[0];
    if (op.name !== 'trama_accept_auth' || !op.value) {
      throw new DomainRuleError(
        'INVALID_ACCEPTANCE_CHALLENGE_PAYLOAD',
        'El desafío firmado no corresponde a una aceptación de acuerdo TRAMA.',
        403
      );
    }

    const decodedVal = Buffer.from(op.value).toString('utf8');
    const [issuedStr, mac] = decodedVal.split(':');
    const issuedAt = Number(issuedStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !Number.isInteger(issuedAt) ||
      Math.abs(nowSec - issuedAt) > 330 ||
      !mac
    ) {
      throw new DomainRuleError(
        'ACCEPTANCE_CHALLENGE_EXPIRED',
        'La firma de aceptación expiró. Intenta nuevamente.',
        403
      );
    }

    const expectedMac = createChallengeMac(
      params.slug,
      params.actorAddress,
      issuedAt,
      'accept-agreement'
    );
    if (
      mac.length !== expectedMac.length ||
      !crypto.timingSafeEqual(
        Buffer.from(mac, 'utf8'),
        Buffer.from(expectedMac, 'utf8')
      )
    ) {
      throw new DomainRuleError(
        'INVALID_ACCEPTANCE_CHALLENGE_MAC',
        'El código de desafío no corresponde a este acuerdo o cuenta.',
        403
      );
    }

    const kp = StellarSdk.Keypair.fromPublicKey(params.actorAddress);
    const txHash = Buffer.from(parsed.hash());
    const validSig = parsed.signatures.some((sig) => {
      try {
        return kp.verify(txHash, Buffer.from(sig.signature.value));
      } catch {
        return false;
      }
    });
    if (!validSig) {
      throw new DomainRuleError(
        'INVALID_ACCEPTANCE_SIGNATURE',
        'La firma criptográfica no corresponde a la cuenta que intenta aceptar el acuerdo.',
        403
      );
    }
  }

  async acceptAgreement(
    slug: string,
    counterpartyAddress: string,
    options?: {
      signedChallengeXdr?: string | null;
      webAuthnProof?: WebAuthnOffChainProof | null;
      pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
      challengeIssuedAt?: number;
      challengeMac?: string;
      expectedOrigin?: string | null;
      expectedRpId?: string | null;
      clientIp?: string | null;
      requireCryptographicProof?: boolean;
    }
  ) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);
    const cleanActor = counterpartyAddress.trim();
    assertCanAcceptAgreement(agreement, cleanActor);

    if (agreement.arbiterAddress && agreement.arbiterAddress === cleanActor) {
      throw new DomainRuleError(
        'ARBITER_CONFLICT_OF_INTEREST',
        'La cuenta que acepta el acuerdo no puede coincidir con la cuenta árbitro designada.',
        400
      );
    }

    // SEC-01: Enforce cryptographic ownership proof on all public HTTP acceptance requests
    // for BOTH classic G... accounts (SEP-10 signature) AND Smart Accounts C... (live on-chain or verified lazy constructor)
    if (
      options?.requireCryptographicProof ||
      options?.signedChallengeXdr ||
      options?.webAuthnProof
    ) {
      if (isSmartAccountContractAddress(cleanActor)) {
        if (
          !options?.webAuthnProof ||
          !Number.isInteger(options.challengeIssuedAt) ||
          !options.challengeMac
        ) {
          throw new DomainRuleError(
            'ACCEPTANCE_WEBAUTHN_SIGNATURE_REQUIRED',
            'Se requiere confirmar con tu Passkey para aceptar el acuerdo.',
            401
          );
        }
        const issuedAt = Number(options.challengeIssuedAt);
        const nowSec = Math.floor(Date.now() / 1000);
        if (Math.abs(nowSec - issuedAt) > 330) {
          throw new DomainRuleError(
            'ACCEPTANCE_CHALLENGE_EXPIRED',
            'La confirmación Passkey expiró. Intenta nuevamente.',
            403
          );
        }
        const expectedMac = createChallengeMac(
          slug,
          cleanActor,
          issuedAt,
          'accept-agreement'
        );
        if (
          options.challengeMac.length !== expectedMac.length ||
          !crypto.timingSafeEqual(
            Buffer.from(options.challengeMac, 'utf8'),
            Buffer.from(expectedMac, 'utf8')
          )
        ) {
          throw new DomainRuleError(
            'INVALID_ACCEPTANCE_CHALLENGE_MAC',
            'El desafío de aceptación no corresponde a este acuerdo o cuenta.',
            403
          );
        }
        const expectedChallengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
          domain: 'accept-agreement',
          slug,
          actorAddress: cleanActor,
          issuedAt,
          mac: expectedMac,
        });
        await verifySmartAccountWebAuthnOffChainProof({
          smartAccountId: cleanActor,
          expectedChallengeBase64Url,
          proof: options.webAuthnProof,
          pendingDeployPayload: options.pendingDeployPayload ?? null,
          expectedOrigin: options.expectedOrigin,
          expectedRpId: options.expectedRpId,
        });
      } else {
        if (!options?.signedChallengeXdr?.trim()) {
          throw new DomainRuleError(
            'ACCEPTANCE_SIGNATURE_REQUIRED',
            'Se requiere confirmar criptográficamente la titularidad de tu cuenta para aceptar el acuerdo.',
            401
          );
        }
        this.verifyClassicAcceptanceSignature({
          slug,
          actorAddress: cleanActor,
          signedChallengeXdr: options.signedChallengeXdr.trim(),
        });
      }
    }

    const isProviderInitiated = agreement.initiatorRole === 'provider';

    // Safe Lazy Deploy JIT at Acceptance:
    // - If client initiated and `C_provider` accepts: deploy `C_provider` JIT now so `service_provider`
    //   is anchored on-chain before funding (prevents front-running and ensures valid receiver).
    // - If provider initiated (`C_provider` created draft at 0 XLM) and client accepts: deploy
    //   `C_provider` JIT from its encrypted sealed constructor now, while keeping `C_client` lazy
    //   until `prepareFundingTransaction` (after confirming USDC balance!).
    if (!isProviderInitiated && isSmartAccountContractAddress(cleanActor)) {
      await ensureSmartAccountDeployedOnChain({
        contractId: cleanActor,
        pendingDeployPayload: options?.pendingDeployPayload ?? null,
        clientIp: options?.clientIp,
        hasVerifiedAgreementContext: true,
      });
    } else if (
      isProviderInitiated &&
      agreement.providerAddress &&
      isSmartAccountContractAddress(agreement.providerAddress)
    ) {
      let initiatorDeployPayload: PendingSmartAccountDeployPayload | null = null;
      if (agreement.pendingInitiatorDeployEncrypted) {
        const decrypted = decryptPendingDeployAtRest(
          agreement.pendingInitiatorDeployEncrypted
        );
        if (decrypted) {
          initiatorDeployPayload = JSON.parse(
            decrypted
          ) as PendingSmartAccountDeployPayload;
        }
      }
      await ensureSmartAccountDeployedOnChain({
        contractId: agreement.providerAddress,
        pendingDeployPayload: initiatorDeployPayload,
        clientIp: options?.clientIp,
        hasVerifiedAgreementContext: true,
      });
    }

    const freshOrganizerToken = isProviderInitiated
      ? generateOrganizerAccessToken()
      : null;

    const updatedRows = await db
      .update(agreements)
      .set(
        isProviderInitiated
          ? {
              clientAddress: cleanActor,
              organizerTokenHash: freshOrganizerToken!.tokenHash,
              pendingInitiatorDeployEncrypted: null,
              status: 'accepted_awaiting_funding',
              updatedAt: new Date(),
            }
          : {
              providerAddress: cleanActor,
              status: 'accepted_awaiting_funding',
              updatedAt: new Date(),
            }
      )
      .where(
        and(
          eq(agreements.id, agreement.id),
          eq(agreements.status, 'awaiting_acceptance')
        )
      )
      .returning();

    if (updatedRows.length === 0) {
      throw new DomainRuleError(
        'AGREEMENT_ALREADY_ACCEPTED',
        'Este acuerdo ya fue aceptado previamente.',
        409
      );
    }

    const participantViewToken = createParticipantViewToken({
      slug,
      actorAddress: cleanActor,
    });
    const view = await this.getAgreementPublicView(slug, {
      viewerAddress: cleanActor,
      organizerAccessToken: freshOrganizerToken?.token ?? null,
      participantViewToken,
      verifiedWalletProof: true,
    });
    return freshOrganizerToken
      ? {
          ...view,
          organizerAccessToken: freshOrganizerToken.token,
          participantViewToken,
        }
      : { ...view, participantViewToken };
  }

  async prepareDeployEscrowTransaction(slug: string, actorAddress: string) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);
    assertCanDeployAgreementEscrow(agreement, actorAddress);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    if (
      milestoneRows.length < 2 ||
      milestoneRows.length > 5 ||
      !agreement.providerAddress
    ) {
      throw new DomainRuleError(
        'INVALID_MILESTONE_SETUP',
        'El acuerdo requiere entre 2 y 5 hitos y prestador confirmado.',
        422
      );
    }

    if (!this.escrowPort.prepareDeployEscrow) {
      throw new DomainRuleError(
        'CLIENT_DEPLOY_NOT_SUPPORTED',
        'El adaptador activo no expone despliegue firmado por cliente.',
        422
      );
    }

    const providerReceiver = agreement.providerAddress;
    const prepared = await this.escrowPort.prepareDeployEscrow({
      engagementId: agreement.engagementId,
      slug: agreement.slug,
      title: agreement.title,
      agreementCommitmentHash: agreement.agreementCommitmentHash,
      clientAddress: agreement.clientAddress,
      providerAddress: providerReceiver,
      arbiterAddress: agreement.arbiterAddress,
      platformFeeBps: agreement.platformFeeBps,
      milestones: milestoneRows.map((m) => ({
        index: m.index,
        description: m.title,
        amountUsdc: m.amountUsdc,
        receiverAddress: providerReceiver,
      })),
    });
    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: null,
        evidenceCommitment: null,
      }),
    };
  }

  async prepareFundingTransaction(
    slug: string,
    actorAddress: string,
    options?: {
      pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
      clientIp?: string | null;
    }
  ) {
    return withSerializedFundingPreparation(slug, async () =>
      this.prepareFundingTransactionLocked(slug, actorAddress, options)
    );
  }

  private async prepareFundingTransactionLocked(
    slug: string,
    actorAddress: string,
    options?: {
      pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
      clientIp?: string | null;
    }
  ) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);
    assertCanFundAgreement(agreement, actorAddress);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    if (
      milestoneRows.length < 2 ||
      milestoneRows.length > 5 ||
      !agreement.providerAddress
    ) {
      throw new DomainRuleError(
        'INVALID_MILESTONE_SETUP',
        'El acuerdo requiere entre 2 y 5 hitos y prestador confirmado.',
        422
      );
    }

    const requiredFundingStroops = parseUsdcToStroops(agreement.totalAmountUsdc);

    // Prevent double-funding & self-heal DB state if a previous fund_escrow already landed on-chain before a client/RPC timeout
    if (this.enforceLiveNetworkPrechecks && agreement.escrowContractId) {
      try {
        const liveState = await this.escrowPort.getOnChainEscrowState(
          agreement.escrowContractId
        );
        const liveNum = Number(liveState.balanceUsdc || '0');
        const liveStroops =
          liveNum > 0 ? parseUsdcToStroops(liveState.balanceUsdc) : 0n;
        if (liveStroops >= requiredFundingStroops) {
          if (agreement.status === 'accepted_awaiting_funding') {
            await db
              .update(agreements)
              .set({ status: 'funded_active', updatedAt: new Date() })
              .where(
                and(
                  eq(agreements.id, agreement.id),
                  eq(agreements.status, 'accepted_awaiting_funding')
                )
              );
          }
          throw new DomainRuleError(
            'ESCROW_ALREADY_FUNDED_ONCHAIN',
            'Este contrato de custodia ya registra los fondos completos en Stellar Testnet. Actualiza la vista del acuerdo para continuar sin duplicar el depósito.',
            409,
            {
              retryable: false,
              fundsSafeVerified: true,
            }
          );
        }
      } catch (err) {
        if (err instanceof DomainRuleError && err.code === 'ESCROW_ALREADY_FUNDED_ONCHAIN') {
          throw err;
        }
      }
    }

    let reservedPoolCThisCall = false;
    let contractId = agreement.escrowContractId;
    let activeIntegrationMode = agreement.escrowIntegrationMode;

    try {
      if (this.enforceLiveNetworkPrechecks) {
        // 1. Zero Circular Dependency + V3 Anti-Griefing Check:
        // Verify `USDC` balance BEFORE deploying `C_client`, reserving `Pool C`, or deploying the escrow!
        const clientReadiness = await inspectTestnetAccount(actorAddress);
        const availableClientUsdcNum = Number(clientReadiness.usdcBalance);
        const availableClientUsdcStroops =
          availableClientUsdcNum > 0 ? parseUsdcToStroops(availableClientUsdcNum) : 0n;
        if (
          !clientReadiness.hasUsdcTrustline ||
          availableClientUsdcStroops < requiredFundingStroops
        ) {
          throw new DomainRuleError(
            'INSUFFICIENT_USDC_BALANCE',
            `Saldo USDC insuficiente en la cuenta contratante (${clientReadiness.usdcBalance} USDC disponibles; se requieren ${agreement.totalAmountUsdc} USDC) antes de activar la custodia.`,
            422
          );
        }

        // 2. Pool C Protection (*Never-Strand-Funded-Escrow*):
        // Reserve conservative exit/dispute/release gas capacity in Pool C BEFORE funding!
        const availablePoolCStroops = await getAvailablePoolCSponsorBalanceStroops();
        await reservePoolCForAgreement({
          agreementId: agreement.id,
          slug: agreement.slug,
          pendingMilestonesCount: milestoneRows.length,
          availablePoolCSponsorBalanceStroops: availablePoolCStroops,
        });
        reservedPoolCThisCall = true;

        // 3. Safe Lazy Deploy JIT (`Pool A`):
        // Deploy `C_client` (and ensure `C_provider` is deployed) only now that real USDC backing & Pool C reserve are confirmed!
        if (isSmartAccountContractAddress(actorAddress)) {
          let clientDeployPayload: PendingSmartAccountDeployPayload | null =
            options?.pendingDeployPayload ?? null;
          if (
            !clientDeployPayload &&
            agreement.initiatorRole === 'client' &&
            agreement.pendingInitiatorDeployEncrypted
          ) {
            const decrypted = decryptPendingDeployAtRest(
              agreement.pendingInitiatorDeployEncrypted
            );
            if (decrypted) {
              clientDeployPayload = JSON.parse(
                decrypted
              ) as PendingSmartAccountDeployPayload;
            }
          }
          await ensureSmartAccountDeployedOnChain({
            contractId: actorAddress,
            pendingDeployPayload: clientDeployPayload,
            clientIp: options?.clientIp,
            hasVerifiedAgreementContext: true,
          });
        }
        if (isSmartAccountContractAddress(agreement.providerAddress)) {
          let providerDeployPayload: PendingSmartAccountDeployPayload | null = null;
          if (
            agreement.initiatorRole === 'provider' &&
            agreement.pendingInitiatorDeployEncrypted
          ) {
            const decrypted = decryptPendingDeployAtRest(
              agreement.pendingInitiatorDeployEncrypted
            );
            if (decrypted) {
              providerDeployPayload = JSON.parse(
                decrypted
              ) as PendingSmartAccountDeployPayload;
            }
          }
          await ensureSmartAccountDeployedOnChain({
            contractId: agreement.providerAddress,
            pendingDeployPayload: providerDeployPayload,
            clientIp: options?.clientIp,
            hasVerifiedAgreementContext: true,
          });
        }
      }

      if (!contractId) {
        // Re-read DB row under serialized lock to guarantee zero duplicate Factory deployment across concurrent retries
        const [freshAg] = await db
          .select({
            escrowContractId: agreements.escrowContractId,
            escrowIntegrationMode: agreements.escrowIntegrationMode,
          })
          .from(agreements)
          .where(eq(agreements.id, agreement.id))
          .limit(1);

        if (freshAg?.escrowContractId) {
          contractId = freshAg.escrowContractId;
          activeIntegrationMode =
            freshAg.escrowIntegrationMode || activeIntegrationMode;
        }
      }

      if (!contractId) {
        const providerReceiver = agreement.providerAddress;
        if (
          this.escrowPort.isOfficialSdkConfigured() &&
          this.escrowPort.prepareDeployEscrow &&
          !agreement.arbiterAddress &&
          isValidClassicStellarAddress(agreement.clientAddress) &&
          isValidClassicStellarAddress(providerReceiver)
        ) {
          const preparedDeploy = await this.escrowPort.prepareDeployEscrow({
            engagementId: agreement.engagementId,
            slug: agreement.slug,
            title: agreement.title,
            agreementCommitmentHash: agreement.agreementCommitmentHash,
            clientAddress: agreement.clientAddress,
            providerAddress: providerReceiver,
            arbiterAddress: agreement.arbiterAddress,
            platformFeeBps: agreement.platformFeeBps,
            milestones: milestoneRows.map((m) => ({
              index: m.index,
              description: m.title,
              amountUsdc: m.amountUsdc,
              receiverAddress: providerReceiver,
            })),
          });
          return {
            ...preparedDeploy,
            prepareToken: createPrepareOperationToken({
              slug: agreement.slug,
              actorAddress,
              operationType: preparedDeploy.operationType,
              contractId: preparedDeploy.contractId,
              invocationTargetContractId:
                preparedDeploy.invocationTargetContractId ||
                preparedDeploy.contractId,
              milestoneIndex: null,
              evidenceCommitment: null,
            }),
          };
        }

        // Secondary path: 1-tx Official Trustless Work V2 Factory (`tw_new_multi_release_escrow`)
        // via Soroban RPC direct (supports Smart Accounts C..., mixed G+C, and custom arbiterAddress!)
        const provisioned = await this.escrowPort.ensureEscrowDeployed({
          engagementId: agreement.engagementId,
          slug: agreement.slug,
          title: agreement.title,
          agreementCommitmentHash: agreement.agreementCommitmentHash,
          clientAddress: agreement.clientAddress,
          providerAddress: providerReceiver,
          arbiterAddress: agreement.arbiterAddress,
          platformFeeBps: agreement.platformFeeBps,
          milestones: milestoneRows.map((m) => ({
            index: m.index,
            description: m.title,
            amountUsdc: m.amountUsdc,
            receiverAddress: providerReceiver,
          })),
        });

        contractId = provisioned.contractId;
        activeIntegrationMode = provisioned.routeUsed;

        if (provisioned.deployFeeChargedStroops) {
          await recordSponsoredOperationMetric({
            txHash: provisioned.deployTxHash,
            operationKind: 'deploy_escrow_factory',
            agreementId: agreement.id,
            actorAddress: provisioned.adminAddress,
            clientIp: options?.clientIp,
            providerUsed: 'trama-admin-tw-v2-factory',
            declaredMaxFeeStroops:
              provisioned.deployMaxFeeStroops || provisioned.deployFeeChargedStroops,
            inFlightRequiredStroops:
              provisioned.deployMaxFeeStroops || provisioned.deployFeeChargedStroops,
            actualNetFeeStroops: provisioned.deployFeeChargedStroops,
          }).catch(() => {});
        }

        await db.transaction(async (tx) => {
          await tx
            .update(agreements)
            .set({
              escrowContractId: provisioned.contractId,
              escrowIntegrationMode: provisioned.routeUsed,
              escrowAdminAddress: provisioned.adminAddress,
              escrowResolverAddress: provisioned.resolverAddress,
              escrowProtocolFeeAddress: provisioned.protocolFeeAddress,
              pendingInitiatorDeployEncrypted: null,
              sponsoredOpsCount: sql`${agreements.sponsoredOpsCount} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(agreements.id, agreement.id));

          await tx
            .insert(escrowTransactions)
            .values({
              agreementId: agreement.id,
              contractId: provisioned.contractId,
              txHash: provisioned.deployTxHash,
              ledger: provisioned.deployLedger,
              operationType: 'deploy_escrow',
              signerAddress: provisioned.adminAddress,
              amountUsdc: null,
              feeSponsored: true,
              receiptSummaryJson: JSON.stringify({
                step: 'deploy_escrow_factory_v2',
                routeUsed: provisioned.routeUsed,
                wasm: 'Trustless Work Multi-Release V2 (Official Factory 1-tx)',
                feeChargedStroops: provisioned.deployFeeChargedStroops ?? null,
                maxFeeBidStroops: provisioned.deployMaxFeeStroops ?? null,
                poolUsed: 'B',
                providerUsed: 'trama-admin-tw-v2-factory',
              }),
            })
            .onConflictDoNothing();

          if (provisioned.initTxHash && provisioned.initLedger) {
            await tx
              .insert(escrowTransactions)
              .values({
                agreementId: agreement.id,
                contractId: provisioned.contractId,
                txHash: provisioned.initTxHash,
                ledger: provisioned.initLedger,
                operationType: 'initialize_escrow',
                signerAddress: provisioned.adminAddress,
                amountUsdc: agreement.totalAmountUsdc,
                feeSponsored: true,
                receiptSummaryJson: JSON.stringify({
                  step: 'initialize_escrow',
                  routeUsed: provisioned.routeUsed,
                  engagementId: agreement.engagementId,
                }),
              })
              .onConflictDoNothing();
          }
        });
      }

      const preparedFund = await this.escrowPort.prepareFundEscrow({
        contractId,
        signerAddress: actorAddress,
        amountUsdc: agreement.totalAmountUsdc,
        forceDirectSoroban: requiresDirectSorobanRoute({
          ...agreement,
          escrowIntegrationMode: activeIntegrationMode,
        }),
      });
      return {
        ...preparedFund,
        prepareToken: createPrepareOperationToken({
          slug: agreement.slug,
          actorAddress,
          operationType: preparedFund.operationType,
          contractId: preparedFund.contractId,
          invocationTargetContractId:
            preparedFund.invocationTargetContractId || preparedFund.contractId,
          milestoneIndex: null,
          evidenceCommitment: null,
        }),
      };
    } catch (err) {
      // If pre-funding failed BEFORE any escrow contract was deployed, release the uncommitted Pool C reservation
      // so failed unfunded attempts never starve Pool C capacity (re-activated atomically on next retry).
      if (reservedPoolCThisCall && !contractId) {
        await releaseUnfundedPoolCReservation(agreement.id).catch(() => {});
      }
      throw err;
    }
  }

  async prepareCheckinTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex?: number;
    mode: 'pin' | 'qr';
    codeValue: string;
    checkinNote?: string;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError(
        'ESCROW_NOT_READY',
        'El acuerdo aún no tiene custodia desplegada.',
        409
      );
    }

    assertNotReadOnlyDemo(agreement);

    // SEC-04: Persistent PostgreSQL brute-force lockout on 6-digit PIN / QR check-in (survives serverless cold starts & IP rotation)
    const now = new Date();
    if (agreement.checkinLockedUntil && agreement.checkinLockedUntil > now) {
      throw new DomainRuleError(
        'CHECKIN_LOCKED_OUT',
        'Demasiados intentos fallidos de código PIN o QR en este acuerdo. Espera 10 minutos antes de reintentar.',
        429
      );
    }

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const targetIndex = params.milestoneIndex ?? 0;
    const targetMilestone = milestoneRows.find((m) => m.index === targetIndex);
    if (!targetMilestone || targetMilestone.verificationType !== 'checkin_pin_qr') {
      throw new DomainRuleError(
        'INVALID_MILESTONE_VERIFICATION_TYPE',
        'Este hito no utiliza verificación presencial mediante código PIN o QR.',
        400
      );
    }

    assertCanSubmitMilestoneEvidence(
      agreement,
      milestoneRows,
      targetIndex,
      params.actorAddress
    );

    const plainCheckinPin = decryptCheckinPinAtRest(
      agreement.checkinPinEncrypted
    );

    const isValidCode =
      params.mode === 'qr'
        ? verifyCheckinQrToken(
            params.codeValue,
            agreement.slug,
            plainCheckinPin,
            agreement.checkinPinSalt
          )
        : verifyCheckinPin(
            params.codeValue,
            agreement.checkinPinSalt,
            agreement.checkinPinHash
          );

    if (!isValidCode) {
      const resetExpiredWindow = Boolean(
        agreement.checkinLockedUntil && agreement.checkinLockedUntil <= now
      );
      const [updatedAttempts] = await db
        .update(agreements)
        .set({
          failedCheckinAttempts: resetExpiredWindow
            ? 1
            : sql`COALESCE(${agreements.failedCheckinAttempts}, 0) + 1`,
          updatedAt: now,
        })
        .where(eq(agreements.id, agreement.id))
        .returning({ failedCheckinAttempts: agreements.failedCheckinAttempts });

      const nextFailures = updatedAttempts?.failedCheckinAttempts ?? 1;
      const lockedUntil =
        nextFailures >= 5 ? new Date(now.getTime() + 10 * 60_000) : null;

      if (lockedUntil) {
        await db
          .update(agreements)
          .set({
            checkinLockedUntil: lockedUntil,
            updatedAt: now,
          })
          .where(eq(agreements.id, agreement.id));

        throw new DomainRuleError(
          'CHECKIN_LOCKED_OUT',
          'Se alcanzó el máximo de 5 intentos fallidos de PIN/QR en este acuerdo. Bloqueado temporalmente por 10 minutos.',
          429
        );
      }

      throw new DomainRuleError(
        'INVALID_CHECKIN_CODE',
        'El código PIN o QR de presencia no coincide con el evento activo.',
        403
      );
    }

    if ((agreement.failedCheckinAttempts ?? 0) > 0 || agreement.checkinLockedUntil) {
      await db
        .update(agreements)
        .set({
          failedCheckinAttempts: 0,
          checkinLockedUntil: null,
          updatedAt: now,
        })
        .where(eq(agreements.id, agreement.id));
    }

    const commitment = createSaltedCommitment({
      agreementSlug: agreement.slug,
      engagementId: agreement.engagementId,
      milestoneIndex: targetIndex,
      verificationMethod: params.mode === 'qr' ? 'checkin_qr' : 'checkin_pin',
      providerAddress: params.actorAddress,
      verifiedAtIso: new Date().toISOString(),
    });

    const prepared = await this.escrowPort.prepareUpdateMilestoneStatus({
      contractId: agreement.escrowContractId,
      serviceProviderAddress: params.actorAddress,
      milestoneIndex: targetIndex,
      newStatus: 'checked_in',
      evidenceCommitmentHash: commitment.commitment,
      forceDirectSoroban: requiresDirectSorobanRoute(agreement),
    });

    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: targetIndex,
        evidenceCommitment: commitment.commitment,
      }),
      pendingEvidence: {
        milestoneIndex: targetIndex,
        verificationMethod: params.mode === 'qr' ? 'checkin_qr' : 'checkin_pin',
        summary:
          params.checkinNote?.trim() ||
          `Check-in presencial validado mediante ${params.mode.toUpperCase()} en recinto.`,
        deliveryUrl: null,
        deliverableCount: null,
        canonicalPayload: commitment.canonicalPayload,
        salt: commitment.salt,
        sha256Commitment: commitment.commitment,
      },
    };
  }

  async prepareDeliverableEvidenceTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex?: number;
    summary: string;
    deliveryUrl: string;
    deliverableCount: number;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }

    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const targetIndex = params.milestoneIndex ?? 1;
    const targetMilestone = milestoneRows.find((m) => m.index === targetIndex);
    if (
      !targetMilestone ||
      targetMilestone.verificationType !== 'deliverable_evidence'
    ) {
      throw new DomainRuleError(
        'INVALID_MILESTONE_VERIFICATION_TYPE',
        'Este hito requiere validación presencial PIN/QR en lugar de evidencia digital.',
        400
      );
    }

    assertCanSubmitMilestoneEvidence(
      agreement,
      milestoneRows,
      targetIndex,
      params.actorAddress
    );

    if (!params.summary.trim() || params.summary.trim().length < 8) {
      throw new DomainRuleError(
        'INVALID_EVIDENCE_SUMMARY',
        'Describe el entregable registrado (mínimo 8 caracteres).',
        400
      );
    }

    const validatedDeliveryUrl = validateSubmittedDeliverableUrl(
      params.deliveryUrl,
      {
        isGuidedDemo: Boolean(agreement.isSandbox),
        allowLocalhostHttp:
          process.env.NODE_ENV !== 'production' ||
          (process.env.NEXT_PUBLIC_APP_URL || '').includes('localhost'),
      }
    );

    const commitment = createSaltedCommitment({
      agreementSlug: agreement.slug,
      engagementId: agreement.engagementId,
      milestoneIndex: targetIndex,
      verificationMethod: 'deliverable_sha256',
      providerAddress: params.actorAddress,
      deliverableCount: params.deliverableCount,
      deliveryUrlDigest: crypto
        .createHash('sha256')
        .update(validatedDeliveryUrl, 'utf8')
        .digest('hex'),
      summaryDigest: crypto
        .createHash('sha256')
        .update(params.summary.trim(), 'utf8')
        .digest('hex'),
    });

    const prepared = await this.escrowPort.prepareUpdateMilestoneStatus({
      contractId: agreement.escrowContractId,
      serviceProviderAddress: params.actorAddress,
      milestoneIndex: targetIndex,
      newStatus: 'delivered',
      evidenceCommitmentHash: commitment.commitment,
      forceDirectSoroban: requiresDirectSorobanRoute(agreement),
    });

    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: targetIndex,
        evidenceCommitment: commitment.commitment,
      }),
      pendingEvidence: {
        milestoneIndex: targetIndex,
        verificationMethod: 'deliverable_sha256',
        summary: params.summary.trim(),
        deliveryUrl: validatedDeliveryUrl,
        deliverableCount: params.deliverableCount,
        canonicalPayload: commitment.canonicalPayload,
        salt: commitment.salt,
        sha256Commitment: commitment.commitment,
      },
    };
  }

  async prepareApproveTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }

    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    assertCanApproveMilestone(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      params.actorAddress
    );

    const prepared = await this.escrowPort.prepareApproveMilestone({
      contractId: agreement.escrowContractId,
      approverAddress: params.actorAddress,
      milestoneIndex: params.milestoneIndex,
      forceDirectSoroban: requiresDirectSorobanRoute(agreement),
    });
    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: params.milestoneIndex,
        evidenceCommitment: null,
      }),
    };
  }

  async prepareApproveAndReleaseTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }

    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    assertCanApproveAndReleaseMilestone(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      params.actorAddress
    );

    const prepared = await this.escrowPort.prepareApproveAndReleaseMilestone({
      contractId: agreement.escrowContractId,
      signerAddress: params.actorAddress,
      protocolFeeAddress: agreement.escrowProtocolFeeAddress,
      milestoneIndex: params.milestoneIndex,
      forceDirectSoroban: requiresDirectSorobanRoute(agreement),
    });

    if (
      prepared.extractedProtocolFeeAddress &&
      prepared.extractedProtocolFeeAddress !== agreement.escrowProtocolFeeAddress
    ) {
      await db
        .update(agreements)
        .set({
          escrowProtocolFeeAddress: prepared.extractedProtocolFeeAddress,
          updatedAt: new Date(),
        })
        .where(eq(agreements.id, agreement.id));
    }

    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: params.milestoneIndex,
        evidenceCommitment: null,
      }),
    };
  }

  async prepareReleaseTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }

    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    assertCanReleaseMilestone(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      params.actorAddress
    );

    const prepared = await this.escrowPort.prepareReleaseMilestone({
      contractId: agreement.escrowContractId,
      releaseSignerAddress: params.actorAddress,
      protocolFeeAddress: agreement.escrowProtocolFeeAddress,
      milestoneIndex: params.milestoneIndex,
      forceDirectSoroban: requiresDirectSorobanRoute(agreement),
    });

    if (
      prepared.extractedProtocolFeeAddress &&
      prepared.extractedProtocolFeeAddress !== agreement.escrowProtocolFeeAddress
    ) {
      await db
        .update(agreements)
        .set({
          escrowProtocolFeeAddress: prepared.extractedProtocolFeeAddress,
          updatedAt: new Date(),
        })
        .where(eq(agreements.id, agreement.id));
    }

    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: params.milestoneIndex,
        evidenceCommitment: null,
      }),
    };
  }

  async prepareDisputeTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
    reason: string;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }
    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    assertCanDisputeMilestone(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      params.actorAddress
    );

    if (!this.escrowPort.prepareDisputeMilestone) {
      throw new DomainRuleError(
        'DISPUTE_NOT_SUPPORTED',
        'El adaptador activo no expone apertura de disputas.',
        422
      );
    }

    const cleanDisputeReason = (
      params.reason || 'Disputa formal en acuerdo TRAMA'
    )
      .trim()
      .slice(0, 140);

    const prepared = await this.escrowPort.prepareDisputeMilestone({
      contractId: agreement.escrowContractId,
      signerAddress: params.actorAddress,
      milestoneIndex: params.milestoneIndex,
      reason: cleanDisputeReason,
      forceDirectSoroban: true,
    });

    return {
      ...prepared,
      pendingDisputeReason: cleanDisputeReason,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: params.milestoneIndex,
        evidenceCommitment: null,
      }),
    };
  }

  async prepareResolveDisputeTransaction(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
    distributions: EscrowDistributionShare[];
    resolutionReasonOffChain?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }
    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const effectiveResolver =
      agreement.arbiterAddress || agreement.escrowResolverAddress;
    const targetM = assertCanResolveDispute(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      params.actorAddress,
      effectiveResolver
    );

    const breakdown = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: targetM.amountUsdc,
      clientAddress: agreement.clientAddress,
      providerAddress: agreement.providerAddress,
      distributions: params.distributions,
      platformFeeBps: agreement.platformFeeBps,
    });

    if (!this.escrowPort.prepareResolveDispute) {
      throw new DomainRuleError(
        'DISPUTE_RESOLVE_NOT_SUPPORTED',
        'El adaptador activo no expone resolución de disputas.',
        422
      );
    }

    const prepared = await this.escrowPort.prepareResolveDispute({
      contractId: agreement.escrowContractId,
      disputeResolverAddress: params.actorAddress,
      protocolFeeAddress: agreement.escrowProtocolFeeAddress,
      milestoneIndices: [params.milestoneIndex],
      distributions: breakdown.canonicalDistributions,
      forceDirectSoroban: true,
    });

    const cleanResolutionNote = params.resolutionReasonOffChain?.trim()
      ? params.resolutionReasonOffChain.trim().slice(0, 600)
      : null;

    const pendingResolution = {
      milestoneIndex: params.milestoneIndex,
      clientGrossUsdc: breakdown.clientGrossUsdc,
      providerGrossUsdc: breakdown.providerGrossUsdc,
      clientNetUsdc: breakdown.clientNetUsdc,
      providerNetUsdc: breakdown.providerNetUsdc,
      totalProtocolFeeUsdc: breakdown.totalProtocolFeeUsdc,
      totalPlatformFeeUsdc: breakdown.totalPlatformFeeUsdc,
      totalCombinedFeeUsdc: breakdown.totalCombinedFeeUsdc,
      resolutionReasonOffChain: cleanResolutionNote,
    };
    const resolutionBindingHash = `res:${crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          m: params.milestoneIndex,
          cg: breakdown.clientGrossUsdc,
          pg: breakdown.providerGrossUsdc,
          note: cleanResolutionNote,
        }),
        'utf8'
      )
      .digest('base64url')}`;

    return {
      ...prepared,
      pendingResolution,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: params.milestoneIndex,
        evidenceCommitment: resolutionBindingHash,
      }),
    };
  }

  async prepareWithdrawRemainingFundsTransaction(params: {
    slug: string;
    actorAddress: string;
    distributions: EscrowDistributionShare[];
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement || !agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }
    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const effectiveResolver =
      agreement.arbiterAddress || agreement.escrowResolverAddress;
    assertCanWithdrawRemainingFunds(
      agreement,
      milestoneRows,
      params.actorAddress,
      effectiveResolver
    );

    if (!this.escrowPort.prepareWithdrawRemainingFunds) {
      throw new DomainRuleError(
        'WITHDRAW_REMAINING_NOT_SUPPORTED',
        'El adaptador activo no expone retiro de fondos restantes.',
        422
      );
    }

    const prepared = await this.escrowPort.prepareWithdrawRemainingFunds({
      contractId: agreement.escrowContractId,
      disputeResolverAddress: params.actorAddress,
      protocolFeeAddress: agreement.escrowProtocolFeeAddress,
      distributions: params.distributions,
      forceDirectSoroban: true,
    });

    return {
      ...prepared,
      prepareToken: createPrepareOperationToken({
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: prepared.operationType,
        contractId: prepared.contractId,
        invocationTargetContractId:
          prepared.invocationTargetContractId || prepared.contractId,
        milestoneIndex: null,
        evidenceCommitment: null,
      }),
    };
  }

  async confirmAndPersistSignedOperation(params: {
    slug: string;
    actorAddress: string;
    signedXdr?: string;
    funcXdr?: string;
    signedAuthEntriesXdr?: string[];
    operationType: EscrowOperationType;
    prepareToken?: string | null;
    requirePrepareToken?: boolean;
    predictedContractId?: string;
    invocationTargetContractId?: string;
    adminAddress?: string;
    resolverAddress?: string;
    milestoneIndex?: number;
    pendingDisputeReason?: string | null;
    pendingResolution?: {
      milestoneIndex: number;
      clientGrossUsdc: string;
      providerGrossUsdc: string;
      clientNetUsdc: string;
      providerNetUsdc: string;
      totalProtocolFeeUsdc?: string;
      totalPlatformFeeUsdc?: string;
      resolutionReasonOffChain?: string | null;
    };
    pendingEvidence?: {
      milestoneIndex: number;
      verificationMethod: string;
      summary: string;
      deliveryUrl: string | null;
      deliverableCount: number | null;
      canonicalPayload: string;
      salt: string;
      sha256Commitment: string;
    };
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);

    // SEC-05 + Ola 2.5 Never-Strand-Funded-Escrow Pool B vs Pool C Protection:
    // - Ordinary pre-settlement operations (`Pool B`: deploy, fund, check-in, evidence, separate approve)
    //   are capped at 14 confirmed sponsored ops per agreement.
    // - Settlement & exit operations (`Pool C`: approve+release, release, dispute, resolve, withdraw)
    //   on a funded escrow are NEVER starved by ordinary Pool B usage (hard safety ceiling 80).
    const isPoolCExitOperation =
      params.operationType === 'milestone_approve_and_release' ||
      params.operationType === 'milestone_release' ||
      params.operationType === 'milestone_dispute' ||
      params.operationType === 'dispute_resolve' ||
      params.operationType === 'withdraw_remaining_funds';

    const MAX_POOL_B_ORDINARY_OPS_PER_AGREEMENT = 14;
    const MAX_POOL_C_SAFETY_CEILING = 80;
    const activeOpCap = isPoolCExitOperation
      ? MAX_POOL_C_SAFETY_CEILING
      : MAX_POOL_B_ORDINARY_OPS_PER_AGREEMENT;

    if ((agreement.sponsoredOpsCount ?? 0) >= activeOpCap) {
      throw new DomainRuleError(
        'AGREEMENT_SPONSORSHIP_LIMIT_REACHED',
        isPoolCExitOperation
          ? 'Se alcanzó el límite máximo de operaciones patrocinadas de seguridad en este acuerdo.'
          : 'Este acuerdo alcanzó el límite máximo de operaciones patrocinadas ordinarias (Pool B). Las operaciones de liberación, disputa o retiro de fondos (Pool C) continúan habilitadas.',
        429
      );
    }

    const expectedContractForToken =
      params.operationType === 'deploy_escrow'
        ? params.predictedContractId?.trim() || ''
        : agreement.escrowContractId || '';

    const expectedInvocationTargetForToken =
      params.operationType === 'deploy_escrow'
        ? params.invocationTargetContractId?.trim() || expectedContractForToken
        : expectedContractForToken;

    // SEC-02: Bind `/tx/submit` strictly to the server-prepared operation parameters & SHA-256 evidence / resolution commitment
    if (params.requirePrepareToken || params.prepareToken) {
      const expectedResolutionCommitment =
        params.operationType === 'dispute_resolve' && params.pendingResolution
          ? `res:${crypto
              .createHash('sha256')
              .update(
                JSON.stringify({
                  m: params.pendingResolution.milestoneIndex,
                  cg: params.pendingResolution.clientGrossUsdc,
                  pg: params.pendingResolution.providerGrossUsdc,
                  note:
                    params.pendingResolution.resolutionReasonOffChain ?? null,
                }),
                'utf8'
              )
              .digest('base64url')}`
          : null;
      verifyPrepareOperationToken(params.prepareToken, {
        slug: agreement.slug,
        actorAddress: params.actorAddress,
        operationType: params.operationType,
        contractId: expectedContractForToken,
        invocationTargetContractId: expectedInvocationTargetForToken,
        milestoneIndex:
          params.milestoneIndex ?? params.pendingEvidence?.milestoneIndex ?? null,
        evidenceCommitment:
          params.pendingEvidence?.sha256Commitment ??
          expectedResolutionCommitment,
      });
    }

    // Database-level idempotency check by deterministic transaction hash
    const candidateHash = params.signedXdr
      ? tryComputeSignedTxHash(params.signedXdr)
      : null;
    if (candidateHash) {
      const [alreadyRecorded] = await db
        .select()
        .from(escrowTransactions)
        .where(eq(escrowTransactions.txHash, candidateHash))
        .limit(1);
      if (alreadyRecorded) {
        const dupViewToken = createParticipantViewToken({
          slug: params.slug,
          actorAddress: params.actorAddress,
        });
        const dupView = await this.getAgreementPublicView(params.slug, {
          viewerAddress: params.actorAddress,
          participantViewToken: dupViewToken,
          verifiedWalletProof: true,
        });
        return {
          ...dupView,
          participantViewToken: dupViewToken,
        };
      }
    }

    if (params.operationType === 'deploy_escrow') {
      assertCanDeployAgreementEscrow(agreement, params.actorAddress);
      const predictedId = params.predictedContractId?.trim();
      if (!predictedId) {
        throw new DomainRuleError(
          'MISSING_PREDICTED_CONTRACT_ID',
          'Falta el identificador de contrato predicho por Trustless Work deploy.',
          400
        );
      }

      const deployReceipt = await this.escrowPort.submitSignedTransaction({
        signedXdr: params.signedXdr,
        funcXdr: params.funcXdr,
        signedAuthEntriesXdr: params.signedAuthEntriesXdr,
        contractId: predictedId,
        invocationTargetContractId:
          params.invocationTargetContractId || predictedId,
        operationType: 'deploy_escrow',
        expectedSigner: params.actorAddress,
        forceDirectSoroban: requiresDirectSorobanRoute(agreement),
      });

      const finalContractId = deployReceipt.contractId || predictedId;

      await db.transaction(async (tx) => {
        await tx
          .update(agreements)
          .set({
            escrowContractId: finalContractId,
            escrowIntegrationMode: deployReceipt.routeUsed,
            escrowAdminAddress: params.adminAddress ?? agreement.escrowAdminAddress,
            escrowResolverAddress:
              params.resolverAddress ?? agreement.escrowResolverAddress,
            sponsoredOpsCount: deployReceipt.feeSponsored
              ? sql`${agreements.sponsoredOpsCount} + 1`
              : agreement.sponsoredOpsCount,
            updatedAt: new Date(),
          })
          .where(eq(agreements.id, agreement.id));

        await tx
          .insert(escrowTransactions)
          .values({
            agreementId: agreement.id,
            contractId: finalContractId,
            txHash: deployReceipt.txHash,
            ledger: deployReceipt.ledger,
            operationType: 'deploy_escrow',
            signerAddress: params.actorAddress,
            amountUsdc: null,
            feeSponsored: deployReceipt.feeSponsored,
            receiptSummaryJson: JSON.stringify({
              operationType: 'deploy_escrow',
              routeUsed: deployReceipt.routeUsed,
              indexerLagging: Boolean(deployReceipt.indexerLagging),
              engagementId: agreement.engagementId,
            }),
          })
          .onConflictDoNothing();
      });

      const deployViewToken = createParticipantViewToken({
        slug: params.slug,
        actorAddress: params.actorAddress,
      });
      const deployView = await this.getAgreementPublicView(params.slug, {
        viewerAddress: params.actorAddress,
        participantViewToken: deployViewToken,
        verifiedWalletProof: true,
      });
      return {
        ...deployView,
        participantViewToken: deployViewToken,
      };
    }

    if (!agreement.escrowContractId) {
      throw new DomainRuleError('ESCROW_NOT_READY', 'Custodia no activa.', 409);
    }

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    if (params.operationType === 'fund_escrow') {
      assertCanFundAgreement(agreement, params.actorAddress);
    } else if (
      params.operationType === 'milestone_checkin' ||
      params.operationType === 'milestone_evidence'
    ) {
      const idx =
        params.milestoneIndex ??
        params.pendingEvidence?.milestoneIndex ??
        (params.operationType === 'milestone_checkin' ? 0 : 1);
      assertCanSubmitMilestoneEvidence(
        agreement,
        milestoneRows,
        idx,
        params.actorAddress
      );
    } else if (params.operationType === 'milestone_approve') {
      if (params.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      assertCanApproveMilestone(
        agreement,
        milestoneRows,
        params.milestoneIndex,
        params.actorAddress
      );
    } else if (params.operationType === 'milestone_approve_and_release') {
      if (params.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      assertCanApproveAndReleaseMilestone(
        agreement,
        milestoneRows,
        params.milestoneIndex,
        params.actorAddress
      );
    } else if (params.operationType === 'milestone_release') {
      if (params.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      assertCanReleaseMilestone(
        agreement,
        milestoneRows,
        params.milestoneIndex,
        params.actorAddress
      );
    } else if (params.operationType === 'milestone_dispute') {
      if (params.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      assertCanDisputeMilestone(
        agreement,
        milestoneRows,
        params.milestoneIndex,
        params.actorAddress
      );
    } else if (params.operationType === 'dispute_resolve') {
      if (params.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      assertCanResolveDispute(
        agreement,
        milestoneRows,
        params.milestoneIndex,
        params.actorAddress,
        agreement.arbiterAddress || agreement.escrowResolverAddress
      );
    } else if (params.operationType === 'withdraw_remaining_funds') {
      assertCanWithdrawRemainingFunds(
        agreement,
        milestoneRows,
        params.actorAddress,
        agreement.arbiterAddress || agreement.escrowResolverAddress
      );
    }

    // Security rule: NEVER trust client-supplied invocationTargetContractId on post-deploy ops.
    const receipt = await this.escrowPort.submitSignedTransaction({
      signedXdr: params.signedXdr,
      funcXdr: params.funcXdr,
      signedAuthEntriesXdr: params.signedAuthEntriesXdr,
      contractId: agreement.escrowContractId,
      invocationTargetContractId: agreement.escrowContractId,
      operationType: params.operationType,
      expectedSigner: params.actorAddress,
      forceDirectSoroban:
        requiresDirectSorobanRoute(agreement) ||
        params.operationType === 'milestone_dispute' ||
        params.operationType === 'dispute_resolve' ||
        params.operationType === 'withdraw_remaining_funds',
    });

    if (params.operationType === 'fund_escrow') {
      const requiredStroops = parseUsdcToStroops(agreement.totalAmountUsdc);
      let observedNum = Number(receipt.onChainBalanceUsdc || '0');
      let observedStroops =
        observedNum > 0 ? parseUsdcToStroops(receipt.onChainBalanceUsdc) : 0n;

      // Extra replica-lag reconciliation if submit adapter returned 0.00 right at ledger boundary
      if (observedStroops < requiredStroops && this.enforceLiveNetworkPrechecks) {
        for (let retry = 0; retry < 3 && observedStroops < requiredStroops; retry++) {
          await new Promise((r) => setTimeout(r, 900 * (retry + 1)));
          try {
            const liveState = await this.escrowPort.getOnChainEscrowState(
              agreement.escrowContractId
            );
            observedNum = Number(liveState.balanceUsdc || '0');
            observedStroops =
              observedNum > 0
                ? parseUsdcToStroops(liveState.balanceUsdc)
                : 0n;
          } catch {
            // Keep last observedStroops
          }
        }
      }

      if (observedStroops <= 0n) {
        throw new DomainRuleError(
          'ONCHAIN_FUNDING_BALANCE_ZERO',
          'Consistencia bloqueada: el contrato de custodia en Stellar Testnet no refleja saldo USDC tras la operación.',
          422
        );
      }
      // SEC-02: Prevent partial/underfunded `fund_escrow` attacks (e.g. funding 0.01 USDC on a 100.00 USDC agreement)
      if (observedStroops < requiredStroops) {
        throw new DomainRuleError(
          'ONCHAIN_FUNDING_AMOUNT_INSUFFICIENT',
          `Consistencia bloqueada: el saldo depositado on-chain (${formatStroopsToUsdc(observedStroops)} USDC) es menor al monto total comprometido del acuerdo (${agreement.totalAmountUsdc} USDC).`,
          422
        );
      }
    }

    let shouldMarkReservationSettled = false;
    let wasNewlyPersistedReceipt = false;
    const smartAccountsToGrantVouchers = new Set<string>();

    await db.transaction(async (tx) => {
      // Idempotency check scoped to `(agreementId, operationType, txHash)` so identical operation replays
      // never double-grant vouchers while allowing distinct operations in mock unit tests.
      const [alreadyPersistedSameOpTx] = await tx
        .select({ id: escrowTransactions.id })
        .from(escrowTransactions)
        .where(
          and(
            eq(escrowTransactions.agreementId, agreement.id),
            eq(escrowTransactions.operationType, params.operationType),
            eq(escrowTransactions.txHash, receipt.txHash)
          )
        )
        .limit(1);
      if (alreadyPersistedSameOpTx) {
        wasNewlyPersistedReceipt = false;
        return;
      }

      let txAmountUsdc: string | null = null;

      if (
        receipt.extractedProtocolFeeAddress &&
        receipt.extractedProtocolFeeAddress !== agreement.escrowProtocolFeeAddress
      ) {
        await tx
          .update(agreements)
          .set({
            escrowProtocolFeeAddress: receipt.extractedProtocolFeeAddress,
            updatedAt: new Date(),
          })
          .where(eq(agreements.id, agreement.id));
      }

      if (params.operationType === 'fund_escrow') {
        txAmountUsdc = agreement.totalAmountUsdc;
        const updatedFundRows = await tx
          .update(agreements)
          .set({ status: 'funded_active', updatedAt: new Date() })
          .where(
            and(
              eq(agreements.id, agreement.id),
              eq(agreements.status, 'accepted_awaiting_funding')
            )
          )
          .returning({ id: agreements.id });

        // P0.3: Grant bounded egress vouchers (2, capped at 6) strictly once on the atomic
        // `accepted_awaiting_funding -> funded_active` transition after SEC-02 on-chain funding check.
        if (
          updatedFundRows.length > 0 &&
          !agreement.isSandbox &&
          isSmartAccountContractAddress(agreement.clientAddress)
        ) {
          smartAccountsToGrantVouchers.add(agreement.clientAddress);
        }
      } else if (
        (params.operationType === 'milestone_checkin' ||
          params.operationType === 'milestone_evidence') &&
        params.pendingEvidence
      ) {
        const idx = params.pendingEvidence.milestoneIndex;
        const targetM = milestoneRows.find((m) => m.index === idx);
        if (targetM) {
          await tx
            .update(milestones)
            .set({
              status: 'evidence_submitted',
              evidenceCommitmentHash: params.pendingEvidence.sha256Commitment,
            })
            .where(eq(milestones.id, targetM.id));
        }

        // BUG-FO-006: Once evidence is delivered, automatically close any unanswered pending deadline extension on this milestone
        await tx
          .update(milestoneExtensionRequests)
          .set({
            status: 'rejected',
            respondedAt: new Date(),
          })
          .where(
            and(
              eq(milestoneExtensionRequests.agreementId, agreement.id),
              eq(milestoneExtensionRequests.milestoneIndex, idx),
              eq(milestoneExtensionRequests.status, 'pending')
            )
          );

        await tx.insert(evidenceRecords).values({
          agreementId: agreement.id,
          milestoneIndex: idx,
          submittedByAddress: params.actorAddress,
          verificationMethod: params.pendingEvidence.verificationMethod,
          summary: params.pendingEvidence.summary,
          deliveryUrl: params.pendingEvidence.deliveryUrl,
          deliverableCount: params.pendingEvidence.deliverableCount,
          canonicalPayload: params.pendingEvidence.canonicalPayload,
          salt: params.pendingEvidence.salt,
          sha256Commitment: params.pendingEvidence.sha256Commitment,
          onChainTxHash: receipt.txHash,
        });
      } else if (
        params.operationType === 'milestone_approve' &&
        params.milestoneIndex !== undefined
      ) {
        const targetM = milestoneRows.find(
          (m) => m.index === params.milestoneIndex
        );
        if (targetM) {
          await tx
            .update(milestones)
            .set({
              status: 'approved',
              approvedAt: new Date(),
            })
            .where(eq(milestones.id, targetM.id));
        }
      } else if (
        (params.operationType === 'milestone_release' ||
          params.operationType === 'milestone_approve_and_release') &&
        params.milestoneIndex !== undefined
      ) {
        const targetM = milestoneRows.find(
          (m) => m.index === params.milestoneIndex
        );
        const now = new Date();
        let newlyReleasedMilestone = false;
        if (targetM) {
          txAmountUsdc = targetM.amountUsdc;
          const feeBreakdown = calculateEscrowFeeBreakdown(
            targetM.amountUsdc,
            agreement.platformFeeBps
          );
          const updatedMilestoneRows = await tx
            .update(milestones)
            .set({
              status: 'released',
              approvedAt: targetM.approvedAt ?? now,
              releasedAt: now,
              releasedNetAmountUsdc: feeBreakdown.netReceiverUsdc,
            })
            .where(
              and(
                eq(milestones.id, targetM.id),
                ne(milestones.status, 'released')
              )
            )
            .returning({ id: milestones.id });
          newlyReleasedMilestone = updatedMilestoneRows.length > 0;
        }

        if (
          newlyReleasedMilestone &&
          agreement.providerAddress &&
          isSmartAccountContractAddress(agreement.providerAddress)
        ) {
          smartAccountsToGrantVouchers.add(agreement.providerAddress);
        }

        const otherReleased = milestoneRows
          .filter((m) => m.index !== params.milestoneIndex)
          .every((m) => m.status === 'released' || m.status === 'resolved');

        if (otherReleased) {
          shouldMarkReservationSettled = true;
        }

        await tx
          .update(agreements)
          .set({
            status: otherReleased ? 'completed' : 'milestone_1_released',
            updatedAt: now,
          })
          .where(eq(agreements.id, agreement.id));
      } else if (
        params.operationType === 'milestone_dispute' &&
        params.milestoneIndex !== undefined
      ) {
        const targetM = milestoneRows.find(
          (m) => m.index === params.milestoneIndex
        );
        const now = new Date();
        if (targetM) {
          await tx
            .update(milestones)
            .set({
              status: 'disputed',
              disputeReason: params.pendingDisputeReason?.trim()
                ? params.pendingDisputeReason.trim().slice(0, 140)
                : targetM.disputeReason ?? 'Disputa formal en acuerdo TRAMA',
              disputedByAddress: params.actorAddress,
              disputedAt: now,
            })
            .where(eq(milestones.id, targetM.id));
        }
        await tx
          .update(milestoneExtensionRequests)
          .set({
            status: 'rejected',
            respondedAt: now,
          })
          .where(
            and(
              eq(milestoneExtensionRequests.agreementId, agreement.id),
              eq(
                milestoneExtensionRequests.milestoneIndex,
                params.milestoneIndex
              ),
              eq(milestoneExtensionRequests.status, 'pending')
            )
          );
        await tx
          .update(agreements)
          .set({ status: 'disputed', updatedAt: now })
          .where(eq(agreements.id, agreement.id));
      } else if (
        params.operationType === 'dispute_resolve' &&
        params.milestoneIndex !== undefined
      ) {
        const targetM = milestoneRows.find(
          (m) => m.index === params.milestoneIndex
        );
        const now = new Date();
        if (targetM) {
          txAmountUsdc = targetM.amountUsdc;
          const pr = params.pendingResolution;
          await tx
            .update(milestones)
            .set({
              status: 'resolved',
              releasedAt: now,
              releasedNetAmountUsdc:
                pr && Number(pr.providerNetUsdc) > 0
                  ? pr.providerNetUsdc
                  : targetM.releasedNetAmountUsdc,
              resolutionReasonOffChain: pr?.resolutionReasonOffChain
                ? pr.resolutionReasonOffChain.trim().slice(0, 600)
                : targetM.resolutionReasonOffChain ?? null,
              resolvedClientGrossUsdc: pr?.clientGrossUsdc ?? null,
              resolvedProviderGrossUsdc: pr?.providerGrossUsdc ?? null,
              resolvedClientNetUsdc: pr?.clientNetUsdc ?? null,
              resolvedProviderNetUsdc: pr?.providerNetUsdc ?? null,
            })
            .where(eq(milestones.id, targetM.id));
        }
        if (isSmartAccountContractAddress(agreement.clientAddress)) {
          smartAccountsToGrantVouchers.add(agreement.clientAddress);
        }
        if (
          agreement.providerAddress &&
          isSmartAccountContractAddress(agreement.providerAddress)
        ) {
          smartAccountsToGrantVouchers.add(agreement.providerAddress);
        }
        const otherRemainingUnsettled = milestoneRows.some(
          (m) =>
            m.index !== params.milestoneIndex &&
            m.status !== 'released' &&
            m.status !== 'resolved'
        );
        if (!otherRemainingUnsettled) {
          shouldMarkReservationSettled = true;
        }
        const otherRemainingDisputed = milestoneRows.some(
          (m) => m.index !== params.milestoneIndex && m.status === 'disputed'
        );
        // Section 7 (BUG-FO-001): In 3+ milestone agreements, resolving an intermediate
        // dispute MUST return the agreement to active execution (`milestone_1_released`)
        // while keeping Pool C reserved so subsequent milestones continue without blocking!
        await tx
          .update(agreements)
          .set({
            status: otherRemainingDisputed
              ? 'disputed'
              : otherRemainingUnsettled
                ? 'milestone_1_released'
                : 'dispute_resolved',
            updatedAt: now,
          })
          .where(eq(agreements.id, agreement.id));
      } else if (params.operationType === 'withdraw_remaining_funds') {
        const now = new Date();
        for (const m of milestoneRows) {
          if (m.status !== 'released' && m.status !== 'resolved') {
            await tx
              .update(milestones)
              .set({ status: 'resolved', releasedAt: now })
              .where(eq(milestones.id, m.id));
          }
        }
        if (isSmartAccountContractAddress(agreement.clientAddress)) {
          smartAccountsToGrantVouchers.add(agreement.clientAddress);
        }
        if (
          agreement.providerAddress &&
          isSmartAccountContractAddress(agreement.providerAddress)
        ) {
          smartAccountsToGrantVouchers.add(agreement.providerAddress);
        }
        shouldMarkReservationSettled = true;
        await tx
          .update(agreements)
          .set({ status: 'cancelled', updatedAt: now })
          .where(eq(agreements.id, agreement.id));
      }

      if (receipt.feeSponsored) {
        await tx
          .update(agreements)
          .set({
            sponsoredOpsCount: sql`${agreements.sponsoredOpsCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(agreements.id, agreement.id));
      }

      if (shouldMarkReservationSettled) {
        await tx
          .update(sponsorshipReservations)
          .set({ status: 'settled', updatedAt: new Date() })
          .where(eq(sponsorshipReservations.agreementId, agreement.id));
      }

      const insertedReceipts = await tx
        .insert(escrowTransactions)
        .values({
          agreementId: agreement.id,
          contractId: receipt.contractId,
          txHash: receipt.txHash,
          ledger: receipt.ledger,
          operationType: params.operationType,
          milestoneIndex:
            params.milestoneIndex ??
            params.pendingEvidence?.milestoneIndex ??
            null,
          signerAddress: params.actorAddress,
          amountUsdc: txAmountUsdc,
          feeSponsored: receipt.feeSponsored,
          receiptSummaryJson: JSON.stringify({
            operationType: params.operationType,
            routeUsed: receipt.routeUsed,
            indexerLagging: Boolean(receipt.indexerLagging),
            onChainBalanceAfterUsdc: receipt.onChainBalanceUsdc,
            feeSponsored: receipt.feeSponsored,
            feeChargedStroops: receipt.feeChargedStroops ?? null,
            maxFeeBidStroops: receipt.maxFeeBidStroops ?? null,
            inFlightRequiredStroops: receipt.inFlightRequiredStroops ?? null,
            providerUsed: receipt.providerUsed ?? null,
            poolUsed: receipt.poolUsed ?? (isPoolCExitOperation ? 'C' : 'B'),
            protocolFeeRecipient:
              receipt.extractedProtocolFeeAddress ??
              agreement.escrowProtocolFeeAddress ??
              null,
          }),
        })
        .onConflictDoNothing()
        .returning({ id: escrowTransactions.id });

      wasNewlyPersistedReceipt = insertedReceipts.length > 0;
    });

    // Record FeeBump classic G... sponsorship in economic ledger (`{func, auth}` txs are already recorded inside ozRelayerService)
    if (
      wasNewlyPersistedReceipt &&
      receipt.feeSponsored &&
      !params.funcXdr &&
      receipt.feeChargedStroops
    ) {
      await recordSponsoredOperationMetric({
        txHash: receipt.txHash,
        operationKind: params.operationType,
        agreementId: agreement.id,
        actorAddress: params.actorAddress,
        isDispute:
          params.operationType === 'milestone_dispute' ||
          params.operationType === 'dispute_resolve',
        providerUsed: receipt.providerUsed || 'trama-optimal-feebump',
        declaredMaxFeeStroops:
          receipt.maxFeeBidStroops || receipt.feeChargedStroops,
        inFlightRequiredStroops:
          receipt.inFlightRequiredStroops ||
          receipt.maxFeeBidStroops ||
          receipt.feeChargedStroops,
        actualNetFeeStroops: receipt.feeChargedStroops,
        markAgreementReservationSettled: shouldMarkReservationSettled,
      }).catch(() => {});
    }

    if (wasNewlyPersistedReceipt) {
      for (const cAddr of smartAccountsToGrantVouchers) {
        await grantEgressVouchersOnSettlement(cAddr, 2).catch(() => {});
      }
    }

    const participantViewToken = createParticipantViewToken({
      slug: params.slug,
      actorAddress: params.actorAddress,
    });
    const view = await this.getAgreementPublicView(params.slug, {
      viewerAddress: params.actorAddress,
      participantViewToken,
      verifiedWalletProof: true,
    });
    return {
      ...view,
      participantViewToken,
    };
  }

  buildDeliverableAccessChallenge(params: {
    slug: string;
    actorAddress: string;
  }) {
    return this.buildOffChainMutationChallenge({
      ...params,
      domain: 'deliverable-reveal',
    });
  }

  async revealPrivateDeliverableWithChallenge(params: {
    slug: string;
    actorAddress: string;
    signedChallengeXdr?: string | null;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    const cleanActor = params.actorAddress.trim();
    const effectiveResolver =
      agreement.arbiterAddress || agreement.escrowResolverAddress || null;
    const isParticipant =
      cleanActor !== PENDING_CLIENT_PLACEHOLDER &&
      (cleanActor === agreement.clientAddress ||
        cleanActor === agreement.providerAddress ||
        (Boolean(effectiveResolver) && cleanActor === effectiveResolver));

    if (!isParticipant) {
      throw new DomainRuleError(
        'UNAUTHORIZED_DELIVERABLE_VIEWER',
        'Solo las partes autorizadas del acuerdo (contratante, prestador o árbitro designado) pueden acceder a enlaces privados de entrega.',
        403
      );
    }

    await this.verifyOffChainMutationProof({
      slug: agreement.slug,
      actorAddress: cleanActor,
      domain: 'deliverable-reveal',
      signedChallengeXdr: params.signedChallengeXdr,
      webAuthnProof: params.webAuthnProof,
      pendingDeployPayload: params.pendingDeployPayload ?? null,
      challengeIssuedAt: params.challengeIssuedAt,
      challengeMac: params.challengeMac,
      expectedOrigin: params.expectedOrigin,
      expectedRpId: params.expectedRpId,
    });

    const participantViewToken = createParticipantViewToken({
      slug: agreement.slug,
      actorAddress: cleanActor,
    });
    const view = await this.getAgreementPublicView(agreement.slug, {
      viewerAddress: cleanActor,
      participantViewToken,
      verifiedWalletProof: true,
    });

    return {
      ...view,
      participantViewToken,
    };
  }

  buildOffChainMutationChallenge(params: {
    slug: string;
    actorAddress: string;
    domain?: 'extension-mutation' | 'deliverable-reveal' | 'cancel-unfunded';
  }): {
    challengeType: 'classic_sep10' | 'webauthn_p256';
    challengeXdr: string;
    challengeBase64Url?: string;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expiresInSeconds: number;
  } {
    const cleanActor = params.actorAddress.trim();
    if (!isValidStellarAddress(cleanActor)) {
      throw new DomainRuleError(
        'INVALID_ADDRESS',
        'Cuenta Stellar inválida (se espera G... o Smart Account C...).',
        400
      );
    }

    const activeDomain = params.domain ?? 'extension-mutation';
    const manageDataName =
      activeDomain === 'deliverable-reveal'
        ? 'trama_deliv_auth'
        : activeDomain === 'cancel-unfunded'
          ? 'trama_cancel_auth'
          : 'trama_ext_auth';

    const issuedAt = Math.floor(Date.now() / 1000);
    const mac = createChallengeMac(
      params.slug,
      cleanActor,
      issuedAt,
      activeDomain
    );

    if (isSmartAccountContractAddress(cleanActor)) {
      const challengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
        domain: activeDomain,
        slug: params.slug,
        actorAddress: cleanActor,
        issuedAt,
        mac,
      });
      return {
        challengeType: 'webauthn_p256',
        challengeXdr: '',
        challengeBase64Url,
        challengeIssuedAt: issuedAt,
        challengeMac: mac,
        expiresInSeconds: 300,
      };
    }

    const challengeAccount = new StellarSdk.Account(cleanActor, '0');
    const tx = new StellarSdk.TransactionBuilder(challengeAccount, {
      fee: '0',
      networkPassphrase: NETWORK_PASSPHRASE,
      timebounds: {
        minTime: issuedAt - 30,
        maxTime: issuedAt + 300,
      },
    })
      .addOperation(
        StellarSdk.Operation.manageData({
          name: manageDataName,
          value: `${issuedAt}:${mac}`,
        })
      )
      .build();

    return {
      challengeType: 'classic_sep10',
      challengeXdr: tx.toXDR(),
      expiresInSeconds: 300,
    };
  }

  private async verifyOffChainMutationProof(params: {
    slug: string;
    actorAddress: string;
    domain?: 'extension-mutation' | 'deliverable-reveal' | 'cancel-unfunded';
    signedChallengeXdr?: string | null;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }): Promise<void> {
    const activeDomain = params.domain ?? 'extension-mutation';
    const expectedManageDataName =
      activeDomain === 'deliverable-reveal'
        ? 'trama_deliv_auth'
        : activeDomain === 'cancel-unfunded'
          ? 'trama_cancel_auth'
          : 'trama_ext_auth';

    if (isSmartAccountContractAddress(params.actorAddress)) {
      if (
        !params.webAuthnProof ||
        !Number.isInteger(params.challengeIssuedAt) ||
        !params.challengeMac
      ) {
        throw new DomainRuleError(
          'WEBAUTHN_PROOF_REQUIRED',
          'Confirma con tu Passkey para autorizar esta gestión del acuerdo.',
          401
        );
      }
      const issuedAt = Number(params.challengeIssuedAt);
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - issuedAt) > 330) {
        throw new DomainRuleError(
          'CHALLENGE_EXPIRED',
          'La confirmación Passkey expiró. Intenta nuevamente.',
          403
        );
      }
      const expectedMac = createChallengeMac(
        params.slug,
        params.actorAddress,
        issuedAt,
        activeDomain
      );
      if (
        params.challengeMac.length !== expectedMac.length ||
        !crypto.timingSafeEqual(
          Buffer.from(params.challengeMac, 'utf8'),
          Buffer.from(expectedMac, 'utf8')
        )
      ) {
        throw new DomainRuleError(
          'INVALID_CHALLENGE_MAC',
          'El código de desafío no corresponde a esta operación del acuerdo.',
          403
        );
      }
      const expectedChallengeBase64Url = buildOffChainWebAuthnChallengeBase64Url({
        domain: activeDomain,
        slug: params.slug,
        actorAddress: params.actorAddress,
        issuedAt,
        mac: expectedMac,
      });
      await verifySmartAccountWebAuthnOffChainProof({
        smartAccountId: params.actorAddress,
        expectedChallengeBase64Url,
        proof: params.webAuthnProof,
        pendingDeployPayload: params.pendingDeployPayload ?? null,
        expectedOrigin: params.expectedOrigin,
        expectedRpId: params.expectedRpId,
      });
      return;
    }

    if (!params.signedChallengeXdr?.trim()) {
      throw new DomainRuleError(
        'OFFCHAIN_SIGNATURE_REQUIRED',
        'Confirma con tu firma para autorizar esta gestión del acuerdo.',
        401
      );
    }

    const parsed = StellarSdk.TransactionBuilder.fromXDR(
      params.signedChallengeXdr.trim(),
      NETWORK_PASSPHRASE
    );
    if (
      parsed instanceof StellarSdk.FeeBumpTransaction ||
      parsed.sequence !== '1' ||
      parsed.source !== params.actorAddress ||
      parsed.operations.length !== 1 ||
      parsed.operations[0].type !== 'manageData'
    ) {
      throw new DomainRuleError(
        'INVALID_CHALLENGE_STRUCTURE',
        'La estructura del desafío firmado no es válida.',
        403
      );
    }

    const op = parsed.operations[0];
    if (op.name !== expectedManageDataName || !op.value) {
      throw new DomainRuleError(
        'INVALID_CHALLENGE_PAYLOAD',
        'El desafío firmado no corresponde a esta acción.',
        403
      );
    }

    const decodedVal = Buffer.from(op.value).toString('utf8');
    const [issuedStr, mac] = decodedVal.split(':');
    const issuedAt = Number(issuedStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !Number.isInteger(issuedAt) ||
      Math.abs(nowSec - issuedAt) > 330 ||
      !mac
    ) {
      throw new DomainRuleError(
        'CHALLENGE_EXPIRED',
        'La firma de confirmación expiró. Intenta nuevamente.',
        403
      );
    }

    const expectedMac = createChallengeMac(
      params.slug,
      params.actorAddress,
      issuedAt,
      activeDomain
    );
    if (
      mac.length !== expectedMac.length ||
      !crypto.timingSafeEqual(
        Buffer.from(mac, 'utf8'),
        Buffer.from(expectedMac, 'utf8')
      )
    ) {
      throw new DomainRuleError(
        'INVALID_CHALLENGE_MAC',
        'El código de desafío no corresponde a este acuerdo.',
        403
      );
    }

    const kp = StellarSdk.Keypair.fromPublicKey(params.actorAddress);
    const txHash = Buffer.from(parsed.hash());
    const validSig = parsed.signatures.some((sig) => {
      try {
        return kp.verify(txHash, Buffer.from(sig.signature.value));
      } catch {
        return false;
      }
    });
    if (!validSig) {
      throw new DomainRuleError(
        'INVALID_CHALLENGE_SIGNATURE',
        'La firma no corresponde a la cuenta participante.',
        403
      );
    }
  }

  async requestMilestoneExtension(params: {
    slug: string;
    actorAddress: string;
    milestoneIndex: number;
    proposedDueDate: string;
    reason: string;
    requireCryptographicProof?: boolean;
    signedChallengeXdr?: string | null;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }
    assertNotReadOnlyDemo(agreement);

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const cleanActor = params.actorAddress.trim();
    const targetM = assertCanRequestMilestoneExtension(
      agreement,
      milestoneRows,
      params.milestoneIndex,
      cleanActor
    );
    const isClient = cleanActor === agreement.clientAddress;

    if (
      params.requireCryptographicProof ||
      params.signedChallengeXdr ||
      params.webAuthnProof
    ) {
      await this.verifyOffChainMutationProof({
        slug: agreement.slug,
        actorAddress: cleanActor,
        signedChallengeXdr: params.signedChallengeXdr,
        webAuthnProof: params.webAuthnProof,
        pendingDeployPayload: params.pendingDeployPayload,
        challengeIssuedAt: params.challengeIssuedAt,
        challengeMac: params.challengeMac,
        expectedOrigin: params.expectedOrigin,
        expectedRpId: params.expectedRpId,
      });
    }

    const cleanDate = params.proposedDueDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      throw new DomainRuleError(
        'INVALID_PROPOSED_DUE_DATE',
        'Ingresa una fecha propuesta válida en formato AAAA-MM-DD.',
        400
      );
    }
    const cleanReason = params.reason.trim();
    if (cleanReason.length < 6 || cleanReason.length > 500) {
      throw new DomainRuleError(
        'INVALID_EXTENSION_REASON',
        'Indica el motivo de la prórroga (entre 6 y 500 caracteres).',
        400
      );
    }

    const existingPending = await db
      .select()
      .from(milestoneExtensionRequests)
      .where(
        and(
          eq(milestoneExtensionRequests.agreementId, agreement.id),
          eq(milestoneExtensionRequests.milestoneIndex, params.milestoneIndex),
          eq(milestoneExtensionRequests.status, 'pending')
        )
      )
      .limit(1);

    if (existingPending.length > 0) {
      throw new DomainRuleError(
        'EXTENSION_ALREADY_PENDING',
        'Ya existe una solicitud de prórroga pendiente de respuesta para este hito.',
        409
      );
    }

    await db.insert(milestoneExtensionRequests).values({
      agreementId: agreement.id,
      milestoneIndex: targetM.index,
      requestedByAddress: cleanActor,
      requestedByRole: isClient ? 'client' : 'provider',
      previousDueDate: targetM.dueDate ?? null,
      proposedDueDate: cleanDate,
      reason: cleanReason,
      status: 'pending',
    });

    return this.getAgreementPublicView(agreement.slug, {
      viewerAddress: cleanActor,
      verifiedWalletProof: isClient,
    });
  }

  async respondMilestoneExtension(params: {
    slug: string;
    actorAddress: string;
    requestId: string;
    decision: 'accepted' | 'rejected';
    requireCryptographicProof?: boolean;
    signedChallengeXdr?: string | null;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }
    assertNotReadOnlyDemo(agreement);

    const [extReq] = await db
      .select()
      .from(milestoneExtensionRequests)
      .where(
        and(
          eq(milestoneExtensionRequests.id, params.requestId),
          eq(milestoneExtensionRequests.agreementId, agreement.id)
        )
      )
      .limit(1);

    if (!extReq) {
      throw new DomainRuleError(
        'EXTENSION_REQUEST_NOT_FOUND',
        'No se encontró la solicitud de prórroga.',
        404
      );
    }

    if (extReq.status !== 'pending') {
      throw new DomainRuleError(
        'EXTENSION_ALREADY_RESPONDED',
        'Esta solicitud de prórroga ya fue respondida.',
        409
      );
    }

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    const cleanActor = params.actorAddress.trim();
    assertCanRespondMilestoneExtension(
      agreement,
      milestoneRows,
      extReq.milestoneIndex,
      extReq.requestedByRole,
      cleanActor
    );

    if (
      params.requireCryptographicProof ||
      params.signedChallengeXdr ||
      params.webAuthnProof
    ) {
      await this.verifyOffChainMutationProof({
        slug: agreement.slug,
        actorAddress: cleanActor,
        signedChallengeXdr: params.signedChallengeXdr,
        webAuthnProof: params.webAuthnProof,
        pendingDeployPayload: params.pendingDeployPayload,
        challengeIssuedAt: params.challengeIssuedAt,
        challengeMac: params.challengeMac,
        expectedOrigin: params.expectedOrigin,
        expectedRpId: params.expectedRpId,
      });
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(milestoneExtensionRequests)
        .set({
          status: params.decision,
          respondedByAddress: cleanActor,
          respondedAt: now,
        })
        .where(eq(milestoneExtensionRequests.id, extReq.id));

      if (params.decision === 'accepted') {
        await tx
          .update(milestones)
          .set({ dueDate: extReq.proposedDueDate })
          .where(
            and(
              eq(milestones.agreementId, agreement.id),
              eq(milestones.index, extReq.milestoneIndex)
            )
          );
      }
    });

    return this.getAgreementPublicView(agreement.slug, {
      viewerAddress: cleanActor,
      verifiedWalletProof: cleanActor === agreement.clientAddress,
    });
  }

  async cancelUnfundedAgreement(params: {
    slug: string;
    actorAddress: string;
    reason?: string;
    requireCryptographicProof?: boolean;
    signedChallengeXdr?: string | null;
    webAuthnProof?: WebAuthnOffChainProof | null;
    pendingDeployPayload?: PendingSmartAccountDeployPayload | null;
    challengeIssuedAt?: number;
    challengeMac?: string;
    expectedOrigin?: string | null;
    expectedRpId?: string | null;
  }) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, params.slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }
    assertNotReadOnlyDemo(agreement);

    if (
      agreement.escrowContractId ||
      (agreement.status !== 'awaiting_acceptance' &&
        agreement.status !== 'accepted_awaiting_funding')
    ) {
      throw new DomainRuleError(
        'CANNOT_CANCEL_FUNDED_OR_DEPLOYED_ESCROW',
        'Este acuerdo ya tiene un contrato de custodia activo. En Trustless Work V2 los fondos protegidos no se cancelan unilateralmente ni por vencimiento automático: cualquier devolución de hitos no liberados debe tramitarse mediante disputa oficial (dispute_milestone + resolve_dispute).',
        409
      );
    }

    const cleanActor = params.actorAddress.trim();
    const isClient =
      cleanActor === agreement.clientAddress &&
      cleanActor !== PENDING_CLIENT_PLACEHOLDER;
    const isProvider = Boolean(
      agreement.providerAddress && cleanActor === agreement.providerAddress
    );

    if (!isClient && !isProvider) {
      throw new DomainRuleError(
        'UNAUTHORIZED_CANCELLATION',
        'Solo las partes del acuerdo pueden cancelar una propuesta aún no financiada.',
        403
      );
    }

    if (
      params.requireCryptographicProof ||
      params.signedChallengeXdr ||
      params.webAuthnProof
    ) {
      await this.verifyOffChainMutationProof({
        slug: agreement.slug,
        actorAddress: cleanActor,
        signedChallengeXdr: params.signedChallengeXdr,
        webAuthnProof: params.webAuthnProof,
        pendingDeployPayload: params.pendingDeployPayload,
        challengeIssuedAt: params.challengeIssuedAt,
        challengeMac: params.challengeMac,
        expectedOrigin: params.expectedOrigin,
        expectedRpId: params.expectedRpId,
      });
    }

    await db
      .update(agreements)
      .set({
        status: 'cancelled',
        pendingInitiatorDeployEncrypted: null,
        updatedAt: new Date(),
      })
      .where(eq(agreements.id, agreement.id));

    return this.getAgreementPublicView(agreement.slug, {
      viewerAddress: cleanActor,
      verifiedWalletProof: isClient,
    });
  }
}

export const agreementService = new AgreementService();
