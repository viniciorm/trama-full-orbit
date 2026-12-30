'use client';

import React, { useState } from 'react';
import Image from 'next/image';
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
  Fingerprint,
  Info,
  Link2,
  Lock,
  PackageCheck,
  Play,
  QrCode,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sliders,
  Sparkles,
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
  event_photography: <Camera className="h-4 w-4 text-[#047857]" />,
  software_development: <Code2 className="h-4 w-4 text-[#5835EB]" />,
  technical_services: <Wrench className="h-4 w-4 text-[#047857]" />,
  audiovisual_production: <Film className="h-4 w-4 text-[#5835EB]" />,
  custom_manufacturing: <PackageCheck className="h-4 w-4 text-[#047857]" />,
  custom_agreement: <Sliders className="h-4 w-4 text-[#5835EB]" />,
};

type BilateralScenarioId = 'audiovisual' | 'photography' | 'technical';
type BilateralPerspective = 'both' | 'client' | 'provider';

const ILLUSTRATIVE_SCENARIOS: Record<
  BilateralScenarioId,
  {
    sectorEs: string;
    sectorEn: string;
    totalUsdc: number;
    releasedUsdc: number;
    protectedUsdc: number;
    releasedPct: number;
    clientRoleEs: string;
    clientRoleEn: string;
    providerRoleEs: string;
    providerRoleEn: string;
    m1LabelEs: string;
    m1LabelEn: string;
    m2LabelEs: string;
    m2LabelEn: string;
    clientViewNoteEs: string;
    clientViewNoteEn: string;
    providerViewNoteEs: string;
    providerViewNoteEn: string;
  }
> = {
  audiovisual: {
    sectorEs: 'Producción Audiovisual (3 hitos)',
    sectorEn: 'Audiovisual Production (3 milestones)',
    totalUsdc: 900,
    releasedUsdc: 315,
    protectedUsdc: 585,
    releasedPct: 35,
    clientRoleEs: 'Contratante · Producción Cultural',
    clientRoleEn: 'Client · Cultural Production',
    providerRoleEs: 'Prestador · Equipo Audiovisual',
    providerRoleEn: 'Provider · Audiovisual Crew',
    m1LabelEs: 'Hito 1 · Rodaje en locación verificado con PIN',
    m1LabelEn: 'Milestone 1 · On-location filming verified via PIN',
    m2LabelEs: 'Hitos 2 y 3 · Primer corte y máster 4K en resguardo',
    m2LabelEn: 'Milestones 2 & 3 · Rough cut and 4K master protected',
    clientViewNoteEs:
      'El presupuesto solo se libera a medida que confirmas cada entrega acordada.',
    clientViewNoteEn:
      'Your budget releases strictly as you review and confirm each agreed milestone.',
    providerViewNoteEs:
      'Inicias el rodaje y la edición sabiendo que los 585 USDC restantes ya están reservados.',
    providerViewNoteEn:
      'You film and edit knowing the remaining 585 USDC are already locked in independent escrow.',
  },
  photography: {
    sectorEs: 'Fotografía de Eventos (2 hitos)',
    sectorEn: 'Event Photography (2 milestones)',
    totalUsdc: 450,
    releasedUsdc: 180,
    protectedUsdc: 270,
    releasedPct: 40,
    clientRoleEs: 'Contratante · Organización de Evento',
    clientRoleEn: 'Client · Event Organizer',
    providerRoleEs: 'Prestador · Fotógrafa Independiente',
    providerRoleEn: 'Provider · Independent Photographer',
    m1LabelEs: 'Hito 1 · Llegada puntual confirmada en recinto (40%)',
    m1LabelEn: 'Milestone 1 · On-site arrival confirmed at venue (40%)',
    m2LabelEs: 'Hito 2 · Galería editada en alta resolución (60%)',
    m2LabelEn: 'Milestone 2 · High-res edited gallery protected (60%)',
    clientViewNoteEs:
      'Confirmas asistencia en puerta con un código privado y apruebas el saldo al recibir la galería.',
    clientViewNoteEn:
      'Confirm arrival at the door with a private code and release the balance upon gallery delivery.',
    providerViewNoteEs:
      'Recibes el primer pago al llegar al evento y el saldo queda asegurado mientras editas.',
    providerViewNoteEn:
      'Receive your first payout upon venue check-in while your final payout stays protected during editing.',
  },
  technical: {
    sectorEs: 'Servicios Técnicos (3 hitos)',
    sectorEn: 'Technical Services (3 milestones)',
    totalUsdc: 240,
    releasedUsdc: 60,
    protectedUsdc: 180,
    releasedPct: 25,
    clientRoleEs: 'Contratante · Administración de Recinto',
    clientRoleEn: 'Client · Facility Manager',
    providerRoleEs: 'Prestador · Especialista Técnico',
    providerRoleEn: 'Provider · Technical Specialist',
    m1LabelEs: 'Hito 1 · Visita de diagnóstico en terreno (25%)',
    m1LabelEn: 'Milestone 1 · On-site diagnostic visit (25%)',
    m2LabelEs: 'Hitos 2 y 3 · Reparación e inspección final (75%)',
    m2LabelEn: 'Milestones 2 & 3 · Repair & final sign-off protected (75%)',
    clientViewNoteEs:
      'Cada etapa técnica queda respaldada con registro de visita, informe y conformidad final.',
    clientViewNoteEn:
      'Every technical stage is backed by an arrival check-in, work report, and final sign-off.',
    providerViewNoteEs:
      'Compras repuestos y ejecutas la instalación con el presupuesto total ya depositado.',
    providerViewNoteEn:
      'Source parts and complete the installation with the full budget already funded.',
  },
};

function WovenRibbonMotif({ flip = false }: { flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 320 34"
      fill="none"
      aria-hidden="true"
      className={`h-6 w-full max-w-[15rem] select-none sm:h-7 ${
        flip ? 'scale-x-[-1]' : ''
      }`}
    >
      <path
        d="M0 24 C 40 24, 56 8, 96 8 C 136 8, 152 26, 192 26 C 232 26, 252 10, 292 10 L 320 10"
        stroke="#6D4AFF"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path
        d="M0 10 C 40 10, 56 26, 96 26 C 136 26, 152 8, 192 8 C 232 8, 252 24, 292 24 L 320 24"
        stroke="#42E8B4"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HomeLandingClient({
  initialFxSnapshot,
  recentAgreements,
  activeCustodyDemo,
  completedDemo,
  configuredPlatformFeePercent = 0,
}: {
  initialFxSnapshot: MultiCurrencyFxSnapshot | null;
  recentAgreements: PublicShowcaseAgreementItem[];
  activeCustodyDemo: PublicShowcaseAgreementItem | null;
  completedDemo: PublicShowcaseAgreementItem | null;
  configuredPlatformFeePercent?: number;
}) {
  const router = useRouter();
  const { locale, currency, isAdvancedView, setViewMode, fxSnapshot, t } =
    useTramaI18n();
  const { activeGuidedDemo, startGuidedDemo } = useWallet();

  const effectiveFx = fxSnapshot ?? initialFxSnapshot;
  const activeQuote = effectiveFx?.quotes?.[currency] ?? null;
  const currencyMeta = CURRENCY_METADATA[currency];

  const [scenarioId, setScenarioId] =
    useState<BilateralScenarioId>('audiovisual');
  const [perspective, setPerspective] = useState<BilateralPerspective>('both');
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
          label: t('Dinero protegido', 'Funds protected'),
          style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'milestone_1_released':
        return {
          label: t(
            'Liberación parcial · Dinero protegido',
            'Partial payout · Funds protected'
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
          style: 'border-[#CBD5E1] bg-[#F8FAF9] text-[#475569]',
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

  const activeScenario = ILLUSTRATIVE_SCENARIOS[scenarioId];

  return (
    <div className="bg-[#FAF8F4] text-[#0B1020]">
      {/* ==================================================================== */}
      {/* 1. HERO & VALUE PROPOSITION + BILATERAL PACT BOARD (Proposals A+B+C) */}
      {/* ==================================================================== */}
      <section className="mx-auto max-w-6xl px-4 pt-7 pb-10 sm:px-6 sm:pt-12 sm:pb-14">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left 7 Cols — Human Headline & 3 Role-Differentiated Primary Actions */}
          <div className="min-w-0 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#E4DFD5] bg-white px-3.5 py-1 text-xs font-bold text-[#0B1020] shadow-2xs">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-gradient-to-tr from-[#6D4AFF] to-[#42E8B4]"
                />
                TRAMA — Trust in Every Milestone.
              </span>
              <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-[11px] font-bold text-[#047857]">
                {t(
                  'Entorno de práctica · Stellar Testnet',
                  'Practice environment · Stellar Testnet'
                )}
              </span>
            </div>

            <h1 className="font-heading mt-5 text-3xl font-extrabold leading-[1.08] tracking-tight text-[#0B1020] sm:text-5xl lg:text-[3.35rem]">
              <span className="block">
                {t('Tu trabajo vale.', 'Your work matters.')}
              </span>
              <span className="mt-1 block">
                {t('Tu dinero también.', 'So does your money.')}
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#3F4756] sm:text-lg">
              {t(
                'Acuerden el trabajo, protejan el pago y avancen juntos, hito a hito. Sin instalar billeteras ni necesitar conocimientos de criptomonedas.',
                'Agree on the work, protect the payment, and move forward together, milestone by milestone. No wallet extensions or cryptocurrency knowledge required.'
              )}
            </p>

            {/* Primary Actions Differentiated by Role */}
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href="/nuevo?role=client"
                data-testid="hero-create-agreement-link"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#047857] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#065F46]"
              >
                {t('Quiero contratar un servicio', 'I want to hire a service')}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>

              <Link
                href="/nuevo?role=provider"
                data-testid="hero-provider-proposal-link"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#5835EB] px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-[#4725D6]"
              >
                {t('Quiero ofrecer mis servicios', 'I want to offer my services')}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>

              <a
                href="#guided-demo"
                data-testid="hero-launch-guided-demo-btn"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-[#0B1020] bg-white px-5 py-3 text-sm font-bold text-[#0B1020] transition hover:bg-[#F3EFE7]"
              >
                <Play className="h-4 w-4 shrink-0 text-[#047857]" />
                {t(
                  'Probar demo guiada sin registro',
                  'Try guided demo without registration'
                )}
              </a>
            </div>

            {/* Dynamic Reflector FX & Transparent Fee Pill Strip */}
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-[#3F4756]">
              <span className="inline-flex items-center gap-1.5">
                <Fingerprint className="h-3.5 w-3.5 shrink-0 text-[#5835EB]" />
                {t(
                  'Acceso con huella, Face ID o PIN',
                  'Device fingerprint, Face ID, or PIN'
                )}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                {configuredPlatformFeePercent > 0
                  ? t(
                      `Costo de red patrocinado ($0) · 0.3% protocolo · ${configuredPlatformFeePercent}% parámetro prueba`,
                      `Sponsored network cost ($0) · 0.3% protocol · ${configuredPlatformFeePercent}% test param`
                    )
                  : t(
                      'Costo de red patrocinado ($0) · 0.3% protocolo · 0% TRAMA',
                      'Sponsored network cost ($0) · 0.3% protocol · 0% TRAMA'
                    )}
              </span>
              {formattedOneUsdcRate && (
                <span
                  data-testid="hero-reflector-rate-pill"
                  className="tabular-nums rounded-full border border-[#E4DFD5] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0B1020]"
                >
                  {t('Ref. Reflector:', 'Reflector Ref.:')} 1 USDC ≈{' '}
                  {formattedOneUsdcRate}
                </span>
              )}
            </div>
          </div>

          {/* Right 5 Cols — Interactive Bilateral Pact Board (`Contratante ↔ Prestador`) */}
          <aside
            aria-label={t(
              'Tablero bilateral ilustrativo Contratante y Prestador',
              'Illustrative bilateral Client and Provider pact board'
            )}
            data-testid="hero-bilateral-pact-card"
            className="min-w-0 rounded-3xl border border-[#E4DFD5] bg-white p-4 shadow-[0_20px_48px_-20px_rgba(11,16,32,0.12)] sm:p-6 lg:col-span-5"
          >
            {/* Honest Illustrative Label vs Real Testnet Cases Link */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                data-testid="hero-bilateral-illustrative-badge"
                className="rounded-full border border-[#DDD6FE] bg-[#F5F3FF] px-3 py-0.5 text-[11px] font-bold text-[#5835EB]"
              >
                {t('Ejemplo ilustrativo', 'Illustrative example')}
              </span>
              <a
                href="#casos-verificados"
                className="text-[11px] font-bold text-[#047857] hover:underline"
              >
                {t(
                  'Ver casos reales en Testnet ↓',
                  'See real Testnet cases ↓'
                )}
              </a>
            </div>

            {/* Sector Switcher inside the Bilateral Board */}
            <div
              role="group"
              aria-label={t('Escenario ilustrativo', 'Illustrative scenario')}
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {(
                [
                  { id: 'audiovisual' as const, es: 'Audiovisual', en: 'Audiovisual' },
                  { id: 'photography' as const, es: 'Fotografía', en: 'Photography' },
                  { id: 'technical' as const, es: 'Serv. Técnicos', en: 'Technical' },
                ]
              ).map((item) => {
                const active = scenarioId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setScenarioId(item.id)}
                    className={`min-h-[30px] rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? 'bg-[#0B1020] text-white'
                        : 'border border-[#E4DFD5] bg-[#FAF8F4] text-[#3F4756] hover:text-[#0B1020]'
                    }`}
                  >
                    {t(item.es, item.en)}
                  </button>
                );
              })}
            </div>

            {/* Bilateral Connection: Contratante (Violet) <-> Prestador (Emerald) */}
            <div
              data-testid="hero-bilateral-roles-bar"
              className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-2 sm:gap-2 sm:p-3"
            >
              <button
                type="button"
                data-testid="bilateral-role-client-btn"
                aria-pressed={perspective === 'client'}
                onClick={() =>
                  setPerspective((p) => (p === 'client' ? 'both' : 'client'))
                }
                className={`inline-flex min-h-[38px] w-full items-center justify-start gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition sm:gap-2 sm:px-3 ${
                  perspective === 'client'
                    ? 'bg-[#5835EB] text-white shadow-2xs'
                    : 'bg-[#EDE9FE] text-[#4C1D95] hover:bg-[#DDD6FE]'
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/90 text-[10px] font-extrabold text-[#5835EB] sm:h-7 sm:w-7 sm:text-xs">
                  C
                </span>
                <span className="whitespace-nowrap text-xs font-bold">
                  {t('Contratante', 'Client')}
                </span>
              </button>

              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E4DFD5] bg-white text-[#0B1020] sm:h-8 sm:w-8"
              >
                <Link2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>

              <button
                type="button"
                data-testid="bilateral-role-provider-btn"
                aria-pressed={perspective === 'provider'}
                onClick={() =>
                  setPerspective((p) => (p === 'provider' ? 'both' : 'provider'))
                }
                className={`inline-flex min-h-[38px] w-full items-center justify-end gap-1.5 rounded-xl px-2.5 py-1.5 text-right transition sm:gap-2 sm:px-3 ${
                  perspective === 'provider'
                    ? 'bg-[#047857] text-white shadow-2xs'
                    : 'bg-[#ECFDF5] text-[#065F46] hover:bg-[#D1FAE5]'
                }`}
              >
                <span className="whitespace-nowrap text-xs font-bold">
                  {t('Prestador', 'Provider')}
                </span>
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/90 text-[10px] font-extrabold text-[#047857] sm:h-7 sm:w-7 sm:text-xs">
                  P
                </span>
              </button>
            </div>

            {/* Financial Pact Summary (`Total`, `Liberados`, `Protegidos` + Dynamic Reflector) */}
            <div className="mt-4 rounded-2xl border border-[#E4DFD5] bg-[#F8F7FC] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E2DFEC] pb-3">
                <div>
                  <span className="block text-xs font-bold text-[#3F4756]">
                    {t('Total del acuerdo', 'Total agreement')}
                  </span>
                  <span className="text-[11px] text-[#3F4756]">
                    {t(activeScenario.sectorEs, activeScenario.sectorEn)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="tabular-nums font-heading block text-xl font-extrabold text-[#0B1020]">
                    {activeScenario.totalUsdc} USDC
                  </span>
                  {fmtRef(activeScenario.totalUsdc) && (
                    <span className="tabular-nums block text-[11px] font-semibold text-[#3F4756]">
                      {fmtRef(activeScenario.totalUsdc)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#42E8B4]/25 text-[#047857]">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="tabular-nums font-heading text-base font-extrabold text-[#0B1020]">
                      {activeScenario.releasedUsdc} USDC
                    </p>
                    <p className="text-xs font-semibold text-[#047857]">
                      {t('Liberados', 'Released')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 border-l border-[#E2DFEC] pl-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EDE9FE] text-[#5835EB]">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="tabular-nums font-heading text-base font-extrabold text-[#0B1020]">
                      {activeScenario.protectedUsdc} USDC
                    </p>
                    <p className="text-xs font-semibold text-[#5835EB]">
                      {t('Protegidos', 'Protected')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Dual-Tone Progress Bar */}
              <div
                aria-hidden="true"
                className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#E2DFEC]"
              >
                <div
                  className="rounded-full bg-[#047857] transition-all"
                  style={{ width: `${activeScenario.releasedPct}%` }}
                />
                <div
                  className="bg-[#6D4AFF]/35 transition-all"
                  style={{ width: `${100 - activeScenario.releasedPct}%` }}
                />
              </div>
            </div>

            {/* Dual Perspective Insight Cards */}
            <div className="mt-3.5 space-y-2 text-xs">
              {(perspective === 'both' || perspective === 'client') && (
                <div className="rounded-xl border border-[#DDD6FE] bg-[#FAF8FF] p-3">
                  <p className="font-bold text-[#4C1D95]">
                    {t(activeScenario.clientRoleEs, activeScenario.clientRoleEn)}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-[#3F4756]">
                    {t(
                      activeScenario.clientViewNoteEs,
                      activeScenario.clientViewNoteEn
                    )}
                  </p>
                </div>
              )}
              {(perspective === 'both' || perspective === 'provider') && (
                <div className="rounded-xl border border-[#A7F3D0] bg-[#F4FDF9] p-3">
                  <p className="font-bold text-[#065F46]">
                    {t(
                      activeScenario.providerRoleEs,
                      activeScenario.providerRoleEn
                    )}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-[#3F4756]">
                    {t(
                      activeScenario.providerViewNoteEs,
                      activeScenario.providerViewNoteEn
                    )}
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 2. WOVEN RIBBON JOURNEY: ACUERDA · PROTEGE · VERIFICA · PAGA         */}
      {/* ==================================================================== */}
      <section className="border-y border-[#E4DFD5] bg-white/75 py-8 sm:py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col items-center justify-center gap-3 md:flex-row md:gap-5">
            <div className="hidden flex-1 justify-end md:flex">
              <WovenRibbonMotif />
            </div>
            <h2 className="font-heading text-center text-xl font-extrabold tracking-tight text-[#0B1020] sm:text-2xl">
              {t(
                'Acuerda  ·  Protege  ·  Verifica  ·  Paga',
                'Agree  ·  Protect  ·  Verify  ·  Pay'
              )}
            </h2>
            <div className="flex flex-1 justify-center md:justify-start">
              <WovenRibbonMotif flip />
            </div>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EDE9FE] text-xs font-extrabold text-[#5835EB]">
                1
              </span>
              <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
                {t('Acuerda', 'Agree')}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'Contratante o prestador define de 2 a 5 hitos con montos y plazos claros desde una plantilla, y comparte un enlace privado.',
                  'Either client or provider defines 2 to 5 milestones with clear amounts and target dates from a template, then shares a private link.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECFDF5] text-xs font-extrabold text-[#047857]">
                2
              </span>
              <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
                {t('Protege', 'Protect')}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'La contraparte acepta con su Passkey (o billetera) y el contratante deposita los USDC en custodia oficial no custodial.',
                  'The counterparty accepts via Passkey (or wallet), and the client deposits USDC into official non-custodial escrow.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EDE9FE] text-xs font-extrabold text-[#5835EB]">
                3
              </span>
              <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
                {t('Verifica', 'Verify')}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'Se registra presencia con PIN/QR o entrega digital con sello SHA-256 (que prueba integridad del registro; el cliente revisa el trabajo antes de aceptar).',
                  'Presence is recorded via PIN/QR or digital delivery via SHA-256 seal (proving record integrity while the client independently reviews the deliverable).'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECFDF5] text-xs font-extrabold text-[#047857]">
                4
              </span>
              <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
                {t('Paga', 'Pay')}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'El contratante confirma y libera el pago en una sola autorización desde su dispositivo, generando un comprobante digital PDF/JSON.',
                  'The client confirms and releases the payout in a single device authorization, issuing a verifiable PDF/JSON settlement certificate.'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 3. EDITORIAL PHOTOGRAPHY & REAL-WORLD HUMAN PROBLEM (Proposal A)     */}
      {/* ==================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="max-w-3xl">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#5835EB]">
            {t(
              'El problema real en el trabajo independiente',
              'The real-world trust gap in independent work'
            )}
          </span>
          <h2 className="font-heading mt-2 text-2xl font-extrabold text-[#0B1020] sm:text-3xl">
            {t(
              'Construido para personas que cumplen en terreno, estudio y proyectos digitales.',
              'Built for people delivering on-site, in the studio, and across digital projects.'
            )}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#3F4756] sm:text-base">
            {t(
              'Coordinar acuerdos por mensajes sueltos y transferencias sin respaldo expone a ambas partes: quien contrata teme pagar anticipos sin garantía de entrega, y quien trabaja arriesga semanas de esfuerzo frente a pagos tardíos o cambios informales.',
              'Coordinating work over scattered chats and unprotected wire transfers exposes both sides: clients hesitate to send upfront deposits without delivery certainty, while independent professionals risk weeks of work against late or disputed payouts.'
            )}
          </p>
        </div>

        {/* 3 Original Editorial Documentary Photographs */}
        <div className="mt-7 grid gap-5 md:grid-cols-3">
          <figure className="overflow-hidden rounded-2xl border border-[#E4DFD5] bg-white shadow-2xs">
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#161C30]">
              <Image
                src="/landing/stage-photographer.jpg"
                alt={t(
                  'Escena editorial ilustrativa: fotógrafa cubriendo un concierto cultural en vivo',
                  'Illustrative editorial scene: photographer covering a live cultural concert'
                )}
                width={800}
                height={450}
                className="h-full w-full object-cover"
                priority
              />
            </div>
            <figcaption className="p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                {t('Eventos, Fotografía y Cultura', 'Events, Photography & Culture')}
              </span>
              <p className="mt-1 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'Check-in presencial con PIN/QR al llegar al recinto y liberación final al entregar la galería editada.',
                  'On-site PIN/QR arrival verification at the venue and final payout release upon edited gallery delivery.'
                )}
              </p>
            </figcaption>
          </figure>

          <figure className="overflow-hidden rounded-2xl border border-[#E4DFD5] bg-white shadow-2xs">
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#161C30]">
              <Image
                src="/landing/audiovisual-crew.jpg"
                alt={t(
                  'Escena editorial ilustrativa: equipo de producción audiovisual filmando en un teatro',
                  'Illustrative editorial scene: audiovisual production crew filming inside a theater'
                )}
                width={800}
                height={450}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#5835EB]">
                {t('Producción Audiovisual y Equipos', 'Audiovisual Production & Crews')}
              </span>
              <p className="mt-1 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'Presupuesto reservado por etapas desde la jornada de rodaje hasta el primer corte y el máster final.',
                  'Staged budget protection from location filming through rough cut review and final master approval.'
                )}
              </p>
            </figcaption>
          </figure>

          <figure className="overflow-hidden rounded-2xl border border-[#E4DFD5] bg-white shadow-2xs">
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#161C30]">
              <Image
                src="/landing/technical-specialist.jpg"
                alt={t(
                  'Escena editorial ilustrativa: especialista técnico reparando equipamiento en banco de trabajo',
                  'Illustrative editorial scene: technical specialist repairing equipment at a workbench'
                )}
                width={800}
                height={450}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
                {t(
                  'Servicios Técnicos, Talleres y Software',
                  'Technical Services, Workshops & Software'
                )}
              </span>
              <p className="mt-1 text-xs leading-relaxed text-[#3F4756]">
                {t(
                  'Diagnóstico, fabricación o entregas de software con plazos acordados, prórrogas bilaterales y recepción verificable.',
                  'Diagnostics, custom builds, or software milestones with clear target dates, bilateral extensions, and verifiable sign-off.'
                )}
              </p>
            </figcaption>
          </figure>
        </div>

        {/* Bilateral Problem Resolution Strip (Client vs Provider) */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#E4DFD5] border-t-4 border-t-[#6D4AFF] bg-white p-5">
            <h3 className="font-heading text-base font-bold text-[#0B1020]">
              {t('Qué resuelve para quien contrata', 'What TRAMA solves for clients')}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756] sm:text-sm">
              {t(
                'Reemplaza el anticipo a ciegas por fondos protegidos que solo se liberan cuando confirmas hitos concretos, con reglas claras de prórroga o mediación si surge un imprevisto.',
                'Replaces blind upfront transfers with protected funds that release only as you confirm concrete milestones, backed by clear extension and mediation rules.'
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4DFD5] border-t-4 border-t-[#047857] bg-white p-5">
            <h3 className="font-heading text-base font-bold text-[#0B1020]">
              {t(
                'Qué resuelve para quien ofrece servicios',
                'What TRAMA solves for service providers'
              )}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756] sm:text-sm">
              {t(
                'Acredita antes de comenzar que el dinero del encargo existe y está reservado, evitando trabajar sin respaldo y recibiendo cada pago parcial o final con comprobante verificable.',
                'Proves upfront that the project budget is funded and reserved before you begin work, releasing each milestone payout directly to your account with a verifiable receipt.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 4. ALL 6 MULTISECTORAL USE CASES (Smart Brief Templates)             */}
      {/* ==================================================================== */}
      <section
        data-testid="smart-brief-templates-showcase"
        className="mx-auto max-w-6xl px-4 pb-10 sm:px-6 sm:pb-14"
      >
        <div className="rounded-3xl border border-[#E4DFD5] bg-white p-5 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#047857]">
                {t('Motor multisectorial', 'Multisectoral agreement engine')}
              </span>
              <h2 className="font-heading mt-1 text-xl font-extrabold text-[#0B1020] sm:text-2xl">
                {t(
                  'Seis plantillas Smart Brief listas para distintos sectores',
                  'Six Smart Brief templates ready across professional sectors'
                )}
              </h2>
              <p className="mt-1 text-xs text-[#3F4756] sm:text-sm">
                {t(
                  'La fotografía de eventos fue nuestro punto de partida; el mismo motor protege acuerdos de 2 a 5 hitos en múltiples oficios.',
                  'Event photography was our starting point; the same engine protects 2-to-5 milestone agreements across industries.'
                )}
              </p>
            </div>
            <Link
              href="/nuevo"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-bold text-[#0B1020] hover:border-[#047857]"
            >
              {t('Personalizar desde cero →', 'Customize from scratch →')}
            </Link>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SMART_BRIEF_TEMPLATES.map((tpl) => {
              const refBudget = fmtRef(tpl.recommendedRealBudgetUsdc);
              return (
                <Link
                  key={tpl.id}
                  href={`/nuevo?template=${tpl.id}`}
                  data-testid={`landing-template-card-${tpl.id}`}
                  className="group flex flex-col justify-between rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] p-4 transition hover:border-[#047857] hover:bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E4DFD5] bg-white">
                        {TEMPLATE_ICONS[tpl.id]}
                      </span>
                      <span className="rounded-full border border-[#E4DFD5] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#3F4756]">
                        {tpl.milestones.length} {t('hitos', 'milestones')} ·{' '}
                        {tpl.milestones.map((m) => `${m.percent}%`).join('/')}
                      </span>
                    </div>
                    <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020] group-hover:text-[#047857]">
                      {tpl.name[locale]}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#3F4756]">
                      {tpl.tagline[locale]}
                    </p>
                  </div>
                  <div className="mt-3.5 flex items-center justify-between border-t border-[#E4DFD5] pt-2.5 text-[11px]">
                    <span className="tabular-nums font-medium text-[#3F4756]">
                      {t('Ref.', 'Ref.')} {tpl.recommendedRealBudgetUsdc} USDC{' '}
                      {refBudget ? `(${refBudget})` : ''}
                    </span>
                    <span className="font-bold text-[#047857]">
                      {t('Usar →', 'Use →')}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 5. SECURITY, TRANSPARENT FEE SEPARATION & TRUST                      */}
      {/* ==================================================================== */}
      <section className="mx-auto max-w-6xl px-4 pb-10 sm:px-6 sm:pb-14">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EDE9FE] text-[#5835EB]">
              <Fingerprint className="h-4 w-4" />
            </div>
            <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
              {t(
                'Control personal y cero custodia de TRAMA',
                'Personal control & zero TRAMA custody'
              )}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
              {t(
                'Cada depósito o liberación exige autorización explícita desde tu dispositivo (Passkey o billetera). TRAMA nunca almacena llaves privadas de usuarios ni expone PIN, QR o datos personales on-chain.',
                'Every deposit or payout requires explicit authorization on your device (Passkey or wallet). TRAMA never holds user private keys and never exposes PINs, QRs, or personal data on-chain.'
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
              {t(
                'Costos diferenciados con total transparencia',
                'Clearly separated fees & network costs'
              )}
            </h3>
            <p className="tabular-nums mt-1.5 text-xs leading-relaxed text-[#3F4756]">
              {configuredPlatformFeePercent > 0
                ? t(
                    `1) Costo de red Soroban: patrocinado por TRAMA ($0 para cuentas Passkey). 2) Comisión oficial del protocolo Trustless Work al liberar: 0.3%. 3) Parámetro configurable de prueba TRAMA en este entorno: ${configuredPlatformFeePercent}%.`,
                    `1) Soroban network gas: sponsored by TRAMA ($0 for Passkey accounts). 2) Official Trustless Work protocol fee on release: 0.3%. 3) Configurable TRAMA test parameter in this environment: ${configuredPlatformFeePercent}%.`
                  )
                : t(
                    '1) Costo de red Soroban: patrocinado por TRAMA ($0 para cuentas Passkey). 2) Comisión oficial del protocolo Trustless Work al liberar: 0.3%. 3) Comisión propia de TRAMA en nuevas operaciones Full Orbit: 0% (los registros históricos de solo lectura de Stellar Chile v0.2.0-testnet conservan su parámetro original de prueba del 1%).',
                    '1) Soroban network gas: sponsored by TRAMA ($0 for Passkey accounts). 2) Official Trustless Work protocol fee on release: 0.3%. 3) TRAMA platform fee on new Full Orbit operations: 0% (read-only historical Stellar Chile v0.2.0-testnet records preserve their original 1% test parameter).'
                  )}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E4DFD5] bg-white p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFFBEB] text-[#92400E]">
              <Scale className="h-4 w-4" />
            </div>
            <h3 className="font-heading mt-3 text-base font-bold text-[#0B1020]">
              {t(
                'Integridad verificable vs. aceptación y arbitraje',
                'Verifiable integrity vs. acceptance & arbitration'
              )}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F4756]">
              {t(
                'Un sello SHA-256 acredita que el registro de entrega no fue modificado, pero no equivale por sí solo a calidad ni conformidad: el cliente revisa antes de liberar y, ante disputas, interviene el árbitro no custodial designado.',
                'A SHA-256 seal proves delivery metadata was not altered, without replacing human quality review: the client verifies work before releasing, and designated non-custodial arbiters resolve formal disputes.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 6. DIRECT ACCESS: 3-ROLE GUIDED DEMO + OWN ACCOUNT LAUNCHER          */}
      {/* ==================================================================== */}
      <section
        id="guided-demo"
        data-testid="guided-evaluator-demo-section"
        className="mx-auto max-w-6xl px-4 pb-10 sm:px-6 sm:pb-14"
      >
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Guided Demo (7 cols) */}
          <div className="min-w-0 rounded-3xl border-2 border-[#0B1020] bg-white p-5 shadow-xs sm:p-7 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B1020] px-3 py-1 text-xs font-bold text-[#42E8B4]">
                <Play className="h-3.5 w-3.5 shrink-0" />
                {t(
                  'Demo Guiada sin registro · 3 roles aislados',
                  'No-Signup Guided Demo · 3 isolated roles'
                )}
              </span>
              <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                {t(
                  'Contratos reales en Stellar Testnet · Sin dinero real',
                  'Live Stellar Testnet contracts · Zero real money'
                )}
              </span>
            </div>

            <h2 className="font-heading mt-4 text-xl font-extrabold text-[#0B1020] sm:text-2xl">
              {t(
                'Experimenta el ciclo completo como Contratante, Prestador y Árbitro',
                'Experience the complete lifecycle as Client, Provider, and Arbitrator'
              )}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#3F4756] sm:text-sm">
              {t(
                'Prepara tres cuentas exclusivas por sesión en Stellar Testnet con USDC de prueba y cero llaves privadas en el navegador. Acepta el acuerdo, deposita la custodia oficial Trustless Work V2, valida el PIN presencial, registra entregas, libera pagos o resuelve una disputa 50/50 y exporta el certificado digital PDF/JSON.',
                'Provisions three isolated Stellar Testnet accounts per session with practice USDC and zero private keys in the browser. Accept the agreement, fund official Trustless Work V2 escrow, verify the venue PIN, submit deliverables, release payouts or resolve a 50/50 dispute, and export the PDF/JSON certificate.'
              )}
            </p>

            <div className="mt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#3F4756]">
                {t(
                  'Elige la plantilla para iniciar la Demo Guiada:',
                  'Choose a template to start the Guided Demo:'
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    'event_photography',
                    'software_development',
                    'technical_services',
                  ] as const
                ).map((tplId) => {
                  const tpl = SMART_BRIEF_TEMPLATES.find((x) => x.id === tplId)!;
                  const active = demoTemplate === tplId;
                  return (
                    <button
                      key={tplId}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDemoTemplate(tplId)}
                      data-testid={`demo-template-pill-${tplId}`}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-[#047857] bg-[#047857] text-white'
                          : 'border-[#CBD5E1] bg-[#FAF8F4] text-[#0B1020] hover:border-[#047857]'
                      }`}
                    >
                      {tpl.name[locale]} ({tpl.milestones.length}{' '}
                      {t('hitos', 'milestones')})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                disabled={Boolean(launchingDemoRole)}
                onClick={() => void handleLaunchGuidedDemo('client')}
                data-testid="start-guided-demo-client-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#047857] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#065F46] disabled:opacity-60 sm:text-sm"
              >
                {launchingDemoRole === 'client' ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 shrink-0" />
                )}
                {t('Entrar como Contratante', 'Start Guided Demo as Client')}
              </button>

              <button
                type="button"
                disabled={Boolean(launchingDemoRole)}
                onClick={() => void handleLaunchGuidedDemo('provider')}
                data-testid="start-guided-demo-provider-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#5835EB] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#4725D6] disabled:opacity-60 sm:text-sm"
              >
                {launchingDemoRole === 'provider' ? (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <ArrowLeftRight className="h-4 w-4 shrink-0" />
                )}
                {t('Entrar como Prestador', 'Start as Provider')}
              </button>

              {activeGuidedDemo && (
                <Link
                  href={`/acuerdos/${activeGuidedDemo.agreementSlug}`}
                  data-testid="resume-guided-demo-link"
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs font-bold text-[#92400E] hover:bg-[#FEF3C7]"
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
                  'Preparando 3 cuentas aisladas en Stellar Testnet y acreditando USDC de prueba...',
                  'Provisioning 3 isolated Stellar Testnet accounts and crediting practice USDC...'
                )}
              </p>
            )}

            {demoError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-800"
              >
                {demoError}
              </p>
            )}
          </div>

          {/* Operate With Your Own Passkey or Wallet (5 cols) */}
          <article
            data-testid="public-demo-experience-b"
            className="min-w-0 rounded-3xl border border-[#E4DFD5] bg-white p-5 sm:p-6 lg:col-span-5"
          >
            <InteractiveTestnetLauncher />
          </article>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 7. VERIFIABLE SETTLED CASES & PUBLIC SHOWCASE ON STELLAR TESTNET     */}
      {/* ==================================================================== */}
      <section
        id="casos-verificados"
        data-testid="public-demo-experience-a"
        className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16"
      >
        <div className="rounded-3xl border border-[#E4DFD5] bg-white p-5 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-0.5 text-[11px] font-bold text-[#047857]">
                <Eye className="h-3.5 w-3.5 shrink-0" />
                {t(
                  'Evidencia real en Stellar Testnet (Solo lectura · Sin registro)',
                  'Live Stellar Testnet evidence (Read-only · No login needed)'
                )}
              </span>
              <h2 className="font-heading mt-2 text-xl font-extrabold text-[#0B1020] sm:text-2xl">
                {t(
                  'Casos liquidados y comprobantes digitales verificables',
                  'Settled agreements & verifiable digital certificates'
                )}
              </h2>
              <p className="mt-1 text-xs text-[#3F4756] sm:text-sm">
                {t(
                  'A diferencia del tablero ilustrativo superior, todos los acuerdos de esta sección corresponden a contratos reales ejecutados en Stellar Testnet con recibos auditables.',
                  'Unlike the illustrative hero board above, every agreement in this section is a real contract executed on Stellar Testnet with auditable on-chain receipts.'
                )}
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {/* Case 1: Full Orbit 3-Role 50/50 Arbitrated Settlement */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/55 p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#047857] px-2.5 py-0.5 text-[11px] font-bold text-white">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    {t(
                      'Full Orbit · 0% fee TRAMA · Arbitraje 50/50',
                      'Full Orbit · 0% TRAMA fee · 50/50 Arbitration'
                    )}
                  </span>
                  <span className="rounded-full border border-[#A7F3D0] bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#047857]">
                    {t(
                      '7 recibos + Certificado PDF/JSON',
                      '7 receipts + PDF/JSON Certificate'
                    )}
                  </span>
                </div>
                <h3 className="font-heading mt-2.5 text-base font-bold text-[#0B1020]">
                  {t(
                    'Santiago Stage Summit — Fotografía de Eventos (2.50 USDC → Saldo final 0.00 USDC)',
                    'Santiago Stage Summit — Event Photography (2.50 USDC → Final balance 0.00 USDC)'
                  )}
                </h3>
                <p className="tabular-nums mt-1 text-xs leading-relaxed text-[#3F4756]">
                  {t(
                    'Hito 1 liberado en 1 firma tras PIN (0.997 USDC netos) · Hito 2 resuelto 50/50 por árbitro (0.74775 USDC prestador + 0.74775 USDC cliente).',
                    'Milestone 1 released in 1 sig after PIN (0.997 USDC net) · Milestone 2 resolved 50/50 by arbiter (0.74775 USDC provider + 0.74775 USDC client).'
                  )}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  href="/acuerdos/santiago-stage-summit-4ac1f43260a14e5a"
                  data-testid="demo-card-full-orbit-arbitrated-link"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#047857] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#065F46]"
                >
                  {t(
                    'Abrir acuerdo y certificado',
                    'Open agreement & certificate'
                  )}
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
                <a
                  href="https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1020] hover:border-[#047857]"
                >
                  Trustless Work Viewer
                  <ExternalLink className="h-3 w-3 text-[#047857]" />
                </a>
                <a
                  href="https://stellar.expert/explorer/testnet/contract/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1020] hover:border-[#047857]"
                >
                  Stellar Expert
                  <ExternalLink className="h-3 w-3 text-[#047857]" />
                </a>
              </div>
            </div>

            {/* Case 2: Manual Multi-Device Passkey Settlement (`CALI3DU7...`) */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#DDD6FE] bg-[#FAF8FF] p-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#5835EB] px-2.5 py-0.5 text-[11px] font-bold text-white">
                    <Fingerprint className="h-3 w-3 shrink-0" />
                    {t(
                      'Passkey-a-Passkey (C↔C) · Windows + Android',
                      'Passkey-to-Passkey (C↔C) · Windows + Android'
                    )}
                  </span>
                  <span className="rounded-full border border-[#DDD6FE] bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#5835EB]">
                    {t('0 XLM en cuentas usuario', '0 XLM in user accounts')}
                  </span>
                </div>
                <h3 className="font-heading mt-2.5 text-base font-bold text-[#0B1020]">
                  {t(
                    'Encuentro Escénico Santiago — Recorrido manual con Passkeys (1.00 USDC → 0.9970 USDC netos)',
                    'Encuentro Escénico Santiago — Manual Passkey walkthrough (1.00 USDC → 0.9970 USDC net)'
                  )}
                </h3>
                <p className="tabular-nums mt-1 text-xs leading-relaxed text-[#3F4756]">
                  {t(
                    'Propuesta originada por el prestador y liquidada en 2 hitos entre Smart Accounts C... con patrocinio completo de red.',
                    'Provider-originated proposal settled across 2 milestones between C... Smart Accounts with full network fee sponsorship.'
                  )}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link
                  href="/acuerdos/encuentro-escenico-santiago-123ad8a2a5a0850d"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B1020] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#1E293B]"
                >
                  {t('Inspeccionar comprobantes', 'Inspect receipts')}
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
                <a
                  href="https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-bold text-[#0B1020] hover:border-[#5835EB]"
                >
                  Trustless Work Viewer
                  <ExternalLink className="h-3 w-3 text-[#5835EB]" />
                </a>
              </div>
            </div>

            {activeCustodyDemo && (
              <div className="flex flex-col justify-between rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                      <Lock className="h-3 w-3 shrink-0" />
                      {t(
                        '0.65 USDC protegidos en custodia',
                        '0.65 USDC protected in escrow'
                      )}
                    </span>
                    <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {t(
                        'Baseline Stellar Chile (v0.2.0-testnet · Solo lectura)',
                        'Stellar Chile Baseline (v0.2.0-testnet · Read-only)'
                      )}
                    </span>
                  </div>
                  <h3 className="font-heading mt-2 text-sm font-bold text-[#0B1020]">
                    {activeCustodyDemo.title}
                  </h3>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/acuerdos/${activeCustodyDemo.slug}`}
                    data-testid="demo-card-custody-link"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                  >
                    {t('Abrir caso en custodia', 'Open escrow case')}
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </Link>
                </div>
              </div>
            )}

            {completedDemo && (
              <div className="flex flex-col justify-between rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0B1020]">
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-[#047857]" />
                      {t('Acuerdo 100% liquidado', '100% settled agreement')}
                    </span>
                    <span className="rounded-full border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                      {t(
                        'Baseline Stellar Chile (v0.2.0-testnet · Solo lectura)',
                        'Stellar Chile Baseline (v0.2.0-testnet · Read-only)'
                      )}
                    </span>
                  </div>
                  <h3 className="font-heading mt-2 text-sm font-bold text-[#0B1020]">
                    {completedDemo.title}
                  </h3>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/acuerdos/${completedDemo.slug}`}
                    data-testid="demo-card-completed-link"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#0B1020] bg-[#0B1020] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
                  >
                    {t('Abrir caso completado', 'Open settled case')}
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Compact Read-Only Directory */}
          {recentAgreements.length > 0 && (
            <details className="mt-5 rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] p-4">
              <summary className="cursor-pointer text-xs font-bold text-[#0B1020]">
                {t(
                  `Ver directorio completo de casos públicos de demostración (${recentAgreements.length})`,
                  `View full public showcase directory (${recentAgreements.length})`
                )}
              </summary>
              <div className="mt-3 divide-y divide-[#E4DFD5]">
                {recentAgreements.map((item) => {
                  const badge = getStatusBadge(item.status);
                  return (
                    <Link
                      key={item.slug}
                      href={`/acuerdos/${item.slug}`}
                      className="flex flex-col justify-between gap-2 py-3 transition hover:bg-white/70 sm:flex-row sm:items-center sm:px-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-words text-xs font-bold text-[#0B1020] sm:text-sm">
                            {item.title}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#3F4756]">
                          {item.eventName} · {item.eventDate} · ID{' '}
                          {item.engagementId}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="tabular-nums text-xs font-bold text-[#047857] sm:text-sm">
                          {item.totalAmountUsdc} USDC
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#3F4756]" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 8. DARK OBSIDIAN TECHNICAL & EVALUATION SECTION: POWERED BY STELLAR  */}
      {/* ==================================================================== */}
      <section
        data-testid="powered-by-stellar-section"
        className="bg-[#0B1020] py-12 text-[#F5F7FB] sm:py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-5 border-b border-white/10 pb-8 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#42E8B4]/30 bg-[#42E8B4]/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#42E8B4]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Built on Stellar. Designed for everyone. · Stellar Testnet
              </span>
              <h2 className="font-heading mt-3 text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                {t(
                  'Construimos confianza entre quienes trabajan juntos.',
                  'Building trust between people who work together.'
                )}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                {t(
                  'La tecnología de Stellar permite proteger pagos, verificar evidencias y gestionar acuerdos de manera transparente, sin complicar la experiencia de las personas.',
                  'Stellar technology enables protected payments, verifiable evidence and transparent agreements without complicating the user experience.'
                )}
              </p>
            </div>

            {/* Official TRAMA Primary Dark-Background Logo */}
            <div className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/trama-logo-primary.svg"
                alt="TRAMA"
                width={156}
                height={41}
                className="h-9 w-auto"
              />
            </div>
          </div>

          {/* 6 Technical Architecture Pillars (Section 5 Mandatory Items) */}
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#42E8B4]">
                1. Passkeys & Smart Accounts
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'Cuentas inteligentes OpenZeppelin v0.8.0 (C...) firmadas con WebAuthn secp256r1 (CAP-0051), despliegue diferido seguro (Lazy Deploy sin transacciones al registrarse) y respaldo multidispositivo.',
                  'OpenZeppelin v0.8.0 Smart Accounts (C...) authenticated via WebAuthn secp256r1 (CAP-0051), Safe Lazy Deploy (0 on-chain txs at signup), and multi-device backup credentials.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#A78BFA]">
                2. OpenZeppelin Relayer & Pool A/B/C
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'Patrocinio no custodial de comisiones Soroban (0 XLM para el usuario) mediante OpenZeppelin Relayer Channels con failover FeeBump determinístico y reserva Pool C para garantizar siempre la liquidación.',
                  'Non-custodial Soroban gas sponsorship (0 XLM user friction) via OpenZeppelin Relayer Channels with deterministic FeeBump failover and protected Pool C settlement reserves.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#42E8B4]">
                3. Trustless Work V2 & Soroban RPC
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'Despliegue atómico vía Factory oficial Trustless Work Multi-Release V2 e integración híbrida: SDK REST en cuentas G... y Soroban RPC directo (CAP-0071-02) para interoperabilidad completa G↔C y arbitraje.',
                  'Atomic deployment via official Trustless Work Multi-Release V2 Factory and hybrid execution: REST SDK for G... wallets plus direct Soroban RPC (CAP-0071-02) for full G↔C and C-arbiter interoperability.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#A78BFA]">
                4. {t('Evidencias Criptográficas (Cero PII)', 'Verifiable Zero-PII Evidences')}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'PIN/QR cifrados (AES-256-GCM) y sellos SHA-256 compactos on-chain con recibos persistidos en PostgreSQL y certificados PDF/JSON, sin exponer datos personales ni confundir hash con calidad.',
                  'AES-256-GCM encrypted PIN/QR check-ins and compact salted SHA-256 commitments with persistent PostgreSQL receipts and PDF/JSON certificates—zero PII on-chain.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#42E8B4]">
                5. Reflector (SEP-40) & USDC (SEP-41)
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'Lectura dinámica de 8 monedas referenciales (CLP, USD, EUR, ARS, BRL, MXN, COP, PEN) desde el oráculo on-chain Reflector; la custodia liquida siempre en USDC SAC.',
                  'Live informational equivalents across 8 reference currencies (CLP, USD, EUR, ARS, BRL, MXN, COP, PEN) via Reflector SEP-40; escrow settles strictly in USDC SAC.'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#FCD34D]">
                6. {t('Koywe (RampPort · Pendiente)', 'Koywe (RampPort · Pending Activation)')}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                {t(
                  'Adaptador KoyweRampAdapter desacoplado detrás de RampPort para futuros corredores fiduciarios en Latinoamérica. Integración pendiente de credenciales y activación comercial (no operativa hoy).',
                  'Decoupled KoyweRampAdapter implemented behind RampPort for future LatAm fiat corridors. Pending partner credentials and activation (not currently operational).'
                )}
              </p>
            </div>
          </div>

          {/* Visible Evaluator & Technical Deep-Dive Bar */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-white/[0.05] p-4 sm:p-5">
            <p className="text-xs font-semibold text-[#E2E8F0]">
              {t(
                'Recursos directos para evaluación técnica y recorrido en 3 minutos:',
                'Direct resources for technical evaluation and 3-minute judge walkthrough:'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="https://youtu.be/NnNQRZPsFJM"
                target="_blank"
                rel="noreferrer"
                data-testid="stellar-band-video-link"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#42E8B4] px-4 py-2 text-xs font-extrabold text-[#0B1020] transition hover:bg-[#6EE7B7]"
              >
                <Play className="h-3.5 w-3.5 shrink-0" />
                {t('Ver Video Oficial (1:56)', 'Watch Official Video (1:56)')}
              </a>

              <a
                href="https://github.com/viniciorm/trama-full-orbit"
                target="_blank"
                rel="noreferrer"
                data-testid="stellar-band-github-link"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:border-[#42E8B4]"
              >
                GitHub
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>

              <a
                href="https://github.com/viniciorm/trama-full-orbit/blob/main/docs/EVALUATION-GUIDE-3-MIN.md"
                target="_blank"
                rel="noreferrer"
                data-testid="stellar-band-guide-link"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:border-[#42E8B4]"
              >
                {t('Guía de Evaluación', 'Evaluation Guide')}
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>

              <a
                href="#casos-verificados"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:border-[#42E8B4]"
              >
                <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#42E8B4]" />
                {t('Casos Liquidados', 'Settled Cases')}
              </a>

              <button
                type="button"
                onClick={() =>
                  setViewMode(isAdvancedView ? 'simple' : 'advanced')
                }
                data-testid="stellar-band-advanced-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#6D4AFF] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#5835EB]"
              >
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                {isAdvancedView
                  ? t('Modo Avanzado activo', 'Advanced Mode active')
                  : t(
                      'Activar Modo Avanzado (?view=advanced)',
                      'Enable Advanced Mode (?view=advanced)'
                    )}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
