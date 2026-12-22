'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { isWalletModalCancelled, useWallet } from './wallet-provider';

function shortAddress(addr: string): string {
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}

export function TramaHeader() {
  const {
    session,
    readiness,
    loadingReadiness,
    busyAction,
    connect,
    disconnect,
    openSecurityModal,
    refreshReadiness,
    prepareTestnetAccount,
  } = useWallet();
  const [openMenu, setOpenMenu] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleConnect = async () => {
    setErrorMsg(null);
    try {
      await connect();
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo conectar la billetera.'
      );
    }
  };

  const handlePrepare = async (amount?: string) => {
    setErrorMsg(null);
    try {
      await prepareTestnetAccount(amount);
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al preparar cuenta en Testnet.'
      );
    }
  };

  const formattedUsdc = readiness
    ? Number(readiness.usdcBalance).toFixed(2)
    : '0.00';

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white shadow-xs sm:h-9 sm:w-9">
              <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div>
              <span className="font-heading block text-base font-bold tracking-tight text-[#0F172A] sm:text-lg">
                TRAMA
              </span>
              <span className="hidden text-[11px] font-medium text-[#64748B] sm:block">
                Acuerdos y pagos protegidos
              </span>
            </div>
          </Link>
          <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#059669] sm:px-2.5 sm:text-[11px]">
            Testnet
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/nuevo"
            className="hidden items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9] sm:inline-flex"
          >
            <Plus className="h-3.5 w-3.5 text-[#059669]" />
            Nuevo acuerdo
          </Link>

          {!session ? (
            <button
              type="button"
              onClick={handleConnect}
              data-testid="connect-wallet-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#059669] px-2.5 py-2 text-[11px] font-semibold text-white transition hover:bg-[#047857] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] sm:gap-2 sm:px-3.5 sm:text-xs"
            >
              <Wallet className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span>Acceder / Passkey</span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                aria-expanded={openMenu}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((v) => !v)}
                data-testid="connected-account-btn"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] sm:gap-2 sm:px-3"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#059669]" />
                <span className="tabular-nums font-semibold text-[#059669]">
                  {formattedUsdc} USDC
                </span>
                <span className="hidden text-[#64748B] sm:inline">·</span>
                <span className="hidden font-mono text-[11px] text-[#475569] sm:inline">
                  {shortAddress(session.address)}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
              </button>

              {openMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-lg"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {session.accountType === 'smart_c'
                          ? 'Smart Account Passkey (0 XLM)'
                          : 'Billetera Stellar conectada'}
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-medium text-[#0F172A]">
                        {shortAddress(session.address)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void refreshReadiness()}
                      className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#64748B] hover:text-[#0F172A]"
                      title="Actualizar saldo"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${loadingReadiness ? 'animate-spin' : ''}`}
                      />
                    </button>
                  </div>

                  <div className="mt-3 rounded-xl bg-[#F8FAF9] p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#475569]">Saldo disponible</span>
                      <span className="tabular-nums font-bold text-[#0F172A]">
                        {formattedUsdc} USDC
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-[#64748B]">Recepción USDC</span>
                      {readiness?.hasUsdcTrustline ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#059669]">
                          <CheckCircle2 className="h-3 w-3" /> Habilitada
                        </span>
                      ) : (
                        <span className="font-semibold text-[#D97706]">
                          Requiere activación
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {!readiness?.hasUsdcTrustline && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handlePrepare()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Activar recepción de USDC (Testnet)
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePrepare('5')}
                      className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#059669] hover:bg-[#D1FAE5] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      Obtener +5.00 USDC de prueba
                    </button>

                    <p className="text-center text-[10px] text-[#64748B]">
                      Fondos USDC Testnet sin valor monetario real.
                    </p>

                    {session.accountType === 'smart_c' && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(false);
                          openSecurityModal();
                        }}
                        data-testid="open-smart-account-security-btn"
                        className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#059669]"
                      >
                        <Fingerprint className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                        Seguridad, Respaldo y Retiro USDC
                      </button>
                    )}

                    {busyAction && (
                      <p className="text-center text-[11px] font-medium text-[#059669]">
                        {busyAction}
                      </p>
                    )}

                    {errorMsg && (
                      <p className="rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
                        {errorMsg}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(false);
                      void disconnect();
                    }}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 border-t border-[#E2E8F0] pt-3 text-xs font-medium text-[#64748B] hover:text-red-600"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Desconectar cuenta
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {errorMsg && !openMenu && (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs text-red-700">
          {errorMsg}
        </div>
      )}
    </header>
  );
}
