import { reflectorFxAdapter } from '@/adapters/fx/reflector-sep40-adapter';
import { resolveConfiguredTramaPlatformFee } from '@/core/domain/fees';
import { agreementService } from '@/core/services/agreement-service';
import { HomeLandingClient } from '@/components/home-landing-client';

export const dynamic = 'force-dynamic';

const SHOWCASE_COMPLETED_SLUG = 'encuentro-escenico-gam-a1f8de';
const SHOWCASE_CUSTODY_SLUG = 'feria-diseno-barrio-italia-1a0314';

export default async function HomePage() {
  const [fxSnapshot, recentAgreements] = await Promise.all([
    reflectorFxAdapter.getMultiCurrencySnapshot().catch(() => null),
    agreementService.listRecentAgreements(10).catch(() => []),
  ]);

  const completedDemo =
    recentAgreements.find((a) => a.slug === SHOWCASE_COMPLETED_SLUG) ??
    recentAgreements.find((a) => a.isDemo && a.status === 'completed') ??
    null;

  const activeCustodyDemo =
    recentAgreements.find((a) => a.slug === SHOWCASE_CUSTODY_SLUG) ??
    recentAgreements.find(
      (a) =>
        a.isDemo &&
        (a.status === 'milestone_1_released' || a.status === 'funded_active')
    ) ??
    null;

  const configuredFee = resolveConfiguredTramaPlatformFee();

  return (
    <HomeLandingClient
      initialFxSnapshot={fxSnapshot}
      recentAgreements={recentAgreements}
      activeCustodyDemo={activeCustodyDemo}
      completedDemo={completedDemo}
      configuredPlatformFeePercent={configuredFee.percent}
    />
  );
}
