import { NextRequest, NextResponse } from 'next/server';
import {
  buildEnableUsdcTrustlineXdr,
  buildTestnetDexUsdcSwapXdr,
  creditTestnetUsdcFromIsolatedTreasury,
  fundTestnetAccountWithFriendbot,
  inspectTestnetAccount,
  submitClassicHorizonTx,
} from '@/adapters/stellar/testnet-account-helper';
import {
  DomainRuleError,
  isValidClassicStellarAddress,
  isValidStellarAddress,
} from '@/core/domain/state-machine';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const address = request.nextUrl.searchParams.get('address')?.trim() || '';
    if (!isValidStellarAddress(address)) {
      throw new DomainRuleError(
        'INVALID_ADDRESS',
        'Dirección Stellar inválida (se espera G... o Smart Account C...).',
        400
      );
    }
    const readiness = await inspectTestnetAccount(address);
    return NextResponse.json({ readiness });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'testnet:faucet',
      identifier: ip,
      maxRequests: 10,
      windowMs: 60_000,
      message:
        'Límite temporal del asistente de preparación Testnet alcanzado. Espera un minuto antes de solicitar nuevamente.',
    });

    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 16_384);
    const body = JSON.parse(rawBody) as {
      action:
        | 'friendbot'
        | 'prepare_trustline'
        | 'prepare_usdc_swap'
        | 'submit_classic_tx'
        | 'testnet_treasury_topup';
      address?: string;
      targetUsdcAmount?: string;
      signedXdr?: string;
    };

    if (body.action === 'submit_classic_tx') {
      if (!body.signedXdr) {
        throw new DomainRuleError('MISSING_XDR', 'Falta transacción firmada.', 400);
      }
      const expectedAddr = body.address?.trim() || undefined;
      if (expectedAddr && !isValidClassicStellarAddress(expectedAddr)) {
        throw new DomainRuleError(
          'INVALID_ADDRESS',
          'Dirección Stellar inválida.',
          400
        );
      }
      const result = await submitClassicHorizonTx(body.signedXdr, expectedAddr);
      const readiness = expectedAddr
        ? await inspectTestnetAccount(expectedAddr)
        : null;
      return NextResponse.json({ result, readiness });
    }

    if (body.action === 'testnet_treasury_topup') {
      const address = body.address?.trim() || '';
      if (!isValidStellarAddress(address)) {
        throw new DomainRuleError(
          'INVALID_ADDRESS',
          'Dirección Stellar inválida para recarga USDC Testnet.',
          400
        );
      }
      const topup = await creditTestnetUsdcFromIsolatedTreasury(
        address,
        body.targetUsdcAmount || '5'
      );
      const readiness = await inspectTestnetAccount(address);
      return NextResponse.json({ topup, readiness });
    }

    const address = body.address?.trim() || '';
    if (!isValidClassicStellarAddress(address)) {
      throw new DomainRuleError(
        'INVALID_ADDRESS',
        'Dirección Stellar G... inválida para operación clásica Horizon.',
        400
      );
    }

    if (body.action === 'friendbot') {
      await fundTestnetAccountWithFriendbot(address);
      const readiness = await inspectTestnetAccount(address);
      return NextResponse.json({ readiness });
    }

    if (body.action === 'prepare_trustline') {
      await fundTestnetAccountWithFriendbot(address);
      const unsignedXdr = await buildEnableUsdcTrustlineXdr(address);
      return NextResponse.json({ unsignedXdr });
    }

    if (body.action === 'prepare_usdc_swap') {
      await fundTestnetAccountWithFriendbot(address);
      const unsignedXdr = await buildTestnetDexUsdcSwapXdr(
        address,
        body.targetUsdcAmount || '5'
      );
      return NextResponse.json({ unsignedXdr });
    }

    throw new DomainRuleError('UNKNOWN_ACTION', 'Acción no reconocida.', 400);
  } catch (error) {
    return handleApiError(error);
  }
}
