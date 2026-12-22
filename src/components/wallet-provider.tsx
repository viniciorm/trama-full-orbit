'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  WalletModalCancelledError,
  type WalletSession,
} from '@/core/ports/wallet-auth-port';
import { walletAuthAdapter } from '@/adapters/wallet/stellar-wallets-kit-adapter';

export interface AccountReadiness {
  address: string;
  existsOnNetwork: boolean;
  xlmBalance: string;
  hasUsdcTrustline: boolean;
  usdcBalance: string;
}

interface WalletContextValue {
  session: WalletSession | null;
  readiness: AccountReadiness | null;
  loadingReadiness: boolean;
  busyAction: string | null;
  connect: () => Promise<WalletSession>;
  disconnect: () => Promise<void>;
  refreshReadiness: (addr?: string) => Promise<void>;
  signTransaction: (unsignedXdr: string) => Promise<string>;
  prepareTestnetAccount: (targetUsdc?: string) => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<WalletSession | null>(null);
  const [readiness, setReadiness] = useState<AccountReadiness | null>(null);
  const [loadingReadiness, setLoadingReadiness] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const refreshReadiness = useCallback(
    async (explicitAddr?: string) => {
      const addr = explicitAddr ?? session?.address;
      if (!addr) {
        setReadiness(null);
        return;
      }
      setLoadingReadiness(true);
      try {
        const res = await fetch(
          `/api/testnet/account?address=${encodeURIComponent(addr)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { readiness: AccountReadiness };
          setReadiness(data.readiness);
        }
      } finally {
        setLoadingReadiness(false);
      }
    },
    [session?.address]
  );

  useEffect(() => {
    walletAuthAdapter.getRestoredSession().then((restored) => {
      if (restored) {
        setSession(restored);
        void refreshReadiness(restored.address);
      }
    });
  }, [refreshReadiness]);

  const connect = useCallback(async () => {
    const connected = await walletAuthAdapter.connect();
    setSession(connected);
    await refreshReadiness(connected.address);
    return connected;
  }, [refreshReadiness]);

  const disconnect = useCallback(async () => {
    await walletAuthAdapter.disconnect();
    setSession(null);
    setReadiness(null);
  }, []);

  const signTransaction = useCallback(
    async (unsignedXdr: string) => {
      if (!session) {
        throw new Error('Conecta tu cuenta antes de confirmar esta operación.');
      }
      return walletAuthAdapter.signTransaction(unsignedXdr, session.address);
    },
    [session]
  );

  const prepareTestnetAccount = useCallback(
    async (targetUsdc?: string) => {
      if (!session) {
        throw new Error('Conecta primero tu cuenta.');
      }
      const requestedNum = targetUsdc ? Number(targetUsdc) : 0;
      const isSmartAccount = session.address.startsWith('C');
      setBusyAction(
        targetUsdc
          ? 'Acreditando USDC de prueba en Stellar Testnet (sin valor real)...'
          : 'Habilitando recepción de USDC en Stellar Testnet...'
      );
      try {
        // Smart Accounts C... hold USDC via SEP-41 SAC directly (no classic trustline required)
        if (isSmartAccount) {
          const topRes = await fetch('/api/testnet/account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'testnet_treasury_topup',
              address: session.address,
              targetUsdcAmount: targetUsdc || '5',
            }),
          });
          const topBody = await topRes.json();
          if (!topRes.ok) {
            throw new Error(
              topBody.error?.message ||
                'No se pudo acreditar USDC de prueba en la Smart Account.'
            );
          }
          if (topBody.readiness) {
            setReadiness(topBody.readiness);
          } else {
            await refreshReadiness(session.address);
          }
          return;
        }

        // Classic G... account: if requesting > 20 USDC (e.g. 250 USDC real-event preset),
        // enable trustline once if needed, then credit from isolated Testnet treasury (eliminates 25 USDC DEX cap QA-01)
        if (targetUsdc && requestedNum > 20) {
          if (!readiness?.hasUsdcTrustline) {
            const trustPrep = await fetch('/api/testnet/account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'prepare_trustline',
                address: session.address,
              }),
            });
            const trustBody = await trustPrep.json();
            if (!trustPrep.ok) {
              throw new Error(
                trustBody.error?.message ||
                  'No se pudo preparar la habilitación de USDC en Testnet.'
              );
            }
            const signedTrustXdr = await walletAuthAdapter.signTransaction(
              trustBody.unsignedXdr,
              session.address
            );
            const trustSub = await fetch('/api/testnet/account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'submit_classic_tx',
                address: session.address,
                signedXdr: signedTrustXdr,
              }),
            });
            const trustSubBody = await trustSub.json();
            if (!trustSub.ok) {
              throw new Error(
                trustSubBody.error?.message ||
                  'No se pudo activar la recepción de USDC en Testnet.'
              );
            }
          }

          setBusyAction(
            `Transfiriendo ${requestedNum.toFixed(2)} USDC de prueba desde tesorería aislada Testnet...`
          );
          const topRes = await fetch('/api/testnet/account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'testnet_treasury_topup',
              address: session.address,
              targetUsdcAmount: String(requestedNum),
            }),
          });
          const topBody = await topRes.json();
          if (!topRes.ok) {
            throw new Error(
              topBody.error?.message ||
                'No se pudo acreditar el monto solicitado en Testnet.'
            );
          }
          if (topBody.readiness) {
            setReadiness(topBody.readiness);
          } else {
            await refreshReadiness(session.address);
          }
          return;
        }

        const prepRes = await fetch('/api/testnet/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: targetUsdc ? 'prepare_usdc_swap' : 'prepare_trustline',
            address: session.address,
            targetUsdcAmount: targetUsdc,
          }),
        });
        const prepBody = await prepRes.json();
        if (!prepRes.ok) {
          throw new Error(
            prepBody.error?.message || 'No se pudo preparar la cuenta en Testnet.'
          );
        }

        const signedXdr = await walletAuthAdapter.signTransaction(
          prepBody.unsignedXdr,
          session.address
        );

        const subRes = await fetch('/api/testnet/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_classic_tx',
            address: session.address,
            signedXdr,
          }),
        });
        const subBody = await subRes.json();
        if (!subRes.ok) {
          throw new Error(
            subBody.error?.message || 'Falló el envío de preparación en Testnet.'
          );
        }
        if (subBody.readiness) {
          setReadiness(subBody.readiness);
        } else {
          await refreshReadiness(session.address);
        }
      } finally {
        setBusyAction(null);
      }
    },
    [readiness?.hasUsdcTrustline, refreshReadiness, session]
  );

  return (
    <WalletContext.Provider
      value={{
        session,
        readiness,
        loadingReadiness,
        busyAction,
        connect,
        disconnect,
        refreshReadiness,
        signTransaction,
        prepareTestnetAccount,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function isWalletModalCancelled(error: unknown): boolean {
  return (
    error instanceof WalletModalCancelledError ||
    (error instanceof Error && error.name === 'WalletModalCancelledError')
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used inside WalletProvider');
  }
  return ctx;
}
