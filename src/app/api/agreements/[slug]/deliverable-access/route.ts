import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'agreements:deliverable-access',
      identifier: ip,
      maxRequests: 15,
      windowMs: 5 * 60_000,
    });
    const { slug } = await context.params;
    const actorAddress =
      request.nextUrl.searchParams.get('address')?.trim() || '';
    const challenge = agreementService.buildDeliverableAccessChallenge({
      slug,
      actorAddress,
    });
    return NextResponse.json(challenge);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'agreements:deliverable-access',
      identifier: ip,
      maxRequests: 15,
      windowMs: 5 * 60_000,
    });
    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 16_384);
    const body = JSON.parse(rawBody) as {
      actorAddress?: string;
      signedChallengeXdr?: string;
      webAuthnProof?: {
        kind: 'webauthn_p256';
        credentialId: string;
        authenticatorData: string;
        clientDataJSON: string;
        signature: string;
      };
      pendingDeployPayload?: {
        func: string;
        auth: string[];
      } | null;
      challengeIssuedAt?: number;
      challengeMac?: string;
    };
    const originHeader = request.headers.get('origin') || request.nextUrl.origin;
    const expectedRpId =
      process.env.NEXT_PUBLIC_WEBAUTHN_RP_ID?.trim() ||
      request.nextUrl.hostname;
    const result =
      await agreementService.revealPrivateDeliverableWithChallenge({
        slug,
        actorAddress: body.actorAddress?.trim() || '',
        signedChallengeXdr: body.signedChallengeXdr?.trim() || '',
        webAuthnProof: body.webAuthnProof,
        pendingDeployPayload: body.pendingDeployPayload ?? null,
        challengeIssuedAt: body.challengeIssuedAt,
        challengeMac: body.challengeMac,
        expectedOrigin: originHeader,
        expectedRpId:
          request.nextUrl.hostname === expectedRpId ||
          request.nextUrl.hostname.endsWith(`.${expectedRpId}`)
            ? expectedRpId
            : request.nextUrl.hostname,
      });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
