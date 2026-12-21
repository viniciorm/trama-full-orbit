import { describe, expect, it } from 'vitest';
import {
  TW_MAINNET_PROTOCOL_FEE_ADDRESS,
  TW_PROTOCOL_FEE_BPS,
  bpsToApiV2IntegerPercent,
  bpsToPercent,
  calculateEscrowFeeBreakdown,
  getTrustlessWorkViewerUrl,
  percentToBps,
  resolveConfiguredTramaPlatformFee,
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
    expect(defaultRef.percent).toBe(1);
    expect(defaultRef.bps).toBe(100);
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
});
