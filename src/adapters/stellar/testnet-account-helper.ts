import * as StellarSdk from '@stellar/stellar-sdk';
import {
  DomainRuleError,
  isSmartAccountContractAddress,
  isValidClassicStellarAddress,
} from '@/core/domain/state-machine';

const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ||
  'https://horizon-testnet.stellar.org';
const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL ||
  'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
const USDC_ISSUER =
  process.env.NEXT_PUBLIC_USDC_ISSUER ||
  'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const USDC_SAC =
  process.env.NEXT_PUBLIC_USDC_SAC ||
  'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
const NATIVE_XLM_SAC =
  'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export const TESTNET_USDC_ASSET = new StellarSdk.Asset('USDC', USDC_ISSUER);

export interface TestnetAccountReadiness {
  address: string;
  accountType?: 'classic_g' | 'smart_c';
  existsOnNetwork: boolean;
  isDeployedOnChain?: boolean;
  xlmBalance: string;
  hasUsdcTrustline: boolean;
  usdcBalance: string;
}

async function readSacTokenBalanceFormatted(
  rpc: StellarSdk.rpc.Server,
  tokenContractId: string,
  holderAddress: string
): Promise<string> {
  const dummy = new StellarSdk.Account(
    'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    '0'
  );
  const tx = new StellarSdk.TransactionBuilder(dummy, {
    fee: '100',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      new StellarSdk.Contract(tokenContractId).call(
        'balance',
        new StellarSdk.Address(holderAddress).toScVal()
      )
    )
    .setTimeout(30)
    .build();
  const sim = await rpc.simulateTransaction(tx);
  if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    return '0';
  }
  const stroops = BigInt(StellarSdk.scValToNative(sim.result.retval));
  return (Number(stroops) / 1e7).toFixed(7);
}

/**
 * Inspects readiness of either a Classic Account (`G...` via Horizon) or a
 * Soroban Smart Account (`C...` via Soroban RPC + SAC SEP-41).
 * Smart Accounts (`C...`) receive USDC directly via `USDC_SAC` without classic trustlines.
 */
export async function inspectTestnetAccount(
  address: string
): Promise<TestnetAccountReadiness> {
  if (isSmartAccountContractAddress(address)) {
    const rpc = new StellarSdk.rpc.Server(RPC_URL);
    let isDeployed = false;
    try {
      await rpc.getContractData(
        address,
        StellarSdk.xdr.ScVal.scvLedgerKeyContractInstance()
      );
      isDeployed = true;
    } catch {
      isDeployed = false;
    }

    // Read SAC balances regardless of whether `CreateContractV2` has run yet:
    // Stellar SAC SEP-41 (`CAP-0067`) credits & holds balances at `Balance(Contract(C...))`
    // even prior to contract deployment, preventing any circular dependency!
    const [usdcBalance, xlmBalance] = await Promise.all([
      readSacTokenBalanceFormatted(rpc, USDC_SAC, address).catch(() => '0'),
      isDeployed
        ? readSacTokenBalanceFormatted(rpc, NATIVE_XLM_SAC, address).catch(
            () => '0'
          )
        : Promise.resolve('0'),
    ]);

    return {
      address,
      accountType: 'smart_c',
      existsOnNetwork: isDeployed,
      isDeployedOnChain: isDeployed,
      xlmBalance,
      hasUsdcTrustline: true,
      usdcBalance,
    };
  }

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
      accountType: 'classic_g',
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
        accountType: 'classic_g',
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
  if (!isValidClassicStellarAddress(address)) return;
  const status = await inspectTestnetAccount(address);
  if (status.existsOnNetwork) return;
  const res = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`
  );
  if (!res.ok) {
    throw new Error(
      `Friendbot no pudo activar la cuenta en Testnet (${res.status}).`
    );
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
  if (!Number.isFinite(numericAmount) || numericAmount < 0.5 || numericAmount > 25) {
    throw new DomainRuleError(
      'TESTNET_USDC_CAP_EXCEEDED',
      'El swap directo en DEX de Testnet admite entre 0.50 y 25.00 USDC por firma. Para montos mayores (hasta 500 USDC), utiliza la recarga controlada de Tesorería Testnet.',
      400
    );
  }
  const destAmount = numericAmount.toFixed(7);
  const sendMaxXlm = Math.min(
    9000,
    Math.max(50, Math.ceil(numericAmount * 25))
  ).toFixed(7);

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

/**
 * Controlled Testnet-only USDC Treasury Faucet (`QA-01` resolution & `C...` top-up):
 * Provisions isolated ephemeral Testnet distributor helper accounts funded by Friendbot,
 * acquires Testnet USDC in safe <= 20 USDC chunks, and transfers up to `500 USDC` directly
 * via `USDC_SAC.transfer` (`SEP-41`) to either a `C...` Smart Account (0 XLM, 0 trustline)
 * or an activated `G...` account with a `USDC` trustline!
 */
export async function creditTestnetUsdcFromIsolatedTreasury(
  recipientAddress: string,
  requestedAmountUsdc: string
): Promise<{
  creditedUsdc: string;
  txHashes: string[];
}> {
  if (
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE &&
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE !== StellarSdk.Networks.TESTNET
  ) {
    throw new DomainRuleError(
      'NON_TESTNET_FORBIDDEN',
      'La recarga de USDC de prueba está restringida exclusivamente a Stellar Testnet.',
      403
    );
  }

  const totalAmount = Number(requestedAmountUsdc);
  if (!Number.isFinite(totalAmount) || totalAmount < 0.5 || totalAmount > 500) {
    throw new DomainRuleError(
      'TESTNET_TREASURY_LIMIT_EXCEEDED',
      'Solicita una recarga de prueba en Testnet entre 0.50 y 500.00 USDC.',
      400
    );
  }

  const readiness = await inspectTestnetAccount(recipientAddress);
  if (readiness.accountType !== 'smart_c' && !readiness.existsOnNetwork) {
    throw new DomainRuleError(
      'RECIPIENT_NOT_ACTIVE_ON_TESTNET',
      'La cuenta receptora clásica G... aún no está activa en Stellar Testnet.',
      422
    );
  }
  if (!readiness.hasUsdcTrustline) {
    throw new DomainRuleError(
      'RECIPIENT_TRUSTLINE_REQUIRED',
      'Tu billetera clásica G... debe activar primero la recepción de USDC antes de acreditar saldo de prueba.',
      422
    );
  }

  // Split into safe <= 25 USDC chunks per ephemeral Friendbot distributor so SDEX liquidity never fails
  const chunkSize = 25;
  const chunks: number[] = [];
  let remaining = Math.round(totalAmount * 100) / 100;
  while (remaining > 0) {
    const piece = Math.min(chunkSize, remaining);
    chunks.push(Math.round(piece * 100) / 100);
    remaining = Math.round((remaining - piece) * 100) / 100;
  }

  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const txHashes: string[] = [];

  for (const chunkUsdc of chunks) {
    const distributorKp = StellarSdk.Keypair.random();
    const fbRes = await fetch(
      `https://friendbot.stellar.org?addr=${distributorKp.publicKey()}`
    );
    if (!fbRes.ok) {
      throw new DomainRuleError(
        'FRIENDBOT_UNAVAILABLE',
        'Friendbot de Stellar Testnet no respondió temporalmente.',
        502
      );
    }

    const distAcc = await horizon.loadAccount(distributorKp.publicKey());
    const swapTx = new StellarSdk.TransactionBuilder(distAcc, {
      fee: '20000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        StellarSdk.Operation.changeTrust({ asset: TESTNET_USDC_ASSET })
      )
      .addOperation(
        StellarSdk.Operation.pathPaymentStrictReceive({
          sendAsset: StellarSdk.Asset.native(),
          sendMax: '8500.0000000',
          destination: distributorKp.publicKey(),
          destAsset: TESTNET_USDC_ASSET,
          destAmount: chunkUsdc.toFixed(7),
        })
      )
      .setTimeout(90)
      .build();
    swapTx.sign(distributorKp);
    await horizon.submitTransaction(swapTx);

    if (isValidClassicStellarAddress(recipientAddress)) {
      const distAcc2 = await horizon.loadAccount(distributorKp.publicKey());
      const payTx = new StellarSdk.TransactionBuilder(distAcc2, {
        fee: '20000',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          StellarSdk.Operation.payment({
            destination: recipientAddress,
            asset: TESTNET_USDC_ASSET,
            amount: chunkUsdc.toFixed(7),
          })
        )
        .setTimeout(60)
        .build();
      payTx.sign(distributorKp);
      const payRes = await horizon.submitTransaction(payTx);
      txHashes.push(payRes.hash);
    } else {
      const distRpcAcc = await rpc.getAccount(distributorKp.publicKey());
      const stroops = BigInt(Math.round(chunkUsdc * 1e7));
      let sacTx = new StellarSdk.TransactionBuilder(distRpcAcc, {
        fee: '100000',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          new StellarSdk.Contract(USDC_SAC).call(
            'transfer',
            new StellarSdk.Address(distributorKp.publicKey()).toScVal(),
            new StellarSdk.Address(recipientAddress).toScVal(),
            StellarSdk.nativeToScVal(stroops, { type: 'i128' })
          )
        )
        .setTimeout(90)
        .build();
      sacTx = await rpc.prepareTransaction(sacTx);
      sacTx.sign(distributorKp);
      const sendRes = await rpc.sendTransaction(sacTx);
      if (sendRes.status === 'ERROR') {
        throw new DomainRuleError(
          'TESTNET_SAC_TRANSFER_FAILED',
          'No se pudo acreditar USDC de prueba vía contrato SAC en Testnet.',
          502
        );
      }
      await rpc.pollTransaction(sendRes.hash, { attempts: 25 });
      txHashes.push(sendRes.hash);
    }
  }

  return {
    creditedUsdc: totalAmount.toFixed(2),
    txHashes,
  };
}

export async function submitClassicHorizonTx(
  signedXdr: string,
  expectedAddress?: string
): Promise<{
  txHash: string;
  ledger: number;
}> {
  const tx = StellarSdk.TransactionBuilder.fromXDR(
    signedXdr,
    NETWORK_PASSPHRASE
  );
  if (tx instanceof StellarSdk.FeeBumpTransaction) {
    throw new DomainRuleError(
      'CLASSIC_FEE_BUMP_FORBIDDEN',
      'Solo se permiten transacciones clásicas directas de preparación en Testnet.',
      403
    );
  }

  if (expectedAddress && tx.source !== expectedAddress) {
    throw new DomainRuleError(
      'CLASSIC_SOURCE_MISMATCH',
      'La cuenta firmante no coincide con la cuenta solicitada.',
      403
    );
  }

  const kp = StellarSdk.Keypair.fromPublicKey(tx.source);
  const hashBytes = Buffer.from(tx.hash());
  const validSig = tx.signatures.some((sig) => {
    try {
      return kp.verify(hashBytes, Buffer.from(sig.signature.value));
    } catch {
      return false;
    }
  });
  if (!validSig) {
    throw new DomainRuleError(
      'CLASSIC_SIGNATURE_INVALID',
      'La firma de la transacción de preparación en Testnet no es válida.',
      403
    );
  }

  if (tx.operations.length === 0 || tx.operations.length > 2) {
    throw new DomainRuleError(
      'CLASSIC_OPS_FORBIDDEN',
      'Cantidad de operaciones no permitida en asistente Testnet.',
      403
    );
  }

  for (const op of tx.operations) {
    if (op.type === 'changeTrust') {
      const line = op.line;
      if (
        !('code' in line) ||
        line.code !== 'USDC' ||
        line.issuer !== USDC_ISSUER
      ) {
        throw new DomainRuleError(
          'CLASSIC_ASSET_FORBIDDEN',
          'Solo se permite habilitar la trustline oficial de USDC en Testnet.',
          403
        );
      }
      continue;
    }
    if (op.type === 'pathPaymentStrictReceive') {
      if (
        op.destination !== tx.source ||
        op.destAsset.getCode() !== 'USDC' ||
        op.destAsset.getIssuer() !== USDC_ISSUER
      ) {
        throw new DomainRuleError(
          'CLASSIC_SWAP_FORBIDDEN',
          'Solo se permite convertir XLM de prueba a USDC hacia la misma cuenta firmante.',
          403
        );
      }
      continue;
    }
    throw new DomainRuleError(
      'CLASSIC_OP_TYPE_FORBIDDEN',
      `Operación clásica no permitida en asistente Testnet: ${op.type}.`,
      403
    );
  }

  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const res = await horizon.submitTransaction(tx);
  return {
    txHash: res.hash,
    ledger: res.ledger,
  };
}
