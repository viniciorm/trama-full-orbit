import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET() {
  try {
    const items = await agreementService.listRecentAgreements(12);
    return NextResponse.json({ agreements: items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'agreements:create',
      identifier: ip,
      maxRequests: 12,
      windowMs: 10 * 60_000,
      message:
        'Se alcanzó el límite temporal de creación de acuerdos desde tu conexión. Espera unos minutos antes de crear otro.',
    });
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 24_576);
    const body = JSON.parse(rawBody);
    const created = await agreementService.createAgreement(body);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
