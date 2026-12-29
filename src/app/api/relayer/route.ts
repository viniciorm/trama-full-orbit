import { NextRequest, NextResponse } from 'next/server';
import { ozRelayerService } from '@/adapters/stellar/oz-relayer-service';
import { DomainRuleError } from '@/core/domain/state-machine';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'relayer:submit',
      identifier: ip,
      maxRequests: 25,
      windowMs: 60_000,
      message:
        'Límite temporal del servicio de patrocinio de comisiones alcanzado. Espera unos segundos antes de reintentar.',
    });

    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 65_536);
    const body = JSON.parse(rawBody) as {
      func?: string;
      auth?: string[];
    };

    if (!body.func || typeof body.func !== 'string') {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_PARAMS',
          message: 'El Relayer de TRAMA requiere un payload { func, auth } válido.',
        },
        { status: 400 }
      );
    }

    const receipt = await ozRelayerService.sponsorAndSubmitFuncAuth({
      funcXdr: body.func,
      authEntriesXdr: Array.isArray(body.auth) ? body.auth : [],
      callerContext: 'public_http',
      clientIp: ip,
    });

    return NextResponse.json({
      success: true,
      data: {
        hash: receipt.txHash,
        ledger: receipt.ledger,
        status: 'SUCCESS',
        providerUsed: receipt.providerUsed,
        poolUsed: receipt.poolUsed,
        feeChargedStroops: receipt.feeChargedStroops,
        failoverTriggered: Boolean(receipt.failoverTriggered),
      },
    });
  } catch (error) {
    if (error instanceof DomainRuleError) {
      console.warn(`[relayer] rejected ${error.code}: ${error.message}`);
      return NextResponse.json(
        {
          success: false,
          code: error.code,
          message: error.message,
        },
        { status: error.httpStatus }
      );
    }
    const msg =
      error instanceof Error
        ? error.message
        : 'Error interno al patrocinar la operación en Stellar Testnet.';
    return NextResponse.json(
      {
        success: false,
        code: 'ONCHAIN_FAILED',
        message: msg,
      },
      { status: 422 }
    );
  }
}
