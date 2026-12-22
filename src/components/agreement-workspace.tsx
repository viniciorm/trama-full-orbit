'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  KeyRound,
  Lock,
  MapPin,
  QrCode,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { isWalletModalCancelled, useWallet } from './wallet-provider';
import { WalletModalCancelledError } from '@/core/ports/wallet-auth-port';
import type { FxReferenceQuote } from '@/core/ports/fx-rate-port';

interface AgreementViewPayload {
  agreement: {
    id: string;
    slug: string;
    engagementId: string;
    initiatorRole?: 'client' | 'provider';
    title: string;
    eventName: string;
    eventDate: string;
    eventLocation: string;
    serviceScope: string;
    clientLabel: string;
    providerLabel: string;
    clientAddress: string;
    providerAddress: string | null;
    arbiterAddress?: string | null;
    escrowResolverAddress?: string | null;
    totalAmountUsdc: string;
    platformFeeBps?: number;
    referenceClpRate: string | null;
    agreementCommitmentHash: string;
    status: string;
    isDemo?: boolean;
    escrowContractId: string | null;
    escrowIntegrationMode?: string;
    escrowProtocolFeeAddress?: string | null;
    trustlessWorkViewerUrl?: string | null;
    contractExplorerUrl?: string | null;
    createdAt: string;
  };
  feePolicy?: {
    protocolFeePercentLabel: string;
    protocolFeeBps: number;
    protocolFeeTotalUsdc: string;
    platformFeePercentLabel: string;
    platformFeeBps: number;
    platformFeeTotalUsdc: string;
    estimatedNetProviderTotalUsdc: string;
    isTestReferenceValue: boolean;
  };
  milestones: Array<{
    id: string;
    index: number;
    title: string;
    description: string;
    dueDate?: string | null;
    verificationType: 'checkin_pin_qr' | 'deliverable_evidence';
    amountUsdc: string;
    estimatedNetUsdc?: string;
    protocolFeeUsdc?: string;
    platformFeeUsdc?: string;
    status:
      | 'pending'
      | 'evidence_submitted'
      | 'approved'
      | 'disputed'
      | 'resolved'
      | 'released';
    evidenceCommitmentHash: string | null;
    approvedAt: string | null;
    releasedAt: string | null;
    releasedNetAmountUsdc: string | null;
  }>;
  evidences: Array<{
    id: string;
    milestoneIndex: number;
    submittedByAddress: string;
    verificationMethod: string;
    summary: string;
    deliveryUrl: string | null;
    deliverableCount: number | null;
    sha256Commitment: string;
    integrityVerified: boolean;
    onChainTxHash: string | null;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    contractId: string;
    txHash: string;
    ledger: number;
    operationType: string;
    milestoneIndex: number | null;
    signerAddress: string;
    amountUsdc: string | null;
    feeSponsored: boolean;
    routeUsed?: string;
    explorerUrl: string;
    contractExplorerUrl: string;
    trustlessWorkViewerUrl?: string;
    createdAt: string;
  }>;
  guidance: {
    totalCommittedUsdc: string;
    inCustodyUsdc: string;
    releasedUsdc: string;
    pendingDepositUsdc: string;
    nextStepTitle: string;
    nextStepDescription: string;
    responsibleRole: 'contratante' | 'prestador' | 'arbitro' | 'ninguno';
  };
  organizerCheckinCredentials: {
    pin: string;
    qrToken: string;
  } | null;
  checkinQrDataUrl: string | null;
}

interface LiveOnChainState {
  contractId: string;
  engagementId: string;
  balanceUsdc: string;
  viewerUrl?: string;
  milestones: Array<{
    index: number;
    amountUsdc: string;
    status: string;
    evidence: string;
    approvalCount: number;
    approvalsTarget: number;
    released: boolean;
    receiver: string;
  }>;
  officialIndexer?: {
    available: boolean;
    indexedInBackofficeMine: boolean;
    status: string | null;
    balanceUsdc: string | null;
    eventsCount: number;
    engagementId: string | null;
  };
}

const OP_LABELS: Record<string, string> = {
  deploy_escrow: 'Creación de contrato de custodia (Trustless Work V2)',
  initialize_escrow: 'Configuración de roles y 2 hitos en custodia',
  fund_escrow: 'Depósito de fondos USDC en custodia',
  milestone_checkin: 'Registro verificable de Check-in presencial (Hito 1)',
  milestone_approve: 'Aprobación de cumplimiento de hito',
  milestone_approve_and_release:
    'Aprobación y liberación combinada de pago (1 firma)',
  milestone_release: 'Liberación de pago en USDC al prestador',
  milestone_evidence: 'Registro de evidencia fotográfica SHA-256 (Hito 2)',
  milestone_dispute: 'Apertura de disputa formal sobre hito',
  dispute_resolve: 'Resolución de disputa y distribución por árbitro',
  withdraw_remaining_funds: 'Devolución de fondos restantes por árbitro',
};

interface PreSignSummary {
  title: string;
  operationType: string;
  signerAddress: string;
  signerKind: 'Passkey (Smart Account C...)' | 'Billetera Stellar (G...)';
  contractId: string;
  amountUsdc: string | null;
  netReceiverUsdc: string | null;
  route: string;
  networkFee: string;
}

function shortHash(value: string, start = 6, end = 6): string {
  if (!value || value.length <= start + end + 2) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export function AgreementWorkspace({ slug }: { slug: string }) {
  const {
    session,
    readiness,
    connect,
    signTransaction,
    signSorobanAuthEntries,
    signWebAuthnChallenge,
    refreshReadiness,
    prepareTestnetAccount,
  } = useWallet();

  const [preSign, setPreSign] = useState<PreSignSummary | null>(null);
  const preSignResolver = React.useRef<((ok: boolean) => void) | null>(null);
  const requestPreSignConfirmation = (summary: PreSignSummary) =>
    new Promise<boolean>((resolve) => {
      preSignResolver.current = resolve;
      setPreSign(summary);
    });
  const settlePreSign = (ok: boolean) => {
    const r = preSignResolver.current;
    preSignResolver.current = null;
    setPreSign(null);
    r?.(ok);
  };
  const [disputeReason, setDisputeReason] = useState(
    'Entrega no corresponde al alcance acordado.'
  );

  const [data, setData] = useState<AgreementViewPayload | null>(null);
  const [fxQuote, setFxQuote] = useState<FxReferenceQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'seguimiento' | 'comprobantes'>(
    'seguimiento'
  );
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Check-in form state (Milestone 0)
  const [checkinMode, setCheckinMode] = useState<'pin' | 'qr'>('pin');
  const [checkinCode, setCheckinCode] = useState('');
  const [checkinNote, setCheckinNote] = useState(
    'Llegada a recinto confirmada con equipo fotográfico completo.'
  );

  // Deliverable evidence form state (Milestone 1)
  const [deliveryUrl, setDeliveryUrl] = useState(
    'https://galeria.trama.cl/encuentro-escenico-seleccion-final'
  );
  const [deliverableCount, setDeliverableCount] = useState('135');
  const [evidenceSummary, setEvidenceSummary] = useState(
    'Entrega de 135 fotografías editadas en alta resolución (escenario, backstage y público) según alcance acordado.'
  );

  // Live On-Chain verification state
  const [liveOnChain, setLiveOnChain] = useState<LiveOnChainState | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  const getStoredOrganizerToken = useCallback(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(`trama:org-token:${slug}`);
  }, [slug]);

  const fetchAgreement = useCallback(
    async (viewerAddr?: string | null, explicitOrgToken?: string | null) => {
      const addr = viewerAddr ?? session?.address ?? '';
      const orgToken = explicitOrgToken ?? getStoredOrganizerToken();
      const headers: Record<string, string> = {};
      if (orgToken) {
        headers['x-trama-organizer-token'] = orgToken;
      }
      const res = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}${
          addr ? `?viewer=${encodeURIComponent(addr)}` : ''
        }`,
        { cache: 'no-store', headers }
      );
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error?.message || 'No se pudo cargar el acuerdo.');
      }
      setData(body as AgreementViewPayload);
    },
    [getStoredOrganizerToken, session?.address, slug]
  );

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchAgreement(session?.address),
      fetch('/api/fx')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.fxReference) setFxQuote(d.fxReference);
        })
        .catch(() => {}),
    ])
      .catch((err) => {
        setErrorMsg(
          err instanceof Error ? err.message : 'Error al cargar el acuerdo.'
        );
      })
      .finally(() => setLoading(false));
  }, [fetchAgreement, session?.address]);

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/acuerdos/${slug}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleVerifyLiveOnChain = async () => {
    setVerifyingChain(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/agreements/${encodeURIComponent(slug)}/onchain`, {
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error?.message || 'No se pudo leer Stellar RPC.');
      }
      setLiveOnChain(body.onChainState);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al verificar en Stellar Testnet.'
      );
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleRevealOrganizerCredentials = async () => {
    if (!session) {
      setErrorMsg('Conecta primero la cuenta contratante del acuerdo.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setActionBusy('Verificando titularidad de cuenta contratante...');
    try {
      const chalRes = await fetch(
        `/api/agreements/${encodeURIComponent(
          slug
        )}/checkin-credentials?address=${encodeURIComponent(session.address)}`,
        { cache: 'no-store' }
      );
      const chalBody = await chalRes.json();
      if (!chalRes.ok) {
        throw new Error(
          chalBody.error?.message || 'No se pudo iniciar la verificación.'
        );
      }

      let revealPayload: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        setActionBusy('Confirma con tu Passkey para mostrar PIN y QR de recinto...');
        const webAuthnProof = await signWebAuthnChallenge({
          challengeBase64Url: chalBody.challengeBase64Url,
          expectedAddress: session.address,
        });
        revealPayload = {
          actorAddress: session.address,
          webAuthnProof,
          challengeIssuedAt: chalBody.challengeIssuedAt,
          challengeMac: chalBody.challengeMac,
        };
      } else {
        setActionBusy('Confirma en tu billetera para mostrar PIN y QR de recinto...');
        const signedChallengeXdr = await signTransaction(chalBody.challengeXdr);
        revealPayload = { actorAddress: session.address, signedChallengeXdr };
      }

      const revRes = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/checkin-credentials`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(revealPayload),
        }
      );
      const revBody = await revRes.json();
      if (!revRes.ok) {
        throw new Error(
          revBody.error?.message || 'No se pudo verificar la cuenta contratante.'
        );
      }

      if (typeof window !== 'undefined' && revBody.organizerAccessToken) {
        window.localStorage.setItem(
          `trama:org-token:${slug}`,
          String(revBody.organizerAccessToken)
        );
      }
      await fetchAgreement(session.address, revBody.organizerAccessToken);
      setSuccessMsg('PIN y código QR de organizador verificados para este dispositivo.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error al revelar credenciales de Check-in.'
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleInlinePrepareTestnet = async (amount?: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await prepareTestnetAccount(amount);
      setSuccessMsg(
        amount
          ? `Saldo de prueba actualizado (+${amount} USDC Testnet).`
          : 'Recepción de USDC habilitada en tu cuenta Testnet.'
      );
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo preparar la cuenta en Stellar Testnet.'
      );
    }
  };

  const handleAcceptAgreement = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    let activeSession = session;
    if (!activeSession) {
      try {
        activeSession = await connect();
      } catch (err) {
        if (isWalletModalCancelled(err)) {
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : 'Conecta tu cuenta para aceptar.'
        );
        return;
      }
    }
    const actor = activeSession.address;

    setActionBusy('Preparando confirmación criptográfica de aceptación...');
    try {
      const chalRes = await fetch(
        `/api/agreements/${encodeURIComponent(
          slug
        )}/accept?address=${encodeURIComponent(actor)}`,
        { cache: 'no-store' }
      );
      const chalBody = await chalRes.json();
      if (!chalRes.ok) {
        throw new Error(
          chalBody.error?.message ||
            'No se pudo generar el desafío de aceptación.'
        );
      }

      let acceptPayload: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        setActionBusy('Confirma la aceptación del acuerdo con tu Passkey...');
        const webAuthnProof = await signWebAuthnChallenge({
          challengeBase64Url: chalBody.challengeBase64Url,
          expectedAddress: actor,
        });
        acceptPayload = {
          counterpartyAddress: actor,
          webAuthnProof,
          pendingDeployPayload: activeSession.pendingDeployPayload,
          challengeIssuedAt: chalBody.challengeIssuedAt,
          challengeMac: chalBody.challengeMac,
        };
      } else {
        setActionBusy('Confirma la aceptación del acuerdo en tu billetera...');
        const signedChallengeXdr = await signTransaction(chalBody.challengeXdr);
        acceptPayload = {
          counterpartyAddress: actor,
          providerAddress: actor,
          signedChallengeXdr,
        };
      }

      setActionBusy('Registrando aceptación verificada...');
      const res = await fetch(`/api/agreements/${encodeURIComponent(slug)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(acceptPayload),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error?.message || 'No se pudo aceptar el acuerdo.');
      }
      if (typeof window !== 'undefined' && body.organizerAccessToken) {
        window.localStorage.setItem(
          `trama:org-token:${slug}`,
          String(body.organizerAccessToken)
        );
      }
      await Promise.all([
        fetchAgreement(actor, body.organizerAccessToken),
        refreshReadiness(actor),
      ]);
      setSuccessMsg(
        data?.agreement.initiatorRole === 'provider'
          ? 'Propuesta aceptada como contratante. Ya puedes depositar los fondos en custodia protegida.'
          : 'Condiciones aceptadas con firma verificada. Ahora el contratante puede depositar los fondos en custodia.'
      );
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al aceptar el acuerdo.'
      );
    } finally {
      setActionBusy(null);
    }
  };

  const executeSignedSorobanFlow = async (
    busyLabel: string,
    doneLabel: string,
    preparePayload: Record<string, unknown>,
    milestoneIndex?: number
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!session) {
      setErrorMsg('Conecta tu cuenta antes de continuar.');
      return;
    }

    setActionBusy(busyLabel);
    try {
      // 1. Prepare unsigned XDR (via @trustless-work/escrow-js primary route)
      const runSinglePrepareSignSubmit = async (
        payload: Record<string, unknown>,
        stepLabelPrefix = ''
      ) => {
        const prepRes = await fetch(
          `/api/agreements/${encodeURIComponent(slug)}/tx/prepare`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...payload,
              actorAddress: session.address,
              ...(payload.action === 'fund_escrow' &&
              session.pendingDeployPayload
                ? { pendingDeployPayload: session.pendingDeployPayload }
                : {}),
              milestoneIndex,
            }),
          }
        );
        const prepBody = await prepRes.json();
        if (!prepRes.ok) {
          throw new Error(
            prepBody.error?.message || 'No se pudo preparar la operación.'
          );
        }

        const isPasskey = prepBody.signingMode === 'soroban_auth_entry';
        const opAmount =
          prepBody.operationType === 'fund_escrow'
            ? data?.agreement.totalAmountUsdc ?? null
            : milestoneIndex !== undefined &&
                (prepBody.operationType === 'milestone_release' ||
                  prepBody.operationType === 'milestone_approve_and_release')
              ? data?.milestones.find((m) => m.index === milestoneIndex)
                  ?.amountUsdc ?? null
              : null;
        const opNet =
          milestoneIndex !== undefined &&
          (prepBody.operationType === 'milestone_release' ||
            prepBody.operationType === 'milestone_approve_and_release')
            ? data?.milestones.find((m) => m.index === milestoneIndex)
                ?.estimatedNetUsdc ?? null
            : null;

        const confirmed = await requestPreSignConfirmation({
          title: OP_LABELS[prepBody.operationType] || prepBody.operationType,
          operationType: prepBody.operationType,
          signerAddress: session.address,
          signerKind: isPasskey
            ? 'Passkey (Smart Account C...)'
            : 'Billetera Stellar (G...)',
          contractId: prepBody.contractId,
          amountUsdc: opAmount,
          netReceiverUsdc: opNet,
          route:
            prepBody.routeUsed === 'trustless-work-sdk-v2'
              ? 'API REST oficial Trustless Work V2'
              : 'Contrato oficial Trustless Work V2 vía Soroban RPC',
          networkFee: isPasskey
            ? '0 XLM para ti (patrocinado por Relayer TRAMA)'
            : 'Pagada por tu billetera o patrocinada si saldo XLM < 2',
        });
        if (!confirmed) {
          throw new WalletModalCancelledError();
        }

        setActionBusy(
          `${stepLabelPrefix}${
            isPasskey
              ? 'Autoriza con tu Passkey (huella / Face ID / PIN)...'
              : 'Esperando confirmación en tu billetera...'
          }`
        );
        let signaturePayload: Record<string, unknown>;
        if (isPasskey) {
          const signedAuthEntriesXdr = await signSorobanAuthEntries({
            authEntriesXdr: prepBody.authEntriesXdr || [],
            expectedAddress: session.address,
            expirationLedger: prepBody.expirationLedger,
          });
          signaturePayload = {
            funcXdr: prepBody.funcXdr,
            signedAuthEntriesXdr,
          };
        } else {
          signaturePayload = {
            signedXdr: await signTransaction(prepBody.unsignedXdr),
          };
        }

        setActionBusy(
          `${stepLabelPrefix}Confirmando transacción en Stellar Testnet...`
        );
        const subRes = await fetch(
          `/api/agreements/${encodeURIComponent(slug)}/tx/submit`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              actorAddress: session.address,
              ...signaturePayload,
              operationType: prepBody.operationType,
              prepareToken: prepBody.prepareToken,
              predictedContractId: prepBody.contractId,
              invocationTargetContractId: prepBody.invocationTargetContractId,
              adminAddress: prepBody.adminAddress,
              resolverAddress: prepBody.resolverAddress,
              milestoneIndex,
              pendingEvidence: prepBody.pendingEvidence,
            }),
          }
        );
        const subBody = await subRes.json();
        if (!subRes.ok) {
          throw new Error(
            subBody.error?.message || 'La red rechazó la operación.'
          );
        }
        return prepBody.operationType as string;
      };

      const executedOp = await runSinglePrepareSignSubmit(preparePayload);

      // Seamless 2-step flow when official @trustless-work/escrow-js Factory deploy
      // completes first (`deploy_escrow`) before `fund_escrow`:
      if (
        preparePayload.action === 'fund_escrow' &&
        executedOp === 'deploy_escrow'
      ) {
        setActionBusy(
          'Paso 2/2: Preparando depósito de USDC en el contrato oficial...'
        );
        await runSinglePrepareSignSubmit(
          { action: 'fund_escrow' },
          'Paso 2/2 · '
        );
      }

      await Promise.all([
        fetchAgreement(session.address),
        refreshReadiness(session.address),
      ]);
      setSuccessMsg(doneLabel);
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Ocurrió un error en la operación.'
      );
    } finally {
      setActionBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
        Cargando información verificable del acuerdo...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-red-700">
          {errorMsg || 'Acuerdo no encontrado.'}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669]"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al inicio
        </Link>
      </div>
    );
  }

  const { agreement, milestones, evidences, transactions, guidance } = data;
  const isReadOnlyDemo = Boolean(agreement.isDemo);
  const isClientPending = agreement.clientAddress.startsWith('PENDING_CLIENT_');
  const isProviderInitiated = agreement.initiatorRole === 'provider';
  const isClient =
    !isReadOnlyDemo &&
    !isClientPending &&
    session?.address === agreement.clientAddress;
  const isProvider =
    !isReadOnlyDemo &&
    Boolean(agreement.providerAddress) &&
    session?.address === agreement.providerAddress;

  const rateNum = fxQuote?.clpPerUsd ?? Number(agreement.referenceClpRate || 0);
  const totalClpRef =
    rateNum > 0
      ? `≈ $${Math.round(Number(agreement.totalAmountUsdc) * rateNum).toLocaleString(
          'es-CL'
        )} CLP ref. Reflector`
      : null;

  const committedNum = Number(guidance.totalCommittedUsdc) || 1;
  const releasedPct = Math.min(
    100,
    Math.round((Number(guidance.releasedUsdc) / committedNum) * 100)
  );
  const custodyPct = Math.min(
    100 - releasedPct,
    Math.round((Number(guidance.inCustodyUsdc) / committedNum) * 100)
  );

  return (
    <div className="space-y-6">
      {preSign && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="presign-title"
          data-testid="presign-summary-modal"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-4 sm:items-center"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#059669]">
              Resumen antes de autorizar
            </p>
            <h2 id="presign-title" className="font-heading mt-1 text-lg font-bold text-[#0F172A]">
              {preSign.title}
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              {preSign.amountUsdc && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B]">Monto bruto</dt>
                  <dd className="tabular-nums font-bold text-[#0F172A]">{preSign.amountUsdc} USDC</dd>
                </div>
              )}
              {preSign.netReceiverUsdc && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B]">Neto estimado al prestador (0.3% TW + fee TRAMA)</dt>
                  <dd className="tabular-nums font-semibold text-[#059669]">{preSign.netReceiverUsdc} USDC</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-[#64748B]">Firmante</dt>
                <dd className="text-right font-medium text-[#0F172A]">
                  {preSign.signerKind}
                  <span className="block font-mono text-[10px] text-[#64748B]">{shortHash(preSign.signerAddress, 8, 6)}</span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#64748B]">Contrato</dt>
                <dd className="break-all text-right font-mono text-[10px] text-[#0F172A]">{shortHash(preSign.contractId, 8, 6)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#64748B]">Vía</dt>
                <dd className="text-right text-[#0F172A]">{preSign.route}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#64748B]">Comisión de red</dt>
                <dd className="text-right text-[#0F172A]">{preSign.networkFee}</dd>
              </div>
            </dl>
            {(preSign.operationType === 'milestone_approve_and_release' ||
              preSign.operationType === 'milestone_release') && (
              <p
                data-testid="presign-release-funds-warning"
                className="mt-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-2.5 text-[11px] font-semibold text-[#047857]"
              >
                Importante: Con esta firma estás autorizando la transferencia inmediata de fondos (
                {preSign.amountUsdc} USDC desde la custodia hacia la cuenta del prestador), no solamente aprobando una evidencia.
              </p>
            )}
            <p className="mt-3 rounded-lg bg-[#F8FAF9] p-2 text-[11px] text-[#475569]">
              Red: Stellar Testnet · USDC de prueba sin valor real. TRAMA nunca puede mover tus fondos sin esta autorización.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => settlePreSign(false)}
                data-testid="presign-cancel-btn"
                className="min-h-[44px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => settlePreSign(true)}
                data-testid="presign-confirm-btn"
                className="min-h-[44px] flex-1 rounded-lg bg-[#059669] px-4 text-xs font-semibold text-white hover:bg-[#047857]"
              >
                Autorizar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Top Bar & Shareable Link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-4 w-4" />
          Acuerdos
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isReadOnlyDemo && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
              <Eye className="h-3.5 w-3.5" />
              Demo pública · Solo lectura
            </span>
          )}
          {isClient && (
            <span className="rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-semibold text-[#0F172A]">
              Tu rol: Contratante
            </span>
          )}
          {isProvider && (
            <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
              Tu rol: Prestador (Fotógrafo)
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleCopyShareLink()}
            data-testid="copy-share-link-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9]"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#059669]" />
                Enlace copiado
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#059669]" />
                Copiar enlace compartible
              </>
            )}
          </button>
        </div>
      </div>

      {/* Read-Only Public Demo Guided Switcher Banner */}
      {isReadOnlyDemo && (
        <section
          data-testid="readonly-demo-banner"
          className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 sm:p-5"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#047857]">
                <Eye className="h-3.5 w-3.5" />
                Experiencia A · Demostración pública sin necesidad de wallet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">
                Estás recorriendo un acuerdo real ejecutado en{' '}
                <strong>Stellar Testnet</strong> mediante el SDK oficial de{' '}
                <strong>Trustless Work V2</strong>. Está protegido en modo de solo
                lectura para preservar su trazabilidad pública.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {slug !== 'feria-diseno-barrio-italia-1a0314' && (
                <Link
                  href="/acuerdos/feria-diseno-barrio-italia-1a0314"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] hover:border-[#059669]"
                >
                  Ver caso con fondos en custodia (0.65 USDC)
                </Link>
              )}
              {slug !== 'encuentro-escenico-gam-a1f8de' && (
                <Link
                  href="/acuerdos/encuentro-escenico-gam-a1f8de"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] hover:border-[#059669]"
                >
                  Ver caso 100% liquidado
                </Link>
              )}
              <Link
                href="/nuevo"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
              >
                Probar con mi propia cuenta
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Custody Vault Summary Card (Stitch TRAMA Design System) */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {agreement.status === 'disputed' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#D97706]">
                  <Scale className="h-3.5 w-3.5" />
                  En disputa · Pendiente de árbitro
                </span>
              ) : agreement.status === 'dispute_resolved' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
                  <Scale className="h-3.5 w-3.5" />
                  Disputa resuelta · Fondos distribuidos
                </span>
              ) : Number(guidance.inCustodyUsdc) > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
                  <Lock className="h-3.5 w-3.5" />
                  Fondos en Custodia
                </span>
              ) : agreement.status === 'completed' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#059669]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Acuerdo Liquidado 100%
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#D97706]">
                  {agreement.status === 'awaiting_acceptance'
                    ? isProviderInitiated
                      ? 'Esperando aceptación del contratante'
                      : 'Esperando aceptación del prestador'
                    : 'Pendiente de fondear custodia'}
                </span>
              )}
              <span className="break-all text-xs font-medium text-[#64748B]">
                ID {agreement.engagementId}
              </span>
            </div>

            <h1 className="font-heading mt-3 text-2xl font-bold text-[#0F172A] [overflow-wrap:anywhere] break-words sm:text-3xl">
              {agreement.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#64748B]" />
                {agreement.eventDate}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-[#64748B]" />
                {agreement.eventLocation}
              </span>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Total comprometido
            </p>
            <p
              data-testid="total-committed-usdc"
              className="tabular-nums font-heading mt-0.5 text-3xl font-bold text-[#0F172A]"
            >
              {guidance.totalCommittedUsdc} USDC
            </p>
            {totalClpRef && (
              <p className="tabular-nums mt-0.5 text-xs font-medium text-[#64748B]">
                {totalClpRef}
              </p>
            )}
          </div>
        </div>

        {/* Segmented Progress Bar + 3 Financial Pillars */}
        <div className="mt-6">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div
              className="bg-[#0F172A] transition-all"
              style={{ width: `${releasedPct}%` }}
              title="Liberado"
            />
            <div
              className="bg-[#059669] transition-all"
              style={{ width: `${custodyPct}%` }}
              title="En custodia"
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3.5 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold text-[#64748B]">
                Comprometido
              </p>
              <p className="tabular-nums mt-0.5 text-base font-bold text-[#0F172A] sm:text-lg">
                {guidance.totalCommittedUsdc} USDC
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#059669]">
                En custodia
              </p>
              <p
                data-testid="in-custody-usdc"
                className="tabular-nums mt-0.5 text-base font-bold text-[#059669] sm:text-lg"
              >
                {guidance.inCustodyUsdc} USDC
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#475569]">
                Liberado
              </p>
              <p
                data-testid="released-usdc"
                className="tabular-nums mt-0.5 text-base font-bold text-[#0F172A] sm:text-lg"
              >
                {guidance.releasedUsdc} USDC
              </p>
            </div>
          </div>
        </div>

        {/* Next Step Highlight Banner */}
        <div
          data-testid="next-step-banner"
          className={`mt-4 rounded-xl border p-4 ${
            agreement.status === 'completed' ||
            agreement.status === 'dispute_resolved'
              ? 'border-[#A7F3D0] bg-[#ECFDF5]'
              : 'border-[#FDE68A] bg-[#FFFBEB]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={`text-xs font-bold uppercase tracking-wider ${
                agreement.status === 'completed' ||
                agreement.status === 'dispute_resolved'
                  ? 'text-[#059669]'
                  : 'text-[#D97706]'
              }`}
            >
              Siguiente paso ·{' '}
              {guidance.responsibleRole === 'contratante'
                ? 'Acción del Contratante'
                : guidance.responsibleRole === 'prestador'
                  ? 'Acción del Prestador (Fotógrafo)'
                  : guidance.responsibleRole === 'arbitro'
                    ? 'Acción del Árbitro'
                    : 'Completado'}
            </p>
            <span className="text-xs font-semibold text-[#475569]">
              Aprueba pagos: {agreement.clientLabel} (Contratante)
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {guidance.nextStepTitle}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">
            {guidance.nextStepDescription}
          </p>
        </div>
      </section>

      {/* Feedback Alerts */}
      {actionBusy && (
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs font-semibold text-[#047857]"
        >
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
          <span>{actionBusy}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          data-testid="error-alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          aria-live="polite"
          data-testid="success-alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs font-semibold text-[#047857]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{successMsg}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setActiveTab('seguimiento')}
          data-testid="tab-seguimiento"
          className={`min-h-[44px] border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4 ${
            activeTab === 'seguimiento'
              ? 'border-[#059669] text-[#059669]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Seguimiento e hitos (2)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comprobantes')}
          data-testid="tab-comprobantes"
          className={`min-h-[44px] border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4 ${
            activeTab === 'comprobantes'
              ? 'border-[#059669] text-[#059669]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          Comprobantes y transacciones ({transactions.length})
        </button>
      </div>

      {activeTab === 'seguimiento' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left 8 Cols: Primary Flow & Milestones */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {/* Testnet Quick Readiness Helper if wallet lacks USDC trustline or client needs Testnet USDC */}
            {session && readiness && !readiness.hasUsdcTrustline && (
              <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-5">
                <p className="text-xs font-bold text-[#D97706]">
                  Preparación requerida en Stellar Testnet
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  Antes de recibir pagos o depositar custodia en USDC de prueba, activa la recepción de USDC en tu cuenta conectada.
                </p>
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() =>
                    void handleInlinePrepareTestnet(
                      isClient
                        ? String(
                            Math.max(
                              5,
                              Math.ceil(Number(agreement.totalAmountUsdc) + 2)
                            )
                          )
                        : undefined
                    )
                  }
                  data-testid="inline-prepare-testnet-btn"
                  className="mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  {isClient
                    ? 'Habilitar cuenta y obtener USDC de prueba'
                    : 'Habilitar recepción de USDC en mi cuenta'}
                </button>
              </div>
            )}

            {/* Step 4: Counterparty Acceptance Card (Bidirectional: Provider OR Client) */}
            {!isReadOnlyDemo && agreement.status === 'awaiting_acceptance' && (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
                  <UserCheck className="h-4 w-4 shrink-0" />
                  {isProviderInitiated
                    ? 'Propuesta del prestador lista para aceptación del contratante'
                    : 'Propuesta lista para aceptación del prestador'}
                </div>
                <p className="mt-2 text-sm text-[#475569]">
                  {isProviderInitiated
                    ? isProvider
                      ? `Comparte el enlace de esta página con ${agreement.clientLabel}. Cuando lo abra desde su propia sesión y acepte tu propuesta, podrá depositar los ${agreement.totalAmountUsdc} USDC en custodia protegida.`
                      : `${agreement.providerLabel} te envió esta propuesta para "${agreement.eventName}" por ${agreement.totalAmountUsdc} USDC dividida en 2 hitos verificables.`
                    : isClient
                      ? 'Comparte el enlace de esta página con el fotógrafo. Cuando lo abra desde su propia sesión y acepte las condiciones, podrás depositar los fondos en custodia.'
                      : `${agreement.clientLabel} te invita a cubrir "${agreement.eventName}" bajo custodia protegida de ${agreement.totalAmountUsdc} USDC dividida en 2 hitos verificables.`}
                </p>

                {((isProviderInitiated && !isProvider) ||
                  (!isProviderInitiated && !isClient)) && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handleAcceptAgreement()}
                    data-testid="accept-agreement-btn"
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#047857] disabled:opacity-60 sm:w-auto"
                  >
                    {!session && <Wallet className="h-4 w-4 shrink-0" />}
                    {isProviderInitiated
                      ? 'Aceptar propuesta como contratante'
                      : 'Aceptar condiciones como prestador'}
                  </button>
                )}
              </div>
            )}

            {/* Step 5: Client Escrow Funding Card */}
            {!isReadOnlyDemo &&
              agreement.status === 'accepted_awaiting_funding' && (
              <div className="rounded-2xl border border-[#A7F3D0] bg-white p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
                  <ShieldCheck className="h-4 w-4" />
                  Activar custodia en Stellar Testnet
                </div>
                <p className="mt-2 text-sm text-[#475569]">
                  El prestador ({shortHash(agreement.providerAddress || '')}) ya aceptó las condiciones.
                  Al fondear, se despliega el contrato oficial <strong>Trustless Work Multi-Release V2</strong> y quedan resguardados{' '}
                  <strong className="tabular-nums text-[#0F172A]">
                    {agreement.totalAmountUsdc} USDC
                  </strong>.
                </p>

                {isClient ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() =>
                        void executeSignedSorobanFlow(
                          'Desplegando custodia Trustless Work V2 y preparando depósito...',
                          `Custodia activada y fondeada con ${agreement.totalAmountUsdc} USDC en Stellar Testnet.`,
                          { action: 'fund_escrow' }
                        )
                      }
                      data-testid="fund-escrow-btn"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#047857] disabled:opacity-60"
                    >
                      <Lock className="h-4 w-4" />
                      Depositar {agreement.totalAmountUsdc} USDC en custodia
                    </button>

                    {readiness &&
                      Number(readiness.usdcBalance) <
                        Number(agreement.totalAmountUsdc) && (
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() =>
                            void handleInlinePrepareTestnet(
                              String(
                                Math.max(
                                  5,
                                  Math.ceil(Number(agreement.totalAmountUsdc) + 2)
                                )
                              )
                            )
                          }
                          data-testid="topup-testnet-usdc-btn"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2 text-xs font-semibold text-[#059669] hover:bg-[#D1FAE5]"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" />
                          Obtener USDC de prueba primero
                        </button>
                      )}
                  </div>
                ) : (
                  <p className="mt-3 text-xs font-semibold text-[#D97706]">
                    Esperando a que {agreement.clientLabel} deposite los fondos en custodia.
                  </p>
                )}
              </div>
            )}

            {/* Organizer Venue Check-in QR & PIN Card (Shown ONLY to authenticated Client when funded & M0 pending) */}
            {isClient &&
              !data.organizerCheckinCredentials &&
              (agreement.status === 'funded_active' ||
                agreement.status === 'milestone_1_released') &&
              milestones[0]?.status === 'pending' && (
                <div
                  data-testid="organizer-reveal-credentials-card"
                  className="rounded-2xl border border-[#A7F3D0] bg-white p-6"
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
                    <KeyRound className="h-4 w-4" />
                    Credencial de Check-in protegida para el Contratante
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569]">
                    Por seguridad, el PIN de 6 dígitos y el código QR presencial están
                    cifrados y nunca se exponen públicamente. Confirma con tu billetera
                    contratante para mostrarlos en este dispositivo.
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handleRevealOrganizerCredentials()}
                    data-testid="reveal-checkin-credentials-btn"
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    <QrCode className="h-4 w-4" />
                    Mostrar PIN y código QR de organizador
                  </button>
                </div>
              )}

            {data.organizerCheckinCredentials &&
              milestones[0]?.status === 'pending' && (
                <div
                  data-testid="organizer-checkin-credentials"
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-6"
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
                    <QrCode className="h-4 w-4" />
                    Credencial de Check-in en Recinto (Solo visible para ti como Contratante)
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569]">
                    Muestra este código QR o dicta el PIN de 6 dígitos al fotógrafo cuando llegue al recinto para habilitar el Hito 1.
                  </p>
                  <div className="mt-4 flex flex-col items-center gap-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 sm:flex-row">
                    {data.checkinQrDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={data.checkinQrDataUrl}
                        alt="Código QR de Check-in TRAMA"
                        className="h-36 w-36 rounded-xl border border-[#E2E8F0] bg-white p-2"
                      />
                    )}
                    <div className="min-w-0 space-y-2 text-center sm:text-left">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        PIN presencial de 6 dígitos
                      </p>
                      <p
                        data-testid="organizer-checkin-pin"
                        className="tabular-nums font-heading text-3xl font-extrabold tracking-widest text-[#0F172A]"
                      >
                        {data.organizerCheckinCredentials.pin}
                      </p>
                      <p className="break-all text-[11px] text-[#64748B]">
                        Token QR:{' '}
                        <code
                          data-testid="organizer-qr-token"
                          className="break-all rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#0F172A]"
                        >
                          {data.organizerCheckinCredentials.qrToken}
                        </code>
                      </p>
                    </div>
                  </div>
                </div>
              )}

            {/* Milestone Cards (Hito 1 & Hito 2) */}
            {milestones.map((m) => {
              const milestoneEvidence = evidences.find(
                (ev) => ev.milestoneIndex === m.index
              );
              const isFundedStage =
                agreement.status === 'funded_active' ||
                agreement.status === 'milestone_1_released' ||
                agreement.status === 'completed';

              const canProviderCheckin =
                isProvider &&
                isFundedStage &&
                m.index === 0 &&
                m.status === 'pending';

              const canProviderSubmitDelivery =
                isProvider &&
                isFundedStage &&
                m.index === 1 &&
                m.status === 'pending' &&
                milestones[0]?.status !== 'pending';

              const canClientApprove =
                isClient && isFundedStage && m.status === 'evidence_submitted';

              const canClientRelease =
                isClient && isFundedStage && m.status === 'approved';

              return (
                <div
                  key={m.id}
                  data-testid={`milestone-card-${m.index}`}
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                          Hito {m.index + 1}
                        </span>
                        <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]">
                          {m.verificationType === 'checkin_pin_qr'
                            ? 'QR / PIN'
                            : 'SHA-256'}
                        </span>
                        {m.status === 'released' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                            <CheckCircle2 className="h-3 w-3" />
                            Pagado · Comprobante verificado
                          </span>
                        )}
                        {m.status === 'resolved' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                            <Scale className="h-3 w-3" />
                            Resuelto por árbitro · Distribuido on-chain
                          </span>
                        )}
                        {m.status === 'disputed' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
                            <Scale className="h-3 w-3" />
                            En disputa · Pendiente de árbitro
                          </span>
                        )}
                        {m.status === 'approved' && (
                          <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                            Aprobado · Listo para liberar pago
                          </span>
                        )}
                        {m.status === 'evidence_submitted' && (
                          <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706]">
                            Evidencia registrada · Esperando aprobación del contratante
                          </span>
                        )}
                        {m.status === 'pending' && (
                          <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
                            Pendiente de ejecución
                          </span>
                        )}
                      </div>

                      <h3 className="font-heading mt-2 text-lg font-bold text-[#0F172A]">
                        {m.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        {m.description}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="tabular-nums font-heading text-xl font-bold text-[#0F172A]">
                        {m.amountUsdc} USDC
                      </p>
                      {rateNum > 0 && (
                        <p className="tabular-nums text-[11px] text-[#64748B]">
                          ≈ $
                          {Math.round(Number(m.amountUsdc) * rateNum).toLocaleString(
                            'es-CL'
                          )}{' '}
                          CLP ref.
                        </p>
                      )}
                      {m.releasedNetAmountUsdc ? (
                        <p className="tabular-nums mt-0.5 text-[11px] font-semibold text-[#059669]">
                          Neto recibido: {m.releasedNetAmountUsdc} USDC
                        </p>
                      ) : (
                        m.estimatedNetUsdc && (
                          <p className="tabular-nums mt-0.5 text-[11px] text-[#64748B]">
                            Neto est. al liberar: {m.estimatedNetUsdc} USDC
                          </p>
                        )
                      )}
                    </div>
                  </div>

                  {/* Registered Evidence Summary */}
                  {milestoneEvidence && (
                    <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                          <FileCheck2 className="h-4 w-4 text-[#059669]" />
                          Evidencia verificable registrada
                        </span>
                        {milestoneEvidence.integrityVerified && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                            <CheckCircle2 className="h-3 w-3" />
                            Integridad SHA-256 íntegra
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-[#475569]">
                        {milestoneEvidence.summary}
                      </p>
                      {milestoneEvidence.deliverableCount && (
                        <p className="mt-1 text-xs font-medium text-[#0F172A]">
                          Archivos reportados: {milestoneEvidence.deliverableCount} fotografías
                        </p>
                      )}
                      {milestoneEvidence.deliveryUrl && (
                        <a
                          href={milestoneEvidence.deliveryUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#059669] hover:underline"
                        >
                          Abrir enlace de entrega <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <p className="mt-2 break-all font-mono text-[11px] text-[#64748B]">
                        Sello on-chain: {milestoneEvidence.sha256Commitment}
                      </p>
                    </div>
                  )}

                  {/* Step 6: Provider Check-in Form (Milestone 0) */}
                  {canProviderCheckin && (
                    <div className="mt-5 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[#0F172A]">
                          Registrar Check-in presencial en el evento
                        </p>
                        <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setCheckinMode('pin')}
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              checkinMode === 'pin'
                                ? 'bg-[#059669] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            PIN 6 dígitos
                          </button>
                          <button
                            type="button"
                            onClick={() => setCheckinMode('qr')}
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              checkinMode === 'qr'
                                ? 'bg-[#059669] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            Token QR
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`checkin-code-${m.index}`}
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          {checkinMode === 'pin'
                            ? 'Ingresa el PIN de 6 dígitos mostrado por el contratante'
                            : 'Pega o escanea el código de verificación QR del recinto'}
                        </label>
                        <input
                          id={`checkin-code-${m.index}`}
                          type="text"
                          value={checkinCode}
                          onChange={(e) => setCheckinCode(e.target.value)}
                          placeholder={
                            checkinMode === 'pin'
                              ? 'Ej: 482910'
                              : 'TRAMA-CHECKIN:...'
                          }
                          data-testid="input-checkin-code"
                          className="tabular-nums mt-1 min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`checkin-note-${m.index}`}
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          Nota operativa de llegada
                        </label>
                        <input
                          id={`checkin-note-${m.index}`}
                          type="text"
                          value={checkinNote}
                          onChange={(e) => setCheckinNote(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(actionBusy) || !checkinCode.trim()}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            'Validando código presencial y sellando Hito 1...',
                            'Check-in presencial registrado en Stellar Testnet. Listo para aprobación del contratante.',
                            {
                              action: 'milestone_checkin',
                              checkinMode,
                              checkinCode,
                              checkinNote,
                            },
                            0
                          )
                        }
                        data-testid="submit-checkin-btn"
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
                      >
                        <QrCode className="h-4 w-4" />
                        Confirmar Check-in presencial (Hito 1)
                      </button>
                    </div>
                  )}

                  {/* Step 9: Provider Final Deliverable Evidence Form (Milestone 1) */}
                  {canProviderSubmitDelivery && (
                    <div className="mt-5 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <p className="text-xs font-bold text-[#0F172A]">
                        Registrar evidencia de entrega fotográfica (Hito 2)
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Los enlaces y detalles se mantienen privados fuera de la blockchain; en el contrato solo se registra la huella criptográfica SHA-256.
                      </p>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="min-w-0 sm:col-span-2">
                          <label
                            htmlFor={`delivery-url-${m.index}`}
                            className="block text-[11px] font-semibold text-[#475569]"
                          >
                            Enlace de galería privada entregada
                          </label>
                          <input
                            id={`delivery-url-${m.index}`}
                            type="url"
                            value={deliveryUrl}
                            onChange={(e) => setDeliveryUrl(e.target.value)}
                            data-testid="input-delivery-url"
                            className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                          />
                        </div>
                        <div className="min-w-0">
                          <label
                            htmlFor={`deliverable-count-${m.index}`}
                            className="block text-[11px] font-semibold text-[#475569]"
                          >
                            Cantidad de fotos
                          </label>
                          <input
                            id={`deliverable-count-${m.index}`}
                            type="number"
                            min="1"
                            value={deliverableCount}
                            onChange={(e) => setDeliverableCount(e.target.value)}
                            data-testid="input-deliverable-count"
                            className="tabular-nums mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`evidence-summary-${m.index}`}
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          Resumen de cumplimiento
                        </label>
                        <textarea
                          id={`evidence-summary-${m.index}`}
                          rows={2}
                          value={evidenceSummary}
                          onChange={(e) => setEvidenceSummary(e.target.value)}
                          data-testid="input-evidence-summary"
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            'Generando huella SHA-256 y registrando entrega en el contrato...',
                            'Evidencia del Hito 2 sellada y registrada en Stellar Testnet.',
                            {
                              action: 'milestone_evidence',
                              summary: evidenceSummary,
                              deliveryUrl,
                              deliverableCount: Number(deliverableCount) || 1,
                            },
                            1
                          )
                        }
                        data-testid="submit-evidence-btn"
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
                      >
                        <FileCheck2 className="h-4 w-4" />
                        Sellar evidencia con SHA-256 y notificar entrega
                      </button>
                    </div>
                  )}

                  {/* Steps 7, 8, 10: Client Approve & Release Actions (1-Signature Default + Separate Option Preserved) */}
                  {canClientApprove && (
                    <div className="mt-5 space-y-2.5">
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            `Aprobando cumplimiento y liberando ${m.amountUsdc} USDC del Hito ${m.index + 1} en una sola firma...`,
                            `Hito ${m.index + 1} aprobado y pago de ${m.amountUsdc} USDC transferido al prestador en una sola firma.`,
                            { action: 'milestone_approve_and_release' },
                            m.index
                          )
                        }
                        data-testid={`approve-and-release-milestone-${m.index}-btn`}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        Aprobar cumplimiento y liberar {m.amountUsdc} USDC al prestador (1 firma)
                      </button>
                      <p className="text-[11px] text-[#475569]">
                        Esta acción aprueba la evidencia y transfiere de inmediato{' '}
                        <strong className="tabular-nums text-[#0F172A]">
                          {m.estimatedNetUsdc || m.amountUsdc} USDC netos
                        </strong>{' '}
                        desde la custodia a la cuenta del prestador.
                      </p>

                      <details className="rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-2 text-xs">
                        <summary className="cursor-pointer font-semibold text-[#475569]">
                          Opción en dos pasos: solo aprobar evidencia sin liberar fondos todavía
                        </summary>
                        <p className="mt-1.5 text-[11px] text-[#64748B]">
                          Si deseas dejar constancia de conformidad hoy y autorizar la salida del dinero en un segundo momento, puedes aprobar sin liberar aún:
                        </p>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() =>
                            void executeSignedSorobanFlow(
                              `Registrando aprobación del Hito ${m.index + 1} (sin liberar fondos)...`,
                              `Hito ${m.index + 1} aprobado en Stellar Testnet. Los fondos siguen en custodia hasta que autorices la liberación.`,
                              { action: 'milestone_approve' },
                              m.index
                            )
                          }
                          data-testid={`approve-milestone-${m.index}-btn`}
                          className="mt-2 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAF9] disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                          Solo aprobar evidencia (mantener {m.amountUsdc} USDC en custodia)
                        </button>
                      </details>
                    </div>
                  )}

                  {canClientRelease && (
                    <div className="mt-5">
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            `Liberando ${m.amountUsdc} USDC del Hito ${m.index + 1}...`,
                            `Pago de ${m.amountUsdc} USDC del Hito ${m.index + 1} liberado exitosamente al prestador.`,
                            { action: 'milestone_release' },
                            m.index
                          )
                        }
                        data-testid={`release-milestone-${m.index}-btn`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Liberar pago de {m.amountUsdc} USDC (Hito {m.index + 1})
                      </button>
                    </div>
                  )}

                  {(isClient || isProvider) &&
                    isFundedStage &&
                    agreement.status !== 'completed' &&
                    (m.status === 'pending' ||
                      m.status === 'evidence_submitted' ||
                      m.status === 'approved') && (
                      <details className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs">
                        <summary className="cursor-pointer font-semibold text-[#D97706]">
                          Abrir disputa formal sobre este hito
                        </summary>
                        <label
                          htmlFor={`dispute-reason-${m.index}`}
                          className="mt-2 block text-[11px] font-semibold text-[#475569]"
                        >
                          Motivo (sin datos personales; se registra on-chain)
                        </label>
                        <input
                          id={`dispute-reason-${m.index}`}
                          type="text"
                          value={disputeReason}
                          onChange={(e) => setDisputeReason(e.target.value)}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs"
                        />
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() =>
                            void executeSignedSorobanFlow(
                              `Abriendo disputa sobre Hito ${m.index + 1}...`,
                              'Disputa registrada on-chain. Los fondos quedan protegidos hasta la resolución del árbitro.',
                              { action: 'milestone_dispute', disputeReason },
                              m.index
                            )
                          }
                          data-testid={`dispute-milestone-${m.index}-btn`}
                          className="mt-2 inline-flex min-h-[40px] items-center rounded-lg border border-[#D97706] bg-white px-3 text-xs font-semibold text-[#D97706]"
                        >
                          Confirmar apertura de disputa
                        </button>
                      </details>
                    )}

                  {m.status === 'disputed' && (
                    <p className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs font-semibold text-[#D97706]">
                      Hito en disputa: solo el árbitro (dispute_resolver) puede distribuir estos fondos.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right 4 Cols: Scope, Participants & Compact Receipts Preview */}
          <aside className="min-w-0 space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                Alcance y participantes
              </h3>
              <p className="mt-2 break-words text-xs leading-relaxed text-[#475569]">
                {agreement.serviceScope}
              </p>

              <dl className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4 text-xs">
                <div>
                  <dt className="font-semibold text-[#64748B]">
                    Contratante (Aprueba y libera)
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">
                    {agreement.clientLabel}
                  </dd>
                  <dd className="font-mono text-[11px] text-[#64748B]">
                    {isClientPending
                      ? 'Pendiente de aceptación del contratante'
                      : shortHash(agreement.clientAddress, 8, 6)}
                  </dd>
                </div>

                <div>
                  <dt className="font-semibold text-[#64748B]">
                    Prestador (Ejecuta y recibe pago)
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">
                    {agreement.providerLabel}
                  </dd>
                  <dd className="font-mono text-[11px] text-[#64748B]">
                    {agreement.providerAddress
                      ? shortHash(agreement.providerAddress, 8, 6)
                      : 'Pendiente de aceptación'}
                  </dd>
                </div>

                <div>
                  <dt className="inline-flex items-center gap-1 font-semibold text-[#64748B]">
                    <Scale className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                    Resolución de disputas (No custodial)
                  </dt>
                  <dd className="mt-0.5 text-[11px] text-[#475569]">
                    {agreement.arbiterAddress
                      ? `Árbitro designado al crear el acuerdo: ${shortHash(
                          agreement.arbiterAddress,
                          8,
                          6
                        )}`
                      : agreement.escrowResolverAddress
                        ? `Mediador on-chain Testnet: ${shortHash(
                            agreement.escrowResolverAddress,
                            8,
                            6
                          )}`
                        : 'Rol dispute_resolver oficial Trustless Work V2 (solo puede distribuir saldo no liberado ante disputa formal).'}
                  </dd>
                </div>

                {agreement.escrowContractId && (
                  <div>
                    <dt className="font-semibold text-[#64748B]">
                      Contrato de custodia (Trustless Work V2)
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-[11px] text-[#059669]">
                      {shortHash(agreement.escrowContractId, 10, 8)}
                    </dd>
                    {agreement.trustlessWorkViewerUrl && (
                      <dd className="mt-1.5">
                        <a
                          href={agreement.trustlessWorkViewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          data-testid="sidebar-tw-viewer-link"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] hover:underline"
                        >
                          Auditar en Trustless Work Viewer
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </dd>
                    )}
                  </div>
                )}

                {data.feePolicy && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3">
                    <dt className="font-semibold text-[#0F172A]">
                      Desglose transparente al liberar
                    </dt>
                    <dd className="mt-1 text-[11px] text-[#475569]">
                      Protocolo Trustless Work:{' '}
                      <strong>{data.feePolicy.protocolFeePercentLabel}</strong> (
                      {data.feePolicy.protocolFeeTotalUsdc} USDC) · Parámetro
                      configurable prueba TRAMA:{' '}
                      <strong>{data.feePolicy.platformFeePercentLabel}</strong> (
                      {data.feePolicy.platformFeeTotalUsdc} USDC, valor referencial
                      no definitivo).
                    </dd>
                    <dd className="tabular-nums mt-1 text-[11px] font-semibold text-[#059669]">
                      Neto total prestador:{' '}
                      {data.feePolicy.estimatedNetProviderTotalUsdc} USDC
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Compact Verifiable Receipts Card */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                  Comprobantes verificables
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('comprobantes')}
                  className="text-xs font-semibold text-[#059669] hover:underline"
                >
                  Ver detalle ({transactions.length})
                </button>
              </div>

              {transactions.length === 0 ? (
                <p className="mt-3 text-xs text-[#64748B]">
                  Los recibos on-chain aparecerán aquí en cuanto se active la custodia.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#E2E8F0]">
                  {transactions.slice(-4).map((tx) => (
                    <div key={tx.id} className="py-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#0F172A]">
                          {OP_LABELS[tx.operationType] || tx.operationType}
                        </span>
                        {tx.amountUsdc && (
                          <span className="tabular-nums font-bold text-[#059669]">
                            {tx.amountUsdc} USDC
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-[#64748B]">
                        <span>Ledger #{tx.ledger}</span>
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[#059669] hover:underline"
                        >
                          {shortHash(tx.txHash, 6, 4)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Step 11: Full Verifiable Receipts, Evidence Integrity & Live On-Chain Audit View */
        <div className="space-y-6" data-testid="receipts-audit-view">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                  Auditoría y trazabilidad verificable
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Todos los recibos se persisten inmediatamente en PostgreSQL para conservar la evidencia histórica más allá de la ventana de 7 días de Stellar RPC.
                </p>
              </div>
              {agreement.escrowContractId && (
                <div className="flex flex-wrap items-center gap-2">
                  {agreement.trustlessWorkViewerUrl && (
                    <a
                      href={agreement.trustlessWorkViewerUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="audit-tw-viewer-btn"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#059669]"
                    >
                      Trustless Work Viewer
                      <ExternalLink className="h-3.5 w-3.5 text-[#059669]" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={verifyingChain}
                    onClick={() => void handleVerifyLiveOnChain()}
                    data-testid="verify-live-onchain-btn"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#059669] hover:bg-[#D1FAE5]"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${verifyingChain ? 'animate-spin' : ''}`}
                    />
                    Consultar contrato en vivo (Stellar RPC)
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="font-semibold text-[#64748B]">
                  Huella criptográfica del acuerdo (Cero PII on-chain):
                </span>
                <p className="mt-1 break-all font-mono text-[11px] text-[#0F172A]">
                  {agreement.agreementCommitmentHash}
                </p>
              </div>
              <div>
                <span className="font-semibold text-[#64748B]">
                  Contrato Soroban (Trustless Work Multi-Release V2):
                </span>
                <p className="mt-1 break-all font-mono text-[11px] text-[#059669]">
                  {agreement.escrowContractId || 'Aún no desplegado'}
                </p>
              </div>
            </div>

            {liveOnChain && (
              <div
                data-testid="live-onchain-card"
                className="mt-4 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs"
              >
                <p className="font-bold text-[#047857]">
                  Lectura verificada en tiempo real desde soroban-testnet.stellar.org
                </p>
                <p className="tabular-nums mt-1 text-[#0F172A]">
                  Saldo actual en contrato SAC USDC:{' '}
                  <strong>{liveOnChain.balanceUsdc} USDC</strong> · Engagement ID:{' '}
                  <code>{liveOnChain.engagementId}</code>
                </p>
                {liveOnChain.officialIndexer?.available && (
                  <p className="mt-1 text-[11px] text-[#047857]">
                    Indexador oficial Trustless Work:{' '}
                    <strong>
                      {liveOnChain.officialIndexer.indexedInBackofficeMine
                        ? 'Asociado a TRAMA en BackOffice (scope: mine)'
                        : 'Indexado en Read Model global'}
                    </strong>
                    {liveOnChain.officialIndexer.status
                      ? ` · Estado API: ${liveOnChain.officialIndexer.status}`
                      : ''}
                    {` · Eventos indexados: ${liveOnChain.officialIndexer.eventsCount}`}
                  </p>
                )}
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {liveOnChain.milestones.map((lm) => (
                    <div
                      key={lm.index}
                      className="rounded-lg border border-[#A7F3D0] bg-white p-2.5"
                    >
                      <p className="font-semibold text-[#0F172A]">
                        Hito {lm.index + 1} · {lm.amountUsdc} USDC
                      </p>
                      <p className="text-[11px] text-[#475569]">
                        Estado on-chain: <code>{lm.status}</code> · Aprobaciones:{' '}
                        {lm.approvalCount}/{lm.approvalsTarget} · Liberado:{' '}
                        <strong>{lm.released ? 'Sí' : 'No'}</strong>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Evidence Commitments */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h3 className="font-heading text-base font-bold text-[#0F172A]">
              Evidencias de cumplimiento selladas ({evidences.length})
            </h3>
            {evidences.length === 0 ? (
              <p className="mt-3 text-xs text-[#64748B]">
                Aún no se han registrado evidencias para este acuerdo.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {evidences.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        Hito {ev.milestoneIndex + 1} · {ev.verificationMethod}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                        <CheckCircle2 className="h-3 w-3" />
                        {ev.integrityVerified
                          ? 'Hash SHA-256 verificado'
                          : 'Alerta de integridad'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#475569]">{ev.summary}</p>
                    <p className="mt-1.5 break-all font-mono text-[11px] text-[#64748B]">
                      Compromiso: {ev.sha256Commitment}
                    </p>
                    {ev.onChainTxHash && (
                      <p className="mt-1 break-all font-mono text-[11px] text-[#059669]">
                        Tx anclada: {ev.onChainTxHash}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Persisted Transactions Table */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <h3 className="font-heading text-base font-bold text-[#0F172A]">
              Recibos de transacciones en Stellar Testnet ({transactions.length})
            </h3>

            {transactions.length === 0 ? (
              <p className="mt-3 text-xs text-[#64748B]">
                No hay transacciones registradas todavía.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#E2E8F0]">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-col justify-between gap-2 py-3.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A]">
                        {OP_LABELS[tx.operationType] || tx.operationType}
                        {tx.milestoneIndex !== null
                          ? ` (Hito ${tx.milestoneIndex + 1})`
                          : ''}
                      </p>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-[#64748B]">
                        Tx: {tx.txHash}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        Ledger #{tx.ledger} · Firmante:{' '}
                        {shortHash(tx.signerAddress, 6, 5)} · Vía:{' '}
                        {tx.routeUsed === 'trustless-work-sdk-v2'
                          ? 'SDK oficial Trustless Work'
                          : 'Soroban RPC directo'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {tx.amountUsdc && (
                        <span className="tabular-nums text-sm font-bold text-[#059669]">
                          {tx.amountUsdc} USDC
                        </span>
                      )}
                      {tx.trustlessWorkViewerUrl && (
                        <a
                          href={tx.trustlessWorkViewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-semibold text-[#059669] hover:border-[#059669]"
                        >
                          TW Viewer <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <a
                        href={tx.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-1.5 font-semibold text-[#0F172A] hover:border-[#059669]"
                      >
                        Stellar Expert <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
