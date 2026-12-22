import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  SMART_BRIEF_TEMPLATES,
  computeConsistentMilestoneAmounts,
  getSmartBriefTemplate,
} from '@/core/domain/smart-brief-templates';
import {
  DomainRuleError,
  assertCanSubmitMilestoneEvidence,
  computeAgreementGuidance,
  parseUsdcToStroops,
  type MilestoneStateSnapshot,
} from '@/core/domain/state-machine';
import {
  VERIFIED_REFLECTOR_CURRENCIES,
  type FxCurrencyQuote,
  type MultiCurrencyFxSnapshot,
  type ReferenceCurrencyCode,
} from '@/core/ports/fx-rate-port';
import { agreementService } from '@/core/services/agreement-service';
import { verifyDiagnosticsAuthorization } from '@/lib/diagnostics-auth';
import {
  formatReferenceCurrencyAmount,
  translateRecoverableError,
} from '@/lib/i18n';

function buildMockQuote(
  code: ReferenceCurrencyCode,
  unitsPerUsd: number,
  koyweCorridorSupported: boolean
): FxCurrencyQuote {
  return {
    base: 'USD',
    quote: code,
    unitsPerUsd,
    usdPerUnit: 1 / unitsPerUsd,
    oracleTimestamp: 1797969600,
    updatedAtIso: new Date().toISOString(),
    ageSeconds: 12,
    source: 'Reflector SEP-40 FX Pulse',
    contractId: 'CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC',
    koyweCorridorSupported,
  };
}

describe('Ola 3 — Smart Brief Templates, N-Milestone Engine, Reflector Currencies, i18n Recovery & Diagnostics Auth', () => {
  it('validates all 6 Smart Brief templates have 100% percentage sum and exact stroop-consistent USDC splits', () => {
    expect(SMART_BRIEF_TEMPLATES.length).toBe(6);

    for (const tpl of SMART_BRIEF_TEMPLATES) {
      expect(tpl.milestones.length).toBeGreaterThanOrEqual(2);
      expect(tpl.milestones.length).toBeLessThanOrEqual(5);

      const pctSum = tpl.milestones.reduce((acc, m) => acc + m.percent, 0);
      expect(pctSum).toBe(100);

      for (const testBudget of [
        '1.00',
        '2.50',
        '99.99',
        tpl.recommendedRealBudgetUsdc,
      ]) {
        const amounts = computeConsistentMilestoneAmounts(
          testBudget,
          tpl.milestones.map((m) => m.percent)
        );
        expect(amounts.length).toBe(tpl.milestones.length);
        const sumStroops = amounts.reduce(
          (acc, val) => acc + parseUsdcToStroops(val),
          0n
        );
        expect(sumStroops).toBe(parseUsdcToStroops(testBudget));
      }
    }

    // Verify 3 priority P1 templates explicitly
    expect(getSmartBriefTemplate('event_photography').milestones.length).toBe(2);
    expect(
      getSmartBriefTemplate('software_development').milestones.length
    ).toBe(3);
    expect(getSmartBriefTemplate('technical_services').milestones.length).toBe(
      3
    );
  });

  it('enforces sequential execution and bilingual guidance across 3-milestone agreements', () => {
    const client = Keypair.random().publicKey();
    const provider = Keypair.random().publicKey();

    const agreement = {
      status: 'funded_active' as const,
      clientAddress: client,
      providerAddress: provider,
      totalAmountUsdc: '300.00',
      escrowContractId:
        'CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU',
    };

    const milestones3: MilestoneStateSnapshot[] = [
      {
        index: 0,
        title: 'Milestone 1 · Technical Visit',
        amountUsdc: '75.00',
        status: 'pending',
        verificationType: 'checkin_pin_qr',
      },
      {
        index: 1,
        title: 'Milestone 2 · Installation',
        amountUsdc: '150.00',
        status: 'pending',
        verificationType: 'deliverable_evidence',
      },
      {
        index: 2,
        title: 'Milestone 3 · Final Handover',
        amountUsdc: '75.00',
        status: 'pending',
        verificationType: 'deliverable_evidence',
      },
    ];

    // Cannot skip from M1 to M3
    expect(() =>
      assertCanSubmitMilestoneEvidence(agreement, milestones3, 2, provider)
    ).toThrowError(DomainRuleError);

    const gInitial = computeAgreementGuidance(agreement, milestones3);
    expect(gInitial.inCustodyUsdc).toBe('300.00');
    expect(gInitial.completedMilestonesCount).toBe(0);
    expect(gInitial.totalMilestonesCount).toBe(3);
    expect(gInitial.nextStepTitleEn).toContain('Milestone 1');

    // Release M1 and M2, verify M3 guidance
    milestones3[0] = { ...milestones3[0], status: 'released' };
    milestones3[1] = { ...milestones3[1], status: 'released' };
    const partialAgreement = {
      ...agreement,
      status: 'milestone_1_released' as const,
    };

    const gAfterTwo = computeAgreementGuidance(partialAgreement, milestones3);
    expect(gAfterTwo.releasedUsdc).toBe('225.00');
    expect(gAfterTwo.inCustodyUsdc).toBe('75.00');
    expect(gAfterTwo.completedMilestonesCount).toBe(2);
    expect(gAfterTwo.responsibleRole).toBe('prestador');
    expect(gAfterTwo.nextStepTitleEn).toContain('Milestone 3');

    // Provider can now submit M3
    expect(() =>
      assertCanSubmitMilestoneEvidence(
        partialAgreement,
        milestones3,
        2,
        provider
      )
    ).not.toThrow();
  });

  it('formats all 8 verified Reflector currencies independently of ES/EN UI language', () => {
    expect(VERIFIED_REFLECTOR_CURRENCIES).toEqual([
      'CLP',
      'USD',
      'EUR',
      'ARS',
      'BRL',
      'MXN',
      'COP',
      'PEN',
    ]);

    const mockSnapshot: MultiCurrencyFxSnapshot = {
      settlementAsset: 'USDC',
      oracleName: 'Reflector SEP-40 FX Pulse',
      contractId: 'CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC',
      fetchedAtIso: new Date().toISOString(),
      supportedCurrencies: [...VERIFIED_REFLECTOR_CURRENCIES],
      disclaimers: { es: 'Referencia', en: 'Reference' },
      quotes: {
        CLP: buildMockQuote('CLP', 1017.2, true),
        USD: buildMockQuote('USD', 1, false),
        EUR: buildMockQuote('EUR', 0.93, false),
        ARS: buildMockQuote('ARS', 1627.5, true),
        BRL: buildMockQuote('BRL', 5.65, true),
        MXN: buildMockQuote('MXN', 19.96, true),
        COP: buildMockQuote('COP', 3476.2, true),
        PEN: buildMockQuote('PEN', 3.47, true),
      },
    };

    // English UI + CLP currency (independent selection!)
    const enClp = formatReferenceCurrencyAmount(100, 'CLP', mockSnapshot, 'en');
    expect(enClp).toContain('CLP');
    expect(enClp).toContain('101.720');

    // Spanish UI + EUR currency (independent selection!)
    const esEur = formatReferenceCurrencyAmount(100, 'EUR', mockSnapshot, 'es');
    expect(esEur).toContain('€');
    expect(esEur).toContain('EUR');
  });

  it('translates technical errors into human recovery instructions in ES and EN', () => {
    const lowUsdcEn = translateRecoverableError(
      new Error('INSUFFICIENT_USDC_BALANCE: 0.00 USDC'),
      'en'
    );
    expect(lowUsdcEn.canTopupTestnetUsdc).toBe(true);
    expect(lowUsdcEn.title).toContain('Insufficient Testnet USDC');

    const selfDealEs = translateRecoverableError(
      new Error('SELF_DEALING_FORBIDDEN'),
      'es'
    );
    expect(selfDealEs.title).toContain('cuenta distinta');
  });

  it('protects /api/diagnostics/economics from unauthenticated public exposure (Section 12)', () => {
    const secretToken = 'trama-internal-diagnostics-secret-2026';

    expect(() =>
      verifyDiagnosticsAuthorization(new Headers(), '')
    ).toThrowError(DomainRuleError);

    expect(() =>
      verifyDiagnosticsAuthorization(new Headers(), secretToken)
    ).toThrowError(/Autorización requerida/);

    expect(() =>
      verifyDiagnosticsAuthorization(
        new Headers({ Authorization: 'Bearer wrong-secret-token-value' }),
        secretToken
      )
    ).toThrowError(/inválida/);

    expect(() =>
      verifyDiagnosticsAuthorization(
        new Headers({ Authorization: `Bearer ${secretToken}` }),
        secretToken
      )
    ).not.toThrow();
  });

  it('resolves curated read-only public showcase slugs even when database has zero seeded demo rows', async () => {
    const showcaseView = await agreementService.getAgreementPublicView(
      'feria-diseno-barrio-italia-1a0314'
    );
    expect(showcaseView.agreement.slug).toBe(
      'feria-diseno-barrio-italia-1a0314'
    );
    expect(showcaseView.agreement.isDemo).toBe(true);
    expect(showcaseView.milestones.length).toBe(2);
  });
});
