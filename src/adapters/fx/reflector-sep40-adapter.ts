import * as StellarSdk from '@stellar/stellar-sdk';
import type { FxRatePort, FxReferenceQuote } from '@/core/ports/fx-rate-port';

const DEFAULT_MAINNET_RPC = 'https://soroban-rpc.mainnet.stellar.gateway.fm';
const DEFAULT_REFLECTOR_FX_CONTRACT =
  'CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC';
const CACHE_TTL_MS = 3 * 60 * 1000;

let cachedQuote: { quote: FxReferenceQuote; expiresAt: number } | null = null;
let cachedDummyAccount: string | null = null;

async function resolvePublicSimulationAccount(): Promise<string> {
  if (cachedDummyAccount) return cachedDummyAccount;
  const res = await fetch(
    'https://horizon.stellar.org/transactions?order=desc&limit=1',
    { next: { revalidate: 300 } }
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
}

export class ReflectorSep40Adapter implements FxRatePort {
  private readonly rpcUrl: string;
  private readonly contractId: string;

  constructor(
    rpcUrl = process.env.REFLECTOR_MAINNET_RPC_URL || DEFAULT_MAINNET_RPC,
    contractId =
      process.env.REFLECTOR_FX_ORACLE_CONTRACT_ID || DEFAULT_REFLECTOR_FX_CONTRACT
  ) {
    this.rpcUrl = rpcUrl;
    this.contractId = contractId;
  }

  async getUsdToClpReference(): Promise<FxReferenceQuote | null> {
    if (cachedQuote && Date.now() < cachedQuote.expiresAt) {
      return cachedQuote.quote;
    }

    try {
      const sourceAccount = await resolvePublicSimulationAccount();
      const rpc = new StellarSdk.rpc.Server(this.rpcUrl);
      const account = new StellarSdk.Account(sourceAccount, '0');
      const contract = new StellarSdk.Contract(this.contractId);

      const clpAssetArg = StellarSdk.xdr.ScVal.scvVec([
        StellarSdk.xdr.ScVal.scvSymbol('Other'),
        StellarSdk.xdr.ScVal.scvSymbol('CLP'),
      ]);

      const tx = new StellarSdk.TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: StellarSdk.Networks.PUBLIC,
      })
        .addOperation(contract.call('lastprice', clpAssetArg))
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

      // Reflector FX Pulse uses 14 decimals with USD base (price = USD per 1 CLP * 10^14)
      const usdPerClp = Number(raw.price) / 1e14;
      if (!Number.isFinite(usdPerClp) || usdPerClp <= 0) {
        return null;
      }

      const clpPerUsd = Math.round((1 / usdPerClp) * 100) / 100;
      const quote: FxReferenceQuote = {
        base: 'USD',
        quote: 'CLP',
        clpPerUsd,
        usdPerClp,
        oracleTimestamp: Number(raw.timestamp ?? Math.floor(Date.now() / 1000)),
        source: 'Reflector SEP-40 Forex Pulse Oracle (On-Chain Read-Only)',
        contractId: this.contractId,
        readOnlyDisclaimer:
          'Referencia informativa leída desde Reflector SEP-40. La custodia y los pagos se pactan y liquidan exclusivamente en montos fijos de USDC.',
      };

      cachedQuote = {
        quote,
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
      return quote;
    } catch {
      return null;
    }
  }
}

export const reflectorFxAdapter = new ReflectorSep40Adapter();
