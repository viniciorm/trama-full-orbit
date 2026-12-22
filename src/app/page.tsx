import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileCheck2,
  Link2,
  Lock,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { reflectorFxAdapter } from '@/adapters/fx/reflector-sep40-adapter';
import { agreementService } from '@/core/services/agreement-service';
import { InteractiveTestnetLauncher } from '@/components/interactive-testnet-launcher';

export const dynamic = 'force-dynamic';

const SHOWCASE_COMPLETED_SLUG = 'encuentro-escenico-gam-a1f8de';
const SHOWCASE_CUSTODY_SLUG = 'feria-diseno-barrio-italia-1a0314';

const STATUS_LABELS: Record<string, { label: string; style: string }> = {
  awaiting_acceptance: {
    label: 'Esperando aceptación',
    style: 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]',
  },
  accepted_awaiting_funding: {
    label: 'Pendiente de custodia',
    style: 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]',
  },
  funded_active: {
    label: 'Fondos en custodia',
    style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]',
  },
  milestone_1_released: {
    label: 'Hito 1 pagado · Fondos en custodia',
    style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]',
  },
  completed: {
    label: '100% Liquidado',
    style: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#0F172A]',
  },
};

export default async function HomePage() {
  const [fxQuote, recentAgreements] = await Promise.all([
    reflectorFxAdapter.getUsdToClpReference().catch(() => null),
    agreementService.listRecentAgreements(10).catch(() => []),
  ]);

  const completedDemo =
    recentAgreements.find((a) => a.slug === SHOWCASE_COMPLETED_SLUG) ??
    recentAgreements.find((a) => a.isDemo && a.status === 'completed') ??
    null;

  const activeCustodyDemo =
    recentAgreements.find((a) => a.slug === SHOWCASE_CUSTODY_SLUG) ??
    recentAgreements.find(
      (a) =>
        a.isDemo &&
        (a.status === 'milestone_1_released' || a.status === 'funded_active')
    ) ??
    null;

  const clpRate = fxQuote?.clpPerUsd ?? 1013;

  return (
    <div className="space-y-8">
      {/* Editorial Hero — Stitch TRAMA Design System */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Acuerdos verificables y pagos protegidos por hitos
          </span>
          <span className="tabular-nums rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-1 text-xs font-medium text-[#475569]">
            Ref. Reflector: 1 USDC ≈ ${Math.round(clpRate).toLocaleString('es-CL')} CLP
          </span>
        </div>

        <h1 className="font-heading mt-5 max-w-3xl text-3xl font-bold leading-tight tracking-tight text-[#0F172A] sm:text-4xl">
          Contrata y cobra servicios profesionales con respaldo verificable en cada etapa.
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#475569]">
          Formaliza un acuerdo en 60 segundos y compártelo por enlace directo. El
          presupuesto queda resguardado en dólares digitales (USDC) con equivalencia
          referencial en pesos chilenos y se libera en{' '}
          <strong className="font-semibold text-[#0F172A]">una sola firma</strong>{' '}
          cuando se valida la presencia en terreno y la entrega acordada.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {activeCustodyDemo && (
            <Link
              href={`/acuerdos/${activeCustodyDemo.slug}`}
              data-testid="hero-explore-demo-link"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
            >
              <Eye className="h-4 w-4 shrink-0 text-[#059669]" />
              Explorar demo sin conectar cuenta
            </Link>
          )}
          <Link
            href="/nuevo?role=client"
            data-testid="hero-create-agreement-link"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#047857]"
          >
            Contratar servicio
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
          <Link
            href="/nuevo?role=provider"
            data-testid="hero-provider-proposal-link"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-5 py-3 text-sm font-semibold text-[#047857] transition hover:bg-[#D1FAE5]"
          >
            <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
            Soy Fotógrafo / Prestador: crear propuesta
          </Link>
        </div>
      </section>

      {/* Dual Public Demo Selector: Experience A (No-Wallet Read-Only) vs Experience B (Interactive Testnet) */}
      <section
        aria-label="Selector de experiencias públicas"
        className="grid gap-6 lg:grid-cols-12"
      >
        {/* Experience A: Read-Only Public Demo without connecting a wallet */}
        <article
          data-testid="public-demo-experience-a"
          className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 lg:col-span-7"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#059669]">
                <Eye className="h-3.5 w-3.5" />
                Experiencia A · Demo sin conectar cuenta (Solo lectura)
              </span>
              <span className="text-[11px] font-medium text-[#64748B]">
                Contratos reales SDK Trustless Work V2
              </span>
            </div>

            <h2 className="font-heading mt-3 text-xl font-bold text-[#0F172A]">
              Recorrer acuerdos reales verificables
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
              Inspecciona hitos, sellos SHA-256, desglose de costos, consulta en vivo
              a Stellar RPC y comprobantes auditables sin instalar ni conectar ninguna
              billetera.
            </p>

            <div className="mt-5 space-y-3.5">
              {/* Showcase Case 1: Active Funds in Custody */}
              {activeCustodyDemo && (
                <div className="rounded-xl border border-[#A7F3D0] bg-[#F8FAF9] p-4 transition hover:border-[#059669]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                          <Lock className="h-3 w-3" />
                          0.65 USDC en custodia activa
                        </span>
                        <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                          Solo lectura
                        </span>
                      </div>
                      <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A]">
                        {activeCustodyDemo.title}
                      </h3>
                      <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
                        Hito 1 liberado en 1 firma (0.35 USDC tras Check-in PIN) · Hito 2
                        con evidencia SHA-256 lista para revisión (≈ $
                        {Math.round(0.65 * clpRate).toLocaleString('es-CL')} CLP ref.)
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/acuerdos/${activeCustodyDemo.slug}`}
                      data-testid="demo-card-custody-link"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#047857]"
                    >
                      Abrir acuerdo en custodia
                      <ArrowRight className="h-3.5 w-3.5" />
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

              {/* Showcase Case 2: 100% Completed & Settled */}
              {completedDemo && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 transition hover:border-[#059669]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                          <CheckCircle2 className="h-3 w-3 text-[#059669]" />
                          Acuerdo 100% liquidado
                        </span>
                        <span className="rounded-full border border-[#E2E8F0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                          Solo lectura
                        </span>
                      </div>
                      <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A]">
                        {completedDemo.title}
                      </h3>
                      <p className="tabular-nums mt-0.5 text-xs text-[#475569]">
                        2 hitos verificados y pagados ({completedDemo.totalAmountUsdc}{' '}
                        USDC ≈ $
                        {Math.round(
                          Number(completedDemo.totalAmountUsdc) * clpRate
                        ).toLocaleString('es-CL')}{' '}
                        CLP ref.) · 7 recibos on-chain persistidos
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/acuerdos/${completedDemo.slug}`}
                      data-testid="demo-card-completed-link"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0F172A] bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1E293B]"
                    >
                      Abrir acuerdo completado
                      <ArrowRight className="h-3.5 w-3.5" />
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
            Los acuerdos de demostración están protegidos en modo de solo lectura para
            preservar su trazabilidad pública frente a sesiones anónimas.
          </p>
        </article>

        {/* Experience B: Interactive Testnet Flow with User's Own Wallet */}
        <article
          data-testid="public-demo-experience-b"
          className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 lg:col-span-5"
        >
          <InteractiveTestnetLauncher />
        </article>
      </section>

      {/* How it works — 4 clear steps without crypto jargon */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <Link2 className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            1. Acuerdo por enlace
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            El contratante define alcance y dos hitos claros, obteniendo un enlace único
            para invitar al profesional.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            2. Aceptación y custodia
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            El prestador acepta desde su sesión y el contratante resguarda el monto en
            custodia protegida por contrato.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <QrCode className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            3. Check-in y pago en 1 firma
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            En el recinto se valida presencia con PIN o QR y el contratante aprueba y
            libera el primer hito en una sola firma.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <FileCheck2 className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            4. Entrega y comprobantes
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            La entrega final queda sellada con huella SHA-256 sin exponer datos
            personales, liberando el saldo restante con recibos auditables.
          </p>
        </div>
      </section>

      {/* Transparency & Privacy Guarantees */}
      <section className="grid gap-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAF9] p-5 sm:grid-cols-2 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              Transparencia total en costos de custodia
            </h3>
            <p className="tabular-nums mt-1 text-xs leading-relaxed text-[#475569]">
              Al liberar cada hito aplica el <strong>0.3%</strong> oficial del protocolo
              Trustless Work más un parámetro técnico configurable de prueba (actualmente
              referencial en entorno Testnet, no una tarifa comercial definitiva). Sin
              recargos ocultos al depositar.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-heading text-sm font-bold text-[#0F172A]">
              Privacidad y resguardo de recibos
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">
              Cero datos personales, enlaces privados o archivos sensibles viajan a la
              blockchain: solo compromisos criptográficos SHA-256, con respaldo
              persistente de todos los comprobantes.
            </p>
          </div>
        </div>
      </section>

      {/* Public Showcase Agreements Directory */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0F172A]">
              Casos públicos verificables en Stellar Testnet
            </h2>
            <p className="text-xs text-[#64748B]">
              Por privacidad, aquí solo se listan acuerdos públicos de demostración. Los acuerdos creados por usuarios son privados y accesibles únicamente mediante su enlace compartible único.
            </p>
          </div>
          <Link
            href="/nuevo"
            className="text-xs font-semibold text-[#059669] hover:underline"
          >
            + Crear nuevo
          </Link>
        </div>

        {recentAgreements.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAF9] p-6 text-center">
            <p className="text-sm font-medium text-[#475569]">
              Aún no hay acuerdos registrados en este entorno.
            </p>
            <Link
              href="/nuevo"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              Crear primer acuerdo de cobertura fotográfica
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#E2E8F0]">
            {recentAgreements.map((item) => {
              const badge = STATUS_LABELS[item.status] ?? {
                label: item.status,
                style: 'border-[#E2E8F0] bg-[#F8FAF9] text-[#475569]',
              };
              return (
                <Link
                  key={item.slug}
                  href={`/acuerdos/${item.slug}`}
                  className="flex flex-col justify-between gap-3 py-3.5 transition hover:bg-[#F8FAF9] sm:flex-row sm:items-center sm:px-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        {item.title}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                      {item.isDemo && (
                        <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAF9] px-2 py-0.5 text-[10px] font-semibold text-[#475569]">
                          Demo · Solo lectura
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#64748B]">
                      {item.eventName} · {item.eventDate} · ID {item.engagementId}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-sm font-bold text-[#059669]">
                      {item.totalAmountUsdc} USDC
                    </span>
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
