'use client';

import {
  WalletModalCancelledError,
  type WalletAuthPort,
  type WalletSession,
} from '@/core/ports/wallet-auth-port';

const STORAGE_KEY = 'trama_wallet_session_v1';
const TESTNET_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  'Test SDF Network ; September 2015';

interface InjectedTestnetHarnessWallet {
  address: string;
  walletName?: string;
  signTransaction: (unsignedXdr: string) => Promise<string>;
}

declare global {
  interface Window {
    __TRAMA_E2E_WALLET__?: InjectedTestnetHarnessWallet;
  }
}

let kitInitialized = false;

/**
 * Initializes Stellar Wallets Kit v2.8 importing verified browser wallet modules
 * directly (`Varial`/`Freighter`, `Albedo`, `xBull`, `LOBSTR`, `Rabet`, `Hana`,
 * `Klever`, `OneKey`, `Bitget`, `Scopuly`) while intentionally excluding:
 * - `HotWallet` & `Trezor` (`GHSA-848j-6mx2-7j84` supply-chain mitigation), and
 * - `MetaMaskModule` (`@metamask/connect-stellar@0.3.0` references legacy v1 `@creit.tech/stellar-wallets-kit`).
 */
async function ensureStellarWalletsKit() {
  const [
    swk,
    varialMod,
    albedoMod,
    xbullMod,
    lobstrMod,
    rabetMod,
    hanaMod,
    kleverMod,
    onekeyMod,
    bitgetMod,
    scopulyMod,
  ] = await Promise.all([
    import('@creit-tech/stellar-wallets-kit'),
    import('@creit-tech/stellar-wallets-kit/modules/varial'),
    import('@creit-tech/stellar-wallets-kit/modules/albedo'),
    import('@creit-tech/stellar-wallets-kit/modules/xbull'),
    import('@creit-tech/stellar-wallets-kit/modules/lobstr'),
    import('@creit-tech/stellar-wallets-kit/modules/rabet'),
    import('@creit-tech/stellar-wallets-kit/modules/hana'),
    import('@creit-tech/stellar-wallets-kit/modules/klever'),
    import('@creit-tech/stellar-wallets-kit/modules/onekey'),
    import('@creit-tech/stellar-wallets-kit/modules/bitget'),
    import('@creit-tech/stellar-wallets-kit/modules/scopuly'),
  ]);
  if (!kitInitialized) {
    swk.StellarWalletsKit.init({
      modules: [
        new varialMod.VarialModule(),
        new albedoMod.AlbedoModule(),
        new xbullMod.xBullModule(),
        new lobstrMod.LobstrModule(),
        new rabetMod.RabetModule(),
        new hanaMod.HanaModule(),
        new kleverMod.KleverModule(),
        new onekeyMod.OneKeyModule(),
        new bitgetMod.BitgetModule(),
        new scopulyMod.ScopulyModule(),
      ],
      network: swk.Networks.TESTNET,
    });
    kitInitialized = true;
  }
  return swk.StellarWalletsKit;
}

function isModalCancelLike(err: unknown): boolean {
  if (err instanceof WalletModalCancelledError) return true;
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err ?? '').toLowerCase();
  return (
    msg.includes('closed') ||
    msg.includes('cancel') ||
    msg.includes('dismiss') ||
    msg.includes('no se seleccionó')
  );
}

export class StellarWalletsKitV2Adapter implements WalletAuthPort {
  async getRestoredSession(): Promise<WalletSession | null> {
    if (typeof window === 'undefined') return null;

    if (window.__TRAMA_E2E_WALLET__) {
      return {
        address: window.__TRAMA_E2E_WALLET__.address,
        accountType: 'classic_g',
        providerKind: 'wallets_kit_g',
        walletName:
          window.__TRAMA_E2E_WALLET__.walletName || 'Testnet E2E Signer',
        networkPassphrase: TESTNET_PASSPHRASE,
      };
    }

    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as WalletSession;
      if (!parsed.address) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async connect(): Promise<WalletSession> {
    if (typeof window === 'undefined') {
      throw new Error(
        'La conexión de billetera solo está disponible en el navegador.'
      );
    }

    if (window.__TRAMA_E2E_WALLET__) {
      const session: WalletSession = {
        address: window.__TRAMA_E2E_WALLET__.address,
        accountType: 'classic_g',
        providerKind: 'wallets_kit_g',
        walletName:
          window.__TRAMA_E2E_WALLET__.walletName || 'Testnet E2E Signer',
        networkPassphrase: TESTNET_PASSPHRASE,
      };
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      return session;
    }

    const kit = await ensureStellarWalletsKit();
    try {
      const { address } = await kit.authModal();
      if (!address) {
        throw new WalletModalCancelledError();
      }

      const session: WalletSession = {
        address,
        accountType: 'classic_g',
        providerKind: 'wallets_kit_g',
        walletName: 'Stellar Wallets Kit',
        networkPassphrase: TESTNET_PASSPHRASE,
      };
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      return session;
    } catch (err) {
      if (isModalCancelLike(err)) {
        throw new WalletModalCancelledError();
      }
      throw err;
    }
  }

  async disconnect(): Promise<void> {
    if (typeof window === 'undefined') return;
    window.sessionStorage.removeItem(STORAGE_KEY);
    if (!window.__TRAMA_E2E_WALLET__) {
      try {
        const kit = await ensureStellarWalletsKit();
        await kit.disconnect();
      } catch {
        // Ignore provider cleanup errors
      }
    }
  }

  async signTransaction(
    unsignedXdr: string,
    expectedAddress: string
  ): Promise<string> {
    if (typeof window === 'undefined') {
      throw new Error('La firma solo puede realizarse desde el navegador.');
    }

    if (window.__TRAMA_E2E_WALLET__) {
      if (window.__TRAMA_E2E_WALLET__.address !== expectedAddress) {
        throw new Error(
          'La billetera activa no coincide con el firmante esperado.'
        );
      }
      return window.__TRAMA_E2E_WALLET__.signTransaction(unsignedXdr);
    }

    const kit = await ensureStellarWalletsKit();
    const { signedTxXdr } = await kit.signTransaction(unsignedXdr, {
      address: expectedAddress,
      networkPassphrase: TESTNET_PASSPHRASE,
    });
    return signedTxXdr;
  }
}

export const walletAuthAdapter = new StellarWalletsKitV2Adapter();
