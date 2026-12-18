import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FileCheck2,
  Link2,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { reflectorFxAdapter } from '@/adapters/fx/reflector-sep40-adapter';
import { agreementService } from '@/core/services/agreement-service';

export const dynamic = 'force-dynamic';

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
    label: 'Hito 1 liberado · En curso',
    style: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]',
  },
  completed: {
    label: 'Completado y liquidado',
    style: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#0F172A]',
  },
};

export default async function HomePage() {
  const [fxQuote, recentAgreements] = await Promise.all([
    reflectorFxAdapter.getUsdToClpReference().catch(() => null),
    agreementService.listRecentAgreements(6).catch(() => []),
  ]);

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Custodia programable por hitos en USDC
          </span>
          {fxQuote && (
            <span className="tabular-nums rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-1 text-xs font-medium text-[#475569]">
              Ref. Reflector: 1 USDC ≈ ${fxQuote.clpPerUsd.toLocaleString('es-CL')} CLP
            </span>
          )}
        </div>

        <h1 className="font-heading mt-5 max-w-3xl text-3xl font-bold leading-tight text-[#0F172A] sm:text-4xl">
          Acuerdos claros, cumplimiento verificable y pagos protegidos para servicios profesionales.
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#475569]">
          Formaliza órdenes de servicio en 60 segundos, comparte el acuerdo por enlace directo,
          resguarda los fondos en custodia y libera cada pago contra hitos verificables en terreno
          y entregas selladas criptográficamente.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/nuevo"
            data-testid="hero-create-agreement-link"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#047857]"
          >
            Crear acuerdo de servicio
            <ArrowRight className="h-4 w-4" />
          </Link>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#64748B]">
            <Camera className="h-4 w-4 text-[#059669]" />
            Escenario activo: Cobertura fotográfica de eventos (2 hitos)
          </span>
        </div>
      </section>

      {/* How it works — 4 crisp steps */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <Link2 className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            1. Acuerdo por enlace
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            El contratante define alcance y dos hitos en USDC, y comparte un enlace único con el fotógrafo.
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
            El prestador acepta desde su sesión y el contratante fondea el escrow multi-hito no-custodial.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#059669]">
            <QrCode className="h-4 w-4" />
          </div>
          <h2 className="font-heading mt-3 text-base font-semibold text-[#0F172A]">
            3. Check-in y pago parcial
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
            En el recinto se valida presencia con código PIN o QR, se aprueba el Hito 1 y se libera el primer pago.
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
            La entrega final queda sellada con SHA-256 sin exponer datos sensibles, liberando el saldo con recibos verificables.
          </p>
        </div>
      </section>

      {/* Recent agreements */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0F172A]">
              Acuerdos recientes
            </h2>
            <p className="text-xs text-[#64748B]">
              Consulta el estado de custodia, hitos y comprobantes registrados en Stellar Testnet.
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
              Aún no hay acuerdos creados en este entorno local.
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
