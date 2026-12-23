import { NextRequest, NextResponse } from 'next/server';
import { reflectorFxAdapter } from '@/adapters/fx/reflector-sep40-adapter';
import { koyweRampAdapter } from '@/adapters/ramp/koywe-ramp-adapter';
import { resolveConfiguredTramaPlatformFee } from '@/core/domain/fees';
import {
  VERIFIED_REFLECTOR_CURRENCIES,
  type ReferenceCurrencyCode,
} from '@/core/ports/fx-rate-port';

export async function GET(request: NextRequest) {
  const requestedRaw = (
    request.nextUrl.searchParams.get('currency') || 'CLP'
  )
    .trim()
    .toUpperCase();
  const selectedCurrency: ReferenceCurrencyCode = (
    VERIFIED_REFLECTOR_CURRENCIES as readonly string[]
  ).includes(requestedRaw)
    ? (requestedRaw as ReferenceCurrencyCode)
    : 'CLP';

  const [fxSnapshot, rampCapabilities] = await Promise.all([
    reflectorFxAdapter.getMultiCurrencySnapshot(),
    koyweRampAdapter.getCapabilities(),
  ]);

  const clpQuote = fxSnapshot.quotes.CLP;
  const activeQuote = fxSnapshot.quotes[selectedCurrency] || clpQuote;

  return NextResponse.json({
    fxReference: {
      base: 'USD',
      quote: 'CLP',
      clpPerUsd: clpQuote.unitsPerUsd,
      usdPerClp: clpQuote.usdPerUnit,
      oracleTimestamp: clpQuote.oracleTimestamp,
      source: clpQuote.source,
      contractId: clpQuote.contractId,
      readOnlyDisclaimer: fxSnapshot.disclaimers.es,
    },
    selectedCurrency,
    selectedQuote: activeQuote,
    fxSnapshot,
    rampCapabilities,
    configuredFeePolicy: resolveConfiguredTramaPlatformFee(),
  });
}
