import { NextRequest, NextResponse } from 'next/server';
import { escrowPortAdapter } from '@/adapters/escrow/hybrid-trustless-work-adapter';
import { DomainRuleError } from '@/core/domain/state-machine';
import { agreementService } from '@/core/services/agreement-service';
import { handleApiError } from '@/lib/api-error';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const view = await agreementService.getAgreementPublicView(slug);
    if (!view.agreement.escrowContractId) {
      throw new DomainRuleError(
        'ESCROW_NOT_DEPLOYED',
        'El acuerdo aún no tiene contrato desplegado en Stellar Testnet.',
        404
      );
    }
    const onChainState = await escrowPortAdapter.getOnChainEscrowState(
      view.agreement.escrowContractId
    );
    return NextResponse.json({ onChainState });
  } catch (error) {
    return handleApiError(error);
  }
}
