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
    assertMaxPayloadBytes(rawBody, 16_384);
    const body = JSON.parse(rawBody) as {
      providerAddress?: string;
      counterpartyAddress?: string;
      signedChallengeXdr?: string;
    };
    const actor =
      body.counterpartyAddress?.trim() || body.providerAddress?.trim() || '';
    const updated = await agreementService.acceptAgreement(slug, actor, {
      signedChallengeXdr: body.signedChallengeXdr,
      requireCryptographicProof: true,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
