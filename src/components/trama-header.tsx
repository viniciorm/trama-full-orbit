'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  VERIFIED_REFLECTOR_CURRENCIES,
  type ReferenceCurrencyCode,
} from '@/core/ports/fx-rate-port';
import { CURRENCY_METADATA, useTramaI18n } from '@/lib/i18n';
import { isWalletModalCancelled, useWallet } from './wallet-provider';

function shortAddress(addr: string): string {
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}

export function TramaHeader() {
  const { locale, setLocale, currency, setCurrency, t } = useTramaI18n();
  const {
    session,
    readiness,
    loadingReadiness,
    busyAction,
    activeGuidedDemo,
    connect,
    disconnect,
    switchGuidedDemoRole,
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
        err instanceof Error
          ? err.message
          : t('No se pudo conectar la cuenta.', 'Could not connect account.')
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
        err instanceof Error
          ? err.message
          : t(
              'Error al preparar cuenta en Testnet.',
              'Error preparing Testnet account.'
            )
      );
    }
  };

  const formattedUsdc = readiness
    ? Number(readiness.usdcBalance).toFixed(2)
    : '0.00';

  const isGuidedSandbox = session?.providerKind === 'testnet_judge_sandbox';

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-1.5 px-2.5 py-2.5 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-3">
        {/* Brand + Network Pill */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <Link href="/" className="flex items-center gap-1.5 sm:gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white shadow-xs sm:h-9 sm:w-9">
              <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0">
              <span className="font-heading block text-sm font-bold tracking-tight text-[#0F172A] sm:text-lg">
                TRAMA
              </span>
              <span className="hidden text-[11px] font-medium text-[#64748B] md:block">
                {t(
                  'Acuerdos y pagos protegidos',
                  'Protected milestone agreements'
                )}
              </span>
            </div>
          </Link>
          <span className="hidden rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#059669] min-[375px]:inline-block sm:px-2.5 sm:text-[11px]">
            Testnet
          </span>
        </div>

        {/* Controls: Independent Language + Independent Currency + Account */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Independent Language Switcher (ES / EN) */}
          <div
            role="group"
            aria-label={t('Selector de idioma', 'Language selector')}
            data-testid="locale-switcher"
            className="inline-flex h-9 items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => setLocale('es')}
              aria-pressed={locale === 'es'}
              data-testid="locale-es-btn"
              className={`rounded-md px-1.5 py-1 transition sm:px-2 ${
                locale === 'es'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setLocale('en')}
              aria-pressed={locale === 'en'}
              data-testid="locale-en-btn"
              className={`rounded-md px-1.5 py-1 transition sm:px-2 ${
                locale === 'en'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              EN
            </button>
          </div>

          {/* Independent Reference Currency Selector (8 Verified Reflector Pairs) */}
          <label className="sr-only" htmlFor="trama-currency-select">
            {t('Moneda referencial', 'Reference currency')}
          </label>
          <select
            id="trama-currency-select"
            aria-label={t('Moneda referencial', 'Reference currency')}
            value={currency}
            onChange={(e) =>
              setCurrency(e.target.value as ReferenceCurrencyCode)
            }
            data-testid="currency-switcher"
            className="h-9 max-w-[4.4rem] rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] px-1.5 text-[11px] font-bold text-[#0F172A] focus:border-[#059669] focus:outline-none sm:max-w-[5.2rem] sm:px-2 sm:text-xs"
          >
            {VERIFIED_REFLECTOR_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <Link
            href="/nuevo"
            className="hidden items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9] md:inline-flex"
          >
            <Plus className="h-3.5 w-3.5 text-[#059669]" />
            {t('Nuevo acuerdo', 'New agreement')}
          </Link>

          {!session ? (
            <button
              type="button"
              onClick={handleConnect}
              data-testid="connect-wallet-btn"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#059669] px-2 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#047857] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] sm:min-h-[40px] sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <Fingerprint className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="hidden min-[380px]:inline">
                {t('Acceder / Passkey', 'Sign in / Passkey')}
              </span>
              <span className="min-[380px]:hidden">
                {t('Acceder', 'Sign in')}
              </span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                aria-expanded={openMenu}
                aria-haspopup="menu"
                onClick={() => setOpenMenu((v) => !v)}
                data-testid="connected-account-btn"
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669] sm:min-h-[40px] sm:gap-1.5 sm:px-3 sm:text-xs ${
                  isGuidedSandbox
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
                    : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAF9]'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isGuidedSandbox ? 'bg-[#D97706]' : 'bg-[#059669]'
                  }`}
                />
                <span className="tabular-nums font-semibold">
                  {formattedUsdc}
                  <span className="hidden min-[360px]:inline"> USDC</span>
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 text-[#64748B] sm:h-3.5 sm:w-3.5" />
              </button>

              {openMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-lg"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {isGuidedSandbox
                          ? t(
                              `Demo Guiada · ${
                                activeGuidedDemo?.activeRole === 'provider'
                                  ? 'Prestador'
                                  : 'Contratante'
                              }`,
                              `Guided Demo · ${
                                activeGuidedDemo?.activeRole === 'provider'
                                  ? 'Provider'
                                  : 'Client'
                              }`
                            )
                          : session.accountType === 'smart_c'
                            ? t(
                                'Smart Account Passkey',
                                'Passkey Smart Account'
                              )
                            : t(
                                'Billetera Stellar conectada',
                                'Connected Stellar Wallet'
                              )}
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-medium text-[#0F172A]">
                        {shortAddress(session.address)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void refreshReadiness()}
                      className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#64748B] hover:text-[#0F172A]"
                      title={t('Actualizar saldo', 'Refresh balance')}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          loadingReadiness ? 'animate-spin' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <div className="mt-3 rounded-xl bg-[#F8FAF9] p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#475569]">
                        {t('Saldo disponible', 'Available balance')}
                      </span>
                      <span className="tabular-nums font-bold text-[#0F172A]">
                        {formattedUsdc} USDC
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-[#64748B]">
                        {t('Moneda referencial', 'Reference currency')}
                      </span>
                      <span className="font-semibold text-[#0F172A]">
                        {locale === 'en'
                          ? CURRENCY_METADATA[currency].labelEn
                          : CURRENCY_METADATA[currency].labelEs}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-[#64748B]">
                        {t('Recepción USDC', 'USDC reception')}
                      </span>
                      {readiness?.hasUsdcTrustline ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#059669]">
                          <CheckCircle2 className="h-3 w-3" />{' '}
                          {t('Habilitada', 'Enabled')}
                        </span>
                      ) : (
                        <span className="font-semibold text-[#D97706]">
                          {t('Requiere activación', 'Activation required')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {isGuidedSandbox && activeGuidedDemo && (
                      <div className="space-y-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            const nextRole =
                              activeGuidedDemo.activeRole === 'client'
                                ? 'provider'
                                : 'client';
                            void switchGuidedDemoRole(nextRole);
                          }}
                          data-testid="header-switch-demo-role-btn"
                          className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                          {activeGuidedDemo.activeRole === 'client'
                            ? t(
                                'Cambiar a rol Prestador (Fotógrafo)',
                                'Switch to Provider (Photographer) role'
                              )
                            : t(
                                'Cambiar a rol Contratante',
                                'Switch to Contracting Client role'
                              )}
                        </button>
                        <Link
                          href={`/acuerdos/${activeGuidedDemo.agreementSlug}`}
                          onClick={() => setOpenMenu(false)}
                          className="block text-center text-[11px] font-semibold text-[#92400E] hover:underline"
                        >
                          {t(
                            'Ir a mi acuerdo de Demo Guiada →',
                            'Open my Guided Demo agreement →'
                          )}
                        </Link>
                      </div>
                    )}

                    {!readiness?.hasUsdcTrustline && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handlePrepare()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {t(
                          'Activar recepción de USDC (Testnet)',
                          'Enable USDC reception (Testnet)'
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePrepare('5')}
                      className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#059669] hover:bg-[#D1FAE5] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      {t(
                        'Obtener +5.00 USDC de prueba',
                        'Get +5.00 free Testnet USDC'
                      )}
                    </button>

                    <p className="text-center text-[10px] text-[#64748B]">
                      {t(
                        'Fondos USDC Testnet sin valor monetario real.',
                        'Stellar Testnet USDC funds have no real monetary value.'
                      )}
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
                        {t(
                          'Seguridad, Respaldo y Retiro USDC',
                          'Security, Backup & USDC Withdrawal'
                        )}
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
                    {isGuidedSandbox
                      ? t('Salir de la Demo Guiada', 'Exit Guided Demo')
                      : t('Desconectar cuenta', 'Disconnect account')}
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
