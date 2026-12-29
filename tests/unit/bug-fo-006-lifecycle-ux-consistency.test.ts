import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getTrustlessWorkViewerUrl } from '@/core/domain/fees';
import {
  buildVerifiableSettlementCertificate,
  computeSettlementDistributionSummary,
} from '@/core/domain/settlement-certificate';
import {
  DomainRuleError,
  PENDING_CLIENT_PLACEHOLDER,
  assertCanReleaseMilestone,
  assertCanRequestMilestoneExtension,
  assertCanRespondMilestoneExtension,
  evaluateAgreementLifecycleActions,
  evaluateMilestoneLifecycleActions,
  type AgreementStateSnapshot,
  type LifecycleViewerRole,
  type MilestoneStateSnapshot,
} from '@/core/domain/state-machine';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { agreements, milestones } from '@/db/schema';
import { translateRecoverableError } from '@/lib/i18n';

function buildMockEscrowPort(): EscrowPort {
  const fakeContractId =
    'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY';
  const officialFeeWallet = StellarSdk.Keypair.random().publicKey();
  let counter = 1;

  return {
    isOfficialSdkConfigured: () => true,
    async prepareDeployEscrow(input) {
      return {
        contractId: fakeContractId,
        invocationTargetContractId:
          'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W',
        unsignedXdr: `UNSIGNED_DEPLOY_${input.engagementId}`,
        operationType: 'deploy_escrow',
        expectedSigner: input.clientAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: StellarSdk.Keypair.random().publicKey(),
        resolverAddress: StellarSdk.Keypair.random().publicKey(),
        protocolFeeAddress: officialFeeWallet,
        deployTxHash: `deploy_${Date.now()}_${counter++}`,
        deployLedger: 6700100 + counter,
        initTxHash: `init_${Date.now()}_${counter++}`,
        initLedger: 6700100 + counter,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareFundEscrow(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_FUND_${params.contractId}`,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_STATUS_${params.milestoneIndex}`,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveAndReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APP_REL_${params.milestoneIndex}`,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async submitSignedTransaction(params) {
      const seed = `${params.signedXdr || 'tx'}_${Date.now()}_${counter++}_${crypto.randomUUID()}`;
      return {
        txHash: crypto.createHash('sha256').update(seed, 'utf8').digest('hex'),
        ledger: 6700100 + counter,
        contractId: params.contractId || fakeContractId,
        feeSponsored: true,
        onChainBalanceUsdc: '1.00',
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-BUG-FO-006',
        balanceUsdc: '0.00',
        viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
        milestones: [],
      };
    },
  };
}

describe('BUG-FO-006 — Lifecycle Action Matrix & Server-Enforced State Guards', () => {
  const clientAddr = StellarSdk.Keypair.random().publicKey();
  const providerAddr = StellarSdk.Keypair.random().publicKey();
  const contractAddr =
    'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY';

  const baseMilestones: MilestoneStateSnapshot[] = [
    {
      index: 0,
      title: 'Hito 1 · Check-in',
      amountUsdc: '0.40',
      status: 'pending',
      verificationType: 'checkin_pin_qr',
    },
    {
      index: 1,
      title: 'Hito 2 · Entrega final',
      amountUsdc: '0.60',
      status: 'pending',
      verificationType: 'deliverable_evidence',
    },
  ];

  it('hides «Copiar invitación» on all accepted, active, disputed, settled, cancelled, and read-only states (visible strictly in awaiting_acceptance)', () => {
    const roles: LifecycleViewerRole[] = [
      'client',
      'provider',
      'arbiter',
      'observer',
    ];

    for (const role of roles) {
      const awaiting = evaluateAgreementLifecycleActions({
        agreement: {
          status: 'awaiting_acceptance',
          initiatorRole: 'provider',
          clientAddress: PENDING_CLIENT_PLACEHOLDER,
          providerAddress: providerAddr,
          totalAmountUsdc: '1.00',
          escrowContractId: null,
        },
        milestones: baseMilestones,
        viewerRole: role,
        isReadOnlyDemo: false,
      });
      expect(awaiting.canCopyInvitation).toBe(true);
      if (role === 'arbiter') {
        expect(awaiting.canAcceptAgreement).toBe(false);
        expect(awaiting.acceptDisabledReason).toBe('arbiter_conflict');
      } else if (role === 'provider') {
        expect(awaiting.canAcceptAgreement).toBe(false);
      } else {
        expect(awaiting.canAcceptAgreement).toBe(true);
      }

      // Read-only public showcase never shows «Copiar invitación»
      const readOnly = evaluateAgreementLifecycleActions({
        agreement: {
          status: 'awaiting_acceptance',
          initiatorRole: 'client',
          clientAddress: clientAddr,
          providerAddress: null,
          totalAmountUsdc: '1.00',
          escrowContractId: null,
        },
        milestones: baseMilestones,
        viewerRole: role,
        isReadOnlyDemo: true,
      });
      expect(readOnly.canCopyInvitation).toBe(false);
    }

    const postAcceptanceStatuses: AgreementStateSnapshot['status'][] = [
      'accepted_awaiting_funding',
      'funded_active',
      'milestone_1_released',
      'disputed',
      'dispute_resolved',
      'completed',
      'cancelled',
    ];

    for (const st of postAcceptanceStatuses) {
      for (const role of roles) {
        const res = evaluateAgreementLifecycleActions({
          agreement: {
            status: st,
            initiatorRole: 'client',
            clientAddress: clientAddr,
            providerAddress: providerAddr,
            totalAmountUsdc: '1.00',
            escrowContractId:
              st === 'accepted_awaiting_funding' ? null : contractAddr,
          },
          milestones: baseMilestones,
          viewerRole: role,
          isReadOnlyDemo: false,
        });
        expect(res.canCopyInvitation).toBe(false);
        expect(res.canAcceptAgreement).toBe(false);
        if (
          st === 'completed' ||
          st === 'dispute_resolved' ||
          st === 'cancelled'
        ) {
          expect(res.isClosed).toBe(true);
          expect(res.canPrepareTestnetAccount).toBe(false);
          expect(res.canCancelUnfunded).toBe(false);
          expect(res.canFundEscrow).toBe(false);
          expect(res.canRevealCheckinCredentials).toBe(false);
        }
      }
    }
  });

  it('hides «Solicitar prórroga» and enforces domain rejection once milestone evidence is submitted, approved, disputed, released, or resolved', () => {
    const activeAgreement: AgreementStateSnapshot = {
      status: 'funded_active',
      initiatorRole: 'client',
      clientAddress: clientAddr,
      providerAddress: providerAddr,
      totalAmountUsdc: '1.00',
      escrowContractId: contractAddr,
    };

    // Pending milestone on funded agreement -> allowed for client & provider, hidden for arbiter & observer
    const pendingM: MilestoneStateSnapshot = {
      ...baseMilestones[1],
      status: 'pending',
    };
    expect(
      evaluateMilestoneLifecycleActions({
        agreement: activeAgreement,
        milestones: [{ ...baseMilestones[0], status: 'released' }, pendingM],
        milestone: pendingM,
        viewerRole: 'provider',
        isReadOnlyDemo: false,
      }).canRequestExtension
    ).toBe(true);
    expect(
      evaluateMilestoneLifecycleActions({
        agreement: activeAgreement,
        milestones: [{ ...baseMilestones[0], status: 'released' }, pendingM],
        milestone: pendingM,
        viewerRole: 'arbiter',
        isReadOnlyDemo: false,
      }).canRequestExtension
    ).toBe(false);
    expect(
      evaluateMilestoneLifecycleActions({
        agreement: activeAgreement,
        milestones: [{ ...baseMilestones[0], status: 'released' }, pendingM],
        milestone: pendingM,
        viewerRole: 'observer',
        isReadOnlyDemo: false,
      }).canRequestExtension
    ).toBe(false);

    // Non-pending milestone states MUST hide extension UI & throw 409 on domain guard
    const ineligibleMilestoneStatuses: MilestoneStateSnapshot['status'][] = [
      'evidence_submitted',
      'approved',
      'disputed',
      'released',
      'resolved',
    ];

    for (const mStatus of ineligibleMilestoneStatuses) {
      const mSnap: MilestoneStateSnapshot = {
        ...baseMilestones[1],
        status: mStatus,
      };
      const allMs = [{ ...baseMilestones[0], status: 'released' as const }, mSnap];

      for (const role of ['client', 'provider', 'arbiter', 'observer'] as const) {
        const ui = evaluateMilestoneLifecycleActions({
          agreement: activeAgreement,
          milestones: allMs,
          milestone: mSnap,
          viewerRole: role,
          isReadOnlyDemo: false,
          pendingExtensionRequestedByRole: 'provider',
        });
        expect(ui.canRequestExtension).toBe(false);
        expect(ui.showPendingExtensionBanner).toBe(false);
        expect(ui.canRespondPendingExtension).toBe(false);
      }

      expect(() =>
        assertCanRequestMilestoneExtension(
          activeAgreement,
          allMs,
          1,
          providerAddr
        )
      ).toThrowError(DomainRuleError);

      expect(() =>
        assertCanRespondMilestoneExtension(
          activeAgreement,
          allMs,
          1,
          'provider',
          clientAddr
        )
      ).toThrowError(DomainRuleError);
    }

    // Temporarily unavailable reasons (Requirement #4):
    // 1. Milestone 2 pending while Milestone 1 is still pending -> providerTemporarilyBlockedReason = 'previous_milestone_pending'
    const seqBlocked = evaluateMilestoneLifecycleActions({
      agreement: activeAgreement,
      milestones: baseMilestones,
      milestone: baseMilestones[1],
      viewerRole: 'provider',
      isReadOnlyDemo: false,
    });
    expect(seqBlocked.canProviderSubmitDelivery).toBe(false);
    expect(seqBlocked.providerTemporarilyBlockedReason).toBe(
      'previous_milestone_pending'
    );

    // 2. Active dispute on another milestone pauses submission & release with clear reason + server guard
    const disputedAgreement: AgreementStateSnapshot = {
      ...activeAgreement,
      status: 'disputed',
    };
    const m0Approved: MilestoneStateSnapshot = {
      ...baseMilestones[0],
      status: 'approved',
    };
    const m1Disputed: MilestoneStateSnapshot = {
      ...baseMilestones[1],
      status: 'disputed',
    };
    const clientPaused = evaluateMilestoneLifecycleActions({
      agreement: disputedAgreement,
      milestones: [m0Approved, m1Disputed],
      milestone: m0Approved,
      viewerRole: 'client',
      isReadOnlyDemo: false,
    });
    expect(clientPaused.canClientRelease).toBe(false);
    expect(clientPaused.clientTemporarilyBlockedReason).toBe(
      'agreement_in_dispute'
    );
    expect(() =>
      assertCanReleaseMilestone(
        disputedAgreement,
        [m0Approved, m1Disputed],
        0,
        clientAddr
      )
    ).toThrowError(/AGREEMENT_NOT_ACTIVE|estado activo/);
  });

  it('enforces server-side extension, check-in reveal, and auto-supersede rules in AgreementService while preserving certificates & evidences on settled agreements', async () => {
    const clientKp = StellarSdk.Keypair.random();
    const providerKp = StellarSdk.Keypair.random();
    const svc = new AgreementService(buildMockEscrowPort(), {
      enforceLiveNetworkPrechecks: false,
    });

    const created = await svc.createAgreement({
      category: 'event_photography',
      title: 'Cobertura BUG-FO-006 Lifecycle Guard',
      eventName: 'Festival Santiago',
      eventDate: '2027-03-10',
      eventLocation: 'Santiago',
      serviceScope:
        'Verificación integral de reglas de ciclo de vida UI + servidor en BUG-FO-006.',
      clientLabel: 'Contratante',
      providerLabel: 'Prestador',
      initiatorRole: 'client',
      initiatorAddress: clientKp.publicKey(),
      milestones: [
        {
          title: 'Hito 1 · Check-in presencial',
          description: 'PIN en recinto',
          amountUsdc: '0.40',
          dueDate: '2027-03-10',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Hito 2 · Entrega final',
          description: 'Galería HTTPS con SHA-256',
          amountUsdc: '0.60',
          dueDate: '2027-03-12',
          verificationType: 'deliverable_evidence',
        },
      ],
    });
    const slug = created.agreement.slug;
    const orgToken = created.organizerAccessToken!;

    // 1. Before counterparty acceptance (`awaiting_acceptance`), server rejects extension requests (`409 AGREEMENT_NOT_ACCEPTED_YET`)
    await expect(
      svc.requestMilestoneExtension({
        slug,
        actorAddress: clientKp.publicKey(),
        milestoneIndex: 1,
        proposedDueDate: '2027-03-20',
        reason: 'Ajuste de fecha previo a aceptación',
      })
    ).rejects.toMatchObject({
      code: 'AGREEMENT_NOT_ACCEPTED_YET',
      httpStatus: 409,
    });

    await svc.acceptAgreement(slug, providerKp.publicKey(), {
      requireCryptographicProof: false,
    });

    await db
      .update(agreements)
      .set({
        status: 'funded_active',
        escrowContractId:
          'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY',
      })
      .where(eq(agreements.slug, slug));

    // 2. While Milestone 2 is `pending`, Provider requests an extension -> succeeds
    const withPendingExt = await svc.requestMilestoneExtension({
      slug,
      actorAddress: providerKp.publicKey(),
      milestoneIndex: 1,
      proposedDueDate: '2027-03-25',
      reason: 'Postproducción adicional acordada',
    });
    const pendingExtRow = withPendingExt.extensionRequests.find(
      (r) => r.milestoneIndex === 1 && r.status === 'pending'
    );
    expect(pendingExtRow).toBeTruthy();

    // 3. Complete Hito 1 check-in -> verify organizer check-in reveal is subsequently rejected (`409 CHECKIN_ALREADY_COMPLETED_OR_CLOSED`)
    const viewWithPin = await svc.getAgreementPublicView(slug, {
      viewerAddress: clientKp.publicKey(),
      organizerAccessToken: orgToken,
    });
    const prepCheckin = await svc.prepareCheckinTransaction({
      slug,
      actorAddress: providerKp.publicKey(),
      milestoneIndex: 0,
      mode: 'pin',
      codeValue: viewWithPin.organizerCheckinCredentials!.pin,
    });
    await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerKp.publicKey(),
      signedXdr: `SIG:${prepCheckin.unsignedXdr}`,
      operationType: 'milestone_checkin',
      milestoneIndex: 0,
      pendingEvidence: prepCheckin.pendingEvidence,
    });

    await expect(
      svc.revealOrganizerCheckinCredentialsWithChallenge({
        slug,
        actorAddress: clientKp.publicKey(),
        signedChallengeXdr: 'UNUSED',
      })
    ).rejects.toMatchObject({
      code: 'CHECKIN_ALREADY_COMPLETED_OR_CLOSED',
      httpStatus: 409,
    });

    // Release Hito 1
    const prepRel0 = await svc.prepareApproveAndReleaseTransaction({
      slug,
      actorAddress: clientKp.publicKey(),
      milestoneIndex: 0,
    });
    await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientKp.publicKey(),
      signedXdr: `SIG:${prepRel0.unsignedXdr}`,
      operationType: 'milestone_approve_and_release',
      milestoneIndex: 0,
    });

    // 4. Provider submits Milestone 2 evidence -> auto-closes the unanswered pending extension & blocks new extension requests (`409 MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION`)
    const prepEv1 = await svc.prepareDeliverableEvidenceTransaction({
      slug,
      actorAddress: providerKp.publicKey(),
      milestoneIndex: 1,
      summary: '135 fotografías finales en alta resolución',
      deliveryUrl: 'https://drive.proton.me/urls/FO006-FINAL-GALLERY#key',
      deliverableCount: 135,
    });
    const afterEv1 = await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerKp.publicKey(),
      signedXdr: `SIG:${prepEv1.unsignedXdr}`,
      operationType: 'milestone_evidence',
      milestoneIndex: 1,
      pendingEvidence: prepEv1.pendingEvidence,
    });
    expect(
      afterEv1.extensionRequests.some(
        (r) => r.milestoneIndex === 1 && r.status === 'pending'
      )
    ).toBe(false);

    await expect(
      svc.requestMilestoneExtension({
        slug,
        actorAddress: providerKp.publicKey(),
        milestoneIndex: 1,
        proposedDueDate: '2027-03-28',
        reason: 'Intento inválido tras entregar evidencia',
      })
    ).rejects.toMatchObject({
      code: 'MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION',
      httpStatus: 409,
    });

    await expect(
      svc.respondMilestoneExtension({
        slug,
        actorAddress: clientKp.publicKey(),
        requestId: pendingExtRow!.id,
        decision: 'accepted',
      })
    ).rejects.toMatchObject({
      httpStatus: 409,
    });

    // 5. Release Hito 2 -> Agreement becomes `completed` (`100%` settled)
    const prepRel1 = await svc.prepareApproveAndReleaseTransaction({
      slug,
      actorAddress: clientKp.publicKey(),
      milestoneIndex: 1,
    });
    const settled = await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientKp.publicKey(),
      signedXdr: `SIG:${prepRel1.unsignedXdr}`,
      operationType: 'milestone_approve_and_release',
      milestoneIndex: 1,
    });
    expect(settled.agreement.status).toBe('completed');

    // Verify settled agreement preserves evidences, receipts, audit links, and PDF/JSON certificate!
    const summary = computeSettlementDistributionSummary({
      agreement: settled.agreement,
      milestones: settled.milestones,
      transactions: settled.transactions,
    });
    expect(summary.canIssueCertificate).toBe(true);
    expect(settled.evidences).toHaveLength(2);
    expect(settled.transactions.length).toBeGreaterThanOrEqual(4);
    expect(settled.agreement.trustlessWorkViewerUrl).toContain(
      'viewer.trustlesswork.com/'
    );

    const cert = buildVerifiableSettlementCertificate({
      agreement: settled.agreement,
      milestones: settled.milestones,
      evidences: settled.evidences,
      transactions: settled.transactions,
    });
    expect(cert.settlementKind).toBe('FULL_SETTLEMENT');
    expect(cert.milestones).toHaveLength(2);
    expect(cert.agreement.trustlessWorkViewerUrl).toBeTruthy();
    expect(cert.agreement.stellarExpertContractUrl).toBeTruthy();

    // Verify ES/EN error translations for extension & check-in lifecycle guards
    const esExt = translateRecoverableError(
      new DomainRuleError('MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION', 'msg', 409),
      'es'
    );
    const enExt = translateRecoverableError(
      new DomainRuleError('MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION', 'msg', 409),
      'en'
    );
    expect(esExt.title).toContain('prórroga');
    expect(enExt.title).toContain('extension');

    // Cleanup helper suppresses unused import warning if any
    expect(milestones).toBeTruthy();
  });
});
