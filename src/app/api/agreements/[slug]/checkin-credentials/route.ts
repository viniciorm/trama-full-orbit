import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const actorAddress =
      request.nextUrl.searchParams.get('address')?.trim() || '';
    const challenge = agreementService.buildOrganizerRevealChallenge({
      slug,
      actorAddress,
    });
    return NextResponse.json(challenge);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = (await request.json()) as {
      actorAddress?: string;
      signedChallengeXdr?: string;
    };
    const result =
      await agreementService.revealOrganizerCheckinCredentialsWithChallenge({
        slug,
        actorAddress: body.actorAddress?.trim() || '',
        signedChallengeXdr: body.signedChallengeXdr?.trim() || '',
      });

    const checkinQrDataUrl = await QRCode.toDataURL(
      result.organizerCheckinCredentials.qrToken,
      {
        margin: 1,
        width: 220,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      }
    );

    return NextResponse.json({
      ...result,
      checkinQrDataUrl,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
