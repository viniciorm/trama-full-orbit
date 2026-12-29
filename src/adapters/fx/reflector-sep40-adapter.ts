import * as StellarSdk from '@stellar/stellar-sdk';
import {
  VERIFIED_REFLECTOR_CURRENCIES,
  type FxCurrencyQuote,
  type FxRatePort,
  type FxReferenceQuote,
  type MultiCurrencyFxSnapshot,
  type ReferenceCurrencyCode,
} from '@/core/ports/fx-rate-port';

const PRIMARY_MAINNET_RPC = 'https://mainnet.sorobanrpc.com';
const FALLBACK_MAINNET_RPC = 'https://soroban-rpc.mainnet.stellar.gateway.fm';
const DEFAULT_REFLECTOR_FX_CONTRACT =
  'CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC';
// Permanent Mainnet public account (Circle USDC Mainnet Issuer) used strictly as read-only
// simulation `sourceAccount` (`sequence: "0"`), avoiding blocking cold-start calls to Horizon.
const STATIC_MAINNET_SIMULATION_ACCOUNT =
  'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const CACHE_TTL_MS = 3 * 60 * 1000;

const KOYWE_LATAM_FIAT_SET = new Set<ReferenceCurrencyCode>([
  'CLP',
  'ARS',
  'BRL',
  'MXN',
  'COP',
  'PEN',
]);

// Last verified on-chain snapshot from Reflector SEP-40 (`CBKGPWGK...MCJZC`) used ONLY
// if public Mainnet RPC simulation is temporarily unreachable, explicitly flagged `isFallbackReference: true`.
const LAST_VERIFIED_FALLBACK_UNITS_PER_USD: Record<
  ReferenceCurrencyCode,
  number
> = {
  CLP: 1017.19,
  USD: 1.0,
  EUR: 0.9341,
  ARS: 1627.5,
  BRL: 5.654,
  MXN: 19.9627,
  COP: 3476.19,
  PEN: 3.4748,
};

let cachedSnapshot: {
  snapshot: MultiCurrencyFxSnapshot;
  expiresAt: number;
} | null = null;
let inFlightSnapshot: Promise<MultiCurrencyFxSnapshot> | null = null;
let cachedDummyAccount: string | null = null;

async function resolvePublicSimulationAccount(): Promise<string> {
  if (cachedDummyAccount) return cachedDummyAccount;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const res = await fetch(
      'https://horizon.stellar.org/transactions?order=desc&limit=1',
      { signal: controller.signal, next: { revalidate: 300 } }
    );
    if (!res.ok) {
      throw new Error(`Horizon lookup failed with HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      _embedded?: { records?: Array<{ source_account?: string }> };
    };
    const source = data._embedded?.records?.[0]?.source_account;
    if (!source) {
      throw new Error('Could not resolve public account for read-only simulation');
    }
    cachedDummyAccount = source;
    return source;
  } finally {
    clearTimeout(timer);
  }
}

export class ReflectorSep40Adapter implements FxRatePort {
  private readonly rpcUrls: string[];
  private readonly contractId: string;

  constructor(
    rpcUrl = process.env.REFLECTOR_MAINNET_RPC_URL || PRIMARY_MAINNET_RPC,
    contractId =
      process.env.REFLECTOR_FX_ORACLE_CONTRACT_ID || DEFAULT_REFLECTOR_FX_CONTRACT
  ) {
    this.rpcUrls =
      rpcUrl === FALLBACK_MAINNET_RPC
        ? [rpcUrl, PRIMARY_MAINNET_RPC]
        : [rpcUrl, FALLBACK_MAINNET_RPC];
    this.contractId = contractId;
  }

  private async simulateSingleCurrency(
    rpc: StellarSdk.rpc.Server,
    sourceAccount: string,
    code: ReferenceCurrencyCode
  ): Promise<FxCurrencyQuote | null> {
    const nowSec = Math.floor(Date.now() / 1000);
    if (code === 'USD') {
      return {
        base: 'USD',
        quote: 'USD',
        unitsPerUsd: 1,
        usdPerUnit: 1,
        oracleTimestamp: nowSec,
        updatedAtIso: new Date(nowSec * 1000).toISOString(),
        ageSeconds: 0,
        source: 'Reflector SEP-40 Forex Pulse Oracle (USD Base 1:1)',
        contractId: this.contractId,
        koyweCorridorSupported: false,
      };
    }

    const account = new StellarSdk.Account(sourceAccount, '0');
    const contract = new StellarSdk.Contract(this.contractId);
    const assetArg = StellarSdk.xdr.ScVal.scvVec([
      StellarSdk.xdr.ScVal.scvSymbol('Other'),
      StellarSdk.xdr.ScVal.scvSymbol(code),
    ]);

    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: StellarSdk.Networks.PUBLIC,
    })
      .addOperation(contract.call('lastprice', assetArg))
      .setTimeout(30)
      .build();

    const sim = await rpc.simulateTransaction(tx);
    if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) {
      return null;
    }

    const raw = StellarSdk.scValToNative(sim.result.retval) as {
      price?: bigint | number | string;
      timestamp?: bigint | number | string;
    } | null;

    if (!raw || raw.price === undefined) {
      return null;
    }

    // Reflector FX Pulse uses 14 decimals with USD base (price = USD per 1 unit * 10^14)
    const usdPerUnit = Number(raw.price) / 1e14;
    if (!Number.isFinite(usdPerUnit) || usdPerUnit <= 0) {
      return null;
    }

    const rawUnitsPerUsd = 1 / usdPerUnit;
    const precision = rawUnitsPerUsd >= 100 ? 100 : 10_000;
    const unitsPerUsd = Math.round(rawUnitsPerUsd * precision) / precision;
    const oracleTs = Number(raw.timestamp ?? nowSec);

    return {
      base: 'USD',
      quote: code,
      unitsPerUsd,
      usdPerUnit,
      oracleTimestamp: oracleTs,
      updatedAtIso: new Date(oracleTs * 1000).toISOString(),
      ageSeconds: Math.max(0, nowSec - oracleTs),
      source: 'Reflector SEP-40 Forex Pulse Oracle (On-Chain Read-Only)',
      contractId: this.contractId,
      koyweCorridorSupported: KOYWE_LATAM_FIAT_SET.has(code),
    };
  }

  async getMultiCurrencySnapshot(): Promise<MultiCurrencyFxSnapshot> {
    if (cachedSnapshot && Date.now() < cachedSnapshot.expiresAt) {
      return cachedSnapshot.snapshot;
    }
    if (inFlightSnapshot) {
      return inFlightSnapshot;
    }

    inFlightSnapshot = (async (): Promise<MultiCurrencyFxSnapshot> => {
      const nowSec = Math.floor(Date.now() / 1000);
      const quotes = {} as Record<ReferenceCurrencyCode, FxCurrencyQuote>;
      const candidateAccounts = [STATIC_MAINNET_SIMULATION_ACCOUNT];

      let liveHitsTotal = 0;
      for (const candidateSource of candidateAccounts) {
        for (const rpcUrl of this.rpcUrls) {
          try {
            const rpc = new StellarSdk.rpc.Server(rpcUrl);
            const results = await Promise.all(
              VERIFIED_REFLECTOR_CURRENCIES.map((code) =>
                this.simulateSingleCurrency(rpc, candidateSource, code).catch(
                  () => null
                )
              )
            );
            let liveHits = 0;
            for (const q of results) {
              if (q) {
                quotes[q.quote] = q;
                if (q.quote !== 'USD') liveHits += 1;
              }
            }
            liveHitsTotal = Math.max(liveHitsTotal, liveHits);
            if (liveHits >= 4) {
              break;
            }
          } catch {
            // Try fallback Mainnet RPC
          }
        }
        if (liveHitsTotal >= 4) break;
      }

      if (liveHitsTotal < 4) {
        const dynamicAccount = await resolvePublicSimulationAccount().catch(
          () => null
        );
        if (
          dynamicAccount &&
          dynamicAccount !== STATIC_MAINNET_SIMULATION_ACCOUNT
        ) {
          for (const rpcUrl of this.rpcUrls) {
            try {
              const rpc = new StellarSdk.rpc.Server(rpcUrl);
              const results = await Promise.all(
                VERIFIED_REFLECTOR_CURRENCIES.map((code) =>
                  this.simulateSingleCurrency(rpc, dynamicAccount, code).catch(
                    () => null
                  )
                )
              );
              let liveHits = 0;
              for (const q of results) {
                if (q) {
                  quotes[q.quote] = q;
                  if (q.quote !== 'USD') liveHits += 1;
                }
              }
              if (liveHits >= 4) break;
            } catch {
              // Fall through to cached verified snapshot
            }
          }
        }
      }

      for (const code of VERIFIED_REFLECTOR_CURRENCIES) {
        if (!quotes[code]) {
          const fallbackRate = LAST_VERIFIED_FALLBACK_UNITS_PER_USD[code];
          quotes[code] = {
            base: 'USD',
            quote: code,
            unitsPerUsd: fallbackRate,
            usdPerUnit: 1 / fallbackRate,
            oracleTimestamp: nowSec,
            updatedAtIso: new Date(nowSec * 1000).toISOString(),
            ageSeconds: 0,
            source:
              'Reflector SEP-40 Forex Pulse (Última referencia verificada en caché)',
            contractId: this.contractId,
            koyweCorridorSupported: KOYWE_LATAM_FIAT_SET.has(code),
            isFallbackReference: true,
          };
        }
      }

      const snapshot: MultiCurrencyFxSnapshot = {
        settlementAsset: 'USDC',
        oracleName: 'Reflector SEP-40 Forex Pulse',
        contractId: this.contractId,
        fetchedAtIso: new Date().toISOString(),
        supportedCurrencies: [...VERIFIED_REFLECTOR_CURRENCIES],
        quotes,
        disclaimers: {
          es: 'Referencia informativa de solo lectura vía Reflector SEP-40. No constituye cotización bancaria garantizada ni reemplaza a Koywe. La custodia y los pagos se pactan y liquidan exclusivamente en montos fijos de USDC.',
          en: 'Read-only informational reference via Reflector SEP-40. Not a guaranteed bank exchange quote and distinct from Koywe fiat ramp quotes. All escrow agreements settle strictly in fixed USDC amounts.',
        },
      };

      cachedSnapshot = {
        snapshot,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return snapshot;
    })().finally(() => {
      inFlightSnapshot = null;
    });

    return inFlightSnapshot;
  }

  async getUsdToClpReference(): Promise<FxReferenceQuote | null> {
    const snap = await this.getMultiCurrencySnapshot();
    const clp = snap.quotes.CLP;
    if (!clp) return null;
    return {
      base: 'USD',
      quote: 'CLP',
      clpPerUsd: clp.unitsPerUsd,
      usdPerClp: clp.usdPerUnit,
      oracleTimestamp: clp.oracleTimestamp,
      source: clp.source,
      contractId: clp.contractId,
      readOnlyDisclaimer: snap.disclaimers.es,
    };
  }
}

export const reflectorFxAdapter = new ReflectorSep40Adapter();
