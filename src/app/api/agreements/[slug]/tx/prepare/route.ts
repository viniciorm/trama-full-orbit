import { NextRequest, NextResponse } from 'next/server';
import { DomainRuleError } from '@/core/domain/state-machine';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'agreements:tx-prepare',
      identifier: ip,
      maxRequests: 30,
      windowMs: 60_000,
    });

    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 49_152);
    const body = JSON.parse(rawBody) as {
      action:
        | 'deploy_escrow'
        | 'fund_escrow'
        | 'milestone_checkin'
        | 'milestone_evidence'
        | 'milestone_approve'
        | 'milestone_approve_and_release'
        | 'milestone_release'
        | 'milestone_dispute'
        | 'dispute_resolve'
        | 'withdraw_remaining_funds';
      actorAddress: string;
      pendingDeployPayload?: {
        func: string;
        auth: string[];
      };
      milestoneIndex?: number;
      checkinMode?: 'pin' | 'qr';
      checkinCode?: string;
      checkinNote?: string;
      summary?: string;
      deliveryUrl?: string;
      deliverableCount?: number;
      disputeReason?: string;
      resolutionReasonOffChain?: string;
      distributions?: Array<{ recipientAddress: string; amountUsdc: string }>;
    };

    const actorAddress = body.actorAddress?.trim() || '';

    if (body.action === 'deploy_escrow') {
      const prepared = await agreementService.prepareDeployEscrowTransaction(
        slug,
        actorAddress
      );
      return NextResponse.json(prepared);
    }

    if (body.action === 'fund_escrow') {
      const prepared = await agreementService.prepareFundingTransaction(
        slug,
        actorAddress,
        {
          pendingDeployPayload: body.pendingDeployPayload,
          clientIp: ip,
        }
      );
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_checkin') {
      // SEC-04: Persistent per-agreement PIN/QR lockout is enforced atomically in PostgreSQL inside prepareCheckinTransaction
      const prepared = await agreementService.prepareCheckinTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
        mode: body.checkinMode === 'qr' ? 'qr' : 'pin',
        codeValue: body.checkinCode || '',
        checkinNote: body.checkinNote,
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_evidence') {
      const prepared =
        await agreementService.prepareDeliverableEvidenceTransaction({
          slug,
          actorAddress,
          milestoneIndex: body.milestoneIndex,
          summary: body.summary || '',
          deliveryUrl: body.deliveryUrl || '',
          deliverableCount: Number(body.deliverableCount || 0),
        });
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_approve') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      const prepared = await agreementService.prepareApproveTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_approve_and_release') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      const prepared = await agreementService.prepareApproveAndReleaseTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_release') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      const prepared = await agreementService.prepareReleaseTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_dispute') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      const prepared = await agreementService.prepareDisputeTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
        reason: body.disputeReason || 'Disputa abierta en acuerdo TRAMA',
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'dispute_resolve') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError('MISSING_MILESTONE', 'Falta índice de hito.', 400);
      }
      const prepared = await agreementService.prepareResolveDisputeTransaction({
        slug,
        actorAddress,
        milestoneIndex: body.milestoneIndex,
        distributions: Array.isArray(body.distributions)
          ? body.distributions
          : [],
        resolutionReasonOffChain: body.resolutionReasonOffChain,
      });
      return NextResponse.json(prepared);
    }

    if (body.action === 'withdraw_remaining_funds') {
      const prepared =
        await agreementService.prepareWithdrawRemainingFundsTransaction({
          slug,
          actorAddress,
          distributions: Array.isArray(body.distributions)
            ? body.distributions
            : [],
        });
      return NextResponse.json(prepared);
    }

    throw new DomainRuleError('UNKNOWN_ACTION', 'Operación no soportada.', 400);
  } catch (error) {
    return handleApiError(error);
  }
}
