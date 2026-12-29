'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  Fingerprint,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  UserCheck,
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
  const {
    locale,
    setLocale,
    currency,
    setCurrency,
    viewMode,
    isAdvancedView,
    setViewMode,
    t,
  } = useTramaI18n();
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
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!openMenu || typeof document === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenMenu(false);
        triggerBtnRef.current?.focus();
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        e.target instanceof Node &&
        !menuContainerRef.current.contains(e.target)
      ) {
        setOpenMenu(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [openMenu]);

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
              'Error al preparar cuenta de práctica.',
              'Error preparing practice account.'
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
      {/* WCAG 2.4.1 Skip to Main Content Link */}
      <a
        href="#main-content"
        data-testid="skip-to-main-link"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#0F172A] focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        {t('Saltar al contenido principal', 'Skip to main content')}
      </a>

      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-1.5 px-2.5 py-2.5 sm:gap-2.5 sm:px-6 sm:py-3">
        {/* Official TRAMA Brand Mark + Practice/Network Pill */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <Link
            href="/"
            aria-label="TRAMA — Trust in Every Milestone"
            className="flex items-center gap-1.5 rounded-lg py-0.5 sm:gap-2.5"
          >
            {/* Official TRAMA Isotipo: T formed by two interwoven ribbons (Violet #6D4AFF + Mint #42E8B4) */}
            <svg
              width="32"
              height="32"
              viewBox="6 6 52 52"
              fill="none"
              aria-hidden="true"
              className="h-7 w-7 shrink-0 sm:h-8 sm:w-8"
            >
              <path
                d="M10 14C10 11.7909 11.7909 10 14 10H36C41.5228 10 46 14.4772 46 20V22H36V20C36 19.4477 35.5523 19 35 19H14C11.7909 19 10 17.2091 10 15V14Z"
                fill="#6D4AFF"
              />
              <path
                d="M23 23H32V50C32 52.2091 30.2091 54 28 54H27C24.7909 54 23 52.2091 23 50V23Z"
                fill="#6D4AFF"
              />
              <path
                d="M54 14C54 11.7909 52.2091 10 50 10H40V19H50C52.2091 19 54 17.2091 54 15V14Z"
                fill="#42E8B4"
              />
              <path
                d="M18 25.5C18 23.567 19.567 22 21.5 22H40.5C42.9853 22 45 24.0147 45 26.5C45 28.9853 42.9853 31 40.5 31H35V50C35 52.2091 36.7909 54 39 54H40C41.6569 54 43 52.6569 43 51V33.5C46.5 32.2 49 28.9 49 25V22H35.5L21.5 22C19.567 22 18 23.567 18 25.5Z"
                fill="#42E8B4"
              />
              <rect x="23" y="19" width="9" height="2.5" fill="#FFFFFF" />
              <rect x="32" y="22" width="2.5" height="9" fill="#FFFFFF" />
            </svg>
            <div className="min-w-0">
              <span className="font-heading block text-sm font-extrabold tracking-tight text-[#0B1020] sm:text-lg">
                TRAMA
              </span>
              <span className="hidden text-[11px] font-medium text-[#475569] lg:block">
                Trust in Every Milestone
              </span>
            </div>
          </Link>
          <span
            data-testid="header-environment-pill"
            className="hidden rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#047857] min-[390px]:inline-block sm:px-2.5 sm:text-[11px]"
          >
            {isAdvancedView
              ? 'Stellar Testnet'
              : t('Práctica', 'Practice')}
          </span>
        </div>

        {/* Controls: View Mode (D2) + Language + Currency + Account */}
        <div className="flex shrink-0 flex-wrap items-center gap-1 sm:gap-1.5">
          {/* Progressive Disclosure View Switcher (`D2`: Simple vs Auditoría · Web3) */}
          <div
            role="group"
            aria-label={t('Nivel de detalle', 'Experience view mode')}
            data-testid="view-mode-switcher"
            className="inline-flex min-h-[38px] items-center rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] p-0.5 text-[11px] font-bold sm:min-h-[40px]"
          >
            <button
              type="button"
              onClick={() => setViewMode('simple')}
              aria-pressed={viewMode === 'simple'}
              data-testid="view-mode-simple-btn"
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 transition ${
                viewMode === 'simple'
                  ? 'bg-[#047857] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <UserCheck className="hidden h-3 w-3 shrink-0 sm:inline" />
              <span>Simple</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('advanced')}
              aria-pressed={viewMode === 'advanced'}
              data-testid="view-mode-advanced-btn"
              title={t(
                'Ver contratos, hashes SHA-256, direcciones y auditoría Stellar RPC',
                'Show contracts, SHA-256 hashes, addresses & Stellar RPC audit'
              )}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2 py-1 transition ${
                viewMode === 'advanced'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Code2 className="hidden h-3 w-3 shrink-0 sm:inline" />
              <span className="hidden md:inline">
                {t('Auditoría · Web3', 'Audit · Web3')}
              </span>
              <span className="md:hidden">
                {t('Auditoría', 'Audit')}
              </span>
            </button>
          </div>

          {/* Independent Language Switcher (ES / EN) */}
          <div
            role="group"
            aria-label={t('Selector de idioma', 'Language selector')}
            data-testid="locale-switcher"
            className="inline-flex min-h-[38px] items-center rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] p-0.5 text-[11px] font-bold sm:min-h-[40px]"
          >
            <button
              type="button"
              onClick={() => setLocale('es')}
              aria-pressed={locale === 'es'}
              data-testid="locale-es-btn"
              className={`min-h-[32px] rounded-md px-2 py-1 transition ${
                locale === 'es'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setLocale('en')}
              aria-pressed={locale === 'en'}
              data-testid="locale-en-btn"
              className={`min-h-[32px] rounded-md px-2 py-1 transition ${
                locale === 'en'
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A]'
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
            value={currency}
            onChange={(e) =>
              setCurrency(e.target.value as ReferenceCurrencyCode)
            }
            data-testid="currency-switcher"
            className="min-h-[38px] max-w-[4.4rem] rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] px-1.5 text-[11px] font-bold text-[#0F172A] sm:min-h-[40px] sm:max-w-[5rem] sm:px-2 sm:text-xs"
          >
            {VERIFIED_REFLECTOR_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <Link
            href="/nuevo"
            className="hidden min-h-[40px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9] lg:inline-flex"
          >
            <Plus className="h-3.5 w-3.5 text-[#047857]" />
            {t('Nuevo acuerdo', 'New agreement')}
          </Link>

          {!session ? (
            <button
              type="button"
              onClick={handleConnect}
              data-testid="connect-wallet-btn"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[#047857] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#065F46] sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <Fingerprint className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="hidden min-[420px]:inline">
                {isAdvancedView
                  ? t('Acceder / Passkey', 'Sign in / Passkey')
                  : t('Entrar con dispositivo', 'Sign in')}
              </span>
              <span className="min-[420px]:hidden">
                {t('Entrar', 'Sign in')}
              </span>
            </button>
          ) : (
            <div ref={menuContainerRef} className="relative">
              <button
                ref={triggerBtnRef}
                type="button"
                aria-expanded={openMenu}
                aria-controls="trama-account-popover"
                onClick={() => setOpenMenu((v) => !v)}
                data-testid="connected-account-btn"
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                  isGuidedSandbox
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
                    : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAF9]'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isGuidedSandbox ? 'bg-[#B45309]' : 'bg-[#047857]'
                  }`}
                />
                <span className="tabular-nums font-semibold">
                  {formattedUsdc}
                  <span className="hidden min-[360px]:inline"> USDC</span>
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 text-[#475569] sm:h-3.5 sm:w-3.5" />
              </button>

              {openMenu && (
                <div
                  id="trama-account-popover"
                  role="region"
                  aria-label={t('Panel de cuenta', 'Account panel')}
                  className="absolute right-0 mt-2 w-[min(20.5rem,calc(100vw-1.5rem))] rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-lg"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                        {isGuidedSandbox
                          ? t(
                              `Demo Guiada · ${
                                activeGuidedDemo?.activeRole === 'provider'
                                  ? 'Prestador'
                                  : activeGuidedDemo?.activeRole === 'arbitrator'
                                    ? 'Árbitro'
                                    : 'Contratante'
                              }`,
                              `Guided Demo · ${
                                activeGuidedDemo?.activeRole === 'provider'
                                  ? 'Provider'
                                  : activeGuidedDemo?.activeRole === 'arbitrator'
                                    ? 'Arbitrator'
                                    : 'Client'
                              }`
                            )
                          : session.accountType === 'smart_c'
                            ? isAdvancedView
                              ? t(
                                  'Smart Account Passkey (C...)',
                                  'Passkey Smart Account (C...)'
                                )
                              : t(
                                  'Cuenta personal protegida (Passkey)',
                                  'Personal protected account (Passkey)'
                                )
                            : t(
                                'Billetera Stellar conectada',
                                'Connected Stellar Wallet'
                              )}
                      </p>
                      {isAdvancedView ? (
                        <p className="mt-0.5 font-mono text-xs font-medium text-[#0F172A]">
                          {shortAddress(session.address)}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs font-medium text-[#475569]">
                          {t(
                            'Sin comisiones de red ($0) · Práctica sin dinero real',
                            'Zero network fees ($0) · Practice mode'
                          )}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void refreshReadiness()}
                      aria-label={t('Actualizar saldo', 'Refresh balance')}
                      title={t('Actualizar saldo', 'Refresh balance')}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:text-[#0F172A]"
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
                      <span className="text-[#475569]">
                        {t('Moneda referencial', 'Reference currency')}
                      </span>
                      <span className="font-semibold text-[#0F172A]">
                        {locale === 'en'
                          ? CURRENCY_METADATA[currency].labelEn
                          : CURRENCY_METADATA[currency].labelEs}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="text-[#475569]">
                        {t('Recepción USDC', 'USDC reception')}
                      </span>
                      {readiness?.hasUsdcTrustline ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#047857]">
                          <CheckCircle2 className="h-3 w-3" />{' '}
                          {t('Habilitada', 'Enabled')}
                        </span>
                      ) : (
                        <span className="font-semibold text-[#92400E]">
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
                          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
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
                          className="block py-1 text-center text-[11px] font-semibold text-[#92400E] hover:underline"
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
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#047857] px-3 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {t(
                          'Activar recepción de USDC (práctica)',
                          'Enable USDC reception (practice)'
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePrepare('5')}
                      className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      {t(
                        'Obtener +5.00 USDC de práctica',
                        'Get +5.00 free practice USDC'
                      )}
                    </button>

                    <p className="text-center text-[10px] text-[#475569]">
                      {t(
                        'Dólares digitales de prueba (Stellar Testnet) sin valor monetario real.',
                        'Practice digital dollars (Stellar Testnet) with zero real monetary value.'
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
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#047857]"
                      >
                        <Fingerprint className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                        {t(
                          'Dispositivos de respaldo y retiro USDC',
                          'Backup devices & USDC withdrawal'
                        )}
                      </button>
                    )}

                    {busyAction && (
                      <p
                        aria-live="polite"
                        className="text-center text-[11px] font-semibold text-[#047857]"
                      >
                        {busyAction}
                      </p>
                    )}

                    {errorMsg && (
                      <p
                        role="alert"
                        className="rounded-lg bg-red-50 p-2 text-[11px] font-medium text-red-800"
                      >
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
                    className="mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 border-t border-[#E2E8F0] pt-3 text-xs font-semibold text-[#475569] hover:text-red-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {isGuidedSandbox
                      ? t('Salir de la Demo Guiada', 'Exit Guided Demo')
                      : t('Cerrar sesión', 'Sign out')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {errorMsg && !openMenu && (
        <div
          role="alert"
          className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      )}
    </header>
  );
}
