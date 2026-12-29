'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Code2,
  ExternalLink,
  FileCheck2,
  Info,
  Scale,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useTramaI18n } from '@/lib/i18n';

export interface DemoDeliverablePreviewProps {
  slug: string;
  engagementId: string;
  category: string;
  agreementTitle: string;
  agreementStatus: string;
  isGuidedDemo: boolean;
  milestoneNumber: number;
  milestoneTitle: string;
  milestoneDescription: string;
  milestoneStatus: string;
  milestoneAmountUsdc: string;
  deliverableCount: number | null;
  evidenceSummary: string | null;
  sha256Commitment: string | null;
  integrityVerified: boolean;
  onChainTxHash: string | null;
  escrowContractId: string | null;
}

export function DemoDeliverablePreview(props: DemoDeliverablePreviewProps) {
  const { t } = useTramaI18n();

  const acceptanceLabel = (() => {
    switch (props.milestoneStatus) {
      case 'approved':
      case 'released':
        return {
          badge: t(
            'Aceptado por el contratante',
            'Accepted by the client'
          ),
          detail: t(
            'El contratante revisó la entrega y registró su conformidad contractual.',
            'The contracting client reviewed the deliverable and recorded contractual acceptance.'
          ),
          tone: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'disputed':
        return {
          badge: t(
            'Objetado · En disputa formal ante árbitro',
            'Contested · Under formal arbitral dispute'
          ),
          detail: t(
            'La evidencia fue sellada, pero existe una controversia abierta pendiente de resolución por el árbitro (dispute_resolver).',
            'Evidence was anchored, but an active dispute awaits resolution by the designated arbiter (dispute_resolver).'
          ),
          tone: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
        };
      case 'resolved':
        return {
          badge: t(
            'Cerrado mediante resolución arbitral',
            'Closed via arbitral resolution'
          ),
          detail: t(
            'El hito fue distribuido on-chain por el árbitro autorizado mediante resolve_dispute.',
            'This milestone was distributed on-chain by the authorized arbiter via resolve_dispute.'
          ),
          tone: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
        };
      case 'evidence_submitted':
        return {
          badge: t(
            'Pendiente de revisión y aceptación del contratante',
            'Pending client review & acceptance'
          ),
          detail: t(
            'Sellar el hash SHA-256 acredita qué declaró entregar el prestador, pero NO implica aprobación automática del cliente ni libera fondos por sí solo.',
            'Anchoring a SHA-256 hash proves what the provider declared, but does NOT imply automatic client approval or release funds on its own.'
          ),
          tone: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
        };
      default:
        return {
          badge: t(
            'Vista previa antes de sellar evidencia',
            'Preview prior to anchoring evidence'
          ),
          detail: t(
            'El prestador aún no ha sellado en Stellar Testnet la entrega de este hito.',
            'The service provider has not yet anchored this milestone deliverable on Stellar Testnet.'
          ),
          tone: 'border-[#CBD5E1] bg-[#F8FAF9] text-[#475569]',
        };
    }
  })();

  const isPhotoOrVideo =
    props.category === 'event_photography' ||
    props.category === 'audiovisual_production';
  const isSoftware = props.category === 'software_development';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/acuerdos/${props.slug}`}
          data-testid="back-to-agreement-link"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
          {t('Volver al acuerdo en TRAMA', 'Back to agreement in TRAMA')}
        </Link>

        <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-[11px] font-bold text-[#92400E]">
          {t(
            'CONTENIDO DE EJEMPLO · NO ES UN SERVICIO REAL',
            'SAMPLE PREVIEW · NOT A REAL SERVICE'
          )}
        </span>
      </div>

      {/* Mandatory Prominent Sample Disclaimer Banner (Requirement 1) */}
      <section
        role="note"
        data-testid="demo-deliverable-sample-banner"
        className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#92400E]">
              {props.isGuidedDemo
                ? t(
                    'Entregable demostrativo de ejemplo — Demo Guiada en Stellar Testnet',
                    'Sample demonstration deliverable — Guided Demo on Stellar Testnet'
                  )
                : t(
                    'Vista previa demostrativa de ejemplo — Caso público de solo lectura',
                    'Sample demonstration preview — Read-only public showcase'
                  )}
            </p>
            <p className="text-xs leading-relaxed text-[#78350F] sm:text-sm">
              {t(
                'Esta página alojada en el dominio oficial de TRAMA representa un entregable simulado exclusivamente para que evaluadores y usuarios comprueben el flujo funcional extremo a extremo. No contiene archivos privados de clientes ni constituye evidencia de un servicio comercial realmente prestado.',
                'This page hosted on TRAMA’s official domain represents a simulated deliverable strictly so evaluators and users can inspect the end-to-end workflow. It contains zero private client files and does not represent an actually rendered commercial service.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Main Sample Deliverable Manifest */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-semibold text-[#047857]">
                {isPhotoOrVideo ? (
                  <Camera className="h-3.5 w-3.5 shrink-0" />
                ) : isSoftware ? (
                  <Code2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Wrench className="h-3.5 w-3.5 shrink-0" />
                )}
                {t(
                  `Hito ${props.milestoneNumber} · Muestra de entregable`,
                  `Milestone ${props.milestoneNumber} · Sample deliverable`
                )}
              </span>
              <span className="font-mono text-xs text-[#64748B]">
                ID {props.engagementId}
              </span>
            </div>
            <h1 className="font-heading mt-2 text-lg font-bold text-[#0F172A] break-words sm:text-2xl">
              {props.milestoneTitle}
            </h1>
            <p className="mt-1 text-xs text-[#475569] sm:text-sm">
              {props.agreementTitle}
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] px-3.5 py-2.5 text-left sm:text-right">
            <p className="text-[11px] font-semibold text-[#64748B]">
              {t('Monto del hito (Testnet)', 'Milestone amount (Testnet)')}
            </p>
            <p className="tabular-nums font-heading text-lg font-bold text-[#0F172A]">
              {props.milestoneAmountUsdc} USDC
            </p>
          </div>
        </div>

        {/* Simulated Sample Payload Grid (Responsive 1 -> 2 -> 3 cols) */}
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-bold text-[#0F172A] sm:text-base">
              {isPhotoOrVideo
                ? t(
                    `Galería simulada de muestra (${props.deliverableCount || 120} ítems de ejemplo)`,
                    `Simulated sample gallery (${props.deliverableCount || 120} example items)`
                  )
                : isSoftware
                  ? t(
                      'Manifiesto simulado de entrega de software (Contenido de ejemplo)',
                      'Simulated software handover manifest (Sample content)'
                    )
                  : t(
                      'Acta técnica simulada de ejecución (Contenido de ejemplo)',
                      'Simulated technical execution report (Sample content)'
                    )}
            </h2>
            <span className="text-[11px] font-medium text-[#64748B]">
              {t(
                'Activos sintéticos generados para demostración',
                'Synthetic placeholders generated for demonstration'
              )}
            </span>
          </div>

          {isPhotoOrVideo ? (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  code: 'SAMPLE-IMG-001',
                  labelEs: 'Muestra 001 · Escenario principal (Simulado)',
                  labelEn: 'Sample 001 · Main stage framing (Simulated)',
                  spec: '4000×2667px · sRGB · Demo Placeholder',
                },
                {
                  code: 'SAMPLE-IMG-042',
                  labelEs: 'Muestra 042 · Prueba de sonido (Simulado)',
                  labelEn: 'Sample 042 · Soundcheck session (Simulated)',
                  spec: '4000×2667px · sRGB · Demo Placeholder',
                },
                {
                  code: 'SAMPLE-IMG-120',
                  labelEs: 'Muestra 120 · Cierre y audiencia (Simulado)',
                  labelEn: 'Sample 120 · Closing & audience (Simulated)',
                  spec: '4000×2667px · sRGB · Demo Placeholder',
                },
              ].map((item) => (
                <div
                  key={item.code}
                  className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAF9] p-4"
                >
                  <div className="flex h-28 flex-col items-center justify-center rounded-lg border border-[#E2E8F0] bg-gradient-to-br from-[#ECFDF5] to-[#F1F5F9] px-3 text-center">
                    <Camera className="h-6 w-6 text-[#059669]" />
                    <span className="mt-1.5 font-mono text-[11px] font-bold text-[#0F172A]">
                      {item.code}
                    </span>
                    <span className="text-[10px] font-semibold text-[#64748B]">
                      {t('VISTA PREVIA DE EJEMPLO', 'DEMO SAMPLE FRAME')}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs font-semibold text-[#0F172A]">
                    {t(item.labelEs, item.labelEn)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#64748B]">
                    {item.spec}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAF9] p-4 text-xs">
                <p className="font-mono text-[11px] font-bold text-[#047857]">
                  {isSoftware ? 'SAMPLE-BUILD-MANIFEST' : 'SAMPLE-FIELD-REPORT'}
                </p>
                <p className="mt-1.5 font-semibold text-[#0F172A]">
                  {isSoftware
                    ? t(
                        'Paquete simulado de despliegue y pruebas (Ejemplo)',
                        'Simulated deployment & test bundle (Sample)'
                      )
                    : t(
                        'Registro simulado de instalación y verificación (Ejemplo)',
                        'Simulated installation & check report (Sample)'
                      )}
                </p>
                <p className="mt-1 text-[#475569]">
                  {props.milestoneDescription}
                </p>
              </div>
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAF9] p-4 text-xs">
                <p className="font-mono text-[11px] font-bold text-[#64748B]">
                  {t('RESUMEN DECLARADO (DEMO)', 'DECLARED SUMMARY (DEMO)')}
                </p>
                <p className="mt-1.5 text-[#0F172A]">
                  {props.evidenceSummary ||
                    t(
                      'Muestra demostrativa lista para evaluar aprobación o disputa en Demo Guiada.',
                      'Demonstration sample ready to test client approval or dispute resolution in Guided Demo.'
                    )}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Requirement 4: Explicit 3-Dimension Distinction */}
        <div
          data-testid="demo-deliverable-3dim-card"
          className="mt-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4"
        >
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            <Info className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
            {t(
              'Tres dimensiones independientes de verificación en TRAMA',
              'Three independent verification dimensions in TRAMA'
            )}
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {/* 1. Cryptographic Integrity */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                {t('1. Integridad criptográfica', '1. Cryptographic integrity')}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#059669]">
                {props.sha256Commitment
                  ? props.integrityVerified
                    ? t('Hash SHA-256 íntegro on-chain', 'On-chain SHA-256 intact')
                    : t('Alerta de integridad', 'Integrity mismatch')
                  : t('Aún no sellado on-chain', 'Not yet anchored on-chain')}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#475569]">
                {t(
                  'Garantiza que la referencia declarada por el prestador no fue modificada tras firmarse en Soroban. Stellar almacena solo el hash, no los archivos.',
                  'Proves the metadata declared by the provider was not altered after anchoring on Soroban. Stellar stores only the hash, never the files.'
                )}
              </p>
              {props.sha256Commitment && (
                <p className="mt-1.5 break-all font-mono text-[10px] text-[#64748B]">
                  {props.sha256Commitment}
                </p>
              )}
            </div>

            {/* 2. Deliverable Availability */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                {t(
                  '2. Disponibilidad del entregable',
                  '2. Deliverable availability'
                )}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-[#92400E]">
                {t(
                  'Muestra de ejemplo alojada en TRAMA',
                  'TRAMA-hosted demo sample'
                )}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#475569]">
                {t(
                  'En acuerdos reales, el prestador comparte una URL HTTPS privada bajo su control y el contratante debe comprobar que puede abrir los archivos reales.',
                  'In real agreements, the provider shares a private HTTPS URL under their control, and the client must verify real file access before approving.'
                )}
              </p>
            </div>

            {/* 3. Client Service Acceptance */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                {props.milestoneStatus === 'disputed' ||
                props.milestoneStatus === 'resolved' ? (
                  <Scale className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                )}
                {t(
                  '3. Aceptación del contratante',
                  '3. Client service acceptance'
                )}
              </p>
              <span
                className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${acceptanceLabel.tone}`}
              >
                {acceptanceLabel.badge}
              </span>
              <p className="mt-1 text-[11px] leading-relaxed text-[#475569]">
                {acceptanceLabel.detail}
              </p>
            </div>
          </div>
        </div>

        {/* Optional On-Chain Receipt Links */}
        {(props.onChainTxHash || props.escrowContractId) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4 text-xs">
            <span className="text-[#64748B]">
              {t(
                'Trazabilidad verificable en Stellar Testnet:',
                'Verifiable traceability on Stellar Testnet:'
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {props.onChainTxHash && (
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${props.onChainTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold text-[#0F172A] hover:border-[#059669]"
                >
                  {t('Ver TX de evidencia en Stellar Expert', 'View evidence TX on Stellar Expert')}
                  <ExternalLink className="h-3 w-3 text-[#059669]" />
                </a>
              )}
              {props.escrowContractId && (
                <a
                  href={`https://viewer.trustlesswork.com/testnet/v2/${props.escrowContractId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1.5 font-semibold text-[#047857] hover:border-[#059669]"
                >
                  Trustless Work Viewer
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
