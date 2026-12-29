import { NextRequest, NextResponse } from 'next/server';
import { DomainRuleError } from '@/core/domain/state-machine';
import type {
  PendingSmartAccountDeployPayload,
  WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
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
      bucket: 'agreements:extensions',
      identifier: ip,
      maxRequests: 25,
      windowMs: 60_000,
    });

    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 32_768);
    const body = JSON.parse(rawBody) as {
      action:
        | 'challenge'
        | 'request_extension'
        | 'respond_extension'
        | 'cancel_unfunded';
      actorAddress?: string;
      milestoneIndex?: number;
      proposedDueDate?: string;
      reason?: string;
      requestId?: string;
      decision?: 'accepted' | 'rejected';
      signedChallengeXdr?: string;
      webAuthnProof?: WebAuthnOffChainProof;
      pendingDeployPayload?: PendingSmartAccountDeployPayload;
      challengeIssuedAt?: number;
      challengeMac?: string;
    };

    const actorAddress = body.actorAddress?.trim() || '';

    if (body.action === 'challenge') {
      const challenge = agreementService.buildOffChainMutationChallenge({
        slug,
        actorAddress,
      });
      return NextResponse.json(challenge);
    }

    const requestOrigin = request.headers.get('origin') || request.nextUrl.origin;
    const configuredRpId =
      process.env.NEXT_PUBLIC_WEBAUTHN_RP_ID?.trim() ||
      request.nextUrl.hostname;
    const requestRpId =
      request.nextUrl.hostname === configuredRpId ||
      request.nextUrl.hostname.endsWith(`.${configuredRpId}`)
        ? configuredRpId
        : request.nextUrl.hostname;

    if (body.action === 'request_extension') {
      if (body.milestoneIndex === undefined) {
        throw new DomainRuleError(
          'MISSING_MILESTONE',
          'Indica el hito para solicitar prórroga.',
          400
        );
      }
      const updated = await agreementService.requestMilestoneExtension({
        slug,
        actorAddress,
        milestoneIndex: Number(body.milestoneIndex),
        proposedDueDate: body.proposedDueDate || '',
        reason: body.reason || '',
        requireCryptographicProof: true,
        signedChallengeXdr: body.signedChallengeXdr,
        webAuthnProof: body.webAuthnProof,
        pendingDeployPayload: body.pendingDeployPayload,
        challengeIssuedAt: body.challengeIssuedAt,
        challengeMac: body.challengeMac,
        expectedOrigin: requestOrigin,
        expectedRpId: requestRpId,
      });
      return NextResponse.json(updated);
    }

    if (body.action === 'respond_extension') {
      if (
        !body.requestId ||
        (body.decision !== 'accepted' && body.decision !== 'rejected')
      ) {
        throw new DomainRuleError(
          'INVALID_EXTENSION_DECISION',
          'Selecciona aceptar o rechazar la solicitud de prórroga.',
          400
        );
      }
      const updated = await agreementService.respondMilestoneExtension({
        slug,
        actorAddress,
        requestId: body.requestId,
        decision: body.decision,
        requireCryptographicProof: true,
        signedChallengeXdr: body.signedChallengeXdr,
        webAuthnProof: body.webAuthnProof,
        pendingDeployPayload: body.pendingDeployPayload,
        challengeIssuedAt: body.challengeIssuedAt,
        challengeMac: body.challengeMac,
        expectedOrigin: requestOrigin,
        expectedRpId: requestRpId,
      });
      return NextResponse.json(updated);
    }

    if (body.action === 'cancel_unfunded') {
      const updated = await agreementService.cancelUnfundedAgreement({
        slug,
        actorAddress,
        reason: body.reason,
        requireCryptographicProof: true,
        signedChallengeXdr: body.signedChallengeXdr,
        webAuthnProof: body.webAuthnProof,
        pendingDeployPayload: body.pendingDeployPayload,
        challengeIssuedAt: body.challengeIssuedAt,
        challengeMac: body.challengeMac,
        expectedOrigin: requestOrigin,
        expectedRpId: requestRpId,
      });
      return NextResponse.json(updated);
    }

    throw new DomainRuleError(
      'UNKNOWN_EXTENSION_ACTION',
      'Acción no soportada.',
      400
    );
  } catch (error) {
    return handleApiError(error);
  }
}
