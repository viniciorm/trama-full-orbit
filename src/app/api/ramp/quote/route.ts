import { NextRequest, NextResponse } from 'next/server';
import {
  KOYWE_SUPPORTED_LATAM_CORRIDORS,
  koyweRampAdapter,
} from '@/adapters/ramp/koywe-ramp-adapter';
import { DomainRuleError } from '@/core/domain/state-machine';
import type { RampDirection, RampQuoteRequest } from '@/core/ports/ramp-port';
import { handleApiError } from '@/lib/api-error';
import { enforcePersistentRateLimit, extractClientIp } from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'ramp:indicative-quote',
      identifier: ip,
      maxRequests: 30,
      windowMs: 60_000,
    });

    const rawDirection =
      request.nextUrl.searchParams.get('direction')?.trim() || 'onramp';
    const normalizedDirection =
      rawDirection === 'on_ramp'
        ? 'onramp'
        : rawDirection === 'off_ramp'
          ? 'offramp'
          : rawDirection;
    if (normalizedDirection !== 'onramp' && normalizedDirection !== 'offramp') {
      throw new DomainRuleError(
        'INVALID_RAMP_DIRECTION',
        'Dirección de rampa inválida (usa onramp u offramp).',
        400
      );
    }
    const direction: RampDirection = normalizedDirection;

    const fiatParam =
      request.nextUrl.searchParams.get('fiat')?.trim().toUpperCase() || 'CLP';
    if (!(fiatParam in KOYWE_SUPPORTED_LATAM_CORRIDORS)) {
      throw new DomainRuleError(
        'KOYWE_CORRIDOR_UNSUPPORTED',
        `Moneda fiduciaria no habilitada en Koywe Crypto API para USDC Stellar: ${fiatParam}.`,
        400
      );
    }
    const fiatCurrency = fiatParam as RampQuoteRequest['fiatCurrency'];

    const amountRaw = Number(
      request.nextUrl.searchParams.get('amount')?.trim() || '0'
    );
    const address = request.nextUrl.searchParams.get('address')?.trim() || null;
    const capabilities = await koyweRampAdapter.getCapabilities();
    const addressCompatibility = address
      ? koyweRampAdapter.checkStellarAddressCompatibility(address, direction)
      : null;

    if (!amountRaw) {
      return NextResponse.json({
        capabilities,
        addressCompatibility,
      });
    }

    const quote = await koyweRampAdapter.getIndicativeQuote({
      direction,
      fiatCurrency,
      amountIn: amountRaw,
    });

    return NextResponse.json({
      capabilities,
      quote,
      addressCompatibility,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
