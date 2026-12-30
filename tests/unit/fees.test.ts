import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TW_MAINNET_PROTOCOL_FEE_ADDRESS,
  TW_PROTOCOL_FEE_BPS,
  bpsToApiV2IntegerPercent,
  bpsToPercent,
  calculateDisputeResolutionBreakdown,
  calculateEscrowFeeBreakdown,
  formatFeePolicyParenthetical,
  getTrustlessWorkViewerUrl,
  isHistoricalStellarChileBaselineAgreement,
  percentToBps,
  resolveAgreementFeeRegime,
  resolveConfiguredTramaPlatformFee,
  sumNonNegativeUsdcAmounts,
} from '@/core/domain/fees';
import { resolveOfficialProtocolFeeAddress } from '@/adapters/escrow/trustless-work-v2-adapter';

describe('Platform & protocol fee conversions and Trustless Work fee invariants', () => {
  it('converts integer percentages to basis points and back without precision loss', () => {
    expect(percentToBps(0)).toBe(0);
    expect(percentToBps(1)).toBe(100);
    expect(percentToBps(5)).toBe(500);
    expect(percentToBps(99)).toBe(9900);

    expect(bpsToPercent(0)).toBe(0);
    expect(bpsToPercent(100)).toBe(1);
    expect(bpsToPercent(30)).toBe(0.3);
    expect(bpsToApiV2IntegerPercent(100)).toBe(1);
    expect(bpsToApiV2IntegerPercent(0)).toBe(0);
  });

  it('rejects out-of-range, non-finite, or fractional percentages for Core API v2', () => {
    // Prevents accidentally passing 100 bps (100) as 100%
    expect(() => percentToBps(100)).toThrow();
    expect(() => percentToBps(-1)).toThrow();
    expect(() => percentToBps(Number.NaN)).toThrow();
    expect(() => percentToBps(1.5)).toThrow(/porcentaje entero/);

    // Prevents silent truncation when converting non-100-multiple bps to API v2 integer %
    expect(() => bpsToApiV2IntegerPercent(150)).toThrow(/múltiplo exacto de 100/);
    expect(() => bpsToPercent(9975)).toThrow();
  });

  it('treats TRAMA_PLATFORM_FEE_PERCENT as configurable (including 0%) and marks test reference status', () => {
    const zeroFee = resolveConfiguredTramaPlatformFee({
      TRAMA_PLATFORM_FEE_PERCENT: '0',
    });
    expect(zeroFee.percent).toBe(0);
    expect(zeroFee.bps).toBe(0);
    expect(zeroFee.isTestReferenceValue).toBe(true);

    const twoPct = resolveConfiguredTramaPlatformFee({
      TRAMA_PLATFORM_FEE_PERCENT: '2',
    });
    expect(twoPct.percent).toBe(2);
    expect(twoPct.bps).toBe(200);

    const defaultRef = resolveConfiguredTramaPlatformFee({});
    expect(defaultRef.percent).toBe(0);
    expect(defaultRef.bps).toBe(0);
    expect(defaultRef.isTestReferenceValue).toBe(true);
  });

  it('matches Trustless Work calculator.rs 7-decimal stroop deductions (0.3% TW + configurable platform fee)', () => {
    expect(TW_PROTOCOL_FEE_BPS).toBe(30);
    expect(TW_MAINNET_PROTOCOL_FEE_ADDRESS).toBe(
      'GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN'
    );

    const m1 = calculateEscrowFeeBreakdown('0.40', 100);
    expect(m1.grossAmountUsdc).toBe('0.40');
    expect(m1.netReceiverUsdc).toBe('0.3948');

    const m2 = calculateEscrowFeeBreakdown('0.60', 100);
    expect(m2.netReceiverUsdc).toBe('0.5922');

    const zeroPlatform = calculateEscrowFeeBreakdown('100.00', 0);
    expect(zeroPlatform.protocolFeeUsdc).toBe('0.30');
    expect(zeroPlatform.platformFeeUsdc).toBe('0.00');
    expect(zeroPlatform.netReceiverUsdc).toBe('99.70');
  });

  it('never generates a random fallback account for Trustless Work protocol fees', () => {
    const prevTw = process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS;
    const prevTrama = process.env.TRAMA_TESTNET_PROTOCOL_FEE_ADDRESS;
    delete process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS;
    delete process.env.TRAMA_TESTNET_PROTOCOL_FEE_ADDRESS;

    try {
      expect(() => resolveOfficialProtocolFeeAddress(null)).toThrow(
        /nunca cuentas aleatorias/
      );
    } finally {
      if (prevTw !== undefined) process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS = prevTw;
      if (prevTrama !== undefined) {
        process.env.TRAMA_TESTNET_PROTOCOL_FEE_ADDRESS = prevTrama;
      }
    }
  });

  it('builds canonical Trustless Work Viewer deep links', () => {
    expect(
      getTrustlessWorkViewerUrl(
        'CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC',
        'testnet',
        'v2'
      )
    ).toBe(
      'https://viewer.trustlesswork.com/testnet/v2/CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC'
    );
  });

  it('distinguishes historical Stellar Chile v0.2.0-testnet baseline fees from new 0% Full Orbit operations and configurable test parameters', () => {
    expect(
      isHistoricalStellarChileBaselineAgreement({
        slug: 'encuentro-escenico-gam-a1f8de',
        isDemo: true,
        createdAt: '2026-12-20T03:09:37.017Z',
      })
    ).toBe(true);

    // Post-Dec-21 Full Orbit agreement must NEVER be misclassified as historical baseline
    expect(
      isHistoricalStellarChileBaselineAgreement({
        slug: 'cobertura-fotografica-evento-9577049cc66ca42f',
        isDemo: true,
        createdAt: '2026-12-30T00:34:00.000Z',
      })
    ).toBe(false);

    const zeroRegime = resolveAgreementFeeRegime({
      platformFeeBps: 0,
      slug: 'santiago-stage-summit-4ac1f43260a14e5a',
      isDemo: true,
      createdAt: '2026-12-28T22:42:17.661Z',
    });
    expect(zeroRegime).toBe('full_orbit_zero_trama_fee');
    expect(
      formatFeePolicyParenthetical({
        platformFeeBps: 0,
        regime: zeroRegime,
        locale: 'es',
      })
    ).toBe('Protocolo Trustless Work 0.3% · Comisión TRAMA 0%');
    expect(
      formatFeePolicyParenthetical({
        platformFeeBps: 0,
        regime: zeroRegime,
        locale: 'en',
      })
    ).toBe('Trustless Work protocol 0.3% · TRAMA fee 0%');

    const historicalRegime = resolveAgreementFeeRegime({
      platformFeeBps: 100,
      slug: 'encuentro-escenico-gam-a1f8de',
      isDemo: true,
      createdAt: '2026-12-20T03:09:37.017Z',
    });
    expect(historicalRegime).toBe('historical_stellar_chile_v020_baseline');
    expect(
      formatFeePolicyParenthetical({
        platformFeeBps: 100,
        regime: historicalRegime,
        locale: 'es',
      })
    ).toContain('parámetro histórico Stellar Chile (v0.2.0-testnet)');

    const customTestRegime = resolveAgreementFeeRegime({
      platformFeeBps: 100,
      slug: 'custom-test-run-20261230',
      isDemo: false,
      createdAt: '2026-12-30T01:00:00.000Z',
    });
    expect(customTestRegime).toBe('configurable_test_parameter');
    expect(
      formatFeePolicyParenthetical({
        platformFeeBps: 100,
        regime: customTestRegime,
        locale: 'es',
      })
    ).not.toContain('baseline param');
  });

  it('computes exact combined protocol + platform fees for dispute resolution across 0% and non-zero regimes', () => {
    const clientAddr = 'GANGG7WCOYHKUBBYVQXFC3Z5LUSKE2JDJPINSJMQVK3RKVWADMGVDNGZ';
    const providerAddr = 'GBZIA7JXVIO77HEDXCOW6GOF5QH65KVUWUKBVUYLZ76SILNZ23PW5WCG';

    const zeroSplit = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.50',
      clientAddress: clientAddr,
      providerAddress: providerAddr,
      distributions: [
        { recipientAddress: clientAddr, amountUsdc: '0.75' },
        { recipientAddress: providerAddr, amountUsdc: '0.75' },
      ],
      platformFeeBps: 0,
    });
    expect(zeroSplit.totalProtocolFeeUsdc).toBe('0.0045');
    expect(zeroSplit.totalPlatformFeeUsdc).toBe('0.00');
    expect(zeroSplit.totalCombinedFeeUsdc).toBe('0.0045');
    expect(
      zeroSplit.clientNetStroops +
        zeroSplit.providerNetStroops +
        zeroSplit.totalCombinedFeeStroops
    ).toBe(zeroSplit.milestoneGrossStroops);

    const onePctSplit = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.50',
      clientAddress: clientAddr,
      providerAddress: providerAddr,
      distributions: [
        { recipientAddress: clientAddr, amountUsdc: '0.75' },
        { recipientAddress: providerAddr, amountUsdc: '0.75' },
      ],
      platformFeeBps: 100,
    });
    expect(onePctSplit.totalProtocolFeeUsdc).toBe('0.0045');
    expect(onePctSplit.totalPlatformFeeUsdc).toBe('0.015');
    expect(onePctSplit.totalCombinedFeeUsdc).toBe('0.0195');
    expect(
      onePctSplit.clientNetStroops +
        onePctSplit.providerNetStroops +
        onePctSplit.totalCombinedFeeStroops
    ).toBe(onePctSplit.milestoneGrossStroops);

    // Zero-tolerant fee summation regression (prevents parseUsdcToStroops('0.00') throw when platform fee is 0%)
    expect(sumNonNegativeUsdcAmounts('0.0045', '0.00')).toBe('0.0045');
    expect(sumNonNegativeUsdcAmounts('0.00', '0.00')).toBe('0.00');
    expect(sumNonNegativeUsdcAmounts('0.0045', '0.015')).toBe('0.0195');
  });

  it('enforces approved public brand communication on landing and docs (no internal design premise slogan)', () => {
    const landingSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/home-landing-client.tsx'),
      'utf8'
    );
    const readmeSrc = fs.readFileSync(
      path.join(process.cwd(), 'README.md'),
      'utf8'
    );
    const productSrc = fs.readFileSync(
      path.join(process.cwd(), 'docs/PRODUCT.md'),
      'utf8'
    );

    for (const content of [landingSrc, readmeSrc, productSrc]) {
      expect(content.toLowerCase()).not.toContain('no vende blockchain');
      expect(content.toLowerCase()).not.toContain('sell blockchain');
    }

    expect(landingSrc).toContain(
      'Construimos confianza entre quienes trabajan juntos.'
    );
    expect(landingSrc).toContain(
      'Building trust between people who work together.'
    );
    expect(landingSrc).toContain(
      'La tecnología de Stellar permite proteger pagos, verificar evidencias y gestionar acuerdos de manera transparente, sin complicar la experiencia de las personas.'
    );
    expect(landingSrc).toContain(
      'Stellar technology enables protected payments, verifiable evidence and transparent agreements without complicating the user experience.'
    );
    expect(landingSrc).toContain('Built on Stellar. Designed for everyone.');
  });
});
