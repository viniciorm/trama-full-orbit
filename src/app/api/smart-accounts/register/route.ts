import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import {
  readLiveSmartAccountWebAuthnSignersWithState,
  registerVerifiedSmartAccountBirth,
} from '@/adapters/stellar/smart-account-registry';
import {
  DomainRuleError,
  isSmartAccountContractAddress,
} from '@/core/domain/state-machine';
import { db, isDatabaseConfigured } from '@/db';
import { registeredSmartAccounts } from '@/db/schema';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const contractId =
      request.nextUrl.searchParams.get('contractId')?.trim() || '';
    if (!isSmartAccountContractAddress(contractId)) {
      throw new DomainRuleError(
        'INVALID_SMART_ACCOUNT',
        'Se requiere una dirección Smart Account C... válida.',
        400
      );
    }
    const live = await readLiveSmartAccountWebAuthnSignersWithState(contractId);
    let verifiedBirth: {
      birthWasmHash: string;
      creationTxHash: string;
      creationLedger: number;
      constructorArgsHash?: string;
    } | null = null;

    if (live.isDeployedOnChain && isDatabaseConfigured()) {
      const [row] = await db
        .select()
        .from(registeredSmartAccounts)
        .where(eq(registeredSmartAccounts.contractId, contractId))
        .limit(1);
      if (row?.creationTxHash && row.creationLedger) {
        verifiedBirth = {
          birthWasmHash: row.wasmHash,
          creationTxHash: row.creationTxHash,
          creationLedger: row.creationLedger,
          ...(row.birthConstructorArgsHash
            ? { constructorArgsHash: row.birthConstructorArgsHash }
            : {}),
        };
      }
    }

    return NextResponse.json({
      contractId,
      isDeployedOnChain: live.isDeployedOnChain,
      wasmHash: live.wasmHashHex,
      verifiedBirth,
      signers: live.signers.map((s) => ({
        contextRuleId: s.contextRuleId,
        ruleName: s.ruleName,
        validUntilLedger: s.validUntilLedger,
        credentialId: s.credentialIdBase64Url,
        credentialIdHex: s.credentialIdHex,
        publicKeyBase64Url: s.publicKeyBytes.toString('base64url'),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'smart-accounts:register',
      identifier: ip,
      maxRequests: 20,
      windowMs: 60_000,
    });

    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 16_384);
    const body = JSON.parse(rawBody) as {
      creationTxHash?: string;
      contractId?: string;
      secondaryCredentialId?: string;
      secondaryContextRuleId?: number;
    };

    const verifiedBirth = await registerVerifiedSmartAccountBirth({
      creationTxHash: body.creationTxHash || '',
      expectedContractId: body.contractId?.trim() || undefined,
      secondaryCredentialId: body.secondaryCredentialId?.trim() || undefined,
      secondaryContextRuleId: body.secondaryContextRuleId,
      clientIp: ip,
    });

    return NextResponse.json({ verifiedBirth });
  } catch (error) {
    return handleApiError(error);
  }
}
