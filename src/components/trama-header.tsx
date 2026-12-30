'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Fingerprint,
  LogOut,
  Plus,
  RefreshCw,
  SlidersHorizontal,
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

export function TramaHeader({ isLanding = false }: { isLanding?: boolean }) {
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
  const [mobilePrefsOpen, setMobilePrefsOpen] = useState(false);
  const [copiedAccountAddr, setCopiedAccountAddr] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobilePrefsBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if ((!openMenu && !mobilePrefsOpen) || typeof document === 'undefined') {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (openMenu) {
          setOpenMenu(false);
          triggerBtnRef.current?.focus();
        } else if (mobilePrefsOpen) {
          setMobilePrefsOpen(false);
          mobilePrefsBtnRef.current?.focus();
        }
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (
        openMenu &&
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
  }, [openMenu, mobilePrefsOpen]);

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
    <header
      className={`sticky top-0 z-30 border-b backdrop-blur ${
        isLanding
          ? 'border-white/10 bg-[#0B1020]/96 text-[#F5F7FB]'
          : 'border-[#E2E8F0] bg-white/95 text-[#0F172A]'
      }`}
    >
      {/* WCAG 2.4.1 Skip to Main Content Link */}
      <a
        href="#main-content"
        data-testid="skip-to-main-link"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#047857] focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        {t('Saltar al contenido principal', 'Skip to main content')}
      </a>

      <div
        className={`mx-auto flex items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3 ${
          isLanding ? 'max-w-6xl' : 'max-w-5xl'
        }`}
      >
        {/* Official TRAMA SVG Logo (`public/brand/trama-logo-primary.svg` on dark landing; `trama-logo-light.svg` on internal light views) */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link
            href="/"
            aria-label="TRAMA — Trust in Every Milestone"
            className="flex shrink-0 items-center rounded-lg py-0.5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                isLanding
                  ? '/brand/trama-logo-primary.svg'
                  : '/brand/trama-logo-light.svg'
              }
              alt="TRAMA"
              width={152}
              height={40}
              className="h-7 w-auto sm:h-8"
            />
          </Link>

          <span
            data-testid="header-environment-pill"
            className={`hidden rounded-full border px-2.5 py-0.5 text-[11px] font-bold sm:inline-block ${
              isLanding
                ? 'border-[#42E8B4]/30 bg-[#42E8B4]/10 text-[#42E8B4]'
                : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
            }`}
          >
            {isAdvancedView
              ? 'Stellar Testnet'
              : t('Testnet · Práctica', 'Testnet · Practice')}
          </span>
        </div>

        {/* Right Controls: Simplified on Mobile (`< md`), Full Inline Bar on Desktop (`>= md`) */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Desktop Inline Controls (`>= md`) */}
          <div className="hidden items-center gap-2 md:flex">
            {/* Progressive Disclosure View Switcher (`D2`: Simple vs Auditoría · Web3) */}
            <div
              role="group"
              aria-label={t('Nivel de detalle', 'Experience view mode')}
              data-testid="view-mode-switcher"
              className={`inline-flex min-h-[40px] items-center rounded-lg border p-0.5 text-[11px] font-bold ${
                isLanding
                  ? 'border-white/15 bg-white/6'
                  : 'border-[#CBD5E1] bg-[#F8FAF9]'
              }`}
            >
              <button
                type="button"
                onClick={() => setViewMode('simple')}
                aria-pressed={viewMode === 'simple'}
                data-testid="view-mode-simple-btn"
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  viewMode === 'simple'
                    ? isLanding
                      ? 'bg-[#42E8B4] text-[#0B1020]'
                      : 'bg-[#047857] text-white'
                    : isLanding
                      ? 'text-[#CBD5E1] hover:text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <UserCheck className="h-3 w-3 shrink-0" />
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
                className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  viewMode === 'advanced'
                    ? isLanding
                      ? 'bg-[#6D4AFF] text-white'
                      : 'bg-[#0F172A] text-white'
                    : isLanding
                      ? 'text-[#CBD5E1] hover:text-white'
                      : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Code2 className="h-3 w-3 shrink-0" />
                <span>{t('Auditoría · Web3', 'Audit · Web3')}</span>
              </button>
            </div>

            {/* Independent Language Switcher (ES / EN) */}
            <div
              role="group"
              aria-label={t('Selector de idioma', 'Language selector')}
              data-testid="locale-switcher"
              className={`inline-flex min-h-[40px] items-center rounded-lg border p-0.5 text-[11px] font-bold ${
                isLanding
                  ? 'border-white/15 bg-white/6'
                  : 'border-[#CBD5E1] bg-[#F8FAF9]'
              }`}
            >
              <button
                type="button"
                onClick={() => setLocale('es')}
                aria-pressed={locale === 'es'}
                data-testid="locale-es-btn"
                className={`min-h-[32px] rounded-md px-2 py-1 transition ${
                  locale === 'es'
                    ? isLanding
                      ? 'bg-white text-[#0B1020]'
                      : 'bg-[#0F172A] text-white'
                    : isLanding
                      ? 'text-[#CBD5E1] hover:text-white'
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
                    ? isLanding
                      ? 'bg-white text-[#0B1020]'
                      : 'bg-[#0F172A] text-white'
                    : isLanding
                      ? 'text-[#CBD5E1] hover:text-white'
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
              className={`min-h-[40px] rounded-lg border px-2 text-xs font-bold ${
                isLanding
                  ? 'border-white/15 bg-[#151D36] text-white'
                  : 'border-[#CBD5E1] bg-[#F8FAF9] text-[#0F172A]'
              }`}
            >
              {VERIFIED_REFLECTOR_CURRENCIES.map((code) => (
                <option
                  key={code}
                  value={code}
                  className={
                    isLanding ? 'bg-[#0B1020] text-white' : 'bg-white text-[#0F172A]'
                  }
                >
                  {code}
                </option>
              ))}
            </select>

            {!isLanding && (
              <Link
                href="/nuevo"
                className="hidden min-h-[40px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9] lg:inline-flex"
              >
                <Plus className="h-3.5 w-3.5 text-[#047857]" />
                {t('Nuevo acuerdo', 'New agreement')}
              </Link>
            )}
          </div>

          {/* Mobile Simplified Preferences Pill (`< md` — keeps mobile header uncluttered!) */}
          <button
            ref={mobilePrefsBtnRef}
            type="button"
            aria-expanded={mobilePrefsOpen}
            aria-controls="trama-mobile-prefs-bar"
            aria-label={t(
              'Idioma, moneda y modo de vista',
              'Language, currency, and view mode'
            )}
            onClick={() => setMobilePrefsOpen((v) => !v)}
            data-testid="mobile-preferences-toggle"
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold md:hidden ${
              isLanding
                ? 'border-white/20 bg-white/10 text-white'
                : 'border-[#CBD5E1] bg-[#F8FAF9] text-[#0F172A]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>
              {locale.toUpperCase()} · {currency}
            </span>
          </button>

          {/* Primary Sign-In or Connected Account Trigger */}
          {!session ? (
            <button
              type="button"
              onClick={handleConnect}
              data-testid="connect-wallet-btn"
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                isLanding
                  ? 'bg-[#42E8B4] text-[#0B1020] hover:bg-[#6EE7B7]'
                  : 'bg-[#047857] text-white hover:bg-[#065F46]'
              }`}
            >
              <Fingerprint className="h-4 w-4 shrink-0" />
              <span className="hidden min-[400px]:inline">
                {isAdvancedView
                  ? t('Acceder / Passkey', 'Sign in / Passkey')
                  : t('Entrar con Passkey', 'Sign in')}
              </span>
              <span className="min-[400px]:hidden">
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
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  isGuidedSandbox
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
                    : isLanding
                      ? 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                      : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAF9]'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isGuidedSandbox
                      ? 'bg-[#B45309]'
                      : isLanding
                        ? 'bg-[#42E8B4]'
                        : 'bg-[#047857]'
                  }`}
                />
                <span className="tabular-nums font-semibold">
                  {formattedUsdc}
                  <span className="hidden min-[360px]:inline"> USDC</span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isGuidedSandbox
                      ? 'text-[#92400E]'
                      : isLanding
                        ? 'text-[#CBD5E1]'
                        : 'text-[#475569]'
                  }`}
                />
              </button>

              {openMenu && (
                <div
                  id="trama-account-popover"
                  role="region"
                  aria-label={t('Panel de cuenta', 'Account panel')}
                  className="absolute right-0 mt-2 w-[min(20.5rem,calc(100vw-1.5rem))] rounded-2xl border border-[#CBD5E1] bg-white p-4 text-[#0F172A] shadow-xl"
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
                            'Sin comisiones de red ($0) · Práctica Testnet',
                            'Zero network fees ($0) · Testnet practice'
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

                  {/* P0.3: Accessible 1-Click Copy Account Address Button (available in both Simple & Advanced Mode) */}
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-2">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                        {t('Dirección de tu cuenta', 'Your account address')}
                      </span>
                      <span
                        data-testid="header-account-short-address"
                        className="block truncate font-mono text-xs font-semibold text-[#0F172A]"
                      >
                        {shortAddress(session.address)}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="header-copy-account-address-btn"
                      aria-label={t(
                        `Copiar dirección completa de la cuenta ${session.address}`,
                        `Copy full account address ${session.address}`
                      )}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(session.address);
                          setCopiedAccountAddr(true);
                          window.setTimeout(
                            () => setCopiedAccountAddr(false),
                            2200
                          );
                        } catch {
                          // Ignore clipboard restriction
                        }
                      }}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#047857] hover:text-[#047857]"
                    >
                      {copiedAccountAddr ? (
                        <>
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                          <span aria-live="polite" className="text-[#047857]">
                            {t('Copiada', 'Copied')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 shrink-0 text-[#475569]" />
                          <span>{t('Copiar', 'Copy')}</span>
                        </>
                      )}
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
                                'Cambiar a rol Prestador',
                                'Switch to Provider role'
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
                          'Activar recepción de USDC (Testnet)',
                          'Enable USDC reception (Testnet)'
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

      {/* Collapsible Mobile Preferences Drawer (`< md` only) */}
      {mobilePrefsOpen && (
        <div
          id="trama-mobile-prefs-bar"
          data-testid="mobile-preferences-drawer"
          className={`border-t px-3 py-3 md:hidden ${
            isLanding
              ? 'border-white/10 bg-[#11182E] text-white'
              : 'border-[#E2E8F0] bg-[#F8FAF9] text-[#0F172A]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                aria-pressed={viewMode === 'simple'}
                onClick={() => setViewMode('simple')}
                data-testid="mobile-view-mode-simple-btn"
                className={`min-h-[34px] rounded-md px-2.5 py-1 ${
                  viewMode === 'simple'
                    ? isLanding
                      ? 'bg-[#42E8B4] text-[#0B1020]'
                      : 'bg-[#047857] text-white'
                    : ''
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'advanced'}
                onClick={() => setViewMode('advanced')}
                data-testid="mobile-view-mode-advanced-btn"
                className={`min-h-[34px] rounded-md px-2.5 py-1 ${
                  viewMode === 'advanced'
                    ? isLanding
                      ? 'bg-[#6D4AFF] text-white'
                      : 'bg-[#0F172A] text-white'
                    : ''
                }`}
              >
                {t('Auditoría · Web3', 'Audit · Web3')}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-current/15 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  aria-pressed={locale === 'es'}
                  onClick={() => setLocale('es')}
                  data-testid="mobile-locale-es-btn"
                  className={`min-h-[34px] rounded-md px-2.5 py-1 ${
                    locale === 'es'
                      ? isLanding
                        ? 'bg-white text-[#0B1020]'
                        : 'bg-[#0F172A] text-white'
                      : ''
                  }`}
                >
                  ES
                </button>
                <button
                  type="button"
                  aria-pressed={locale === 'en'}
                  onClick={() => setLocale('en')}
                  data-testid="mobile-locale-en-btn"
                  className={`min-h-[34px] rounded-md px-2.5 py-1 ${
                    locale === 'en'
                      ? isLanding
                        ? 'bg-white text-[#0B1020]'
                        : 'bg-[#0F172A] text-white'
                      : ''
                  }`}
                >
                  EN
                </button>
              </div>

              <label className="sr-only" htmlFor="trama-mobile-currency-select">
                {t('Moneda referencial', 'Reference currency')}
              </label>
              <select
                id="trama-mobile-currency-select"
                value={currency}
                onChange={(e) =>
                  setCurrency(e.target.value as ReferenceCurrencyCode)
                }
                data-testid="mobile-currency-switcher"
                className={`min-h-[36px] rounded-lg border px-2 text-xs font-bold ${
                  isLanding
                    ? 'border-white/20 bg-[#0B1020] text-white'
                    : 'border-[#CBD5E1] bg-white text-[#0F172A]'
                }`}
              >
                {VERIFIED_REFLECTOR_CURRENCIES.map((code) => (
                  <option
                    key={code}
                    value={code}
                    className={
                      isLanding
                        ? 'bg-[#0B1020] text-white'
                        : 'bg-white text-[#0F172A]'
                    }
                  >
                    {code}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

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
