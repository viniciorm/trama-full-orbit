import { NextRequest, NextResponse } from 'next/server';
import { getAvailablePoolCSponsorBalanceStroops } from '@/adapters/stellar/oz-relayer-service';
import { getRegistryRpcCallStats } from '@/adapters/stellar/smart-account-registry';
import { getEconomicDiagnosticsSnapshot } from '@/adapters/stellar/soroban-economics-guard';
import { handleApiError } from '@/lib/api-error';
import { verifyDiagnosticsAuthorization } from '@/lib/diagnostics-auth';
import {
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'diagnostics:economics',
      identifier: ip,
      maxRequests: 20,
      windowMs: 60_000,
    });

    // Ola 3 Section 12: Protect treasury & sponsorship diagnostics from public exposure
    verifyDiagnosticsAuthorization(request.headers);

    const [snapshot, poolCBalanceStroops] = await Promise.all([
      getEconomicDiagnosticsSnapshot(),
      getAvailablePoolCSponsorBalanceStroops(),
    ]);

    return NextResponse.json({
      ...snapshot,
      registryRpcStats: getRegistryRpcCallStats(),
      poolCVault: {
        availableSponsorBalanceStroops: poolCBalanceStroops.toString(),
        availableSponsorBalanceXlm: (
          Number(poolCBalanceStroops) / 1e7
        ).toFixed(7),
        activeReservedStroops:
          snapshot.circuitBreaker.activeReservedPoolCStroops,
        activeReservedXlm: (
          Number(snapshot.circuitBreaker.activeReservedPoolCStroops) / 1e7
        ).toFixed(7),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
