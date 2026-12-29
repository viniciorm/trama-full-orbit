'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  CheckCircle2,
  Code2,
  ExternalLink,
  Eye,
  FileCheck2,
  Film,
  Info,
  Link2,
  Lock,
  PackageCheck,
  Play,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Wrench,
} from 'lucide-react';
import {
  SMART_BRIEF_TEMPLATES,
  type SmartBriefTemplateId,
} from '@/core/domain/smart-brief-templates';
import type { MultiCurrencyFxSnapshot } from '@/core/ports/fx-rate-port';
import {
  CURRENCY_METADATA,
  formatReferenceCurrencyAmount,
  useTramaI18n,
} from '@/lib/i18n';
import { InteractiveTestnetLauncher } from './interactive-testnet-launcher';
import { useWallet } from './wallet-provider';

export interface PublicShowcaseAgreementItem {
  slug: string;
  engagementId: string;
  title: string;
  eventName: string;
  eventDate: string;
  totalAmountUsdc: string;
  status: string;
  isDemo: boolean;
  escrowContractId: string | null;
  escrowIntegrationMode: string | null;
  trustlessWorkViewerUrl: string | null;
  createdAt: string;
}

const TEMPLATE_ICONS: Record<SmartBriefTemplateId, React.ReactNode> = {
  event_photography: <Camera className="h-4 w-4 text-[#059669]" />,
  software_development: <Code2 className="h-4 w-4 text-[#059669]" />,
  technical_services: <Wrench className="h-4 w-4 text-[#059669]" />,
  audiovisual_production: <Film className="h-4 w-4 text-[#059669]" />,
  custom_manufacturing: <PackageCheck className="h-4 w-4 text-[#059669]" />,
  custom_agreement: <Sliders className="h-4 w-4 text-[#059669]" />,
};

export function HomeLandingClient({
  initialFxSnapshot,
  recentAgreements,
  activeCustodyDemo,
  completedDemo,
}: {
  initialFxSnapshot: MultiCurrencyFxSnapshot | null;
  recentAgreements: PublicShowcaseAgreementItem[];
  activeCustodyDemo: PublicShowcaseAgreementItem | null;
  completedDemo: PublicShowcaseAgreementItem | null;
}) {
  const router = useRouter();
  const { locale, currency, fxSnapshot, t } = useTramaI18n();
  const { activeGuidedDemo, startGuidedDemo } = useWallet();

  const effectiveFx = fxSnapshot ?? initialFxSnapshot;
  const activeQuote = effectiveFx?.quotes?.[currency] ?? null;
  const currencyMeta = CURRENCY_METADATA[currency];

  const [demoTemplate, setDemoTemplate] =
    useState<SmartBriefTemplateId>('event_photography');
  const [launchingDemoRole, setLaunchingDemoRole] = useState<
    'client' | 'provider' | null
  >(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  const fmtRef = (usdcVal: number | string) =>
    formatReferenceCurrencyAmount(usdcVal, currency, effectiveFx, locale);

  const handleLaunchGuidedDemo = async (
    initialRole: 'client' | 'provider',
    isReset = false
  ) => {
    setDemoError(null);
    setLaunchingDemoRole(initialRole);
    try {
      const started = await startGuidedDemo({
        initialRole,
        templateId: demoTemplate,
        isReset,
      });
      router.push(`/acuerdos/${started.agreementSlug}`);
    } catch (err) {
      setDemoError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo iniciar la Demo Guiada en Stellar Testnet.',
              'Could not launch Guided Demo on Stellar Testnet.'
            )
      );
      setLaunchingDemoRole(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'awaiting_acceptance':
        return {
          label: t('Esperando aceptación', 'Awaiting acceptance'),
          style: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
        };
      case 'accepted_awaiting_funding':
        return {
          label: t('Pendiente de custodia', 'Awaiting escrow funding'),
          style: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
        };
      case 'funded_active':
        return {
          label: t('Fondos protegidos', 'Funds protected in escrow'),
          style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'milestone_1_released':
        return {
          label: t(
            'Liberación parcial · Fondos protegidos',
            'Partial release · Funds protected'
          ),
          style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'completed':
        return {
          label: t('100% Liquidado', '100% Settled'),
          style: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#0F172A]',
        };
      case 'dispute_resolved':
        return {
          label: t(
            '100% Liquidado · Disputa resuelta',
            '100% Settled · Dispute resolved'
          ),
          style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'disputed':
        return {
          label: t(
            'En disputa · Pendiente árbitro',
            'Disputed · Awaiting arbiter'
          ),
          style: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
        };
      case 'cancelled':
        return {
          label: t('Cancelado / Cerrado', 'Cancelled / Closed'),
          style: 'border-[#CBD5E1] bg-[#F8FAF9] text-[#64748B]',
        };
      default:
        return {
          label: status,
          style: 'border-[#E2E8F0] bg-[#F8FAF9] text-[#475569]',
        };
    }
  };

  const formattedOneUsdcRate = activeQuote
    ? `${currencyMeta.symbol}${activeQuote.unitsPerUsd.toLocaleString(
        currencyMeta.localeFormat,
        {
          minimumFractionDigits: currencyMeta.decimals,
          maximumFractionDigits: currencyMeta.decimals,
        }
      )} ${currency}`
    : null;

  return (
    <div className="space-y-7 sm:space-y-8">
      {/* Hero — User-First Value Proposition */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-9">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            {t(
              'Construido sobre Stellar · Diseñado para cualquier persona',
              'Built on Stellar · Designed for everyone'
            )}
          </span>
          {formattedOneUsdcRate && (
            <span
              data-testid="hero-reflector-rate-pill"
              className="tabular-nums rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-1 text-xs font-medium text-[#475569]"
            >
              {t('Ref. Reflector', 'Reflector Ref.')}: 1 USDC ≈{' '}
              {formattedOneUsdcRate}
            </span>
          )}
        </div>

        <h1 className="font-heading mt-4 max-w-3xl text-2xl font-bold leading-tight tracking-tight text-[#0F172A] sm:mt-5 sm:text-4xl">
          {t(
            'Acuerdos claros, evidencias verificables y pagos protegidos por hitos.',
            'Clear agreements, verifiable evidence, and milestone-protected payments.'
          )}
        </h1>

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#475569] sm:mt-4 sm:text-base">
          {t(
            'Contrata o presenta una propuesta profesional en minutos sin instalar extensiones ni comprar criptomonedas para comisiones. El dinero queda protegido en dólares digitales (USDC) bajo custodia oficial Trustless Work y se libera en ',
            'Hire a service or send a professional proposal in minutes — without installing wallet extensions or buying crypto for gas fees. Funds stay protected in digital dollars (USDC) via official Trustless Work escrow and release in '
          )}
          <strong className="font-semibold text-[#0F172A]">
            {t('una sola firma', 'a single signature')}
          </strong>{' '}
          {t(
            'cuando se cumple cada hito.',
            'as each milestone is verified.'
          )}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <Link
            href="/nuevo?role=client"
            data-testid="hero-create-agreement-link"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#065F46]"
          >
            {t('Contratar un servicio', 'Hire a service')}
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>

          <Link
            href="/nuevo?role=provider"
            data-testid="hero-provider-proposal-link"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-5 py-3 text-sm font-semibold text-[#047857] transition hover:bg-[#D1FAE5]"
          >
            <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
            {t(
              'Soy Fotógrafo / Prestador: crear propuesta',
              "I'm a Photographer / Provider: send proposal"
            )}
          </Link>

          <a
            href="#guided-demo"
            data-testid="hero-launch-guided-demo-btn"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#0F172A] bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1E293B]"
          >
            <Play className="h-4 w-4 shrink-0 text-[#34D399]" />
            {t(
              'Demo Guiada (Contratante · Prestador · Árbitro)',
              'Guided Demo (Client · Provider · Arbitrator)'
            )}
          </a>

          {activeCustodyDemo && (
            <Link
              href={`/acuerdos/${activeCustodyDemo.slug}`}
              data-testid="hero-explore-demo-link"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
            >
              <Eye className="h-4 w-4 shrink-0 text-[#059669]" />
              {t('Ver acuerdo en solo lectura', 'View read-only agreement')}
            </Link>
          )}
        </div>
      </section>

      {/* P0 — Guided Evaluator Demo (Dual-Role Isolated Stellar Testnet Sandbox) */}
      <section
        id="guided-demo"
        data-testid="guided-evaluator-demo-section"
        className="rounded-2xl border-2 border-[#059669]/30 bg-gradient-to-br from-[#ECFDF5]/80 via-white to-[#FFFBEB]/60 p-5 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#047857] bg-[#047857] px-3 py-1 text-xs font-semibold text-white">
            <Play className="h-3.5 w-3.5 shrink-0" />
            {t(
              'Acceso rápido para evaluadores · Sin instalar wallets',
              'Evaluator Quick-Start · No wallet installation required'
            )}
          </span>
          <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
            {t(
              'Transacciones reales en Stellar Testnet · Cuentas aisladas por sesión',
              'Real Stellar Testnet transactions · Isolated accounts per session'
            )}
          </span>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            <h2 className="font-heading text-xl font-bold text-[#0F172A] sm:text-2xl">
              {t(
                'Experimenta el ciclo completo alternando entre Contratante, Prestador y Árbitro',
                'Experience the full lifecycle switching across Client, Provider, and Arbitrator'
              )}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              {t(
                'Prepara al instante tres cuentas exclusivas por sesión en Stellar Testnet (Contratante, Prestador y Árbitro dispute_resolver, con USDC de prueba y 0 llaves privadas en el navegador). Podrás aceptar la invitación, fondear el contrato oficial Trustless Work V2, validar el PIN/QR, sellar evidencias SHA-256, liberar pagos o resolver disputas reales y descargar el comprobante digital verificable (PDF / JSON).',
                'Instantly provisions three dedicated Stellar Testnet accounts per session (Client, Provider, and dispute_resolver Arbitrator, pre-funded with Testnet USDC and zero private keys in the browser). Accept the invitation, fund the official Trustless Work V2 escrow, verify the venue PIN/QR, anchor SHA-256 evidence, release payouts or resolve disputes on-chain, and export the verifiable settlement certificate (PDF / JSON).'
              )}
            </p>

            {/* Template selector for Guided Demo */}
            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                {t(
                  'Elige el caso de uso para la Demo Guiada:',
                  'Choose the use case for the Guided Demo:'
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['event_photography', 'software_development', 'technical_services'] as const).map(
                  (tplId) => {
                    const tpl = SMART_BRIEF_TEMPLATES.find((x) => x.id === tplId)!;
                    const active = demoTemplate === tplId;
                    return (
                      <button
                        key={tplId}
                        type="button"
                        onClick={() => setDemoTemplate(tplId)}
                        data-testid={`demo-template-pill-${tplId}`}
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-[#047857] bg-[#047857] text-white'
                            : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:border-[#047857]'
                        }`}
                      >
                        {tpl.name[locale]} ({tpl.milestones.length}{' '}
                        {t('hitos', 'milestones')})
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                disabled={Boolean(launchingDemoRole)}
                onClick={() => void handleLaunchGuidedDemo('client')}
                data-testid="start-guided-demo-client-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60 sm:text-sm"
              >
                {launchingDemoRole === 'client' ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 shrink-0" />
                )}
                {t(
                  'Entrar como Contratante',
                  'Start Guided Demo as Client'
                )}
              </button>

              <button
                type="button"
                disabled={Boolean(launchingDemoRole)}
                onClick={() => void handleLaunchGuidedDemo('provider')}
                data-testid="start-guided-demo-provider-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#0F172A] bg-[#0F172A] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1E293B] disabled:opacity-60 sm:text-sm"
              >
                {launchingDemoRole === 'provider' ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#34D399]" />
                )}
                {t(
                  'Entrar como Prestador (Aceptar invitación)',
                  'Start as Provider (Accept invitation)'
                )}
              </button>

              {activeGuidedDemo && (
                <Link
                  href={`/acuerdos/${activeGuidedDemo.agreementSlug}`}
                  data-testid="resume-guided-demo-link"
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                >
                  {t('Continuar mi demo activa →', 'Resume active demo →')}
                </Link>
              )}
            </div>

            {launchingDemoRole && (
              <p
                aria-live="polite"
                className="mt-3 text-xs font-semibold text-[#047857]"
              >
                {t(
                  'Creando cuentas Testnet aisladas, acreditando USDC de prueba y generando acuerdo (~6s)...',
                  'Creating isolated Testnet accounts, crediting free Testnet USDC, and generating agreement (~6s)...'
                )}
              </p>
            )}

            {demoError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700"
              >
                {demoError}
              </p>
            )}
          </div>

          {/* Honest Environment Differentiation Box (Section 4 Mandatory Rule) */}
          <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              {t(
                'Transparencia de entornos',
                'Environment boundaries & transparency'
              )}
            </p>
            <ul className="mt-3 space-y-2.5 text-xs text-[#475569]">
              <li>
                <strong className="text-[#047857]">
                  {t('1. Demo Guiada:', '1. Guided Demo:')}
                </strong>{' '}
                {t(
                  'Sesión aislada de evaluación con cambio de rol en 1 clic. Ejecuta contratos reales en Stellar Testnet sin dinero real.',
                  'Isolated evaluator session with 1-click role switch. Executes real contracts on Stellar Testnet with zero real money.'
                )}
              </li>
              <li>
                <strong className="text-[#0F172A]">
                  {t('2. Stellar Testnet Real:', '2. Live Stellar Testnet:')}
                </strong>{' '}
                {t(
                  'Acceso con tu propia Passkey WebAuthn (Smart Account C...) o billetera Stellar (G...) entre dos sesiones reales.',
                  'Sign in with your own WebAuthn Passkey (Smart Account C...) or Stellar wallet (G...) across two real sessions.'
                )}
              </li>
              <li>
                <strong className="text-[#92400E]">
                  {t('3. Koywe Sandbox (RampPort):', '3. Koywe Sandbox (RampPort):')}
                </strong>{' '}
                {t(
                  'Adaptador CLP/LatAm desacoplado listo; conversión bancaria pendiente de credenciales Sandbox de Koywe.',
                  'Decoupled CLP/LatAm adapter ready; live bank ramp pending Koywe Sandbox credentials.'
                )}
              </li>
              <li>
                <strong className="text-[#64748B]">
                  {t('4. Reflector SEP-40:', '4. Reflector SEP-40:')}
                </strong>{' '}
                {t(
                  'Referencia monetaria on-chain informativa. El activo de liquidación del escrow es siempre USDC.',
                  'Informative on-chain currency reference. Escrow settlement asset is always USDC.'
                )}
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* P1 — Smart Brief Templates (Single Reusable Engine across Sectors) */}
      <section
        data-testid="smart-brief-templates-showcase"
        className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0F172A] sm:text-xl">
              {t(
                'Plantillas Smart Brief reutilizables',
                'Reusable Smart Brief Templates'
              )}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] sm:text-sm">
              {t(
                'Un único motor de acuerdos, evidencias y pagos por hitos adaptable a distintos sectores profesionales.',
                'A single milestone agreement, evidence, and escrow engine adaptable across professional sectors.'
              )}
            </p>
          </div>
          <Link
            href="/nuevo"
            className="text-xs font-semibold text-[#047857] hover:underline"
          >
            {t('Personalizar acuerdo →', 'Customize agreement →')}
          </Link>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {SMART_BRIEF_TEMPLATES.map((tpl) => {
            const refBudget = fmtRef(tpl.recommendedRealBudgetUsdc);
            return (
              <Link
                key={tpl.id}
                href={`/nuevo?template=${tpl.id}`}
                data-testid={`landing-template-card-${tpl.id}`}
                className="group flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 transition hover:border-[#059669] hover:bg-white"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]">
                      {TEMPLATE_ICONS[tpl.id]}
                    </span>
                    <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {tpl.milestones.length}{' '}
                      {t('hitos', 'milestones')} ·{' '}
                      {tpl.milestones.map((m) => `${m.percent}%`).join('/')}
                    </span>
                  </div>
                  <h3 className="font-heading mt-3 text-sm font-bold text-[#0F172A] group-hover:text-[#059669]">
                    {tpl.name[locale]}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {tpl.tagline[locale]}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#E2E8F0] pt-2.5 text-[11px]">
                  <span className="tabular-nums font-medium text-[#64748B]">
                    {t('Ej.', 'e.g.')} {tpl.recommendedRealBudgetUsdc} USDC{' '}
                    {refBudget ? `(${refBudget})` : ''}
                  </span>
                  <span className="font-semibold text-[#047857]">
                    {t('Usar →', 'Use →')}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Dual Selector: Read-Only Showcase vs Own Account Interactive */}
      <section
        aria-label={t(
          'Selector de experiencias públicas',
          'Public experiences selector'
        )}
        className="grid gap-6 lg:grid-cols-12"
      >
        {/* Read-Only Public Showcase */}
        <article
          data-testid="public-demo-experience-a"
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 lg:col-span-7"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857]">
                <Eye className="h-3.5 w-3.5 shrink-0" />
                {t(
                  'Casos auditables sin conectar cuenta (Solo lectura)',
                  'Auditable showcase agreements (Read-only, no login)'
                )}
              </span>
              <span className="text-[11px] font-medium text-[#64748B]">
                Trustless Work V2
              </span>
            </div>

            <h2 className="font-heading mt-3 text-xl font-bold text-[#0F172A]">
              {t(
                'Inspecciona contratos y recibos reales en Testnet',
                'Inspect live contracts and receipts on Testnet'
              )}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              {t(
                'Revisa hitos, sellos SHA-256, desglose transparente de comisiones y lectura directa desde Stellar RPC sin registrarte.',
                'Inspect milestones, SHA-256 seals, transparent fee breakdowns, and live Stellar RPC contract state without signing in.'
              )}
            </p>

            <div className="mt-5 space-y-3.5">
              {/* Full Orbit v0.3.0 Verified Arbitrated Case (0% TRAMA Fee + Digital Certificate) */}
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-4 transition hover:border-[#059669]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#047857] bg-[#047857] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    {t(
                      'Full Orbit v0.3.0 · 0% fee · Arbitraje 50/50',
                      'Full Orbit v0.3.0 · 0% fee · 50/50 Arbitration'
                    )}
                  </span>
                  <span className="rounded-full border border-[#A7F3D0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#047857]">
                    {t('7 recibos + Certificado PDF/JSON', '7 receipts + PDF/JSON Certificate')}
                  </span>
                </div>
                <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A]">
                  {t(
                    'Fotografía de Eventos — Santiago Stage Summit (2.50 USDC · Saldo final 0.00 USDC)',
                    'Event Photography — Santiago Stage Summit (2.50 USDC · Final balance 0.00 USDC)'
                  )}
                </h3>
                <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
                  {t(
                    'Hito 1 liberado en 1 firma (0.997 USDC netos) · Hito 2 resuelto 50/50 por árbitro (0.74775 USDC prestador + 0.74775 USDC cliente)',
                    'Milestone 1 released in 1 sig (0.997 USDC net) · Milestone 2 resolved 50/50 by arbiter (0.74775 USDC provider + 0.74775 USDC client)'
                  )}
                </p>
                <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/acuerdos/santiago-stage-summit-4ac1f43260a14e5a"
                    data-testid="demo-card-full-orbit-arbitrated-link"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#065F46]"
                  >
                    {t('Abrir acuerdo y comprobante', 'Open agreement & certificate')}
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </Link>
                  <a
                    href="https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669]"
                  >
                    Trustless Work Viewer
                    <ExternalLink className="h-3 w-3 text-[#059669]" />
                  </a>
                  <a
                    href="https://stellar.expert/explorer/testnet/contract/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669]"
                  >
                    Stellar Expert
                    <ExternalLink className="h-3 w-3 text-[#059669]" />
                  </a>
                </div>
              </div>

              {activeCustodyDemo && (
                <div className="rounded-xl border border-[#A7F3D0] bg-[#F8FAF9] p-4 transition hover:border-[#059669]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                      <Lock className="h-3 w-3 shrink-0" />
                      {t('0.65 USDC protegidos en custodia', '0.65 USDC protected in escrow')}
                    </span>
                    <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {t(
                        'Baseline Stellar Chile (v0.2.0-testnet · Solo lectura)',
                        'Stellar Chile Baseline (v0.2.0-testnet · Read-only)'
                      )}
                    </span>
                  </div>
                  <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A]">
                    {activeCustodyDemo.title}
                  </h3>
                  <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
                    {t(
                      'Hito 1 liberado tras Check-in PIN (0.35 USDC) · Hito 2 con evidencia SHA-256 lista para revisión',
                      'Milestone 1 released after PIN Check-in (0.35 USDC) · Milestone 2 SHA-256 evidence ready for review'
                    )}
                    {fmtRef(0.65) ? ` (${fmtRef(0.65)})` : ''}
                  </p>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/acuerdos/${activeCustodyDemo.slug}`}
                      data-testid="demo-card-custody-link"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#065F46]"
                    >
                      {t('Abrir acuerdo en custodia', 'Open escrow agreement')}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                    {activeCustodyDemo.trustlessWorkViewerUrl && (
                      <a
                        href={activeCustodyDemo.trustlessWorkViewerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669]"
                      >
                        Trustless Work Viewer
                        <ExternalLink className="h-3 w-3 text-[#059669]" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {completedDemo && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 transition hover:border-[#059669]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-[#059669]" />
                      {t('Acuerdo 100% liquidado', '100% settled agreement')}
                    </span>
                    <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {t(
                        'Baseline Stellar Chile (v0.2.0-testnet · Solo lectura)',
                        'Stellar Chile Baseline (v0.2.0-testnet · Read-only)'
                      )}
                    </span>
                  </div>
                  <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A]">
                    {completedDemo.title}
                  </h3>
                  <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
                    {t(
                      `2 hitos verificados y pagados (${completedDemo.totalAmountUsdc} USDC)`,
                      `2 milestones verified and paid (${completedDemo.totalAmountUsdc} USDC)`
                    )}
                    {fmtRef(completedDemo.totalAmountUsdc)
                      ? ` · ${fmtRef(completedDemo.totalAmountUsdc)}`
                      : ''}
                  </p>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/acuerdos/${completedDemo.slug}`}
                      data-testid="demo-card-completed-link"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0F172A] bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E293B]"
                    >
                      {t('Abrir acuerdo completado', 'Open settled agreement')}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </Link>
                    {completedDemo.trustlessWorkViewerUrl && (
                      <a
                        href={completedDemo.trustlessWorkViewerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669]"
                      >
                        Trustless Work Viewer
                        <ExternalLink className="h-3 w-3 text-[#059669]" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <p className="mt-4 text-[11px] text-[#64748B]">
            {t(
              'Estos casos públicos están bloqueados contra escritura para preservar su evidencia histórica ante cualquier visitante.',
              'These public showcase agreements are write-protected to preserve their historical audit trail for all visitors.'
            )}
          </p>
        </article>

        {/* Interactive Own Account Flow */}
        <article
          data-testid="public-demo-experience-b"
          className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 lg:col-span-5"
        >
          <InteractiveTestnetLauncher />
        </article>
      </section>

      {/* How It Works — 4 Steps */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <Link2 className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            {t('1. Acuerdo e invitación', '1. Brief & invitation')}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            {t(
              'Contratante o prestador define hitos claros desde una plantilla y comparte un enlace privado con la contraparte.',
              'Either client or provider configures clear milestones from a template and shares a private invitation link.'
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            {t('2. Aceptación y custodia', '2. Acceptance & escrow')}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            {t(
              'La contraparte acepta con Passkey o wallet y el contratante deposita los USDC en el contrato oficial Trustless Work V2.',
              'The counterparty accepts via Passkey or wallet, and the client locks USDC in an official Trustless Work V2 escrow.'
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <QrCode className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            {t('3. Evidencia y pago en 1 firma', '3. Evidence & 1-sig payout')}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            {t(
              'Se valida asistencia con PIN/QR o entregables con SHA-256, y el contratante aprueba y libera cada hito en una sola firma.',
              'Presence is verified via PIN/QR or deliverables via SHA-256, and the client approves and releases each payout in one signature.'
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <FileCheck2 className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            {t('4. Comprobante auditable', '4. Verifiable receipt')}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            {t(
              'Cero datos personales viajan a la blockchain: solo hashes criptográficos y recibos auditables persistidos para ambas partes.',
              'Zero personal data touches the blockchain — only cryptographic hashes and persistent verifiable receipts for both parties.'
            )}
          </p>
        </div>
      </section>

      {/* Fee & FX Transparency Banner */}
      <section className="grid gap-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAF9] p-5 sm:grid-cols-2 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              {t(
                'Comisión de red cubierta por TRAMA y costos transparentes',
                'Network fee covered by TRAMA & transparent protocol fees'
              )}
            </h3>
            <p className="tabular-nums mt-1 text-xs leading-relaxed text-[#475569]">
              {t(
                'TRAMA cubre las comisiones de red Soroban (XLM) para que operes sin criptomonedas de gas y aplica 0% de comisión propia por defecto. Al liberar fondos solo aplica el 0.3% oficial del protocolo Trustless Work.',
                'TRAMA sponsors Soroban network gas fees (XLM) so users never need gas tokens and charges 0% platform fee by default. Releasing funds applies only the official 0.3% Trustless Work protocol fee.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]">
            <Info className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              {t(
                'Moneda referencial (Reflector) vs. liquidación (USDC)',
                'Reference currency (Reflector) vs. settlement asset (USDC)'
              )}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">
              {t(
                `Puedes visualizar equivalencias en 8 monedas verificadas en Reflector SEP-40 (${currency} activa). Son referencias informativas y no cotizaciones bancarias garantizadas; la custodia liquida siempre en USDC.`,
                `View live equivalents across 8 verified Reflector SEP-40 currencies (${currency} active). Rates are informative references, not guaranteed bank FX quotes; escrow settles strictly in USDC.`
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Public Showcase Directory */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0F172A]">
              {t(
                'Directorio público de demostración en Stellar Testnet',
                'Public Showcase Directory on Stellar Testnet'
              )}
            </h2>
            <p className="text-xs text-[#64748B]">
              {t(
                'Por privacidad, aquí solo aparecen casos públicos de muestra. Tus acuerdos reales son privados y solo accesibles mediante su enlace único.',
                'For privacy, only curated showcase cases appear here. User agreements are private and accessible strictly via their unique shareable link.'
              )}
            </p>
          </div>
          <Link
            href="/nuevo"
            className="text-xs font-semibold text-[#047857] hover:underline"
          >
            {t('+ Crear nuevo acuerdo', '+ Create new agreement')}
          </Link>
        </div>

        {recentAgreements.length > 0 && (
          <div className="mt-4 divide-y divide-[#E2E8F0]">
            {recentAgreements.map((item) => {
              const badge = getStatusBadge(item.status);
              return (
                <Link
                  key={item.slug}
                  href={`/acuerdos/${item.slug}`}
                  className="flex flex-col justify-between gap-3 py-3.5 transition hover:bg-[#F8FAF9] sm:flex-row sm:items-center sm:px-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-words text-sm font-semibold text-[#0F172A]">
                        {item.title}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      {item.isDemo && (
                        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAF9] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                          {new Date(item.createdAt).getTime() <
                          Date.parse('2026-12-21T00:00:00Z')
                            ? t(
                                'Baseline Stellar Chile (v0.2.0-testnet)',
                                'Stellar Chile Baseline (v0.2.0-testnet)'
                              )
                            : t('Solo lectura', 'Read-only')}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {item.eventName} · {item.eventDate} · ID{' '}
                      {item.engagementId}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-left sm:text-right">
                      <span className="tabular-nums block text-sm font-bold text-[#047857]">
                        {item.totalAmountUsdc} USDC
                      </span>
                      {fmtRef(item.totalAmountUsdc) && (
                        <span className="tabular-nums block text-[10px] text-[#64748B]">
                          {fmtRef(item.totalAmountUsdc)}
                        </span>
                      )}
                    </div>
                    {item.status === 'completed' && (
                      <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    )}
                    <ArrowRight className="h-4 w-4 text-[#64748B]" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
