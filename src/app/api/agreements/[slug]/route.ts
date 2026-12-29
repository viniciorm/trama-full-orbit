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
    const viewer = request.nextUrl.searchParams.get('viewer');
    const organizerAccessToken = request.headers.get(
      'x-trama-organizer-token'
    );
    const participantViewToken = request.headers.get(
      'x-trama-participant-token'
    );
    const view = await agreementService.getAgreementPublicView(slug, {
      viewerAddress: viewer,
      organizerAccessToken,
      participantViewToken,
    });

    let checkinQrDataUrl: string | null = null;
    if (view.organizerCheckinCredentials) {
      checkinQrDataUrl = await QRCode.toDataURL(
        view.organizerCheckinCredentials.qrToken,
        {
          margin: 1,
          width: 220,
          color: {
            dark: '#0f172a',
            light: '#ffffff',
          },
        }
      );
    }

    return NextResponse.json({
      ...view,
      checkinQrDataUrl,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
