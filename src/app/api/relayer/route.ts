import { NextRequest, NextResponse } from 'next/server';
import { ozRelayerService } from '@/adapters/stellar/oz-relayer-service';
import { DomainRuleError } from '@/core/domain/state-machine';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'relayer:preflight',
      identifier: ip,
      maxRequests: 40,
      windowMs: 60_000,
      message:
        'Límite temporal de consultas de patrocinio alcanzado. Espera unos segundos antes de reintentar.',
    });

    const action = request.nextUrl.searchParams.get('action')?.trim() || '';
    const contractId =
      request.nextUrl.searchParams.get('contractId')?.trim() || '';

    if (action === 'voucher_status') {
      const status =
        await ozRelayerService.getUsdcEgressVoucherStatus(contractId);
      return NextResponse.json({ ok: true, ...status });
    }

    if (action === 'preflight_usdc_egress') {
      const destination =
        request.nextUrl.searchParams.get('destination')?.trim() || '';
      const amountUsdc =
        request.nextUrl.searchParams.get('amountUsdc')?.trim() || '';
      const credentialId =
        request.nextUrl.searchParams.get('credentialId')?.trim() || undefined;

      const preflight = await ozRelayerService.preflightUsdcEgressSponsorship({
        contractId,
        destinationAddress: destination,
        amountUsdc,
        credentialId,
      });
      return NextResponse.json({ ok: true, ...preflight });
    }

    return NextResponse.json(
      {
        ok: false,
        code: 'INVALID_PREFLIGHT_ACTION',
        message:
          'Acción de pre-verificación no reconocida (usa voucher_status o preflight_usdc_egress).',
      },
      { status: 400 }
    );
  } catch (error) {
    if (error instanceof DomainRuleError) {
      return NextResponse.json(
        {
          ok: false,
          eligible: false,
          code: error.code,
          message: error.message,
        },
        { status: error.httpStatus }
      );
    }
    const msg =
      error instanceof Error
        ? error.message
        : 'No se pudo verificar la elegibilidad de patrocinio.';
    return NextResponse.json(
      {
        ok: false,
        eligible: false,
        code: 'PREFLIGHT_FAILED',
        message: msg,
      },
      { status: 422 }
    );
  }
}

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
