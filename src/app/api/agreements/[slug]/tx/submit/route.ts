import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = extractClientIp(request);
    await enforcePersistentRateLimit({
      bucket: 'agreements:tx-submit',
      identifier: ip,
      maxRequests: 30,
      windowMs: 60_000,
    });
    const { slug } = await context.params;
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 49_152);
    const body = JSON.parse(rawBody);
    const updated = await agreementService.confirmAndPersistSignedOperation({
      slug,
      actorAddress: body.actorAddress?.trim() || '',
      signedXdr: body.signedXdr || undefined,
      funcXdr: body.funcXdr || undefined,
      signedAuthEntriesXdr: Array.isArray(body.signedAuthEntriesXdr)
        ? body.signedAuthEntriesXdr
        : undefined,
      operationType: body.operationType,
      prepareToken: body.prepareToken,
      requirePrepareToken: true,
      predictedContractId: body.predictedContractId,
      invocationTargetContractId: body.invocationTargetContractId,
      adminAddress: body.adminAddress,
      resolverAddress: body.resolverAddress,
      milestoneIndex: body.milestoneIndex,
      pendingDisputeReason: body.pendingDisputeReason,
      pendingResolution: body.pendingResolution,
      pendingEvidence: body.pendingEvidence,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
