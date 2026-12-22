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
      bucket: 'agreements:accept-challenge',
      identifier: ip,
      maxRequests: 25,
      windowMs: 5 * 60_000,
    });
    const { slug } = await context.params;
    const actorAddress =
      request.nextUrl.searchParams.get('address')?.trim() || '';
    const challenge = await agreementService.buildAcceptanceChallenge({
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
      bucket: 'agreements:accept',
      identifier: ip,
      maxRequests: 15,
      windowMs: 5 * 60_000,
    });
    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 49_152);
    const body = JSON.parse(rawBody) as {
      providerAddress?: string;
      counterpartyAddress?: string;
      signedChallengeXdr?: string;
      pendingDeployPayload?: {
        func: string;
        auth: string[];
      };
      webAuthnProof?: {
        kind: 'webauthn_p256';
        credentialId: string;
        authenticatorData: string;
        clientDataJSON: string;
        signature: string;
      };
      challengeIssuedAt?: number;
      challengeMac?: string;
    };
    const actor =
      body.counterpartyAddress?.trim() || body.providerAddress?.trim() || '';
    const originHeader = request.headers.get('origin') || request.nextUrl.origin;
    const expectedRpId =
      process.env.NEXT_PUBLIC_WEBAUTHN_RP_ID?.trim() ||
      request.nextUrl.hostname;
    const updated = await agreementService.acceptAgreement(slug, actor, {
      signedChallengeXdr: body.signedChallengeXdr,
      webAuthnProof: body.webAuthnProof,
      pendingDeployPayload: body.pendingDeployPayload,
      challengeIssuedAt: body.challengeIssuedAt,
      challengeMac: body.challengeMac,
      expectedOrigin: originHeader,
      expectedRpId:
        request.nextUrl.hostname === expectedRpId ||
        request.nextUrl.hostname.endsWith(`.${expectedRpId}`)
          ? expectedRpId
          : request.nextUrl.hostname,
      clientIp: ip,
      requireCryptographicProof: true,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
