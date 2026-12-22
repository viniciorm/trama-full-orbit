import { Keypair, MuxedAccount, Account, StrKey } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { KoyweRampAdapter } from '@/adapters/ramp/koywe-ramp-adapter';

/**
 * CONTRACTUAL TEST FIXTURES (Explicitly labeled per Full Orbit Section 9):
 * These fixtures mirror verified responses from `https://api.koywe.com/rest/token-currencies/USDC%20Stellar`
 * and `POST https://api.koywe.com/rest/quotes` (`executable: false`) solely to test
 * `KoyweRampAdapter` logic deterministically without executing live fiat orders.
 */
const KOYWE_CONTRACTUAL_FIXTURES = {
  tokenCurrencyUsdcStellar: {
    _id: '668811fe841be698910f0140',
    symbol: 'USDC Stellar',
    name: 'USD Coin (Stellar)',
  },
  indicativeOnRampClpToUsdc: {
    amountIn: 300_000,
    amountOut: 289.713979,
    exchangeRate: 1017.02,
    koyweFee: 5_355,
    networkFee: 0,
  },
  indicativeOffRampUsdcToClp: {
    amountIn: 300,
    amountOut: 296_115,
    exchangeRate: 1004.99,
    koyweFee: 5.355,
    networkFee: 0,
  },
};

describe('KoyweRampAdapter behind RampPort (contractual fixtures & CAP-0067 address checks)', () => {
  it('verifies CLP <-> USDC Stellar indicative quotes and enforces non-executable boundaries', async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes('/token-currencies/')) {
        return new Response(
          JSON.stringify(KOYWE_CONTRACTUAL_FIXTURES.tokenCurrencyUsdcStellar),
          { status: 200 }
        );
      }
      if (url.endsWith('/quotes')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as {
          symbolIn: string;
          symbolOut: string;
          executable: boolean;
        };
        expect(parsed.executable).toBe(false);
        const payload =
          parsed.symbolIn === 'CLP'
            ? KOYWE_CONTRACTUAL_FIXTURES.indicativeOnRampClpToUsdc
            : KOYWE_CONTRACTUAL_FIXTURES.indicativeOffRampUsdcToClp;
        return new Response(JSON.stringify(payload), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    const adapter = new KoyweRampAdapter(
      'https://api.koywe.com/rest',
      mockFetch
    );

    const capabilities = await adapter.getCapabilities();
    expect(capabilities.chileClpSupported).toBe(true);
    expect(capabilities.sandboxHealthy).toBe(true);
    expect(capabilities.supportedPaymentMethods?.CLP).toEqual([
      'KHIPU',
      'WIRECL',
    ]);

    const onRamp = await adapter.getIndicativeQuote({
      direction: 'onramp',
      fiatCurrency: 'CLP',
      amountIn: 300_000,
    });
    expect(onRamp.executable).toBe(false);
    expect(onRamp.symbolIn).toBe('CLP');
    expect(onRamp.symbolOut).toBe('USDC Stellar');
    expect(onRamp.amountOut).toBeCloseTo(289.713979, 5);
    expect(onRamp.providerFee).toBe(5_355);
    expect(onRamp.providerFeeCurrency).toBe('CLP');

    const offRamp = await adapter.getIndicativeQuote({
      direction: 'offramp',
      fiatCurrency: 'CLP',
      amountIn: 300,
    });
    expect(offRamp.executable).toBe(false);
    expect(offRamp.symbolIn).toBe('USDC Stellar');
    expect(offRamp.symbolOut).toBe('CLP');
    expect(offRamp.amountOut).toBe(296_115);

    // Rejects out-of-range CLP limits (< 1,000 CLP or > 8,500,000 CLP)
    await expect(
      adapter.getIndicativeQuote({
        direction: 'onramp',
        fiatCurrency: 'CLP',
        amountIn: 500,
      })
    ).rejects.toThrow(/1000 y 8500000/);
  });

  it('distinguishes classic G..., muxed M..., and Soroban Smart Account C... compatibility accurately', () => {
    const adapter = new KoyweRampAdapter();
    const gAddr = Keypair.random().publicKey();
    const mAddr = new MuxedAccount(new Account(gAddr, '1'), '987654321').accountId();
    const cAddr = StrKey.encodeContract(Buffer.alloc(32, 0xab));

    const gCompat = adapter.checkStellarAddressCompatibility(gAddr, 'onramp');
    expect(gCompat.addressKind).toBe('classic_g');
    expect(gCompat.directlySupported).toBe(true);
    expect(gCompat.requiresClassicTrustline).toBe(true);

    const mCompat = adapter.checkStellarAddressCompatibility(mAddr, 'offramp');
    expect(mCompat.addressKind).toBe('muxed_m');
    expect(mCompat.directlySupported).toBe(true);
    expect(mCompat.memoRequirement).toBe('muxed_cap0067_id_only');

    const cCompat = adapter.checkStellarAddressCompatibility(cAddr, 'offramp');
    expect(cCompat.addressKind).toBe('smart_c');
    expect(cCompat.directlySupported).toBe(false);
    expect(cCompat.requiresClassicTrustline).toBe(false);
    expect(cCompat.memoRequirement).toBe('muxed_cap0067_id_only');
  });
});
