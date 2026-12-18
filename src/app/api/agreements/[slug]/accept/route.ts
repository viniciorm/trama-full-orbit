import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = (await request.json()) as { providerAddress?: string };
    const updated = await agreementService.acceptAgreement(
      slug,
      body.providerAddress?.trim() || ''
    );
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
