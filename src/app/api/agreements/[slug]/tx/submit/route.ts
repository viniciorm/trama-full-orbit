import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = await request.json();
    const updated = await agreementService.confirmAndPersistSignedOperation({
      slug,
      actorAddress: body.actorAddress?.trim() || '',
      signedXdr: body.signedXdr || '',
      operationType: body.operationType,
      predictedContractId: body.predictedContractId,
      invocationTargetContractId: body.invocationTargetContractId,
      adminAddress: body.adminAddress,
      resolverAddress: body.resolverAddress,
      milestoneIndex: body.milestoneIndex,
      pendingEvidence: body.pendingEvidence,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
