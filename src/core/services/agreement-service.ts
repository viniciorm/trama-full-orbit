import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, isDatabaseConfigured } from '@/db';
import {
  agreements,
  escrowTransactions,
  evidenceRecords,
  milestones,
  type AgreementRow,
  type EscrowTransactionRow,
  type EvidenceRecordRow,
  type MilestoneRow,
} from '@/db/schema';
import publicDemoShowcase from '@/db/public-demo-showcase.json';
import {
  calculateEscrowFeeBreakdown,
  getTrustlessWorkViewerUrl,
  resolveConfiguredTramaPlatformFee,
} from '@/core/domain/fees';
import {
  createChallengeMac,
  createCheckinQrToken,
  createSaltedCommitment,
  decryptCheckinPinAtRest,
  encryptCheckinPinAtRest,
  generateCheckinPin,
  generateOrganizerAccessToken,
  verifyCheckinPin,
  verifyCheckinQrToken,
  verifyOrganizerAccessToken,
  verifySaltedCommitment,
} from '@/core/domain/hashing';
import {
  DomainRuleError,
  assertCanAcceptAgreement,
  assertCanApproveAndReleaseMilestone,
  assertCanApproveMilestone,
  assertCanDeployAgreementEscrow,
  assertCanFundAgreement,
  assertCanReleaseMilestone,
  assertCanSubmitMilestoneEvidence,
  computeAgreementGuidance,
  formatStroopsToUsdc,
  isValidClassicStellarAddress,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type { EscrowOperationType, EscrowPort } from '@/core/ports/escrow-port';
import { escrowPortAdapter } from '@/adapters/escrow/hybrid-trustless-work-adapter';
import { NETWORK_PASSPHRASE } from '@/adapters/escrow/trustless-work-v2-adapter';

export const createAgreementSchema = z.object({
  title: z.string().trim().min(5).max(160),
  eventName: z.string().trim().min(3).max(140),
  eventDate: z.string().trim().min(4).max(40),
  eventLocation: z.string().trim().min(3).max(160),
  serviceScope: z.string().trim().min(10).max(1500),
  clientLabel: z.string().trim().min(2).max(100),
  providerLabel: z.string().trim().min(2).max(100),
  clientAddress: z.string().trim(),
  milestone1Title: z.string().trim().min(4).max(140),
  milestone1Description: z.string().trim().min(6).max(500),
  milestone1AmountUsdc: z.string().trim(),
  milestone2Title: z.string().trim().min(4).max(140),
  milestone2Description: z.string().trim().min(6).max(500),
  milestone2AmountUsdc: z.string().trim(),
  referenceClpRate: z.string().optional(),
});

export type CreateAgreementInput = z.infer<typeof createAgreementSchema>;

function slugifyTitle(title: string): string {
  const clean = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const suffix = crypto.randomBytes(3).toString('hex');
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
  const agreementRows: AgreementRow[] = publicDemoShowcase.agreements.map(
    (ag) => ({
      ...ag,
      status: ag.status as AgreementRow['status'],
      organizerTokenHash: null,
      isDemo: true,
      createdAt: new Date(ag.createdAt),
      updatedAt: new Date(ag.updatedAt),
    })
  );
  const milestoneRows: MilestoneRow[] = publicDemoShowcase.milestones.map(
    (m) => ({
      ...m,
      verificationType: m.verificationType as MilestoneRow['verificationType'],
      status: m.status as MilestoneRow['status'],
      approvedAt: m.approvedAt ? new Date(m.approvedAt) : null,
      releasedAt: m.releasedAt ? new Date(m.releasedAt) : null,
      createdAt: new Date(m.createdAt),
    })
  );
  const evidenceRows: EvidenceRecordRow[] = publicDemoShowcase.evidences.map(
    (ev) => ({
      ...ev,
      createdAt: new Date(ev.createdAt),
    })
  );
  const txRows: EscrowTransactionRow[] = publicDemoShowcase.transactions.map(
    (tx) => ({
      ...tx,
      createdAt: new Date(tx.createdAt),
    })
  );
  return { agreementRows, milestoneRows, evidenceRows, txRows };
}

export class AgreementService {
  constructor(private readonly escrowPort: EscrowPort = escrowPortAdapter) {}

  async createAgreement(rawInput: CreateAgreementInput) {
    assertDatabaseAvailableForWrite();
    const input = createAgreementSchema.parse(rawInput);

    if (!isValidClassicStellarAddress(input.clientAddress)) {
      throw new DomainRuleError(
        'INVALID_CLIENT_ADDRESS',
        'Conecta una cuenta Stellar válida (G...) como contratante.',
        400
      );
    }

    const m1Stroops = parseUsdcToStroops(input.milestone1AmountUsdc);
    const m2Stroops = parseUsdcToStroops(input.milestone2AmountUsdc);
    const totalStroops = m1Stroops + m2Stroops;

    const m1Formatted = formatStroopsToUsdc(m1Stroops);
    const m2Formatted = formatStroopsToUsdc(m2Stroops);
    const totalFormatted = formatStroopsToUsdc(totalStroops);

    const configuredFee = resolveConfiguredTramaPlatformFee();

    const slug = slugifyTitle(input.eventName);
    const engagementId = `TRAMA-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const agreementCommitment = createSaltedCommitment({
      engagementId,
      title: input.title,
      eventDate: input.eventDate,
      clientAddress: input.clientAddress,
      totalAmountUsdc: totalFormatted,
      platformFeeBps: configuredFee.bps,
      milestones: [
        { index: 0, amountUsdc: m1Formatted },
        { index: 1, amountUsdc: m2Formatted },
      ],
    });

    const pinData = generateCheckinPin();
    const encryptedPin = encryptCheckinPinAtRest(pinData.pin);
    const organizerAccess = generateOrganizerAccessToken();

    const created = await db.transaction(async (tx) => {
      const [agreement] = await tx
        .insert(agreements)
        .values({
          slug,
          engagementId,
          category: 'event_photography',
          title: input.title,
          eventName: input.eventName,
          eventDate: input.eventDate,
          eventLocation: input.eventLocation,
          serviceScope: input.serviceScope,
          clientLabel: input.clientLabel,
          providerLabel: input.providerLabel,
          clientAddress: input.clientAddress,
          totalAmountUsdc: totalFormatted,
          platformFeeBps: configuredFee.bps,
          referenceClpRate: input.referenceClpRate ?? null,
          agreementCommitmentHash: agreementCommitment.commitment,
          agreementSalt: agreementCommitment.salt,
          checkinPinEncrypted: encryptedPin,
          checkinPinHash: pinData.pinHash,
          checkinPinSalt: pinData.salt,
          organizerTokenHash: organizerAccess.tokenHash,
          isDemo: false,
          status: 'awaiting_acceptance',
          escrowIntegrationMode: this.escrowPort.isOfficialSdkConfigured()
            ? 'trustless-work-sdk-v2'
            : 'soroban-rpc-direct',
        })
        .returning();

      const insertedMilestones = await tx
        .insert(milestones)
        .values([
          {
            agreementId: agreement.id,
            index: 0,
            title: input.milestone1Title,
            description: input.milestone1Description,
            verificationType: 'checkin_pin_qr',
            amountUsdc: m1Formatted,
            status: 'pending',
          },
          {
            agreementId: agreement.id,
            index: 1,
            title: input.milestone2Title,
            description: input.milestone2Description,
            verificationType: 'deliverable_evidence',
            amountUsdc: m2Formatted,
            status: 'pending',
          },
        ])
        .returning();

      return { agreement, milestones: insertedMilestones };
    });

    const view = await this.getAgreementPublicView(created.agreement.slug, {
      viewerAddress: input.clientAddress,
      organizerAccessToken: organizerAccess.token,
    });
    return {
      ...view,
      organizerAccessToken: organizerAccess.token,
    };
  }

  async listRecentAgreements(limit = 10) {
    let rows: AgreementRow[];
    if (isDatabaseConfigured()) {
      try {
        rows = await db
          .select()
          .from(agreements)
          .orderBy(desc(agreements.createdAt))
          .limit(limit);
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

    let loadedFromDb = false;
    if (isDatabaseConfigured()) {
      try {
        const [found] = await db
          .select()
          .from(agreements)
          .where(eq(agreements.slug, slug))
          .limit(1);
        if (!found) {
          throw new DomainRuleError(
            'AGREEMENT_NOT_FOUND',
            'No se encontró el acuerdo solicitado.',
            404
          );
        }
        agreement = found;
        [milestoneRows, evidenceRows, txRows] = await Promise.all([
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
        ]);
        loadedFromDb = true;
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
    const hasVerifiedWalletProof =
      Boolean(authOpts.verifiedWalletProof) &&
      Boolean(authOpts.viewerAddress) &&
      authOpts.viewerAddress === agreement.clientAddress;

    const canRevealCheckinCredentials =
      !agreement.isDemo &&
      (hasValidOrganizerToken || hasVerifiedWalletProof) &&
      (agreement.status === 'funded_active' ||
        agreement.status === 'milestone_1_released' ||
        agreement.status === 'completed');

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
        title: agreement.title,
        eventName: agreement.eventName,
        eventDate: agreement.eventDate,
        eventLocation: agreement.eventLocation,
        serviceScope: agreement.serviceScope,
        clientLabel: agreement.clientLabel,
        providerLabel: agreement.providerLabel,
        clientAddress: agreement.clientAddress,
        providerAddress: agreement.providerAddress,
        totalAmountUsdc: agreement.totalAmountUsdc,
        platformFeeBps: agreement.platformFeeBps,
        referenceClpRate: agreement.referenceClpRate,
        agreementCommitmentHash: agreement.agreementCommitmentHash,
        status: agreement.status,
        isDemo: agreement.isDemo,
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
        };
      }),
      evidences: evidenceRows.map((ev) => ({
        id: ev.id,
        milestoneIndex: ev.milestoneIndex,
        submittedByAddress: ev.submittedByAddress,
        verificationMethod: ev.verificationMethod,
        summary: ev.summary,
        deliveryUrl: ev.deliveryUrl,
        deliverableCount: ev.deliverableCount,
        sha256Commitment: ev.sha256Commitment,
        integrityVerified: verifySaltedCommitment(
          ev.canonicalPayload,
          ev.salt,
          ev.sha256Commitment
        ),
        onChainTxHash: ev.onChainTxHash,
        createdAt: ev.createdAt.toISOString(),
      })),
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
    };
  }

  buildOrganizerRevealChallenge(params: {
    slug: string;
    actorAddress: string;
  }): { challengeXdr: string; expiresInSeconds: number } {
    if (!isValidClassicStellarAddress(params.actorAddress)) {
      throw new DomainRuleError(
        'INVALID_ADDRESS',
        'Cuenta Stellar G... inválida.',
        400
      );
    }
    const issuedAt = Math.floor(Date.now() / 1000);
    const mac = createChallengeMac(params.slug, params.actorAddress, issuedAt);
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
      challengeXdr: tx.toXDR(),
      expiresInSeconds: 300,
    };
  }

  async revealOrganizerCheckinCredentialsWithChallenge(params: {
    slug: string;
    actorAddress: string;
    signedChallengeXdr: string;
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

    const parsed = StellarSdk.TransactionBuilder.fromXDR(
      params.signedChallengeXdr,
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
      !crypto.timingSafeEqual(Buffer.from(mac, 'utf8'), Buffer.from(expectedMac, 'utf8'))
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

  async acceptAgreement(slug: string, providerAddress: string) {
    const [agreement] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, slug))
      .limit(1);

    if (!agreement) {
      throw new DomainRuleError('AGREEMENT_NOT_FOUND', 'Acuerdo no encontrado.', 404);
    }

    assertNotReadOnlyDemo(agreement);
    assertCanAcceptAgreement(agreement, providerAddress);

    await db
      .update(agreements)
      .set({
        providerAddress,
        status: 'accepted_awaiting_funding',
        updatedAt: new Date(),
      })
      .where(eq(agreements.id, agreement.id));

    return this.getAgreementPublicView(slug, providerAddress);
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

    if (milestoneRows.length !== 2 || !agreement.providerAddress) {
      throw new DomainRuleError(
        'INVALID_MILESTONE_SETUP',
        'El acuerdo requiere 2 hitos y prestador confirmado.',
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

    return this.escrowPort.prepareDeployEscrow({
      engagementId: agreement.engagementId,
      slug: agreement.slug,
      title: agreement.title,
      agreementCommitmentHash: agreement.agreementCommitmentHash,
      clientAddress: agreement.clientAddress,
      providerAddress: agreement.providerAddress,
      platformFeeBps: agreement.platformFeeBps,
      milestones: [
        {
          index: 0,
          description: milestoneRows[0].title,
          amountUsdc: milestoneRows[0].amountUsdc,
          receiverAddress: agreement.providerAddress,
        },
        {
          index: 1,
          description: milestoneRows[1].title,
          amountUsdc: milestoneRows[1].amountUsdc,
          receiverAddress: agreement.providerAddress,
        },
      ],
    });
  }

  async prepareFundingTransaction(slug: string, actorAddress: string) {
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

    if (milestoneRows.length !== 2 || !agreement.providerAddress) {
      throw new DomainRuleError(
        'INVALID_MILESTONE_SETUP',
        'El acuerdo requiere 2 hitos y prestador confirmado.',
        422
      );
    }

    let contractId = agreement.escrowContractId;

    if (!contractId) {
      // Primary path: Official @trustless-work/escrow-js atomic 1-tx Factory deploy
      // signed by the Contracting Client (associates escrow with TRAMA in BackOffice!)
      if (
        this.escrowPort.isOfficialSdkConfigured() &&
        this.escrowPort.prepareDeployEscrow &&
        isValidClassicStellarAddress(agreement.clientAddress) &&
        isValidClassicStellarAddress(agreement.providerAddress)
      ) {
        return this.escrowPort.prepareDeployEscrow({
          engagementId: agreement.engagementId,
          slug: agreement.slug,
          title: agreement.title,
          agreementCommitmentHash: agreement.agreementCommitmentHash,
          clientAddress: agreement.clientAddress,
          providerAddress: agreement.providerAddress,
          platformFeeBps: agreement.platformFeeBps,
          milestones: [
            {
              index: 0,
              description: milestoneRows[0].title,
              amountUsdc: milestoneRows[0].amountUsdc,
              receiverAddress: agreement.providerAddress,
            },
            {
              index: 1,
              description: milestoneRows[1].title,
              amountUsdc: milestoneRows[1].amountUsdc,
              receiverAddress: agreement.providerAddress,
            },
          ],
        });
      }

      // Secondary path (Smart Accounts C... or local/test mock EscrowPort without API key)
      const provisioned = await this.escrowPort.ensureEscrowDeployed({
        engagementId: agreement.engagementId,
        slug: agreement.slug,
        title: agreement.title,
        agreementCommitmentHash: agreement.agreementCommitmentHash,
        clientAddress: agreement.clientAddress,
        providerAddress: agreement.providerAddress,
        platformFeeBps: agreement.platformFeeBps,
        milestones: [
          {
            index: 0,
            description: milestoneRows[0].title,
            amountUsdc: milestoneRows[0].amountUsdc,
            receiverAddress: agreement.providerAddress,
          },
          {
            index: 1,
            description: milestoneRows[1].title,
            amountUsdc: milestoneRows[1].amountUsdc,
            receiverAddress: agreement.providerAddress,
          },
        ],
      });

      contractId = provisioned.contractId;

      await db.transaction(async (tx) => {
        await tx
          .update(agreements)
          .set({
            escrowContractId: provisioned.contractId,
            escrowIntegrationMode: provisioned.routeUsed,
            escrowAdminAddress: provisioned.adminAddress,
            escrowResolverAddress: provisioned.resolverAddress,
            escrowProtocolFeeAddress: provisioned.protocolFeeAddress,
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
              step: 'deploy_escrow',
              routeUsed: provisioned.routeUsed,
              wasm: 'Trustless Work Multi-Release V2',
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

    return this.escrowPort.prepareFundEscrow({
      contractId,
      signerAddress: actorAddress,
      amountUsdc: agreement.totalAmountUsdc,
    });
  }

  async prepareCheckinTransaction(params: {
    slug: string;
    actorAddress: string;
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

    const milestoneRows = await db
      .select()
      .from(milestones)
      .where(eq(milestones.agreementId, agreement.id))
      .orderBy(asc(milestones.index));

    assertCanSubmitMilestoneEvidence(
      agreement,
      milestoneRows,
      0,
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
      throw new DomainRuleError(
        'INVALID_CHECKIN_CODE',
        'El código PIN o QR de presencia no coincide con el evento activo.',
        403
      );
    }

    const commitment = createSaltedCommitment({
      agreementSlug: agreement.slug,
      engagementId: agreement.engagementId,
      milestoneIndex: 0,
      verificationMethod: params.mode === 'qr' ? 'checkin_qr' : 'checkin_pin',
      providerAddress: params.actorAddress,
      verifiedAtIso: new Date().toISOString(),
    });

    const prepared = await this.escrowPort.prepareUpdateMilestoneStatus({
      contractId: agreement.escrowContractId,
      serviceProviderAddress: params.actorAddress,
      milestoneIndex: 0,
      newStatus: 'checked_in',
      evidenceCommitmentHash: commitment.commitment,
    });

    return {
      ...prepared,
      pendingEvidence: {
        milestoneIndex: 0,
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

    assertCanSubmitMilestoneEvidence(
      agreement,
      milestoneRows,
      1,
      params.actorAddress
    );

    if (!params.summary.trim() || params.summary.trim().length < 8) {
      throw new DomainRuleError(
        'INVALID_EVIDENCE_SUMMARY',
        'Describe el entregable fotográfico registrado (mínimo 8 caracteres).',
        400
      );
    }

    const commitment = createSaltedCommitment({
      agreementSlug: agreement.slug,
      engagementId: agreement.engagementId,
      milestoneIndex: 1,
      verificationMethod: 'photo_delivery_sha256',
      providerAddress: params.actorAddress,
      deliverableCount: params.deliverableCount,
      deliveryUrlDigest: crypto
        .createHash('sha256')
        .update(params.deliveryUrl.trim(), 'utf8')
        .digest('hex'),
      summaryDigest: crypto
        .createHash('sha256')
        .update(params.summary.trim(), 'utf8')
        .digest('hex'),
    });

    const prepared = await this.escrowPort.prepareUpdateMilestoneStatus({
      contractId: agreement.escrowContractId,
      serviceProviderAddress: params.actorAddress,
      milestoneIndex: 1,
      newStatus: 'evidence_submitted',
      evidenceCommitmentHash: commitment.commitment,
    });

    return {
      ...prepared,
      pendingEvidence: {
        milestoneIndex: 1,
        verificationMethod: 'photo_delivery_sha256',
        summary: params.summary.trim(),
        deliveryUrl: params.deliveryUrl.trim() || null,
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

    return this.escrowPort.prepareApproveMilestone({
      contractId: agreement.escrowContractId,
      approverAddress: params.actorAddress,
      milestoneIndex: params.milestoneIndex,
    });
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

    return prepared;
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

    return prepared;
  }

  async confirmAndPersistSignedOperation(params: {
    slug: string;
    actorAddress: string;
    signedXdr: string;
    operationType: EscrowOperationType;
    predictedContractId?: string;
    invocationTargetContractId?: string;
    adminAddress?: string;
    resolverAddress?: string;
    milestoneIndex?: number;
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

    // Database-level idempotency check by deterministic transaction hash
    const candidateHash = tryComputeSignedTxHash(params.signedXdr);
    if (candidateHash) {
      const [alreadyRecorded] = await db
        .select()
        .from(escrowTransactions)
        .where(eq(escrowTransactions.txHash, candidateHash))
        .limit(1);
      if (alreadyRecorded) {
        return this.getAgreementPublicView(params.slug, {
          viewerAddress: params.actorAddress,
          verifiedWalletProof: true,
        });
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
        contractId: predictedId,
        invocationTargetContractId:
          params.invocationTargetContractId || predictedId,
        operationType: 'deploy_escrow',
        expectedSigner: params.actorAddress,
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

      return this.getAgreementPublicView(params.slug, {
        viewerAddress: params.actorAddress,
        verifiedWalletProof: true,
      });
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
      const idx = params.operationType === 'milestone_checkin' ? 0 : 1;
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
    }

    // Security rule: NEVER trust client-supplied invocationTargetContractId on post-deploy ops.
    const receipt = await this.escrowPort.submitSignedTransaction({
      signedXdr: params.signedXdr,
      contractId: agreement.escrowContractId,
      invocationTargetContractId: agreement.escrowContractId,
      operationType: params.operationType,
      expectedSigner: params.actorAddress,
    });

    if (
      params.operationType === 'fund_escrow' &&
      parseUsdcToStroops(receipt.onChainBalanceUsdc) <= 0n
    ) {
      throw new DomainRuleError(
        'ONCHAIN_FUNDING_BALANCE_ZERO',
        'Consistencia bloqueada: el contrato de custodia en Stellar Testnet no refleja saldo USDC tras la operación.',
        422
      );
    }

    await db.transaction(async (tx) => {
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
        await tx
          .update(agreements)
          .set({ status: 'funded_active', updatedAt: new Date() })
          .where(eq(agreements.id, agreement.id));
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
        if (targetM) {
          txAmountUsdc = targetM.amountUsdc;
          const feeBreakdown = calculateEscrowFeeBreakdown(
            targetM.amountUsdc,
            agreement.platformFeeBps
          );
          await tx
            .update(milestones)
            .set({
              status: 'released',
              approvedAt: targetM.approvedAt ?? now,
              releasedAt: now,
              releasedNetAmountUsdc: feeBreakdown.netReceiverUsdc,
            })
            .where(eq(milestones.id, targetM.id));
        }

        const otherReleased = milestoneRows
          .filter((m) => m.index !== params.milestoneIndex)
          .every((m) => m.status === 'released');

        await tx
          .update(agreements)
          .set({
            status: otherReleased ? 'completed' : 'milestone_1_released',
            updatedAt: now,
          })
          .where(eq(agreements.id, agreement.id));
      }

      await tx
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
            protocolFeeRecipient:
              receipt.extractedProtocolFeeAddress ??
              agreement.escrowProtocolFeeAddress ??
              null,
          }),
        })
        .onConflictDoNothing();
    });

    return this.getAgreementPublicView(params.slug, {
      viewerAddress: params.actorAddress,
      verifiedWalletProof: true,
    });
  }
}

export const agreementService = new AgreementService();
