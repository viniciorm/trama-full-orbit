import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforceRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    enforceRateLimit({
      bucket: 'agreements:accept',
      identifier: ip,
      maxRequests: 15,
      windowMs: 5 * 60_000,
    });
    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 8_192);
    const body = JSON.parse(rawBody) as { providerAddress?: string };
    const updated = await agreementService.acceptAgreement(
      slug,
      body.providerAddress?.trim() || ''
    );
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
