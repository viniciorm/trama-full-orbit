import { NextRequest, NextResponse } from 'next/server';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';

export async function GET() {
  try {
    const items = await agreementService.listRecentAgreements(12);
    return NextResponse.json({ agreements: items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const created = await agreementService.createAgreement(body);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
