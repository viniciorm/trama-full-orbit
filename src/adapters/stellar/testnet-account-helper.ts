import * as StellarSdk from '@stellar/stellar-sdk';

const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ||
  'https://horizon-testnet.stellar.org';
const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  StellarSdk.Networks.TESTNET;
const USDC_ISSUER =
  process.env.NEXT_PUBLIC_USDC_ISSUER ||
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

export const TESTNET_USDC_ASSET = new StellarSdk.Asset('USDC', USDC_ISSUER);

export interface TestnetAccountReadiness {
  address: string;
  existsOnNetwork: boolean;
  xlmBalance: string;
  hasUsdcTrustline: boolean;
  usdcBalance: string;
}

export async function inspectTestnetAccount(
  address: string
): Promise<TestnetAccountReadiness> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  try {
    const account = await horizon.loadAccount(address);
    const xlmEntry = account.balances.find((b) => b.asset_type === 'native');
    const usdcEntry = account.balances.find(
      (b) =>
        b.asset_type !== 'native' &&
        b.asset_type !== 'liquidity_pool_shares' &&
        b.asset_code === 'USDC' &&
        b.asset_issuer === USDC_ISSUER
    );
    return {
      address,
      existsOnNetwork: true,
      xlmBalance: xlmEntry ? xlmEntry.balance : '0',
      hasUsdcTrustline: Boolean(usdcEntry),
      usdcBalance: usdcEntry ? usdcEntry.balance : '0',
    };
  } catch (err: unknown) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 404) {
      return {
        address,
        existsOnNetwork: false,
        xlmBalance: '0',
        hasUsdcTrustline: false,
        usdcBalance: '0',
      };
    }
    throw err;
  }
}

export async function fundTestnetAccountWithFriendbot(
  address: string
): Promise<void> {
  const status = await inspectTestnetAccount(address);
  if (status.existsOnNetwork) return;
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`);
  if (!res.ok) {
    throw new Error(`Friendbot no pudo activar la cuenta en Testnet (${res.status}).`);
  }
}

export async function buildEnableUsdcTrustlineXdr(
  address: string
): Promise<string> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const account = await horizon.loadAccount(address);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: '10000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.changeTrust({
        asset: TESTNET_USDC_ASSET,
      })
    )
    .setTimeout(120)
    .build();
  return tx.toXDR();
}

export async function buildTestnetDexUsdcSwapXdr(
  address: string,
  targetUsdcAmount: string
): Promise<string> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const account = await horizon.loadAccount(address);
  const numericAmount = Number(targetUsdcAmount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 500) {
    throw new Error('Solicita un monto de prueba entre 0.50 y 500 USDC.');
  }
  const destAmount = numericAmount.toFixed(7);
  // Conservative max XLM cap (~25 XLM per USDC on Testnet DEX)
  const sendMaxXlm = Math.min(9000, Math.max(50, Math.ceil(numericAmount * 25))).toFixed(7);

  const ops: StellarSdk.xdr.Operation[] = [];
  const hasTrust = account.balances.some(
    (b) =>
      b.asset_type !== 'native' &&
      b.asset_type !== 'liquidity_pool_shares' &&
      b.asset_code === 'USDC' &&
      b.asset_issuer === USDC_ISSUER
  );
  if (!hasTrust) {
    ops.push(StellarSdk.Operation.changeTrust({ asset: TESTNET_USDC_ASSET }));
  }
  ops.push(
    StellarSdk.Operation.pathPaymentStrictReceive({
      sendAsset: StellarSdk.Asset.native(),
      sendMax: sendMaxXlm,
      destination: address,
      destAsset: TESTNET_USDC_ASSET,
      destAmount,
    })
  );

  let builder = new StellarSdk.TransactionBuilder(account, {
    fee: '20000',
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  for (const op of ops) {
    builder = builder.addOperation(op);
  }
  return builder.setTimeout(120).build().toXDR();
}

export async function submitClassicHorizonTx(signedXdr: string): Promise<{
  txHash: string;
  ledger: number;
}> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const tx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  const res = await horizon.submitTransaction(tx);
  return {
    txHash: res.hash,
    ledger: res.ledger,
  };
}
