'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Info,
  QrCode,
  Scale,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { isWalletModalCancelled, useWallet } from '@/components/wallet-provider';
import type { FxReferenceQuote } from '@/core/ports/fx-rate-port';

function NewAgreementFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, connect } = useWallet();

  const initialRoleParam =
    searchParams.get('role') === 'provider' ? 'provider' : 'client';

  const [initiatorRole, setInitiatorRole] = useState<'client' | 'provider'>(
    initialRoleParam
  );
  const [fxQuote, setFxQuote] = useState<FxReferenceQuote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [title, setTitle] = useState(
    'Cobertura Fotográfica Integral — Encuentro Escénico Santiago'
  );
  const [eventName, setEventName] = useState('Encuentro Escénico Santiago');
  const [eventDate, setEventDate] = useState('2026-12-27 · 18:30 hrs');
  const [eventLocation, setEventLocation] = useState(
    'Centro Cultural Matucana, Santiago'
  );
  const [clientLabel, setClientLabel] = useState('Productora Nómada Cultural');
  const [providerLabel, setProviderLabel] = useState(
    'Fotógrafo/a acreditado/a del evento'
  );
  const [serviceScope, setServiceScope] = useState(
    'Cobertura fotográfica de 5 horas (prueba de sonido, backstage, escenario principal y público). Incluye selección y edición de al menos 120 fotografías en alta resolución entregadas en galería privada dentro de 48 horas posteriores al cierre.'
  );
  const [arbiterAddress, setArbiterAddress] = useState('');

  const [milestone1Title, setMilestone1Title] = useState(
    'Hito 1 · Check-in presencial en recinto e inicio de cobertura'
  );
  const [milestone1Description, setMilestone1Description] = useState(
    'Llegada puntual al recinto validada mediante código PIN o QR del productor al inicio del montaje.'
  );
  const [milestone1AmountUsdc, setMilestone1AmountUsdc] = useState('0.40');
  const [milestone1DueDate, setMilestone1DueDate] = useState('2026-12-27');

  const [milestone2Title, setMilestone2Title] = useState(
    'Hito 2 · Entrega de galería fotográfica editada (120+ fotos)'
  );
  const [milestone2Description, setMilestone2Description] = useState(
    'Registro del enlace de galería final en alta resolución con huella de integridad SHA-256 verificable.'
  );
  const [milestone2AmountUsdc, setMilestone2AmountUsdc] = useState('0.60');
  const [milestone2DueDate, setMilestone2DueDate] = useState('2026-12-29');

  useEffect(() => {
    setInitiatorRole(
      searchParams.get('role') === 'provider' ? 'provider' : 'client'
    );
  }, [searchParams]);

  useEffect(() => {
    fetch('/api/fx')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.fxReference) {
          setFxQuote(data.fxReference);
        }
      })
      .catch(() => {});
  }, []);

  const m1Num = Number(milestone1AmountUsdc) || 0;
  const m2Num = Number(milestone2AmountUsdc) || 0;
  const totalNum = Math.round((m1Num + m2Num) * 100) / 100;

  const formatClpRef = (usdcVal: number) => {
    if (!fxQuote || usdcVal <= 0) return null;
    return `≈ $${Math.round(usdcVal * fxQuote.clpPerUsd).toLocaleString('es-CL')} CLP ref.`;
  };

  const applyAmountPreset = (a1: string, a2: string) => {
    setMilestone1AmountUsdc(a1);
    setMilestone2AmountUsdc(a2);
  };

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
            : 'Conecta tu cuenta para registrar el acuerdo y generar el enlace compartible.'
        );
        return;
      }
    }
    const activeAddress = activeSession.address;

    if (m1Num <= 0 || m2Num <= 0) {
      setErrorMsg('Ambos hitos deben tener un monto en USDC mayor que cero.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/agreements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
          pendingDeployPayload:
            initiatorRole === 'provider' && activeSession.pendingDeployPayload
              ? activeSession.pendingDeployPayload
              : undefined,
          milestone1Title,
          milestone1Description,
          milestone1AmountUsdc,
          milestone1DueDate: milestone1DueDate.trim() || undefined,
          milestone2Title,
          milestone2Description,
          milestone2AmountUsdc,
          milestone2DueDate: milestone2DueDate.trim() || undefined,
          referenceClpRate: fxQuote ? String(fxQuote.clpPerUsd) : undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error?.message || 'No se pudo crear el acuerdo.');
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
        err instanceof Error ? err.message : 'Error al guardar el acuerdo.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          Volver al inicio
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
          <Camera className="h-3.5 w-3.5 shrink-0" />
          Smart Brief · Fotografía de Evento
        </span>
      </div>

      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8">
        <h1 className="font-heading text-2xl font-bold text-[#0F172A]">
          {initiatorRole === 'provider'
            ? 'Crear propuesta como Fotógrafo / Prestador'
            : 'Crear acuerdo de servicio con custodia'}
        </h1>
        <p className="mt-1.5 text-sm text-[#475569]">
          {initiatorRole === 'provider'
            ? 'Define tu alcance, fechas y dos hitos verificables en USDC. Al guardar, obtendrás un enlace compartible para que tu cliente revise, acepte y deposite los fondos en custodia protegida.'
            : 'Define las condiciones del servicio y dos hitos verificables en USDC. Al guardar, obtendrás un enlace único para que el fotógrafo o prestador revise y acepte desde su propia sesión.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {/* Role Selector — Solves Photographer Origination Flow */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-[#475569]">
              ¿Desde qué rol estás originando este acuerdo?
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
                    Soy el Contratante (Cliente / Productora)
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#475569]">
                    Invitaré al prestador y depositaré el presupuesto en custodia.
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
                    Soy el Prestador (Fotógrafo / Profesional)
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#475569]">
                    Enviaré esta propuesta por enlace a mi cliente para que acepte y fondee.
                  </p>
                </div>
              </button>
            </div>
          </fieldset>

          {/* Event & Scope */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="agreement-title"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Título del acuerdo
              </label>
              <input
                id="agreement-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
                  Evento o proyecto
                </label>
                <input
                  id="event-name"
                  type="text"
                  required
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="event-date"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Fecha y horario de citación
                </label>
                <input
                  id="event-date"
                  type="text"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="event-location"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Recinto / Ubicación
                </label>
                <input
                  id="event-location"
                  type="text"
                  required
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="client-label"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Organización o nombre del contratante
                </label>
                <input
                  id="client-label"
                  type="text"
                  required
                  value={clientLabel}
                  onChange={(e) => setClientLabel(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="provider-label"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Nombre o estudio del prestador
              </label>
              <input
                id="provider-label"
                type="text"
                required
                value={providerLabel}
                onChange={(e) => setProviderLabel(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="service-scope"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                Alcance verificable del servicio
              </label>
              <textarea
                id="service-scope"
                rows={3}
                required
                value={serviceScope}
                onChange={(e) => setServiceScope(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
              />
            </div>
          </div>

          {/* Milestones */}
          <div className="space-y-4 border-t border-[#E2E8F0] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                  Hitos de cumplimiento y custodia (USDC)
                </h2>
                <p className="text-xs text-[#64748B]">
                  Cada hito se aprueba y libera de forma independiente en el contrato oficial Trustless Work Multi-Release V2.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[#64748B]">Montos rápidos:</span>
                <button
                  type="button"
                  onClick={() => applyAmountPreset('0.40', '0.60')}
                  className="min-h-[34px] rounded-md border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-1 font-semibold text-[#0F172A] hover:border-[#059669]"
                >
                  1.00 USDC (Testnet ágil)
                </button>
                <button
                  type="button"
                  onClick={() => applyAmountPreset('100.00', '150.00')}
                  className="min-h-[34px] rounded-md border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-1 font-semibold text-[#0F172A] hover:border-[#059669]"
                >
                  250.00 USDC (Evento real)
                </button>
              </div>
            </div>

            {/* Milestone 1 */}
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#059669]">
                  <QrCode className="h-3.5 w-3.5 shrink-0" />
                  Hito 1 · Verificación presencial (QR / PIN)
                </span>
                {formatClpRef(m1Num) && (
                  <span className="tabular-nums text-xs font-medium text-[#64748B]">
                    {formatClpRef(m1Num)}
                  </span>
                )}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <div className="min-w-0 sm:col-span-2">
                  <label
                    htmlFor="m1-title"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Título del Hito 1
                  </label>
                  <input
                    id="m1-title"
                    type="text"
                    required
                    value={milestone1Title}
                    onChange={(e) => setMilestone1Title(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="m1-amount"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Monto Hito 1 (USDC)
                  </label>
                  <input
                    id="m1-amount"
                    type="number"
                    step="0.01"
                    min="0.05"
                    required
                    value={milestone1AmountUsdc}
                    onChange={(e) => setMilestone1AmountUsdc(e.target.value)}
                    data-testid="input-m1-amount"
                    className="tabular-nums mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="m1-due-date"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Fecha objetivo
                  </label>
                  <input
                    id="m1-due-date"
                    type="text"
                    value={milestone1DueDate}
                    onChange={(e) => setMilestone1DueDate(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>
              </div>
              <div className="mt-2.5">
                <label
                  htmlFor="m1-desc"
                  className="block text-[11px] font-semibold text-[#475569]"
                >
                  Condición de aprobación
                </label>
                <input
                  id="m1-desc"
                  type="text"
                  required
                  value={milestone1Description}
                  onChange={(e) => setMilestone1Description(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569]"
                />
              </div>
            </div>

            {/* Milestone 2 */}
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#059669]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Hito 2 · Entrega final verificable (Sello SHA-256)
                </span>
                {formatClpRef(m2Num) && (
                  <span className="tabular-nums text-xs font-medium text-[#64748B]">
                    {formatClpRef(m2Num)}
                  </span>
                )}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                <div className="min-w-0 sm:col-span-2">
                  <label
                    htmlFor="m2-title"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Título del Hito 2
                  </label>
                  <input
                    id="m2-title"
                    type="text"
                    required
                    value={milestone2Title}
                    onChange={(e) => setMilestone2Title(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="m2-amount"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Monto Hito 2 (USDC)
                  </label>
                  <input
                    id="m2-amount"
                    type="number"
                    step="0.01"
                    min="0.05"
                    required
                    value={milestone2AmountUsdc}
                    onChange={(e) => setMilestone2AmountUsdc(e.target.value)}
                    data-testid="input-m2-amount"
                    className="tabular-nums mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="m2-due-date"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Fecha entrega
                  </label>
                  <input
                    id="m2-due-date"
                    type="text"
                    value={milestone2DueDate}
                    onChange={(e) => setMilestone2DueDate(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                  />
                </div>
              </div>
              <div className="mt-2.5">
                <label
                  htmlFor="m2-desc"
                  className="block text-[11px] font-semibold text-[#475569]"
                >
                  Condición de aprobación
                </label>
                <input
                  id="m2-desc"
                  type="text"
                  required
                  value={milestone2Description}
                  onChange={(e) => setMilestone2Description(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569]"
                />
              </div>
            </div>
          </div>

          {/* Non-Custodial Dispute Governance (SEC-03) */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
            <div className="flex items-start gap-2.5">
              <Scale className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="arbiter-address"
                  className="block text-xs font-bold text-[#0F172A]"
                >
                  Árbitro o mediador no custodial para disputas (Opcional · Cuenta Stellar G...)
                </label>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#475569]">
                  Si se produce una disputa formal sobre fondos aún no liberados, únicamente el rol{' '}
                  <code>dispute_resolver</code> definido en el contrato oficial Trustless Work V2 puede distribuir el saldo restante entre contratante y prestador. Si lo dejas en blanco en Testnet, se asigna el mediador configurado del entorno de pruebas.
                </p>
                <input
                  id="arbiter-address"
                  type="text"
                  value={arbiterAddress}
                  onChange={(e) => setArbiterAddress(e.target.value)}
                  placeholder="Opcional: G... (ej. cámara gremial o mediador acordado por ambas partes)"
                  data-testid="input-arbiter-address"
                  className="mt-2 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Summary Box */}
          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#047857]">
                  Total comprometido en el acuerdo
                </p>
                {fxQuote && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#047857]/80">
                    <Info className="h-3.5 w-3.5 shrink-0" />
                    Equivalencia informativa Reflector: {formatClpRef(totalNum)} (1 USDC = $
                    {fxQuote.clpPerUsd.toLocaleString('es-CL')} CLP). El monto pactado en USDC no varía.
                  </p>
                )}
                <p className="mt-1 text-[11px] text-[#047857]/80">
                  Al liberar cada hito se descuenta del monto pactado el 0.3% del protocolo Trustless Work más el parámetro configurable de entorno de prueba (sin recargos al depositar).
                </p>
              </div>
              <p className="tabular-nums font-heading text-2xl font-bold text-[#059669]">
                {totalNum.toFixed(2)} USDC
              </p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-[#64748B]">
              {session ? (
                <>
                  Originarás como{' '}
                  <strong>
                    {initiatorRole === 'provider'
                      ? 'prestador (fotógrafo)'
                      : 'contratante'}
                  </strong>{' '}
                  con la cuenta{' '}
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {session.address.slice(0, 6)}…{session.address.slice(-4)}
                  </span>
                </>
              ) : (
                `Al continuar conectarás tu cuenta de ${
                  initiatorRole === 'provider' ? 'prestador' : 'contratante'
                }.`
              )}
            </p>

            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-create-agreement-btn"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#059669] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#047857] disabled:opacity-60"
            >
              {!session && <Wallet className="h-4 w-4 shrink-0" />}
              {submitting
                ? 'Generando acuerdo y enlace...'
                : initiatorRole === 'provider'
                  ? 'Crear propuesta y enlace para cliente'
                  : 'Crear acuerdo y enlace para prestador'}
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
          Cargando formulario de acuerdo...
        </div>
      }
    >
      <NewAgreementFormContent />
    </Suspense>
  );
}
