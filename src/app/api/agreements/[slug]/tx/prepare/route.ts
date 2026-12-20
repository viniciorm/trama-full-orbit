import { NextRequest, NextResponse } from 'next/server';
import { DomainRuleError } from '@/core/domain/state-machine';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  assertNotLockedOut,
  enforceRateLimit,
  extractClientIp,
  recordSecurityFailure,
} from '@/lib/rate-limit';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    enforceRateLimit({
      bucket: 'agreements:tx-prepare',
      identifier: ip,
      maxRequests: 30,
      windowMs: 60_000,
    });

    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 16_384);
    const body = JSON.parse(rawBody) as {
      action:
        | 'deploy_escrow'
        | 'fund_escrow'
        | 'milestone_checkin'
        | 'milestone_evidence'
        | 'milestone_approve'
        | 'milestone_approve_and_release'
        | 'milestone_release';
      actorAddress: string;
      milestoneIndex?: number;
      checkinMode?: 'pin' | 'qr';
      checkinCode?: string;
      checkinNote?: string;
      summary?: string;
      deliveryUrl?: string;
      deliverableCount?: number;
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
        actorAddress
      );
      return NextResponse.json(prepared);
    }

    if (body.action === 'milestone_checkin') {
      const checkinLockKey = `${slug}:${ip}`;
      const windowMs = 10 * 60_000;
      assertNotLockedOut({
        bucket: 'checkin-pin',
        identifier: checkinLockKey,
        maxFailures: 5,
        windowMs,
        message:
          'Demasiados intentos fallidos de código PIN o QR en este acuerdo. Espera 10 minutos antes de reintentar.',
      });

      try {
        const prepared = await agreementService.prepareCheckinTransaction({
          slug,
          actorAddress,
          mode: body.checkinMode === 'qr' ? 'qr' : 'pin',
          codeValue: body.checkinCode || '',
          checkinNote: body.checkinNote,
        });
        return NextResponse.json(prepared);
      } catch (err) {
        if (err instanceof DomainRuleError && err.code === 'INVALID_CHECKIN_CODE') {
          recordSecurityFailure({
            bucket: 'checkin-pin',
            identifier: checkinLockKey,
            windowMs,
          });
        }
        throw err;
      }
    }

    if (body.action === 'milestone_evidence') {
      const prepared =
        await agreementService.prepareDeliverableEvidenceTransaction({
          slug,
          actorAddress,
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

    throw new DomainRuleError('UNKNOWN_ACTION', 'Operación no soportada.', 400);
  } catch (error) {
    return handleApiError(error);
  }
}
