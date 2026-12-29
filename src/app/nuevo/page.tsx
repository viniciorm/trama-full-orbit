'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Code2,
  Film,
  Fingerprint,
  Info,
  PackageCheck,
  Plus,
  QrCode,
  Scale,
  ShieldCheck,
  Sliders,
  Trash2,
  Wrench,
} from 'lucide-react';
import { calculateEscrowFeeBreakdown } from '@/core/domain/fees';
import {
  SMART_BRIEF_TEMPLATES,
  SMART_BRIEF_TEMPLATE_IDS,
  computeConsistentMilestoneAmounts,
  getSmartBriefTemplate,
  type SmartBriefTemplateId,
} from '@/core/domain/smart-brief-templates';
import { isWalletModalCancelled, useWallet } from '@/components/wallet-provider';
import { CURRENCY_METADATA, useTramaI18n } from '@/lib/i18n';

interface EditableMilestoneRow {
  title: string;
  description: string;
  percent: number;
  amountUsdc: string;
  dueDate: string;
  verificationType: 'checkin_pin_qr' | 'deliverable_evidence';
}

const TEMPLATE_ICON_MAP: Record<SmartBriefTemplateId, React.ReactNode> = {
  event_photography: <Camera className="h-4 w-4 shrink-0" />,
  software_development: <Code2 className="h-4 w-4 shrink-0" />,
  technical_services: <Wrench className="h-4 w-4 shrink-0" />,
  audiovisual_production: <Film className="h-4 w-4 shrink-0" />,
  custom_manufacturing: <PackageCheck className="h-4 w-4 shrink-0" />,
  custom_agreement: <Sliders className="h-4 w-4 shrink-0" />,
};

function offsetIsoDate(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function buildRowsFromTemplate(
  templateId: SmartBriefTemplateId,
  budgetUsdc: string,
  locale: 'es' | 'en'
): EditableMilestoneRow[] {
  const tpl = getSmartBriefTemplate(templateId);
  const amounts = computeConsistentMilestoneAmounts(
    budgetUsdc,
    tpl.milestones.map((m) => m.percent)
  );
  return tpl.milestones.map((m, idx) => ({
    title: m.title[locale],
    description: m.description[locale],
    percent: m.percent,
    amountUsdc: amounts[idx] || '0.50',
    dueDate: offsetIsoDate(m.dueOffsetDays),
    verificationType: m.verificationType,
  }));
}

function NewAgreementFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    locale,
    currency,
    isAdvancedView,
    activeQuote,
    configuredPlatformFeeBps,
    formatRef,
    t,
  } = useTramaI18n();
  const { session, connect } = useWallet();

  const initialRoleParam =
    searchParams.get('role') === 'provider' ? 'provider' : 'client';
  const rawTemplateParam = searchParams.get('template') || 'event_photography';
  const initialTemplateId: SmartBriefTemplateId = (
    SMART_BRIEF_TEMPLATE_IDS as readonly string[]
  ).includes(rawTemplateParam)
    ? (rawTemplateParam as SmartBriefTemplateId)
    : 'event_photography';

  const initialTpl = getSmartBriefTemplate(initialTemplateId);

  const [selectedTemplateId, setSelectedTemplateId] =
    useState<SmartBriefTemplateId>(initialTemplateId);
  const [initiatorRole, setInitiatorRole] = useState<'client' | 'provider'>(
    initialRoleParam
  );
  const [totalBudgetInput, setTotalBudgetInput] = useState(
    initialTpl.recommendedTestnetBudgetUsdc
  );
  const [title, setTitle] = useState(initialTpl.defaultTitle[locale]);
  const [eventName, setEventName] = useState(
    initialTpl.defaultProjectName[locale]
  );
  const [eventDate, setEventDate] = useState(offsetIsoDate(5));
  const [eventLocation, setEventLocation] = useState(
    initialTpl.defaultLocation[locale]
  );
  const [clientLabel, setClientLabel] = useState(
    initialTpl.defaultClientLabel[locale]
  );
  const [providerLabel, setProviderLabel] = useState(
    initialTpl.defaultProviderLabel[locale]
  );
  const [serviceScope, setServiceScope] = useState(
    initialTpl.defaultScope[locale]
  );
  const [arbiterAddress, setArbiterAddress] = useState('');
  const [milestoneRows, setMilestoneRows] = useState<EditableMilestoneRow[]>(
    () =>
      buildRowsFromTemplate(
        initialTemplateId,
        initialTpl.recommendedTestnetBudgetUsdc,
        locale
      )
  );
  const [userEditedText, setUserEditedText] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyTemplate = useCallback(
    (tplId: SmartBriefTemplateId, targetLocale: 'es' | 'en', budget?: string) => {
      const tpl = getSmartBriefTemplate(tplId);
      const nextBudget = budget ?? tpl.recommendedTestnetBudgetUsdc;
      setSelectedTemplateId(tplId);
      setTotalBudgetInput(nextBudget);
      setTitle(tpl.defaultTitle[targetLocale]);
      setEventName(tpl.defaultProjectName[targetLocale]);
      setEventLocation(tpl.defaultLocation[targetLocale]);
      setClientLabel(tpl.defaultClientLabel[targetLocale]);
      setProviderLabel(tpl.defaultProviderLabel[targetLocale]);
      setServiceScope(tpl.defaultScope[targetLocale]);
      setMilestoneRows(buildRowsFromTemplate(tplId, nextBudget, targetLocale));
      setUserEditedText(false);
    },
    []
  );

  // Sync role & template query params
  useEffect(() => {
    setInitiatorRole(
      searchParams.get('role') === 'provider' ? 'provider' : 'client'
    );
    const qTpl = searchParams.get('template');
    if (
      qTpl &&
      (SMART_BRIEF_TEMPLATE_IDS as readonly string[]).includes(qTpl) &&
      qTpl !== selectedTemplateId
    ) {
      applyTemplate(qTpl as SmartBriefTemplateId, locale);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // If user switches ES <-> EN before typing custom text, localize template defaults automatically!
  useEffect(() => {
    if (!userEditedText) {
      applyTemplate(selectedTemplateId, locale, totalBudgetInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const applyTotalBudget = (nextBudgetStr: string) => {
    setTotalBudgetInput(nextBudgetStr);
    const num = Number(nextBudgetStr);
    if (!Number.isFinite(num) || num <= 0) return;
    const amounts = computeConsistentMilestoneAmounts(
      nextBudgetStr,
      milestoneRows.map((m) => m.percent)
    );
    setMilestoneRows((prev) =>
      prev.map((row, idx) => ({
        ...row,
        amountUsdc: amounts[idx] || row.amountUsdc,
      }))
    );
  };

  const updateMilestoneAmount = (idx: number, nextAmountStr: string) => {
    setMilestoneRows((prev) => {
      const updated = prev.map((r, i) =>
        i === idx ? { ...r, amountUsdc: nextAmountStr } : r
      );
      const sum = updated.reduce(
        (acc, r) => acc + (Number(r.amountUsdc) > 0 ? Number(r.amountUsdc) : 0),
        0
      );
      if (sum > 0) {
        setTotalBudgetInput(sum.toFixed(2));
        let runningPct = 0;
        return updated.map((r, i) => {
          if (i === updated.length - 1) {
            return { ...r, percent: Math.max(1, 100 - runningPct) };
          }
          const pct = Math.max(
            1,
            Math.round(((Number(r.amountUsdc) || 0) / sum) * 100)
          );
          runningPct += pct;
          return { ...r, percent: pct };
        });
      }
      return updated;
    });
  };

  const updateMilestonePercent = (idx: number, nextPercentNum: number) => {
    const safePct = Math.max(1, Math.min(99, Math.round(nextPercentNum || 1)));
    setMilestoneRows((prev) => {
      const next = prev.map((r, i) =>
        i === idx ? { ...r, percent: safePct } : r
      );
      const otherIndices = next.map((_, i) => i).filter((i) => i !== idx);
      const remainingTarget = Math.max(otherIndices.length, 100 - safePct);
      const currentOthersSum = otherIndices.reduce(
        (acc, i) => acc + next[i].percent,
        0
      );
      let allocated = safePct;
      otherIndices.forEach((otherIdx, pos) => {
        if (pos === otherIndices.length - 1) {
          next[otherIdx] = {
            ...next[otherIdx],
            percent: Math.max(1, 100 - allocated),
          };
        } else {
          const scaled =
            currentOthersSum > 0
              ? Math.max(
                  1,
                  Math.round(
                    (next[otherIdx].percent / currentOthersSum) * remainingTarget
                  )
                )
              : Math.max(1, Math.floor(remainingTarget / otherIndices.length));
          allocated += scaled;
          next[otherIdx] = { ...next[otherIdx], percent: scaled };
        }
      });
      const amounts = computeConsistentMilestoneAmounts(
        totalBudgetInput,
        next.map((m) => m.percent)
      );
      return next.map((m, i) => ({
        ...m,
        amountUsdc: amounts[i] || m.amountUsdc,
      }));
    });
  };

  const handleAddMilestone = () => {
    if (milestoneRows.length >= 5) return;
    const nextCount = milestoneRows.length + 1;
    const evenPct = Math.floor(100 / nextCount);
    const percents = Array.from({ length: nextCount }, (_, i) =>
      i === nextCount - 1 ? 100 - evenPct * (nextCount - 1) : evenPct
    );
    const amounts = computeConsistentMilestoneAmounts(totalBudgetInput, percents);
    setMilestoneRows((prev) => [
      ...prev.map((r, i) => ({
        ...r,
        percent: percents[i],
        amountUsdc: amounts[i],
      })),
      {
        title:
          locale === 'en'
            ? `Milestone ${nextCount} · Verifiable deliverable`
            : `Hito ${nextCount} · Entregable verificable`,
        description:
          locale === 'en'
            ? 'Deliverable summary and private URL anchored on-chain with a cryptographic SHA-256 hash.'
            : 'Resumen y enlace de entrega sellados on-chain mediante huella criptográfica SHA-256.',
        percent: percents[nextCount - 1],
        amountUsdc: amounts[nextCount - 1],
        dueDate: offsetIsoDate(nextCount * 4),
        verificationType: 'deliverable_evidence',
      },
    ]);
  };

  const handleRemoveMilestone = (idx: number) => {
    if (milestoneRows.length <= 2) return;
    const remaining = milestoneRows.filter((_, i) => i !== idx);
    const rawSum = remaining.reduce((a, r) => a + r.percent, 0) || 100;
    let accPct = 0;
    const normalizedPcts = remaining.map((r, i) => {
      if (i === remaining.length - 1) return Math.max(1, 100 - accPct);
      const p = Math.max(1, Math.round((r.percent / rawSum) * 100));
      accPct += p;
      return p;
    });
    const amounts = computeConsistentMilestoneAmounts(
      totalBudgetInput,
      normalizedPcts
    );
    setMilestoneRows(
      remaining.map((r, i) => ({
        ...r,
        percent: normalizedPcts[i],
        amountUsdc: amounts[i],
      }))
    );
  };

  const totalSumUsdc = milestoneRows.reduce(
    (acc, r) => acc + (Number(r.amountUsdc) > 0 ? Number(r.amountUsdc) : 0),
    0
  );
  const totalFormatted = totalSumUsdc.toFixed(2);
  const feeBreakdown = calculateEscrowFeeBreakdown(
    totalSumUsdc > 0 ? totalFormatted : '1.00',
    configuredPlatformFeeBps
  );
  const activeTemplate = getSmartBriefTemplate(selectedTemplateId);
  const clpQuoteRate = activeQuote
    ? currency === 'CLP'
      ? activeQuote.unitsPerUsd
      : undefined
    : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let activeSession = session;
    if (!activeSession) {
      try {
        activeSession = await connect();
      } catch (err) {
        if (isWalletModalCancelled(err)) {
          return;
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t(
                'Conecta tu cuenta para registrar el acuerdo y generar el enlace compartible.',
                'Sign in to register the agreement and generate your shareable link.'
              )
        );
        return;
      }
    }
    const activeAddress = activeSession.address;

    if (milestoneRows.some((m) => (Number(m.amountUsdc) || 0) <= 0)) {
      setErrorMsg(
        t(
          'Todos los hitos deben tener un monto en USDC mayor que cero.',
          'Every milestone must have a USDC amount greater than zero.'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/agreements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: selectedTemplateId,
          title,
          eventName,
          eventDate,
          eventLocation,
          serviceScope,
          clientLabel,
          providerLabel,
          initiatorRole,
          initiatorAddress: activeAddress,
          clientAddress: initiatorRole === 'client' ? activeAddress : undefined,
          arbiterAddress: arbiterAddress.trim() || undefined,
          pendingDeployPayload: activeSession.pendingDeployPayload || undefined,
          milestones: milestoneRows.map((m) => ({
            title: m.title,
            description: m.description,
            amountUsdc: Number(m.amountUsdc).toFixed(2),
            dueDate: m.dueDate.trim() || undefined,
            verificationType: m.verificationType,
          })),
          referenceClpRate: clpQuoteRate ? String(clpQuoteRate) : undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(
          body.error?.message ||
            t('No se pudo crear el acuerdo.', 'Could not create agreement.')
        );
      }
      if (
        typeof window !== 'undefined' &&
        body.organizerAccessToken &&
        body.agreement?.slug
      ) {
        window.localStorage.setItem(
          `trama:org-token:${body.agreement.slug}`,
          String(body.organizerAccessToken)
        );
      }
      router.push(`/acuerdos/${body.agreement.slug}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Error al guardar el acuerdo.', 'Error saving agreement.')
      );
      setSubmitting(false);
    }
  };

  const currencyMeta = CURRENCY_METADATA[currency];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {t('Volver al inicio', 'Back to home')}
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
          {TEMPLATE_ICON_MAP[selectedTemplateId]}
          Smart Brief · {activeTemplate.name[locale]}
        </span>
      </div>

      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-8">
        <h1 className="font-heading text-xl font-bold text-[#0F172A] sm:text-2xl">
          {initiatorRole === 'provider'
            ? t(
                'Crear propuesta profesional para tu cliente',
                'Create a professional proposal for your client'
              )
            : t(
                'Crear acuerdo protegido por hitos',
                'Create a milestone-protected agreement'
              )}
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[#475569] sm:text-sm">
          {initiatorRole === 'provider'
            ? t(
                'Elige una plantilla, configura entre 2 y 5 hitos verificables en USDC y comparte el enlace con tu cliente para que acepte y deposite la custodia protegida.',
                'Choose a template, configure 2 to 5 verifiable USDC milestones, and share the link with your client so they can accept and fund protected escrow.'
              )
            : t(
                'Elige una plantilla, define entre 2 y 5 hitos verificables en USDC y obtén un enlace privado para que el prestador acepte desde su propia sesión.',
                'Choose a template, define 2 to 5 verifiable USDC milestones, and get a private invitation link for the service provider to accept.'
              )}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Smart Brief Template Selector (Section 6 — P1) */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              {t(
                '1. Selecciona una plantilla Smart Brief',
                '1. Choose a Smart Brief template'
              )}
            </legend>
            <div
              data-testid="smart-brief-template-picker"
              className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {SMART_BRIEF_TEMPLATES.map((tpl) => {
                const isSelected = tpl.id === selectedTemplateId;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id, locale)}
                    data-testid={`template-option-${tpl.id}`}
                    aria-pressed={isSelected}
                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#047857] bg-[#ECFDF5] text-[#0F172A]'
                        : 'border-[#E2E8F0] bg-[#F8FAF9] text-[#475569] hover:border-[#CBD5E1] hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                          <span className="text-[#047857]">
                            {TEMPLATE_ICON_MAP[tpl.id]}
                          </span>
                          {tpl.name[locale]}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[#475569]">
                        {tpl.tagline[locale]}
                      </p>
                    </div>
                    <p className="mt-2 text-[10px] font-semibold text-[#047857]">
                      {tpl.milestones.length} {t('hitos', 'milestones')} (
                      {tpl.milestones.map((m) => `${m.percent}%`).join(' / ')})
                    </p>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Bidirectional Role Selector */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              {t(
                '2. ¿Desde qué rol originas este acuerdo?',
                '2. Which role are you originating from?'
              )}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setInitiatorRole('client')}
                data-testid="role-select-client-btn"
                aria-pressed={initiatorRole === 'client'}
                className={`flex min-h-[56px] items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  initiatorRole === 'client'
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#0F172A]'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                }`}
              >
                <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">
                    {t(
                      'Soy el Contratante (Cliente / Organización)',
                      "I'm the Contracting Client"
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#475569]">
                    {t(
                      'Invitaré al prestador y depositaré el presupuesto en custodia.',
                      'I will invite the provider and deposit the budget into escrow.'
                    )}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setInitiatorRole('provider')}
                data-testid="role-select-provider-btn"
                aria-pressed={initiatorRole === 'provider'}
                className={`flex min-h-[56px] items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  initiatorRole === 'provider'
                    ? 'border-[#059669] bg-[#ECFDF5] text-[#0F172A]'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                }`}
              >
                <Camera className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">
                    {t(
                      'Soy el Prestador (Fotógrafo / Profesional)',
                      "I'm the Service Provider / Freelancer"
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#475569]">
                    {t(
                      'Enviaré esta propuesta por enlace a mi cliente para que acepte y fondee.',
                      'I will send this proposal link to my client to accept and fund.'
                    )}
                  </p>
                </div>
              </button>
            </div>
          </fieldset>

          {/* Agreement Scope & Participants */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="agreement-title"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {t('Título del acuerdo', 'Agreement title')}
              </label>
              <input
                id="agreement-title"
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setUserEditedText(true);
                  setTitle(e.target.value);
                }}
                data-testid="input-title"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="event-name"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  {t('Proyecto o evento', 'Project or event name')}
                </label>
                <input
                  id="event-name"
                  type="text"
                  required
                  value={eventName}
                  onChange={(e) => {
                    setUserEditedText(true);
                    setEventName(e.target.value);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="event-date"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  {t('Fecha de inicio o citación', 'Start or event date')}
                </label>
                <input
                  id="event-date"
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#047857] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="event-location"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  {t('Ubicación o modalidad', 'Location or delivery mode')}
                </label>
                <input
                  id="event-location"
                  type="text"
                  required
                  value={eventLocation}
                  onChange={(e) => {
                    setUserEditedText(true);
                    setEventLocation(e.target.value);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="client-label"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  {t('Nombre del contratante', 'Client name or organization')}
                </label>
                <input
                  id="client-label"
                  type="text"
                  required
                  value={clientLabel}
                  onChange={(e) => {
                    setUserEditedText(true);
                    setClientLabel(e.target.value);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="provider-label"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {t(
                  'Nombre o estudio del prestador',
                  'Provider name or studio'
                )}
              </label>
              <input
                id="provider-label"
                type="text"
                required
                value={providerLabel}
                onChange={(e) => {
                  setUserEditedText(true);
                  setProviderLabel(e.target.value);
                }}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="service-scope"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {t(
                  'Alcance verificable del servicio',
                  'Verifiable scope of work'
                )}
              </label>
              <textarea
                id="service-scope"
                rows={3}
                required
                value={serviceScope}
                onChange={(e) => {
                  setUserEditedText(true);
                  setServiceScope(e.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
              />
            </div>
          </div>

          {/* Dynamic 2..5 Milestones Configurator with Consistent % <-> USDC */}
          <div className="space-y-4 border-t border-[#E2E8F0] pt-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                  {t(
                    `3. Hitos y pagos protegidos (${milestoneRows.length})`,
                    `3. Milestones & protected payouts (${milestoneRows.length})`
                  )}
                </h2>
                <p className="text-xs text-[#64748B]">
                  {t(
                    'Los porcentajes y montos se mantienen 100% consistentes con el total en USDC.',
                    'Percentages and amounts stay strictly consistent with the total USDC budget.'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#475569]">
                  {t('Presupuesto rápido:', 'Quick budget:')}
                </span>
                <button
                  type="button"
                  onClick={() => applyTotalBudget('1.00')}
                  className="min-h-[36px] rounded-md border border-[#CBD5E1] bg-[#F8FAF9] px-2.5 py-1 font-semibold text-[#0F172A] hover:border-[#047857]"
                >
                  {t('1.00 USDC (práctica)', '1.00 USDC (practice)')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyTotalBudget(activeTemplate.recommendedRealBudgetUsdc)
                  }
                  className="min-h-[36px] rounded-md border border-[#CBD5E1] bg-[#F8FAF9] px-2.5 py-1 font-semibold text-[#0F172A] hover:border-[#047857]"
                >
                  {activeTemplate.recommendedRealBudgetUsdc} USDC
                </button>
              </div>
            </div>

            {/* Total Budget Input synchronized with milestone percentages */}
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAF9] p-3.5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor="total-budget-usdc"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  {t(
                    'Presupuesto total del acuerdo (USDC)',
                    'Total agreement budget (USDC)'
                  )}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="total-budget-usdc"
                    type="number"
                    step="0.01"
                    min="0.10"
                    value={totalBudgetInput}
                    onChange={(e) => applyTotalBudget(e.target.value)}
                    data-testid="input-total-budget-usdc"
                    className="tabular-nums min-h-[38px] w-32 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm font-bold text-[#0F172A]"
                  />
                  {formatRef(totalSumUsdc) && (
                    <span className="tabular-nums text-xs font-semibold text-[#047857]">
                      {formatRef(totalSumUsdc)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {milestoneRows.map((row, idx) => (
              <fieldset
                key={idx}
                data-testid={`draft-milestone-row-${idx}`}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4"
              >
                <legend className="sr-only">
                  {t(`Hito ${idx + 1}`, `Milestone ${idx + 1}`)}
                </legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#047857]">
                    {row.verificationType === 'checkin_pin_qr' ? (
                      <QrCode className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {t(`Hito ${idx + 1}`, `Milestone ${idx + 1}`)} ·{' '}
                    {row.percent}%
                  </span>

                  <div className="flex items-center gap-2">
                    {formatRef(row.amountUsdc) && (
                      <span className="tabular-nums text-xs font-medium text-[#475569]">
                        {formatRef(row.amountUsdc)}
                      </span>
                    )}
                    {milestoneRows.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMilestone(idx)}
                        aria-label={t(
                          `Eliminar Hito ${idx + 1}`,
                          `Remove Milestone ${idx + 1}`
                        )}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-red-200 bg-white p-2 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-12">
                  <div className="min-w-0 sm:col-span-5">
                    <label
                      htmlFor={`m-${idx}-title`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      {t('Título del hito', 'Milestone title')}
                    </label>
                    <input
                      id={`m-${idx}-title`}
                      type="text"
                      required
                      value={row.title}
                      onChange={(e) => {
                        setUserEditedText(true);
                        const val = e.target.value;
                        setMilestoneRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, title: val } : r
                          )
                        );
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] sm:text-sm"
                    />
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <label
                      htmlFor={`m-${idx}-pct`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      %
                    </label>
                    <input
                      id={`m-${idx}-pct`}
                      type="number"
                      min="1"
                      max="99"
                      value={row.percent}
                      onChange={(e) =>
                        updateMilestonePercent(idx, Number(e.target.value))
                      }
                      data-testid={`input-m${idx + 1}-percent`}
                      className="tabular-nums mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                    />
                  </div>

                  <div className="min-w-0 sm:col-span-2">
                    <label
                      htmlFor={`m-${idx}-amount`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      USDC
                    </label>
                    <input
                      id={`m-${idx}-amount`}
                      type="number"
                      step="0.01"
                      min="0.05"
                      required
                      value={row.amountUsdc}
                      onChange={(e) =>
                        updateMilestoneAmount(idx, e.target.value)
                      }
                      data-testid={`input-m${idx + 1}-amount`}
                      className="tabular-nums mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A]"
                    />
                  </div>

                  <div className="min-w-0 sm:col-span-3">
                    <label
                      htmlFor={`m-${idx}-due`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      {t('Fecha objetivo', 'Target date')}
                    </label>
                    <input
                      id={`m-${idx}-due`}
                      type="date"
                      value={row.dueDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMilestoneRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, dueDate: val } : r
                          )
                        );
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-12">
                  <div className="min-w-0 sm:col-span-8">
                    <label
                      htmlFor={`m-${idx}-desc`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      {t('Condición de aprobación', 'Approval condition')}
                    </label>
                    <input
                      id={`m-${idx}-desc`}
                      type="text"
                      required
                      value={row.description}
                      onChange={(e) => {
                        setUserEditedText(true);
                        const val = e.target.value;
                        setMilestoneRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, description: val } : r
                          )
                        );
                      }}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569]"
                    />
                  </div>

                  <div className="min-w-0 sm:col-span-4">
                    <label
                      htmlFor={`m-${idx}-verify`}
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      {t('Tipo de evidencia', 'Evidence type')}
                    </label>
                    <select
                      id={`m-${idx}-verify`}
                      value={row.verificationType}
                      onChange={(e) => {
                        const vt = e.target.value as
                          | 'checkin_pin_qr'
                          | 'deliverable_evidence';
                        setMilestoneRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, verificationType: vt } : r
                          )
                        );
                      }}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A]"
                    >
                      <option value="checkin_pin_qr">
                        {t('PIN / QR presencial', 'On-site PIN / QR')}
                      </option>
                      <option value="deliverable_evidence">
                        {isAdvancedView
                          ? t('Entrega digital SHA-256', 'Deliverable SHA-256')
                          : t('Entrega digital verificada', 'Verified digital delivery')}
                      </option>
                    </select>
                  </div>
                </div>
              </fieldset>
            ))}

            {milestoneRows.length < 5 && (
              <button
                type="button"
                onClick={handleAddMilestone}
                data-testid="add-milestone-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-dashed border-[#047857] bg-[#ECFDF5]/60 px-3.5 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#ECFDF5]"
              >
                <Plus className="h-3.5 w-3.5" />
                {t(
                  `Agregar hito adicional (${milestoneRows.length}/5)`,
                  `Add milestone (${milestoneRows.length}/5)`
                )}
              </button>
            )}
          </div>

          {/* Non-Custodial Dispute Governance (`D4`: Passkey C... or Stellar Wallet G...) */}
          <details
            data-testid="optional-arbiter-details"
            open={isAdvancedView || Boolean(arbiterAddress.trim())}
            className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4"
          >
            <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#0F172A]">
              <Scale className="h-4 w-4 shrink-0 text-[#047857]" />
              <span>
                {isAdvancedView
                  ? t(
                      'Árbitro o mediador no custodial para disputas (Opcional · Cuenta Passkey C... o Stellar G...)',
                      'Non-custodial dispute arbiter (Optional · Passkey C... or Stellar G... account)'
                    )
                  : t(
                      'Opcional: designar a una persona mediadora para desacuerdos',
                      'Optional: designate an external mediator for disagreements'
                    )}
              </span>
            </summary>
            <div className="mt-2.5 pl-6">
              <label htmlFor="arbiter-address" className="sr-only">
                {t(
                  'Dirección de la cuenta mediadora (Passkey C... o Stellar G...)',
                  'Mediator account address (Passkey C... or Stellar G...)'
                )}
              </label>
              <p className="text-[11px] leading-relaxed text-[#475569]">
                {isAdvancedView
                  ? t(
                      'Si se abre una disputa sobre hitos aún no liberados, únicamente el rol dispute_resolver en el contrato oficial Trustless Work V2 (compatible con Smart Accounts Passkey C... y billeteras G...) puede distribuir ese saldo. Si lo dejas en blanco en Testnet, se utiliza el mediador del entorno de pruebas.',
                      'If a dispute is opened on unreleased milestones, only the dispute_resolver role in the official Trustless Work V2 contract (compatible with both Passkey C... Smart Accounts and classic G... wallets) can distribute those funds. Leave blank on Testnet to use the configured test mediator.'
                    )
                  : t(
                      'Si surgiera un desacuerdo antes de liberar un pago, solo la persona mediadora acordada podrá repartir o devolver ese dinero protegido (puede usar su propia cuenta Passkey C... o billetera G...). Si lo dejas vacío, se usa el mediador de práctica.',
                      'If a disagreement arises before releasing a payout, only the agreed mediator can split or refund that protected money (using their own Passkey C... account or G... wallet). Leave blank to use the practice mediator.'
                    )}
              </p>
              <input
                id="arbiter-address"
                type="text"
                value={arbiterAddress}
                onChange={(e) => setArbiterAddress(e.target.value)}
                placeholder={t(
                  'Opcional: C... (Passkey) o G... (mediador externo acordado)',
                  'Optional: C... (Passkey) or G... (agreed external mediator)'
                )}
                data-testid="input-arbiter-address"
                className="mt-2 min-h-[42px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#047857] focus:outline-none"
              />
            </div>
          </details>

          {/* Transparent Financial Summary Box (Sections 7 & 8) */}
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#047857]">
                  {t(
                    'Resumen transparente de montos y comisiones',
                    'Transparent financial & fee summary'
                  )}
                </p>
                {activeQuote && formatRef(totalSumUsdc) && (
                  <p className="flex items-start gap-1 text-[11px] text-[#047857]/90">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {t('Referencia Reflector SEP-40', 'Reflector SEP-40 Reference')}
                      : {formatRef(totalSumUsdc)} (1 USDC ≈{' '}
                      {currencyMeta.symbol}
                      {activeQuote.unitsPerUsd.toLocaleString(
                        currencyMeta.localeFormat,
                        {
                          minimumFractionDigits: currencyMeta.decimals,
                          maximumFractionDigits: currencyMeta.decimals,
                        }
                      )}{' '}
                      {currency}).{' '}
                      {t(
                        'El activo de liquidación es siempre USDC; esta referencia no constituye cotización bancaria garantizada.',
                        'Settlement asset is strictly USDC; this reference is not a guaranteed bank FX quote.'
                      )}
                    </span>
                  </p>
                )}
                <p className="tabular-nums text-[11px] text-[#047857]/90">
                  {feeBreakdown.platformFeeBps > 0
                    ? t(
                        `Comisión protocolo Trustless Work al liberar: ${feeBreakdown.protocolFeePercentLabel} (${feeBreakdown.protocolFeeUsdc} USDC) · Parámetro prueba plataforma: ${feeBreakdown.platformFeePercentLabel} (${feeBreakdown.platformFeeUsdc} USDC) · Neto estimado prestador: ${feeBreakdown.netReceiverUsdc} USDC.`,
                        `Trustless Work protocol fee on release: ${feeBreakdown.protocolFeePercentLabel} (${feeBreakdown.protocolFeeUsdc} USDC) · Test platform parameter: ${feeBreakdown.platformFeePercentLabel} (${feeBreakdown.platformFeeUsdc} USDC) · Estimated net payout to provider: ${feeBreakdown.netReceiverUsdc} USDC.`
                      )
                    : t(
                        `Comisión protocolo Trustless Work al liberar: ${feeBreakdown.protocolFeePercentLabel} (${feeBreakdown.protocolFeeUsdc} USDC) · Comisión TRAMA: 0% (0.00 USDC) · Neto estimado prestador: ${feeBreakdown.netReceiverUsdc} USDC.`,
                        `Trustless Work protocol fee on release: ${feeBreakdown.protocolFeePercentLabel} (${feeBreakdown.protocolFeeUsdc} USDC) · TRAMA fee: 0% (0.00 USDC) · Estimated net payout to provider: ${feeBreakdown.netReceiverUsdc} USDC.`
                      )}
                </p>
                <p className="text-[11px] font-semibold text-[#047857]">
                  {t(
                    '✓ Comisión de red cubierta por TRAMA (no necesitas XLM para operar con Passkey).',
                    '✓ Network fee covered by TRAMA (no XLM required when operating with Passkey).'
                  )}
                </p>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <p className="tabular-nums font-heading text-2xl font-bold text-[#047857]">
                  {totalFormatted} USDC
                </p>
                {formatRef(totalSumUsdc) && (
                  <p className="tabular-nums text-xs font-semibold text-[#047857]">
                    {formatRef(totalSumUsdc)}
                  </p>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#475569]">
              {session ? (
                <>
                  {t('Originarás como', 'Originating as')}{' '}
                  <strong>
                    {initiatorRole === 'provider'
                      ? t('prestador', 'service provider')
                      : t('contratante', 'contracting client')}
                  </strong>
                  {isAdvancedView
                    ? ` (${session.address.slice(0, 6)}…${session.address.slice(-4)})`
                    : ''}
                </>
              ) : (
                t(
                  'Al guardar podrás registrarte con Passkey en 1 paso sin perder tus datos.',
                  'When saving, you can sign in with a Passkey in 1 step without losing your draft.'
                )
              )}
            </p>

            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-create-agreement-btn"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#047857] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60"
            >
              {!session && <Fingerprint className="h-4 w-4 shrink-0" />}
              {submitting
                ? t(
                    'Generando acuerdo y enlace...',
                    'Creating agreement & invitation link...'
                  )
                : initiatorRole === 'provider'
                  ? t(
                      'Crear propuesta y enlace para cliente',
                      'Create proposal & link for client'
                    )
                  : t(
                      'Crear acuerdo y enlace para prestador',
                      'Create agreement & link for provider'
                    )}
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function NewAgreementPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">
          Loading Smart Brief...
        </div>
      }
    >
      <NewAgreementFormContent />
    </Suspense>
  );
}
