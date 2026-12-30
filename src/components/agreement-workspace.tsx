'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Fingerprint,
  Info,
  KeyRound,
  Lock,
  MapPin,
  Play,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { GuidedDemoRole } from '@/adapters/wallet/testnet-sandbox-wallet-adapter';
import {
  buildGuidedDemoDeliverableUrl,
  classifyDeliverableUrl,
  isFictionalPlaceholderDeliverableUrl,
} from '@/core/domain/deliverable-url';
import {
  calculateDisputeResolutionBreakdown,
  formatFeePolicyParenthetical,
  isHistoricalStellarChileBaselineAgreement,
  resolveAgreementFeeRegime,
  sumNonNegativeUsdcAmounts,
  type DisputeResolutionBreakdown,
} from '@/core/domain/fees';
import {
  buildVerifiableSettlementCertificate,
  computeSettlementDistributionSummary,
} from '@/core/domain/settlement-certificate';
import type { SmartBriefTemplateId } from '@/core/domain/smart-brief-templates';
import {
  evaluateAgreementLifecycleActions,
  evaluateMilestoneLifecycleActions,
  formatExactStroopsToUsdc,
  parseUsdcToStroops,
  requiresExplicitPreSignModal,
  type LifecycleViewerRole,
} from '@/core/domain/state-machine';
import { WalletModalCancelledError } from '@/core/ports/wallet-auth-port';
import {
  CURRENCY_METADATA,
  translateRecoverableError,
  type RecoverableErrorInput,
  useTramaI18n,
} from '@/lib/i18n';
import { useAccessibleModal } from './use-accessible-modal';
import { isWalletModalCancelled, useWallet } from './wallet-provider';

interface ExtensionRequestView {
  id: string;
  milestoneIndex: number;
  requestedByAddress: string;
  requestedByRole: string;
  previousDueDate: string | null;
  proposedDueDate: string;
  reason: string;
  status: string;
  respondedByAddress: string | null;
  respondedAt: string | null;
  createdAt: string;
}

interface AgreementViewPayload {
  agreement: {
    id: string;
    slug: string;
    engagementId: string;
    category?: string;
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
    isSandbox?: boolean;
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
    disputeReason?: string | null;
    disputedByAddress?: string | null;
    disputedAt?: string | null;
    resolutionReasonOffChain?: string | null;
    resolvedClientGrossUsdc?: string | null;
    resolvedProviderGrossUsdc?: string | null;
    resolvedClientNetUsdc?: string | null;
    resolvedProviderNetUsdc?: string | null;
  }>;
  evidences: Array<{
    id: string;
    milestoneIndex: number;
    submittedByAddress: string;
    verificationMethod: string;
    summary: string;
    deliveryUrl: string | null;
    deliveryUrlProtected?: boolean;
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
    completedMilestonesCount?: number;
    totalMilestonesCount?: number;
    nextStepTitle: string;
    nextStepDescription: string;
    nextStepTitleEn?: string;
    nextStepDescriptionEn?: string;
    responsibleRole: 'contratante' | 'prestador' | 'arbitro' | 'ninguno';
  };
  organizerCheckinCredentials: {
    pin: string;
    qrToken: string;
  } | null;
  checkinQrDataUrl: string | null;
  extensionRequests?: ExtensionRequestView[];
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

const OP_LABELS_ES: Record<string, string> = {
  deploy_escrow: 'Creación de contrato de custodia (Trustless Work V2)',
  initialize_escrow: 'Inicialización de roles e hitos en custodia',
  fund_escrow: 'Depósito de fondos USDC en custodia protegida',
  milestone_checkin: 'Registro verificable de Check-in presencial (PIN/QR)',
  milestone_approve: 'Aprobación de cumplimiento de hito',
  milestone_approve_and_release:
    'Aprobación y liberación combinada de pago (1 firma)',
  milestone_release: 'Liberación de pago en USDC al prestador',
  milestone_evidence: 'Registro de evidencia entregable sellada con SHA-256',
  milestone_dispute: 'Apertura de disputa formal sobre hito',
  dispute_resolve: 'Resolución de disputa y distribución por árbitro',
  withdraw_remaining_funds: 'Devolución de fondos restantes por árbitro',
};

const OP_LABELS_EN: Record<string, string> = {
  deploy_escrow: 'Official escrow contract deployment (Trustless Work V2)',
  initialize_escrow: 'Escrow roles and milestones initialization',
  fund_escrow: 'USDC deposit into protected escrow',
  milestone_checkin: 'Verifiable on-site Check-in (PIN/QR)',
  milestone_approve: 'Milestone completion approval',
  milestone_approve_and_release:
    'Combined milestone approval & payout release (1 signature)',
  milestone_release: 'USDC payout release to service provider',
  milestone_evidence: 'Deliverable evidence anchored with SHA-256',
  milestone_dispute: 'Formal dispute opened on milestone',
  dispute_resolve: 'Dispute resolution & distribution by arbiter',
  withdraw_remaining_funds: 'Remaining funds returned by arbiter',
};

interface PreSignSummary {
  title: string;
  operationType: string;
  signerAddress: string;
  signerKind: string;
  contractId: string;
  amountUsdc: string | null;
  netReceiverUsdc: string | null;
  route: string;
  networkFee: string;
  disputeResolutionDetails?: {
    modeLabel: string;
    clientGrossUsdc: string;
    clientNetUsdc: string;
    providerGrossUsdc: string;
    providerNetUsdc: string;
    totalProtocolFeeUsdc: string;
    totalPlatformFeeUsdc: string;
    totalCombinedFeeUsdc: string;
    offChainReasonPreview: string | null;
  } | null;
}

function shortHash(value: string, start = 6, end = 6): string {
  if (!value || value.length <= start + end + 2) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export function AgreementWorkspace({ slug }: { slug: string }) {
  const router = useRouter();
  const {
    locale,
    currency,
    isAdvancedView,
    setViewMode,
    activeQuote,
    formatRef,
    t,
  } = useTramaI18n();
  const {
    session,
    readiness,
    activeGuidedDemo,
    connect,
    startGuidedDemo,
    switchGuidedDemoRole,
    signTransaction,
    signSorobanAuthEntries,
    signWebAuthnChallenge,
    refreshReadiness,
    prepareTestnetAccount,
  } = useWallet();

  const opLabels = locale === 'en' ? OP_LABELS_EN : OP_LABELS_ES;
  const currencyMeta = CURRENCY_METADATA[currency];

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

  const [disputeReason, setDisputeReason] = useState('');
  const [data, setData] = useState<AgreementViewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'seguimiento' | 'comprobantes'>(
    'seguimiento'
  );
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<RecoverableErrorInput | null>(
    null
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);
  const closeCertificateModal = useCallback(() => setCertificateOpen(false), []);
  const cancelPreSignModal = useCallback(() => settlePreSign(false), []);
  const certificateModalRef = useAccessibleModal<HTMLDivElement>({
    isOpen: certificateOpen,
    onClose: closeCertificateModal,
  });
  const preSignModalRef = useAccessibleModal<HTMLDivElement>({
    isOpen: Boolean(preSign),
    onClose: cancelPreSignModal,
  });
  const operationInFlightRef = React.useRef(false);
  const lastRetryActionRef = React.useRef<(() => Promise<void>) | null>(null);

  // Check-in form state
  const [checkinMode, setCheckinMode] = useState<'pin' | 'qr'>('pin');
  const [checkinCode, setCheckinCode] = useState('');
  const [checkinNote, setCheckinNote] = useState('');
  const [cachedDemoPin, setCachedDemoPin] = useState<string | null>(null);

  // Deliverable evidence form state (indexed by milestone so 3..5 milestone templates have clean inputs)
  const [deliveryUrlByIdx, setDeliveryUrlByIdx] = useState<
    Record<number, string>
  >({});
  const [deliverableCountByIdx, setDeliverableCountByIdx] = useState<
    Record<number, string>
  >({});
  const [evidenceSummaryByIdx, setEvidenceSummaryByIdx] = useState<
    Record<number, string>
  >({});

  // Off-chain extension request form state
  const [extDateByIdx, setExtDateByIdx] = useState<Record<number, string>>({});
  const [extReasonByIdx, setExtReasonByIdx] = useState<Record<number, string>>(
    {}
  );

  // Arbitrator dispute resolution form state (indexed per milestone)
  const [resolveModeByIdx, setResolveModeByIdx] = useState<
    Record<number, 'refund_client' | 'pay_provider' | 'partial_split'>
  >({});
  const [resolveClientPctByIdx, setResolveClientPctByIdx] = useState<
    Record<number, string>
  >({});
  const [resolveClientUsdcByIdx, setResolveClientUsdcByIdx] = useState<
    Record<number, string>
  >({});
  const [resolveProviderUsdcByIdx, setResolveProviderUsdcByIdx] = useState<
    Record<number, string>
  >({});
  const [resolveReasonByIdx, setResolveReasonByIdx] = useState<
    Record<number, string>
  >({});

  // Live On-Chain verification state
  const [liveOnChain, setLiveOnChain] = useState<LiveOnChainState | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);

  const getStoredOrganizerToken = useCallback(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(`trama:org-token:${slug}`);
  }, [slug]);

  const getStoredParticipantToken = useCallback(
    (addr?: string | null) => {
      if (typeof window === 'undefined' || !addr) return null;
      return window.localStorage.getItem(`trama:view-token:${slug}:${addr}`);
    },
    [slug]
  );

  const persistParticipantToken = useCallback(
    (addr?: string | null, token?: string | null) => {
      if (typeof window === 'undefined' || !addr || !token) return;
      window.localStorage.setItem(
        `trama:view-token:${slug}:${addr}`,
        String(token)
      );
    },
    [slug]
  );

  const fetchAgreement = useCallback(
    async (
      viewerAddr?: string | null,
      explicitOrgToken?: string | null,
      explicitParticipantToken?: string | null
    ) => {
      const addr = viewerAddr ?? session?.address ?? '';
      const orgToken = explicitOrgToken ?? getStoredOrganizerToken();
      const participantToken =
        explicitParticipantToken ?? getStoredParticipantToken(addr);
      const headers: Record<string, string> = {};
      if (orgToken) {
        headers['x-trama-organizer-token'] = orgToken;
      }
      if (participantToken) {
        headers['x-trama-participant-token'] = participantToken;
      }
      const res = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}${
          addr ? `?viewer=${encodeURIComponent(addr)}` : ''
        }`,
        { cache: 'no-store', headers }
      );
      const body = await res.json();
      if (!res.ok) {
        throw new Error(
          body.error?.message ||
            t('No se pudo cargar el acuerdo.', 'Could not load agreement.')
        );
      }
      const payload = body as AgreementViewPayload;
      setData(payload);
      if (payload.organizerCheckinCredentials?.pin) {
        setCachedDemoPin(payload.organizerCheckinCredentials.pin);
      }
    },
    [
      getStoredOrganizerToken,
      getStoredParticipantToken,
      session?.address,
      slug,
      t,
    ]
  );

  useEffect(() => {
    setLoading(true);
    fetchAgreement(session?.address)
      .catch((err) => {
        setRawError(
          err instanceof Error
            ? err.message
            : t('Error al cargar el acuerdo.', 'Error loading agreement.')
        );
      })
      .finally(() => setLoading(false));
  }, [fetchAgreement, session?.address, t]);

  // In Guided Demo mode, pre-fill the revealed venue PIN when switching to Provider so judges never hit friction!
  useEffect(() => {
    if (
      cachedDemoPin &&
      !checkinCode &&
      (data?.agreement.isSandbox ||
        activeGuidedDemo?.agreementSlug === slug)
    ) {
      setCheckinCode(cachedDemoPin);
    }
  }, [
    activeGuidedDemo?.agreementSlug,
    cachedDemoPin,
    checkinCode,
    data?.agreement.isSandbox,
    slug,
  ]);

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/acuerdos/${slug}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleGuidedDemoSwitchRole = async (nextRole: GuidedDemoRole) => {
    setRawError(null);
    setSuccessMsg(null);
    try {
      const nextSession = await switchGuidedDemoRole(nextRole);
      await fetchAgreement(nextSession.address);
    } catch (err) {
      setRawError(
        err instanceof Error
          ? err.message
          : t('No se pudo cambiar de rol.', 'Could not switch demo role.')
      );
    }
  };

  const handleGuidedDemoReset = async () => {
    setRawError(null);
    setSuccessMsg(null);
    setActionBusy(
      t(
        'Reiniciando entorno aislado de Demo Guiada en Stellar Testnet...',
        'Resetting isolated Guided Demo environment on Stellar Testnet...'
      )
    );
    try {
      const tplId = (data?.agreement.category ||
        activeGuidedDemo?.templateId ||
        'event_photography') as SmartBriefTemplateId;
      const fresh = await startGuidedDemo({
        initialRole: 'client',
        templateId: tplId,
        isReset: true,
      });
      setCachedDemoPin(null);
      setCheckinCode('');
      router.push(`/acuerdos/${fresh.agreementSlug}`);
    } catch (err) {
      setRawError(
        err instanceof Error
          ? err.message
          : t('No se pudo reiniciar la demo.', 'Could not reset guided demo.')
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleVerifyLiveOnChain = async () => {
    setVerifyingChain(true);
    setRawError(null);
    try {
      const res = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/onchain`,
        {
          cache: 'no-store',
        }
      );
      const body = await res.json();
      if (!res.ok) {
        throw new Error(
          body.error?.message ||
            t('No se pudo leer Stellar RPC.', 'Could not read Stellar RPC.')
        );
      }
      setLiveOnChain(body.onChainState);
    } catch (err) {
      setRawError(
        err instanceof Error
          ? err.message
          : t(
              'Error al verificar en Stellar Testnet.',
              'Error verifying on Stellar Testnet.'
            )
      );
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleRevealOrganizerCredentials = async () => {
    if (!session) {
      setRawError(
        t(
          'Conecta primero la cuenta contratante del acuerdo.',
          'Connect the contracting client account first.'
        )
      );
      return;
    }
    setRawError(null);
    setSuccessMsg(null);
    setActionBusy(
      t(
        'Verificando titularidad de cuenta contratante...',
        'Verifying contracting client account ownership...'
      )
    );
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
          chalBody.error?.message ||
            t(
              'No se pudo iniciar la verificación.',
              'Could not start verification.'
            )
        );
      }

      let revealPayload: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        setActionBusy(
          t(
            'Confirma con tu Passkey para mostrar PIN y QR de recinto...',
            'Confirm with your Passkey to reveal venue PIN & QR...'
          )
        );
        const webAuthnProof = await signWebAuthnChallenge({
          challengeBase64Url: chalBody.challengeBase64Url,
          expectedAddress: session.address,
        });
        revealPayload = {
          actorAddress: session.address,
          webAuthnProof,
          pendingDeployPayload: session.pendingDeployPayload ?? null,
          challengeIssuedAt: chalBody.challengeIssuedAt,
          challengeMac: chalBody.challengeMac,
        };
      } else {
        setActionBusy(
          t(
            'Confirmando titularidad para mostrar PIN y QR de recinto...',
            'Confirming ownership to reveal venue PIN & QR...'
          )
        );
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
          revBody.error?.message ||
            t(
              'No se pudo verificar la cuenta contratante.',
              'Could not verify contracting client account.'
            )
        );
      }

      if (typeof window !== 'undefined' && revBody.organizerAccessToken) {
        window.localStorage.setItem(
          `trama:org-token:${slug}`,
          String(revBody.organizerAccessToken)
        );
      }
      await fetchAgreement(session.address, revBody.organizerAccessToken);
      setSuccessMsg(
        t(
          'PIN y código QR verificados y visibles en este dispositivo.',
          'Venue PIN and QR code verified and displayed on this device.'
        )
      );
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setRawError(
          err instanceof Error
            ? err.message
            : t(
                'Error al revelar credenciales de Check-in.',
                'Error revealing Check-in credentials.'
              )
        );
      }
    } finally {
      setActionBusy(null);
    }
  };

  const handleInlinePrepareTestnet = async (amount?: string) => {
    setRawError(null);
    setSuccessMsg(null);
    try {
      await prepareTestnetAccount(amount);
      setSuccessMsg(
        amount
          ? t(
              `Saldo de prueba actualizado (+${amount} USDC Testnet).`,
              `Testnet balance updated (+${amount} Testnet USDC).`
            )
          : t(
              'Recepción de USDC habilitada en tu cuenta Testnet.',
              'USDC reception enabled on your Testnet account.'
            )
      );
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setRawError(
          err instanceof Error
            ? err.message
            : t(
                'No se pudo preparar la cuenta en Stellar Testnet.',
                'Could not prepare account on Stellar Testnet.'
              )
        );
      }
    }
  };

  const handleAcceptAgreement = async () => {
    if (operationInFlightRef.current) return;
    operationInFlightRef.current = true;
    setRawError(null);
    setErrorMeta(null);
    setSuccessMsg(null);
    let activeSession = session;
    if (!activeSession) {
      try {
        activeSession = await connect();
      } catch (err) {
        operationInFlightRef.current = false;
        if (isWalletModalCancelled(err)) {
          return;
        }
        setRawError(
          err instanceof Error
            ? err.message
            : t('Conecta tu cuenta para aceptar.', 'Sign in to accept.')
        );
        return;
      }
    }
    const actor = activeSession.address;

    setActionBusy(
      t(
        'Preparando confirmación criptográfica de aceptación...',
        'Preparing cryptographic acceptance confirmation...'
      )
    );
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
            t(
              'No se pudo generar el desafío de aceptación.',
              'Could not generate acceptance challenge.'
            )
        );
      }

      let acceptPayload: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        setActionBusy(
          t(
            'Confirma la aceptación del acuerdo con tu Passkey...',
            'Confirm agreement acceptance with your Passkey...'
          )
        );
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
        setActionBusy(
          t(
            'Confirmando aceptación del acuerdo...',
            'Confirming agreement acceptance...'
          )
        );
        const signedChallengeXdr = await signTransaction(chalBody.challengeXdr);
        acceptPayload = {
          counterpartyAddress: actor,
          providerAddress: actor,
          signedChallengeXdr,
        };
      }

      setActionBusy(
        t(
          'Registrando aceptación verificada...',
          'Recording verified acceptance...'
        )
      );
      const res = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/accept`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(acceptPayload),
        }
      );
      const body = await res.json();
      if (!res.ok) {
        throw new Error(
          body.error?.message ||
            t('No se pudo aceptar el acuerdo.', 'Could not accept agreement.')
        );
      }
      if (typeof window !== 'undefined' && body.organizerAccessToken) {
        window.localStorage.setItem(
          `trama:org-token:${slug}`,
          String(body.organizerAccessToken)
        );
      }
      if (body.participantViewToken) {
        persistParticipantToken(actor, String(body.participantViewToken));
      }
      await Promise.all([
        fetchAgreement(
          actor,
          body.organizerAccessToken,
          body.participantViewToken
        ),
        refreshReadiness(actor),
      ]);
      setSuccessMsg(
        data?.agreement.initiatorRole === 'provider'
          ? t(
              'Propuesta aceptada como contratante. Ya puedes depositar los fondos en custodia protegida.',
              'Proposal accepted as client. You can now fund the protected escrow.'
            )
          : t(
              'Condiciones aceptadas con firma verificada. Ahora el contratante puede depositar los fondos en custodia.',
              'Terms accepted with verified signature. Now the client can fund the escrow.'
            )
      );
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setRawError(
          err instanceof Error
            ? err.message
            : t('Error al aceptar el acuerdo.', 'Error accepting agreement.')
        );
      }
    } finally {
      operationInFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const handleRetryLastAction = async () => {
    if (operationInFlightRef.current || !lastRetryActionRef.current) return;
    const retryFn = lastRetryActionRef.current;
    await retryFn();
  };

  const handleRevealPrivateDeliverable = async () => {
    if (!session) {
      setRawError(
        t(
          'Conecta primero tu cuenta participante del acuerdo para ver el entregable privado.',
          'Connect your participating account first to view the private deliverable.'
        )
      );
      return;
    }
    setRawError(null);
    setSuccessMsg(null);
    setActionBusy(
      t(
        'Verificando tu cuenta participante para desbloquear el enlace privado...',
        'Verifying your participant account to unlock the private deliverable link...'
      )
    );
    try {
      const chalRes = await fetch(
        `/api/agreements/${encodeURIComponent(
          slug
        )}/deliverable-access?address=${encodeURIComponent(session.address)}`,
        { cache: 'no-store' }
      );
      const chalBody = await chalRes.json();
      if (!chalRes.ok) {
        throw new Error(
          chalBody.error?.message ||
            t(
              'No se pudo iniciar la verificación de acceso.',
              'Could not start deliverable access verification.'
            )
        );
      }

      let revealPayload: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        setActionBusy(
          t(
            'Confirma con tu Passkey para mostrar el enlace privado de entrega...',
            'Confirm with your Passkey to reveal the private deliverable link...'
          )
        );
        const webAuthnProof = await signWebAuthnChallenge({
          challengeBase64Url: chalBody.challengeBase64Url,
          expectedAddress: session.address,
        });
        revealPayload = {
          actorAddress: session.address,
          webAuthnProof,
          pendingDeployPayload: session.pendingDeployPayload ?? null,
          challengeIssuedAt: chalBody.challengeIssuedAt,
          challengeMac: chalBody.challengeMac,
        };
      } else {
        setActionBusy(
          t(
            'Confirma con tu firma para mostrar el enlace privado de entrega...',
            'Confirm with your signature to reveal the private deliverable link...'
          )
        );
        const signedChallengeXdr = await signTransaction(chalBody.challengeXdr);
        revealPayload = { actorAddress: session.address, signedChallengeXdr };
      }

      const revRes = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/deliverable-access`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(revealPayload),
        }
      );
      const revBody = await revRes.json();
      if (!revRes.ok) {
        throw new Error(
          revBody.error?.message ||
            t(
              'No se pudo verificar tu cuenta como participante del acuerdo.',
              'Could not verify your account as an agreement participant.'
            )
        );
      }

      if (revBody.participantViewToken) {
        persistParticipantToken(
          session.address,
          String(revBody.participantViewToken)
        );
      }
      await fetchAgreement(
        session.address,
        undefined,
        revBody.participantViewToken
      );
      setSuccessMsg(
        t(
          'Enlace privado de entrega verificado y visible para tu cuenta.',
          'Private deliverable link verified and displayed for your account.'
        )
      );
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setRawError(
          err instanceof Error
            ? err.message
            : t(
                'No se pudo desbloquear el enlace privado.',
                'Could not unlock the private deliverable link.'
              )
        );
      }
    } finally {
      setActionBusy(null);
    }
  };

  const executeOffChainSignedExtensionAction = async (
    busyLabel: string,
    doneLabel: string,
    actionPayload: Record<string, unknown>
  ) => {
    setRawError(null);
    setSuccessMsg(null);
    if (!session) {
      setRawError(
        t(
          'Conecta tu cuenta participante antes de continuar.',
          'Sign in with your participant account before continuing.'
        )
      );
      return;
    }

    setActionBusy(busyLabel);
    try {
      const chalRes = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/extensions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'challenge',
            actorAddress: session.address,
          }),
        }
      );
      const chalBody = await chalRes.json();
      if (!chalRes.ok) {
        throw new Error(
          chalBody.error?.message ||
            t(
              'No se pudo preparar la confirmación.',
              'Could not prepare confirmation.'
            )
        );
      }

      let authFields: Record<string, unknown>;
      if (chalBody.challengeType === 'webauthn_p256') {
        const webAuthnProof = await signWebAuthnChallenge({
          challengeBase64Url: chalBody.challengeBase64Url,
          expectedAddress: session.address,
        });
        authFields = {
          webAuthnProof,
          pendingDeployPayload: session.pendingDeployPayload,
          challengeIssuedAt: chalBody.challengeIssuedAt,
          challengeMac: chalBody.challengeMac,
        };
      } else {
        const signedChallengeXdr = await signTransaction(chalBody.challengeXdr);
        authFields = { signedChallengeXdr };
      }

      const mutRes = await fetch(
        `/api/agreements/${encodeURIComponent(slug)}/extensions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...actionPayload,
            actorAddress: session.address,
            ...authFields,
          }),
        }
      );
      const mutBody = await mutRes.json();
      if (!mutRes.ok) {
        throw new Error(
          mutBody.error?.message ||
            t('No se pudo registrar la acción.', 'Could not record action.')
        );
      }

      await fetchAgreement(session.address);
      setSuccessMsg(doneLabel);
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setRawError(
          err instanceof Error
            ? err.message
            : t('Ocurrió un error.', 'An unexpected error occurred.')
        );
      }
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
    if (operationInFlightRef.current) return;
    operationInFlightRef.current = true;
    setRawError(null);
    setErrorMeta(null);
    setSuccessMsg(null);

    if (!session) {
      operationInFlightRef.current = false;
      setRawError(
        t(
          'Conecta tu cuenta antes de continuar.',
          'Sign in before continuing.'
        )
      );
      return;
    }

    lastRetryActionRef.current = async () => {
      try {
        await fetchAgreement(session.address);
      } catch {
        // Proceed to safe server-reconciled prepare
      }
      await executeSignedSorobanFlow(
        busyLabel,
        doneLabel,
        preparePayload,
        milestoneIndex
      );
    };

    const phaseTracker: { current: 'prepare' | 'sign' | 'submit' } = {
      current: 'prepare',
    };
    setActionBusy(busyLabel);
    try {
      const runSinglePrepareSignSubmit = async (
        payload: Record<string, unknown>,
        stepLabelPrefix = ''
      ) => {
        phaseTracker.current = 'prepare';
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
          const apiErr = prepBody?.error || {};
          const details = apiErr.details || {};
          if (apiErr.code === 'ESCROW_ALREADY_FUNDED_ONCHAIN') {
            await Promise.allSettled([
              fetchAgreement(session.address),
              refreshReadiness(session.address),
            ]);
          }
          const richErr = Object.assign(
            new Error(
              apiErr.message ||
                t(
                  'No se pudo preparar la operación.',
                  'Could not prepare operation.'
                )
            ),
            {
              errorMeta: {
                code: apiErr.code,
                message: apiErr.message,
                retryable: details.retryable ?? true,
                // Pre-sign prepare rejected before user signed/sent any fund-moving tx
                fundsSafeVerified: details.fundsSafeVerified ?? true,
                diagnosticRef: details.diagnosticRef,
                technicalDetail: details.technicalDetail,
              } satisfies RecoverableErrorInput,
            }
          );
          throw richErr;
        }

        const isPasskey = prepBody.signingMode === 'soroban_auth_entry';
        const isSandboxSigner =
          session.providerKind === 'testnet_judge_sandbox';
        const opAmount =
          prepBody.operationType === 'fund_escrow'
            ? data?.agreement.totalAmountUsdc ?? null
            : milestoneIndex !== undefined &&
                (prepBody.operationType === 'milestone_release' ||
                  prepBody.operationType === 'milestone_approve_and_release' ||
                  prepBody.operationType === 'milestone_dispute' ||
                  prepBody.operationType === 'dispute_resolve')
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

        let disputeResolutionDetails: PreSignSummary['disputeResolutionDetails'] =
          null;
        if (
          prepBody.operationType === 'dispute_resolve' &&
          prepBody.pendingResolution
        ) {
          const pr = prepBody.pendingResolution as {
            clientGrossUsdc: string;
            clientNetUsdc: string;
            providerGrossUsdc: string;
            providerNetUsdc: string;
            totalProtocolFeeUsdc?: string;
            totalPlatformFeeUsdc?: string;
            totalCombinedFeeUsdc?: string;
            resolutionReasonOffChain?: string | null;
          };
          const cg = Number(pr.clientGrossUsdc || '0');
          const pg = Number(pr.providerGrossUsdc || '0');
          const modeLabel =
            cg > 0 && pg === 0
              ? t(
                  'Opción A · Devolución total al contratante (100%)',
                  'Option A · Full refund to client (100%)'
                )
              : pg > 0 && cg === 0
                ? t(
                    'Opción B · Pago total al prestador (100%)',
                    'Option B · Full payout to provider (100%)'
                  )
                : t(
                    'Opción C · Distribución parcial entre ambas partes',
                    'Option C · Partial split between both parties'
                  );
          disputeResolutionDetails = {
            modeLabel,
            clientGrossUsdc: pr.clientGrossUsdc,
            clientNetUsdc: pr.clientNetUsdc,
            providerGrossUsdc: pr.providerGrossUsdc,
            providerNetUsdc: pr.providerNetUsdc,
            totalProtocolFeeUsdc: pr.totalProtocolFeeUsdc || '0.00',
            totalPlatformFeeUsdc: pr.totalPlatformFeeUsdc || '0.00',
            totalCombinedFeeUsdc:
              pr.totalCombinedFeeUsdc ||
              sumNonNegativeUsdcAmounts(
                pr.totalProtocolFeeUsdc,
                pr.totalPlatformFeeUsdc
              ),
            offChainReasonPreview: pr.resolutionReasonOffChain ?? null,
          };
        }

        // P0.2: Only display the Pre-Sign confirmation dialog for fund-moving,
        // release-enabling, or dispute-locking operations. Non-financial evidence
        // registrations (`milestone_checkin`, `milestone_evidence`) inform the user
        // inline and proceed directly to the required cryptographic signature.
        if (requiresExplicitPreSignModal(prepBody.operationType)) {
          const confirmed = await requestPreSignConfirmation({
            title: opLabels[prepBody.operationType] || prepBody.operationType,
            operationType: prepBody.operationType,
            signerAddress: session.address,
            signerKind: isPasskey
              ? t(
                  'Passkey (Smart Account C...)',
                  'Passkey (Smart Account C...)'
                )
              : isSandboxSigner
                ? session.walletName?.includes('Árbitro')
                  ? t(
                      'Árbitro aislado Demo Guiada (dispute_resolver · Testnet)',
                      'Isolated Guided Demo Arbitrator (dispute_resolver · Testnet)'
                    )
                  : t(
                      'Cuenta aislada Demo Guiada (Testnet)',
                      'Isolated Guided Demo Account (Testnet)'
                    )
                : t('Billetera Stellar (G...)', 'Stellar Wallet (G...)'),
            contractId: prepBody.contractId,
            amountUsdc: opAmount,
            netReceiverUsdc: opNet,
            route:
              prepBody.routeUsed === 'trustless-work-sdk-v2'
                ? t(
                    'API REST oficial Trustless Work V2',
                    'Official Trustless Work V2 REST API'
                  )
                : t(
                    'Contrato oficial Trustless Work V2 vía Soroban RPC',
                    'Official Trustless Work V2 Contract via Soroban RPC'
                  ),
            networkFee: isPasskey
              ? t(
                  'Comisión de red cubierta por TRAMA (0 XLM)',
                  'Network fee covered by TRAMA (0 XLM)'
                )
              : t(
                  'Cubierta por TRAMA si tu cuenta no tiene XLM, o pagada en XLM Testnet',
                  'Covered by TRAMA when account lacks XLM, or paid in Testnet XLM'
                ),
            disputeResolutionDetails,
          });
          if (!confirmed) {
            throw new WalletModalCancelledError();
          }
        }

        const isDirectEvidenceAuth = !requiresExplicitPreSignModal(
          prepBody.operationType
        );
        setActionBusy(
          `${stepLabelPrefix}${
            isPasskey
              ? isDirectEvidenceAuth
                ? t(
                    'Confirma el sello criptográfico de evidencia con tu Passkey (0 USDC transferidos · 0 XLM)...',
                    'Confirm cryptographic evidence seal with your Passkey (0 USDC moved · 0 XLM)...'
                  )
                : t(
                    'Autoriza con tu Passkey (huella / Face ID / PIN)...',
                    'Authorize with your Passkey (fingerprint / Face ID / PIN)...'
                  )
              : isSandboxSigner
                ? isDirectEvidenceAuth
                  ? t(
                      'Firmando sello verificable de evidencia en Demo Guiada (0 USDC transferidos)...',
                      'Signing verifiable evidence seal in Guided Demo (0 USDC moved)...'
                    )
                  : t(
                      'Firmando en entorno aislado de Demo Guiada...',
                      'Signing in isolated Guided Demo sandbox...'
                    )
                : isDirectEvidenceAuth
                  ? t(
                      'Confirma en tu billetera el sello de evidencia (0 USDC transferidos)...',
                      'Confirm evidence seal in your wallet (0 USDC moved)...'
                    )
                  : t(
                      'Esperando confirmación en tu billetera...',
                      'Waiting for confirmation in your wallet...'
                    )
          }`
        );
        phaseTracker.current = 'sign';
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

        phaseTracker.current = 'submit';
        setActionBusy(
          `${stepLabelPrefix}${t(
            'Confirmando transacción en Stellar Testnet...',
            'Confirming transaction on Stellar Testnet...'
          )}`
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
              pendingDisputeReason: prepBody.pendingDisputeReason,
              pendingResolution: prepBody.pendingResolution,
              pendingEvidence: prepBody.pendingEvidence,
            }),
          }
        );
        const subBody = await subRes.json();
        if (!subRes.ok) {
          const apiErr = subBody?.error || {};
          const details = apiErr.details || {};
          const richErr = Object.assign(
            new Error(
              apiErr.message ||
                t(
                  'La red rechazó la operación.',
                  'The network rejected the operation.'
                )
            ),
            {
              errorMeta: {
                code: apiErr.code,
                message: apiErr.message,
                retryable: details.retryable ?? true,
                // Only assert fund safety on submit failure if server verified pre-broadcast or after state reconciliation below
                fundsSafeVerified: Boolean(details.fundsSafeVerified),
                diagnosticRef: details.diagnosticRef,
                technicalDetail: details.technicalDetail,
              } satisfies RecoverableErrorInput,
            }
          );
          throw richErr;
        }
        if (subBody?.participantViewToken) {
          persistParticipantToken(
            session.address,
            String(subBody.participantViewToken)
          );
        }
        return prepBody.operationType as string;
      };

      const executedOp = await runSinglePrepareSignSubmit(preparePayload);

      if (
        preparePayload.action === 'fund_escrow' &&
        executedOp === 'deploy_escrow'
      ) {
        setActionBusy(
          t(
            'Paso 2/2: Preparando depósito de USDC en el contrato oficial...',
            'Step 2/2: Preparing USDC deposit into the official escrow contract...'
          )
        );
        await runSinglePrepareSignSubmit(
          { action: 'fund_escrow' },
          t('Paso 2/2 · ', 'Step 2/2 · ')
        );
      }

      lastRetryActionRef.current = null;
      await Promise.all([
        fetchAgreement(session.address),
        refreshReadiness(session.address),
      ]);
      setSuccessMsg(doneLabel);
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      const attachedMeta =
        err && typeof err === 'object' && 'errorMeta' in err
          ? ((err as { errorMeta?: RecoverableErrorInput }).errorMeta ?? null)
          : null;

      let verifiedFundsSafe = Boolean(attachedMeta?.fundsSafeVerified);
      if (phaseTracker.current === 'submit' && !verifiedFundsSafe) {
        // Section 6 invariant: verify real agreement & balance state BEFORE asserting fund safety
        const [agCheck, readyCheck] = await Promise.allSettled([
          fetchAgreement(session.address),
          refreshReadiness(session.address),
        ]);
        if (
          agCheck.status === 'fulfilled' &&
          readyCheck.status === 'fulfilled'
        ) {
          verifiedFundsSafe = true;
        }
      } else if (phaseTracker.current !== 'submit' && !attachedMeta) {
        verifiedFundsSafe = true;
      }

      setErrorMeta({
        ...(attachedMeta || {}),
        retryable: attachedMeta?.retryable ?? true,
        fundsSafeVerified: verifiedFundsSafe,
      });
      setRawError(
        err instanceof Error
          ? err.message
          : t(
              'Ocurrió un error en la operación.',
              'An error occurred during the operation.'
            )
      );
    } finally {
      operationInFlightRef.current = false;
      setActionBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">
        {t(
          'Cargando información verificable del acuerdo...',
          'Loading verifiable agreement details...'
        )}
      </div>
    );
  }

  if (!data) {
    const missingErr = rawError
      ? translateRecoverableError(rawError, locale)
      : null;
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-red-700">
          {missingErr?.title ||
            t('Acuerdo no encontrado.', 'Agreement not found.')}
        </p>
        {missingErr?.detail && (
          <p className="mt-1 text-xs text-[#475569]">{missingErr.detail}</p>
        )}
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857]"
        >
          <ArrowLeft className="h-4 w-4" />{' '}
          {t('Volver al inicio', 'Back to home')}
        </Link>
      </div>
    );
  }

  const { agreement, milestones, evidences, transactions, guidance } = data;
  const extensionRequests = data.extensionRequests || [];
  const isReadOnlyDemo = Boolean(agreement.isDemo);
  const isGuidedDemoAgreement =
    Boolean(agreement.isSandbox) || activeGuidedDemo?.agreementSlug === slug;
  const isClientPending = agreement.clientAddress.startsWith('PENDING_CLIENT_');
  const isProviderInitiated = agreement.initiatorRole === 'provider';
  const effectiveArbiterAddress =
    agreement.arbiterAddress || agreement.escrowResolverAddress || null;
  const isClient =
    !isReadOnlyDemo &&
    !isClientPending &&
    session?.address === agreement.clientAddress;
  const isProvider =
    !isReadOnlyDemo &&
    Boolean(agreement.providerAddress) &&
    session?.address === agreement.providerAddress;
  const isArbiter =
    !isReadOnlyDemo &&
    Boolean(effectiveArbiterAddress) &&
    session?.address === effectiveArbiterAddress;
  const isLegacyTwoRoleGuidedDemo = Boolean(
    isGuidedDemoAgreement &&
      activeGuidedDemo &&
      !activeGuidedDemo.arbitratorAddress
  );

  const totalMilestonesCount =
    guidance.totalMilestonesCount ?? milestones.length;
  const completedMilestonesCount =
    guidance.completedMilestonesCount ??
    milestones.filter(
      (m) => m.status === 'released' || m.status === 'resolved'
    ).length;
  const pendingMilestonesCount = Math.max(
    0,
    totalMilestonesCount - completedMilestonesCount
  );

  const totalRefFormatted = formatRef(guidance.totalCommittedUsdc);
  const settlementSummary = computeSettlementDistributionSummary({
    agreement,
    milestones,
    transactions,
  });
  const isHistoricalStellarChileBaseline = Boolean(
    isReadOnlyDemo &&
      isHistoricalStellarChileBaselineAgreement({
        slug: agreement.slug,
        isDemo: agreement.isDemo,
        createdAt: agreement.createdAt,
      })
  );
  const activePlatformFeeBps =
    agreement.platformFeeBps ?? data.feePolicy?.platformFeeBps ?? 0;
  const activeFeeRegime = resolveAgreementFeeRegime({
    platformFeeBps: activePlatformFeeBps,
    slug: agreement.slug,
    isDemo: agreement.isDemo,
    createdAt: agreement.createdAt,
  });
  const verifiableCertificate = settlementSummary.canIssueCertificate
    ? buildVerifiableSettlementCertificate({
        agreement: {
          ...agreement,
          slug: agreement.slug,
          isDemo: agreement.isDemo,
        },
        milestones,
        evidences,
        transactions,
      })
    : null;

  const handleDownloadCertificateJson = () => {
    if (!verifiableCertificate || typeof window === 'undefined') return;
    const jsonBytes = JSON.stringify(verifiableCertificate, null, 2);
    const blob = new Blob([jsonBytes], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `trama-certificate-${agreement.engagementId.toLowerCase()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintCertificatePdf = () => {
    if (typeof window === 'undefined') return;
    setCertificateOpen(true);
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const committedNum = Number(guidance.totalCommittedUsdc) || 1;
  const releasedPct = Math.min(
    100,
    Math.round((Number(guidance.releasedUsdc) / committedNum) * 100)
  );
  const custodyPct = Math.min(
    100 - releasedPct,
    Math.round((Number(guidance.inCustodyUsdc) / committedNum) * 100)
  );

  const pendingAmountUsdc =
    agreement.status === 'awaiting_acceptance' ||
    agreement.status === 'accepted_awaiting_funding'
      ? guidance.pendingDepositUsdc
      : guidance.inCustodyUsdc;

  // Determine 5-stage visual progress index (`0..4`)
  const stageIndex =
    agreement.status === 'completed' || agreement.status === 'dispute_resolved'
      ? 4
      : agreement.status === 'funded_active' ||
          agreement.status === 'milestone_1_released' ||
          agreement.status === 'disputed'
        ? 3
        : agreement.status === 'accepted_awaiting_funding'
          ? 2
          : 1;

  const stageLabels = [
    t('1. Acuerdo', '1. Brief'),
    t('2. Aceptación', '2. Acceptance'),
    isAdvancedView
      ? t('3. Custodia', '3. Protected Escrow')
      : t('3. Dinero protegido', '3. Protected money'),
    t(
      `4. Hitos (${completedMilestonesCount}/${totalMilestonesCount})`,
      `4. Milestones (${completedMilestonesCount}/${totalMilestonesCount})`
    ),
    t('5. Liquidado', '5. Settled'),
  ];

  // Determine whether Guided Demo needs a role switch for the next step
  const neededRoleForNextStep: GuidedDemoRole | null =
    guidance.responsibleRole === 'contratante'
      ? 'client'
      : guidance.responsibleRole === 'prestador'
        ? 'provider'
        : guidance.responsibleRole === 'arbitro'
          ? 'arbitrator'
          : null;

  const anyPendingCheckinMilestone = milestones.find(
    (m) => m.verificationType === 'checkin_pin_qr' && m.status === 'pending'
  );

  const viewerRole: LifecycleViewerRole = isClient
    ? 'client'
    : isProvider
      ? 'provider'
      : isArbiter
        ? 'arbiter'
        : 'observer';

  const agreementActions = evaluateAgreementLifecycleActions({
    agreement,
    milestones,
    viewerRole,
    isReadOnlyDemo,
  });

  const translatedError = rawError
    ? translateRecoverableError(rawError, locale, errorMeta)
    : null;

  return (
    <>
      {certificateOpen && verifiableCertificate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="settlement-certificate-title"
          data-testid="settlement-certificate-modal"
          data-print-certificate-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCertificateModal();
          }}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0F172A]/65 p-3 sm:p-6"
        >
          <div
            ref={certificateModalRef}
            tabIndex={-1}
            data-print-certificate-sheet="true"
            className="my-auto w-full max-w-3xl rounded-2xl border border-[#CBD5E1] bg-white p-5 shadow-2xl sm:p-7"
          >
            <div className="flex flex-col justify-between gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    {verifiableCertificate.settlementKind ===
                    'ARBITRATED_FULL_SETTLEMENT'
                      ? t(
                          '100% Liquidado · Resolución arbitral verificada',
                          '100% Settled · Verified arbitral resolution'
                        )
                      : verifiableCertificate.settlementKind ===
                          'FULL_SETTLEMENT'
                        ? t(
                            '100% Liquidado en Stellar Testnet',
                            '100% Settled on Stellar Testnet'
                          )
                        : verifiableCertificate.settlementKind ===
                            'ARBITRATED_PARTIAL_SETTLEMENT'
                          ? t(
                              'Liquidación parcial con resolución arbitral',
                              'Partial settlement with arbitral resolution'
                            )
                          : t(
                              'Comprobante de liberación parcial verificada',
                              'Verified partial payout certificate'
                            )}
                  </span>
                  <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                    {t(
                      'Stellar Testnet · Sin valor monetario real · Cero PII',
                      'Stellar Testnet · No real monetary value · Zero PII'
                    )}
                  </span>
                </div>
                <h2
                  id="settlement-certificate-title"
                  className="font-heading mt-2 text-lg font-bold text-[#0F172A] sm:text-xl"
                >
                  {t(
                    'TRAMA — Comprobante Digital de Cumplimiento y Liquidación',
                    'TRAMA — Digital Fulfillment & Settlement Certificate'
                  )}
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                  {verifiableCertificate.certificateId} ·{' '}
                  {new Date(
                    verifiableCertificate.generatedAtIso
                  ).toUTCString()}
                </p>
              </div>

              <div
                data-certificate-no-print="true"
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handlePrintCertificatePdf}
                  data-testid="certificate-print-pdf-btn"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                >
                  <Printer className="h-3.5 w-3.5 shrink-0" />
                  {t('Imprimir / Guardar PDF', 'Print / Save PDF')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCertificateJson}
                  data-testid="certificate-download-json-btn"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0F172A] bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B]"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  {t('Descargar JSON verificable', 'Download verifiable JSON')}
                </button>
                <button
                  type="button"
                  onClick={closeCertificateModal}
                  data-testid="certificate-close-btn"
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAF9]"
                >
                  {t('Cerrar', 'Close')}
                </button>
              </div>
            </div>

            {/* Financial Distribution Summary */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3.5 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[11px] font-semibold text-[#64748B]">
                  {t('Total comprometido', 'Total committed')}
                </p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-[#0F172A]">
                  {verifiableCertificate.financialSummary.totalCommittedUsdc}{' '}
                  USDC
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#047857]">
                  {t('Neto al prestador', 'Net to provider')}
                </p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-[#047857]">
                  {
                    verifiableCertificate.financialSummary
                      .providerNetReceivedUsdc
                  }{' '}
                  USDC
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#475569]">
                  {t('Reembolso neto cliente', 'Client net refund')}
                </p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-[#0F172A]">
                  {verifiableCertificate.financialSummary.clientNetRefundedUsdc}{' '}
                  USDC
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#64748B]">
                  {t('Saldo en custodia', 'Remaining in escrow')}
                </p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-[#0F172A]">
                  {
                    verifiableCertificate.financialSummary
                      .remainingInCustodyUsdc
                  }{' '}
                  USDC
                </p>
              </div>
            </div>

            <p className="tabular-nums mt-2 text-[11px] text-[#475569]">
              {t('Bruto liquidado:', 'Gross settled:')}{' '}
              <strong>
                {verifiableCertificate.financialSummary.settledGrossUsdc} USDC
              </strong>{' '}
              · {t('Comisiones deducidas:', 'Protocol/platform fees deducted:')}{' '}
              <strong>
                {
                  verifiableCertificate.financialSummary
                    .protocolAndPlatformFeesDeductedUsdc
                }{' '}
                USDC
              </strong>{' '}
              (
              {formatFeePolicyParenthetical({
                platformFeeBps:
                  verifiableCertificate.financialSummary.platformFeeBps,
                regime: verifiableCertificate.financialSummary.feePolicyRegime,
                locale,
              })}
              ).
            </p>

            {/* Contract & Direct Explorer Links */}
            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-[#64748B]">
                    Engagement ID &{' '}
                    {t('Contrato Soroban TW V2:', 'Soroban TW V2 Contract:')}
                  </span>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-[#0F172A]">
                    {verifiableCertificate.agreement.engagementId} ·{' '}
                    {verifiableCertificate.agreement.escrowContractId || '—'}
                  </p>
                </div>
                <div>
                  <span className="font-semibold text-[#64748B]">
                    {t(
                      'Compromiso criptográfico (Cero PII):',
                      'Agreement SHA-256 commitment (Zero PII):'
                    )}
                  </span>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-[#0F172A]">
                    {verifiableCertificate.agreement.agreementCommitmentHash}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 grid gap-1.5 border-t border-[#E2E8F0] pt-2.5 font-mono text-[10px] text-[#475569] sm:grid-cols-2">
                <p className="break-all">
                  <strong>{t('Contratante:', 'Client:')}</strong>{' '}
                  {verifiableCertificate.participants.clientAddress}
                </p>
                <p className="break-all">
                  <strong>{t('Prestador:', 'Provider:')}</strong>{' '}
                  {verifiableCertificate.participants.providerAddress || '—'}
                </p>
                {verifiableCertificate.participants.disputeResolverAddress && (
                  <p className="break-all sm:col-span-2">
                    <strong>
                      {t(
                        'Árbitro (dispute_resolver):',
                        'Arbitrator (dispute_resolver):'
                      )}
                    </strong>{' '}
                    {verifiableCertificate.participants.disputeResolverAddress}
                  </p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {verifiableCertificate.agreement.trustlessWorkViewerUrl && (
                  <a
                    href={
                      verifiableCertificate.agreement.trustlessWorkViewerUrl
                    }
                    target="_blank"
                    rel="noreferrer"
                    data-testid="certificate-tw-viewer-link"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857] hover:underline"
                  >
                    Trustless Work Viewer <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {verifiableCertificate.agreement.stellarExpertContractUrl && (
                  <a
                    href={
                      verifiableCertificate.agreement.stellarExpertContractUrl
                    }
                    target="_blank"
                    rel="noreferrer"
                    data-testid="certificate-stellar-expert-contract-link"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:underline"
                  >
                    Stellar Expert (Contract){' '}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            {/* Milestones & Cryptographic Seals */}
            <div className="mt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                {t(
                  'Hitos y sellos de evidencia on-chain',
                  'Milestones & on-chain evidence commitments'
                )}
              </h3>
              <div className="mt-2 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                {verifiableCertificate.milestones.map((cm) => (
                  <div
                    key={cm.milestoneNumber}
                    className="flex flex-col justify-between gap-1.5 p-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A]">
                        {t(
                          `Hito ${cm.milestoneNumber}`,
                          `Milestone ${cm.milestoneNumber}`
                        )}{' '}
                        ·{' '}
                        {cm.verificationType === 'checkin_pin_qr'
                          ? 'PIN / QR'
                          : 'SHA-256'}{' '}
                        · <span className="uppercase text-[#047857]">{cm.status}</span>
                      </p>
                      {cm.evidenceCommitmentHash && (
                        <p className="mt-0.5 break-all font-mono text-[10px] text-[#64748B]">
                          {cm.evidenceCommitmentHash}
                        </p>
                      )}
                    </div>
                    <div className="tabular-nums shrink-0 text-left text-[11px] sm:text-right">
                      <p className="font-bold text-[#0F172A]">
                        {cm.grossAmountUsdc} USDC
                      </p>
                      <p className="text-[#047857]">
                        {t('Prestador:', 'Provider:')} {cm.providerNetUsdc} USDC
                        {Number(cm.clientRefundNetUsdc) > 0
                          ? ` · ${t('Cliente:', 'Client:')} ${cm.clientRefundNetUsdc} USDC`
                          : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Verifiable On-Chain Transaction Receipts */}
            <div className="mt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                {t(
                  `Recibos confirmados en Stellar Testnet (${verifiableCertificate.onChainReceipts.length})`,
                  `Confirmed Stellar Testnet receipts (${verifiableCertificate.onChainReceipts.length})`
                )}
              </h3>
              <div className="mt-2 divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                {verifiableCertificate.onChainReceipts.map((rc) => (
                  <div
                    key={rc.txHash}
                    className="flex flex-col justify-between gap-1.5 p-2.5 text-[11px] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A]">
                        #{rc.sequence}{' '}
                        {opLabels[rc.operationType] || rc.operationType}
                        {rc.milestoneNumber !== null
                          ? ` (${t(`Hito ${rc.milestoneNumber}`, `M${rc.milestoneNumber}`)})`
                          : ''}
                        {rc.amountUsdc ? ` · ${rc.amountUsdc} USDC` : ''}
                      </p>
                      <p className="break-all font-mono text-[10px] text-[#64748B]">
                        Ledger #{rc.ledger} · {rc.txHash}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <a
                        href={rc.stellarExpertTxUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#047857] hover:underline"
                      >
                        Stellar Expert <ExternalLink className="h-3 w-3" />
                      </a>
                      {rc.trustlessWorkViewerUrl && (
                        <a
                          href={rc.trustlessWorkViewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#0F172A] hover:underline"
                        >
                          TW Viewer <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 text-[10px] text-[#64748B]">
              <p className="break-all font-mono text-[#0F172A]">
                <strong>Digest SHA-256:</strong>{' '}
                {
                  verifiableCertificate.privacyAndIntegrity
                    .verificationDigestSha256
                }
              </p>
              <p className="mt-1">
                {t(
                  'Privacidad: Este comprobante excluye nombres personales, correos, URLs privadas, PINs de check-in y notas internas. Todos los saldos corresponden a USDC de prueba en Stellar Testnet.',
                  'Privacy: This certificate excludes personal names, emails, private delivery URLs, check-in PINs, and internal notes. All balances represent test USDC on Stellar Testnet.'
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      <div data-workspace-screen-only="true" className="space-y-5 sm:space-y-6">
      {/* Pre-Sign Explicit Financial Summary Modal */}
      {preSign && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="presign-title"
          data-testid="presign-summary-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) settlePreSign(false);
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/60 p-3 sm:items-center sm:p-4"
        >
          <div
            ref={preSignModalRef}
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#047857]">
              {t('Resumen antes de autorizar', 'Summary before authorizing')}
            </p>
            <h2
              id="presign-title"
              className="font-heading mt-1 text-lg font-bold text-[#0F172A]"
            >
              {preSign.title}
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              {preSign.amountUsdc && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B]">
                    {preSign.operationType === 'milestone_dispute'
                      ? t(
                          'Monto protegido afectado por disputa',
                          'Protected amount affected by dispute'
                        )
                      : t('Monto en operación', 'Operation amount')}
                  </dt>
                  <dd
                    data-testid="presign-operation-amount"
                    className="tabular-nums text-right font-bold text-[#0F172A]"
                  >
                    {preSign.amountUsdc} USDC
                    {formatRef(preSign.amountUsdc) && (
                      <span className="block text-[10px] font-normal text-[#64748B]">
                        {formatRef(preSign.amountUsdc)}
                      </span>
                    )}
                  </dd>
                </div>
              )}
              {preSign.netReceiverUsdc && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#64748B]">
                    {activePlatformFeeBps > 0
                      ? activeFeeRegime ===
                        'historical_stellar_chile_v020_baseline'
                        ? t(
                            `Neto al prestador (tras 0.3% TW + ${data?.feePolicy?.platformFeePercentLabel} histórico v0.2.0)`,
                            `Net to provider (after 0.3% TW + ${data?.feePolicy?.platformFeePercentLabel} historical v0.2.0)`
                          )
                        : t(
                            `Neto al prestador (tras 0.3% TW + ${data?.feePolicy?.platformFeePercentLabel} parámetro prueba)`,
                            `Net to provider (after 0.3% TW + ${data?.feePolicy?.platformFeePercentLabel} test param)`
                          )
                      : t(
                          'Neto al prestador (tras 0.3% TW · 0% TRAMA)',
                          'Net to provider (after 0.3% TW · 0% TRAMA)'
                        )}
                  </dt>
                  <dd className="tabular-nums font-semibold text-[#047857]">
                    {preSign.netReceiverUsdc} USDC
                  </dd>
                </div>
              )}
              {preSign.disputeResolutionDetails && (
                <div
                  data-testid="presign-dispute-resolution-breakdown"
                  className="space-y-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-[11px]"
                >
                  <p className="font-bold text-[#92400E]">
                    {preSign.disputeResolutionDetails.modeLabel}
                  </p>
                  <div className="flex justify-between gap-2 text-[#0F172A]">
                    <span>
                      {t('Destino Contratante (bruto → neto):', 'To Client (gross → net):')}
                    </span>
                    <span className="tabular-nums font-semibold">
                      {preSign.disputeResolutionDetails.clientGrossUsdc} →{' '}
                      <strong className="text-[#047857]">
                        {preSign.disputeResolutionDetails.clientNetUsdc} USDC
                      </strong>
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-[#0F172A]">
                    <span>
                      {t('Destino Prestador (bruto → neto):', 'To Provider (gross → net):')}
                    </span>
                    <span className="tabular-nums font-semibold">
                      {preSign.disputeResolutionDetails.providerGrossUsdc} →{' '}
                      <strong className="text-[#047857]">
                        {preSign.disputeResolutionDetails.providerNetUsdc} USDC
                      </strong>
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-[#64748B]">
                    <span>
                      {activePlatformFeeBps > 0
                        ? t(
                            `Comisiones aplicables (0.3% Trustless Work + ${data?.feePolicy?.platformFeePercentLabel || `${activePlatformFeeBps / 100}%`} parámetro):`,
                            `Applicable fees (0.3% Trustless Work + ${data?.feePolicy?.platformFeePercentLabel || `${activePlatformFeeBps / 100}%`} param):`
                          )
                        : t(
                            'Comisiones (0.3% Trustless Work · 0% TRAMA):',
                            'Applicable fees (0.3% Trustless Work · 0% TRAMA):'
                          )}
                    </span>
                    <span className="tabular-nums">
                      {preSign.disputeResolutionDetails.totalCombinedFeeUsdc}{' '}
                      USDC
                    </span>
                  </div>
                  {preSign.disputeResolutionDetails.offChainReasonPreview && (
                    <p className="border-t border-[#FDE68A] pt-1.5 text-[10px] text-[#78350F]">
                      <strong>
                        {t('Motivo (solo off-chain):', 'Rationale (off-chain only):')}
                      </strong>{' '}
                      {preSign.disputeResolutionDetails.offChainReasonPreview}
                    </p>
                  )}
                </div>
              )}

              <div className="flex justify-between gap-3">
                <dt className="text-[#475569]">{t('Firmante', 'Signer')}</dt>
                <dd className="text-right font-medium text-[#0F172A]">
                  {preSign.signerKind}
                  {isAdvancedView && (
                    <span className="block font-mono text-[10px] text-[#475569]">
                      {shortHash(preSign.signerAddress, 8, 6)}
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#475569]">
                  {t('Comisión de red', 'Network fee')}
                </dt>
                <dd className="text-right font-semibold text-[#047857]">
                  {preSign.networkFee}
                </dd>
              </div>
            </dl>

            <details
              data-testid="presign-technical-details"
              open={isAdvancedView}
              className="mt-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-2 text-[11px] text-[#475569]"
            >
              <summary className="cursor-pointer font-semibold text-[#334155]">
                {t(
                  'Detalles técnicos del contrato',
                  'Technical contract details'
                )}
              </summary>
              <div className="mt-1.5 space-y-1">
                <div className="flex justify-between gap-2">
                  <span>{t('Cuenta firmante:', 'Signer account:')}</span>
                  <span className="font-mono text-[10px] text-[#0F172A]">
                    {shortHash(preSign.signerAddress, 8, 6)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>{t('Contrato:', 'Contract:')}</span>
                  <span className="font-mono text-[10px] text-[#0F172A]">
                    {shortHash(preSign.contractId, 8, 6)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>{t('Vía:', 'Route:')}</span>
                  <span className="text-right text-[#0F172A]">{preSign.route}</span>
                </div>
              </div>
            </details>

            {(preSign.operationType === 'milestone_approve_and_release' ||
              preSign.operationType === 'milestone_release') && (
              <p
                data-testid="presign-release-funds-warning"
                className="mt-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-2.5 text-[11px] font-semibold text-[#047857]"
              >
                {t(
                  `Importante: Con esta confirmación autorizas la liberación inmediata de fondos (${preSign.amountUsdc} USDC desde la custodia hacia el prestador), no solamente la aprobación de una evidencia.`,
                  `Important: Confirming this step authorizes the immediate release of funds (${preSign.amountUsdc} USDC from escrow to the service provider), not just evidence approval.`
                )}
              </p>
            )}

            {preSign.operationType === 'milestone_dispute' && (
              <p
                data-testid="presign-open-dispute-warning"
                className="mt-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11px] font-semibold text-[#92400E]"
              >
                {t(
                  `Importante: Al confirmar se registra la disputa en el contrato oficial Trustless Work V2 y quedan congelados ${preSign.amountUsdc || '0.00'} USDC de este hito bajo custodia hasta la resolución del árbitro designado.`,
                  `Important: Confirming anchors the dispute on the official Trustless Work V2 contract and freezes this milestone's ${preSign.amountUsdc || '0.00'} USDC in escrow until resolved by the designated arbitrator.`
                )}
              </p>
            )}

            {preSign.operationType === 'dispute_resolve' && (
              <p
                data-testid="presign-dispute-resolve-warning"
                className="mt-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11px] font-semibold text-[#92400E]"
              >
                {t(
                  `Importante: Como árbitro autorizado (dispute_resolver), estás ejecutando resolve_dispute sobre el contrato inteligente oficial Trustless Work V2 para distribuir ${preSign.amountUsdc} USDC de prueba en Stellar Testnet.`,
                  `Important: As the designated dispute_resolver, confirming executes resolve_dispute on the official Trustless Work V2 smart contract to distribute ${preSign.amountUsdc} test USDC on Stellar Testnet.`
                )}
              </p>
            )}

            <p className="mt-3 rounded-lg bg-[#F8FAF9] p-2 text-[11px] text-[#475569]">
              {t(
                'Red: Stellar Testnet · USDC de prueba sin valor real. TRAMA jamás puede mover fondos sin tu autorización.',
                'Network: Stellar Testnet · Test USDC with zero real monetary value. TRAMA can never move funds without your authorization.'
              )}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => settlePreSign(false)}
                data-testid="presign-cancel-btn"
                className="min-h-[44px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569]"
              >
                {t('Cancelar', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => settlePreSign(true)}
                data-testid="presign-confirm-btn"
                className="min-h-[44px] flex-1 rounded-lg bg-[#047857] px-4 text-xs font-semibold text-white hover:bg-[#065F46]"
              >
                {t('Autorizar', 'Authorize')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* P0 — Guided Evaluator Demo Coach & 3-Role Switcher Banner (`Client / Provider / Arbitrator`) */}
      {isGuidedDemoAgreement && activeGuidedDemo && (
        <section
          data-testid="guided-demo-coach-bar"
          className="rounded-2xl border-2 border-[#F59E0B]/60 bg-[#FFFBEB] p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B45309] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  <Play className="h-3 w-3 shrink-0" />
                  {t(
                    'DEMO GUIADA · STELLAR TESTNET · SIN DINERO REAL',
                    'GUIDED DEMO · STELLAR TESTNET · NO REAL MONEY'
                  )}
                </span>
                <span className="rounded-full border border-[#FDE68A] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                  {t('Rol activo:', 'Active role:')}{' '}
                  <strong>
                    {activeGuidedDemo.activeRole === 'client'
                      ? t('Contratante', 'Client')
                      : activeGuidedDemo.activeRole === 'provider'
                        ? t('Prestador', 'Provider')
                        : isAdvancedView
                          ? t('Árbitro (dispute_resolver)', 'Arbitrator (dispute_resolver)')
                          : t('Árbitro', 'Arbitrator')}
                  </strong>
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-[#78350F] sm:text-sm">
                {neededRoleForNextStep &&
                neededRoleForNextStep !== activeGuidedDemo.activeRole ? (
                  <>
                    <strong>
                      {t('Siguiente turno:', 'Next turn:')}{' '}
                      {neededRoleForNextStep === 'provider'
                        ? t('Prestador', 'Provider')
                        : neededRoleForNextStep === 'arbitrator'
                          ? t('Árbitro', 'Arbitrator')
                          : t('Contratante', 'Client')}
                      .
                    </strong>{' '}
                    {t(
                      'Selecciona ese rol en 1 clic para continuar el recorrido con su cuenta Testnet aislada.',
                      'Select that role in 1 click to continue the flow using its isolated Testnet account.'
                    )}
                  </>
                ) : (
                  <>
                    <strong>
                      {neededRoleForNextStep
                        ? t('Es tu turno en este rol:', 'Your turn in this role:')
                        : t('Estado del recorrido:', 'Flow status:')}
                    </strong>{' '}
                    {locale === 'en' && guidance.nextStepTitleEn
                      ? guidance.nextStepTitleEn
                      : guidance.nextStepTitle}
                  </>
                )}
              </p>

              <p className="mt-1 text-[11px] text-[#92400E]/90">
                {t(
                  'Exclusivo de Demo Guiada: alternas entre 3 cuentas Testnet aisladas (Contratante, Prestador y Árbitro). En acuerdos reales cada participante firma con su propia cuenta.',
                  'Guided Demo only: switch between 3 isolated Testnet accounts (Client, Provider, Arbitrator). In real agreements, each party authenticates independently.'
                )}
              </p>

              {isLegacyTwoRoleGuidedDemo && (
                <div
                  data-testid="legacy-guided-demo-upgrade-notice"
                  className="mt-2.5 rounded-xl border border-[#F59E0B] bg-white p-3 text-xs text-[#78350F]"
                >
                  <p className="font-bold text-[#92400E]">
                    {t(
                      'Sesión creada antes de incorporar el Árbitro aislado (BUG-FO-001)',
                      'Session created prior to isolated Sandbox Arbitrator (BUG-FO-001)'
                    )}
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {t(
                      'Por seguridad, TRAMA no expone llaves compartidas ni altera el dispute_resolver de contratos ya desplegados. Pulsa "Reiniciar Demo" para liquidar de forma segura los fondos Testnet pendientes de este contrato e iniciar de inmediato una nueva Demo Guiada con los 3 roles aislados.',
                      'For security, TRAMA never exposes shared keys or mutates dispute_resolver on deployed contracts. Click "Reset Demo" to safely settle remaining Testnet funds on this contract and start a fresh 3-role Guided Demo.'
                    )}
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label={t(
                  'Selector de rol de Demo Guiada',
                  'Guided Demo role switcher'
                )}
                className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#FDE68A] bg-white p-1"
              >
                {(
                  [
                    {
                      id: 'client' as const,
                      labelEs: 'Contratante',
                      labelEn: 'Client',
                    },
                    {
                      id: 'provider' as const,
                      labelEs: 'Prestador',
                      labelEn: 'Provider',
                    },
                    {
                      id: 'arbitrator' as const,
                      labelEs: 'Árbitro',
                      labelEn: 'Arbitrator',
                    },
                  ]
                ).map((r) => {
                  const isActive = activeGuidedDemo.activeRole === r.id;
                  const isRecommended =
                    !isActive && neededRoleForNextStep === r.id;
                  const isDisabled =
                    Boolean(actionBusy) ||
                    (r.id === 'arbitrator' && isLegacyTwoRoleGuidedDemo);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={isDisabled}
                      aria-pressed={isActive}
                      onClick={() => void handleGuidedDemoSwitchRole(r.id)}
                      data-testid={`guided-demo-role-${r.id}`}
                      className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                        isActive
                          ? 'bg-[#0F172A] text-white shadow-xs'
                          : isRecommended
                            ? 'bg-[#047857] text-white shadow-xs hover:bg-[#065F46]'
                            : 'text-[#475569] hover:bg-[#F8FAF9] disabled:opacity-40'
                      }`}
                    >
                      {r.id === 'arbitrator' && (
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                      )}
                      {t(r.labelEs, r.labelEn)}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void handleGuidedDemoReset()}
                data-testid="guided-demo-reset-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#F59E0B] bg-white px-3 py-2 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7] disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                {t('Reiniciar Demo', 'Reset Demo')}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Top Bar & Shareable Link */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          {t('Inicio', 'Home')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isReadOnlyDemo && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
              <Eye className="h-3.5 w-3.5 shrink-0" />
              {t('Demo pública · Solo lectura', 'Public demo · Read-only')}
            </span>
          )}
          {isClient && (
            <span className="rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-semibold text-[#0F172A]">
              {t('Tu rol: Contratante', 'Your role: Client')}
            </span>
          )}
          {isProvider && (
            <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
              {t('Tu rol: Prestador', 'Your role: Provider')}
            </span>
          )}
          {isArbiter && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
              <Scale className="h-3.5 w-3.5 shrink-0" />
              {t('Tu rol: Árbitro', 'Your role: Arbitrator')}
            </span>
          )}
          {settlementSummary.canIssueCertificate && (
            <button
              type="button"
              onClick={() => setCertificateOpen(true)}
              data-testid="open-settlement-certificate-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#047857] transition hover:border-[#047857] hover:bg-[#D1FAE5]"
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
              {t(
                'Comprobante digital (PDF / JSON)',
                'Digital certificate (PDF / JSON)'
              )}
            </button>
          )}
          {agreementActions.canCopyInvitation && (
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              data-testid="copy-share-link-btn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#F8FAF9]"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                  {t('Enlace copiado', 'Link copied')}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                  {t('Copiar invitación', 'Copy invitation link')}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Read-Only Public Demo Banner */}
      {isReadOnlyDemo && (
        <section
          data-testid="readonly-demo-banner"
          className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 sm:p-5"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#047857]">
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  {t(
                    'Demostración pública auditable (Solo lectura)',
                    'Auditable public showcase (Read-only)'
                  )}
                </p>
                {isHistoricalStellarChileBaseline && (
                  <span
                    data-testid="historical-baseline-badge"
                    className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#475569]"
                  >
                    {t(
                      'Baseline histórico Stellar Chile (v0.2.0-testnet · evidencia original intacta)',
                      'Historical Stellar Chile Baseline (v0.2.0-testnet · original evidence preserved unaltered)'
                    )}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">
                {t(
                  'Estás inspeccionando un acuerdo real ejecutado en Stellar Testnet sobre el contrato oficial Trustless Work V2.',
                  'You are inspecting a real agreement executed on Stellar Testnet via the official Trustless Work V2 contract.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {slug !== 'feria-diseno-barrio-italia-1a0314' && (
                <Link
                  href="/acuerdos/feria-diseno-barrio-italia-1a0314"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] hover:border-[#047857]"
                >
                  {t('Caso en custodia (0.65 USDC)', 'Active escrow case (0.65 USDC)')}
                </Link>
              )}
              {slug !== 'encuentro-escenico-gam-a1f8de' && (
                <Link
                  href="/acuerdos/encuentro-escenico-gam-a1f8de"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] hover:border-[#047857]"
                >
                  {t('Caso 100% liquidado', '100% settled case')}
                </Link>
              )}
              <Link
                href="/#guided-demo"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
              >
                {t('Probar Demo Guiada interactiva', 'Try interactive Guided Demo')}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Custody Vault & Financial Transparency Summary Card (Sections 3, 7 & 8) */}
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-7">
        {/* 5-Stage Lifecycle Stepper */}
        <ol
          aria-label={t('Progreso del acuerdo', 'Agreement lifecycle')}
          data-testid="agreement-stage-stepper"
          className="mb-5 grid grid-cols-2 gap-1.5 sm:grid-cols-5"
        >
          {stageLabels.map((label, idx) => {
            const isDone =
              agreement.status !== 'cancelled' && idx < stageIndex;
            const isCurrent =
              agreement.status !== 'cancelled' && idx === stageIndex;
            return (
              <li
                key={label}
                aria-current={isCurrent ? 'step' : undefined}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                  isDone
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                    : isCurrent
                      ? 'border-[#047857] bg-[#047857] text-white'
                      : 'border-[#E2E8F0] bg-[#F8FAF9] text-[#475569]'
                }`}
              >
                {isDone ? `✓ ${label}` : label}
              </li>
            );
          })}
        </ol>

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {agreement.status === 'cancelled' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                  {t('Propuesta cancelada sin fondos bloqueados', 'Cancelled before funding')}
                </span>
              ) : agreement.status === 'disputed' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  <Scale className="h-3.5 w-3.5 shrink-0" />
                  {t('En disputa · Pendiente de árbitro', 'Disputed · Awaiting arbiter')}
                </span>
              ) : agreement.status === 'dispute_resolved' ? (
                <span
                  data-testid="dispute-resolved-status-pill"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]"
                >
                  <Scale className="h-3.5 w-3.5 shrink-0" />
                  {settlementSummary.isFullySettled
                    ? t(
                        '100% Liquidado · Disputa resuelta por árbitro',
                        '100% Settled · Dispute resolved by arbiter'
                      )
                    : t(
                        'Disputa resuelta · Fondos restantes en custodia',
                        'Dispute resolved · Remaining funds in escrow'
                      )}
                </span>
              ) : Number(guidance.inCustodyUsdc) > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  {isAdvancedView
                    ? t('Fondos Protegidos en Custodia', 'Funds Protected in Escrow')
                    : t('Dinero protegido', 'Protected money')}
                </span>
              ) : agreement.status === 'completed' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#047857]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {t('Acuerdo Liquidado 100%', '100% Settled Agreement')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  {agreement.status === 'awaiting_acceptance'
                    ? isProviderInitiated
                      ? t(
                          'Esperando aceptación del contratante',
                          'Awaiting client acceptance'
                        )
                      : t(
                          'Esperando aceptación del prestador',
                          'Awaiting provider acceptance'
                        )
                    : t(
                        'Pendiente de depositar custodia',
                        'Awaiting escrow deposit'
                      )}
                </span>
              )}

              <span
                data-testid="network-fee-covered-badge"
                className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]"
              >
                {t(
                  'Comisión de red cubierta por TRAMA',
                  'Network fee covered by TRAMA'
                )}
              </span>

              <span className="break-all text-xs font-medium text-[#64748B]">
                ID {agreement.engagementId}
              </span>
            </div>

            <h1 className="font-heading mt-3 text-xl font-bold text-[#0F172A] [overflow-wrap:anywhere] break-words sm:text-3xl">
              {agreement.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                {agreement.eventDate}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                {agreement.eventLocation}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-left sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              {t('Monto total acordado', 'Total agreed')}
            </p>
            <p
              data-testid="total-committed-usdc"
              className="tabular-nums font-heading mt-0.5 text-2xl font-bold text-[#0F172A] sm:text-3xl"
            >
              {guidance.totalCommittedUsdc} USDC
            </p>
            {totalRefFormatted && (
              <p
                data-testid="total-reference-currency"
                className="tabular-nums mt-0.5 text-xs font-medium text-[#475569]"
              >
                {isAdvancedView ? `${totalRefFormatted} (Reflector)` : totalRefFormatted}
              </p>
            )}
          </div>
        </div>

        {/* Segmented Progress Bar + 4 Financial Pillars */}
        <div className="mt-5">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div
              className="bg-[#0F172A] transition-all"
              style={{ width: `${releasedPct}%` }}
              title={t('Liberado', 'Released')}
            />
            <div
              className="bg-[#047857] transition-all"
              style={{ width: `${custodyPct}%` }}
              title={t('Protegido en custodia', 'Protected in escrow')}
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 sm:grid-cols-4 sm:gap-3 sm:p-3.5">
            <div>
              <p className="text-[11px] font-semibold text-[#047857]">
                {isAdvancedView
                  ? t('Protegido en custodia', 'Protected in escrow')
                  : t('Dinero protegido', 'Protected money')}
              </p>
              <p
                data-testid="in-custody-usdc"
                className="tabular-nums mt-0.5 text-sm font-bold text-[#047857] sm:text-lg"
              >
                {guidance.inCustodyUsdc} USDC
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#475569]">
                {settlementSummary.hasArbitratedMilestone
                  ? t('Liquidado / distribuido', 'Settled / distributed')
                  : t('Liberado al prestador', 'Released to provider')}
              </p>
              <p
                data-testid="released-usdc"
                className="tabular-nums mt-0.5 text-sm font-bold text-[#0F172A] sm:text-lg"
              >
                {guidance.releasedUsdc} USDC
              </p>
              {settlementSummary.hasArbitratedMilestone ? (
                <p
                  data-testid="settled-distribution-subline"
                  className="tabular-nums mt-0.5 text-[10px] font-medium text-[#475569]"
                >
                  {t('Prestador neto:', 'Provider net:')}{' '}
                  <strong className="text-[#047857]">
                    {settlementSummary.providerNetTotalUsdc}
                  </strong>{' '}
                  · {t('Cliente:', 'Client:')}{' '}
                  <strong>{settlementSummary.clientRefundNetTotalUsdc}</strong>{' '}
                  USDC
                </p>
              ) : (
                Number(settlementSummary.providerNetTotalUsdc) > 0 && (
                  <p className="tabular-nums mt-0.5 text-[10px] font-medium text-[#047857]">
                    {t('Neto recibido:', 'Net received:')}{' '}
                    {settlementSummary.providerNetTotalUsdc} USDC
                  </p>
                )
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#64748B]">
                {agreement.status === 'awaiting_acceptance' ||
                agreement.status === 'accepted_awaiting_funding'
                  ? t('Pendiente depositar', 'Pending deposit')
                  : t('Pendiente liberar', 'Pending release')}
              </p>
              <p className="tabular-nums mt-0.5 text-sm font-bold text-[#0F172A] sm:text-lg">
                {pendingAmountUsdc} USDC
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-[#64748B]">
                {t('Hitos (completados / pend.)', 'Milestones (done / left)')}
              </p>
              <p className="tabular-nums mt-0.5 text-sm font-bold text-[#0F172A] sm:text-lg">
                {completedMilestonesCount} / {totalMilestonesCount}{' '}
                <span className="text-xs font-normal text-[#64748B]">
                  ({pendingMilestonesCount} {t('pend.', 'left')})
                </span>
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
              : agreement.status === 'cancelled'
                ? 'border-[#E2E8F0] bg-[#F8FAF9]'
                : 'border-[#FDE68A] bg-[#FFFBEB]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={`text-xs font-bold uppercase tracking-wider ${
                agreement.status === 'completed' ||
                agreement.status === 'dispute_resolved'
                  ? 'text-[#047857]'
                  : agreement.status === 'cancelled'
                    ? 'text-[#475569]'
                    : 'text-[#92400E]'
              }`}
            >
              {t('Siguiente acción', 'Next action')} ·{' '}
              {guidance.responsibleRole === 'contratante'
                ? t('Responsable: Contratante', 'Responsible: Contracting Client')
                : guidance.responsibleRole === 'prestador'
                  ? t(
                      'Responsable: Prestador',
                      'Responsible: Service Provider'
                    )
                  : guidance.responsibleRole === 'arbitro'
                    ? t('Responsable: Árbitro', 'Responsible: Dispute Arbiter')
                    : t('Finalizado', 'Completed')}
            </p>
            <span className="text-xs font-semibold text-[#475569]">
              {t('Aprueba pagos:', 'Approves payouts:')} {agreement.clientLabel}
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-[#0F172A]">
            {locale === 'en' && guidance.nextStepTitleEn
              ? guidance.nextStepTitleEn
              : guidance.nextStepTitle}
          </p>
          <p className="mt-0.5 text-xs text-[#475569]">
            {locale === 'en' && guidance.nextStepDescriptionEn
              ? guidance.nextStepDescriptionEn
              : guidance.nextStepDescription}
          </p>
        </div>
      </section>

      {/* Feedback & Human Recovery Alerts */}
      {actionBusy && (
        <div
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs font-semibold text-[#047857]"
        >
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
          <span>{actionBusy}</span>
        </div>
      )}

      {translatedError && (
        <div
          role="alert"
          data-testid="error-alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="font-bold text-red-900">{translatedError.title}</p>
              <p className="break-words leading-relaxed text-red-800">
                {translatedError.detail}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {translatedError.canSafeRetry &&
                  lastRetryActionRef.current && (
                    <button
                      type="button"
                      data-testid="error-retry-btn"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void handleRetryLastAction()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 shrink-0 ${
                          actionBusy ? 'animate-spin' : ''
                        }`}
                      />
                      {actionBusy
                        ? t('Reintentando...', 'Retrying...')
                        : t('Reintentar', 'Try again')}
                    </button>
                  )}

                {translatedError.canTopupTestnetUsdc && session && (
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
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    {t(
                      'Obtener USDC de prueba ahora',
                      'Get free Testnet USDC now'
                    )}
                  </button>
                )}
              </div>

              {(translatedError.diagnosticRef ||
                translatedError.technicalDetail ||
                errorMeta?.code) && (
                <details
                  data-testid="error-technical-details"
                  className="mt-2 rounded-lg border border-red-200/80 bg-white/70 px-3 py-2 text-[11px] text-[#475569]"
                >
                  <summary className="cursor-pointer select-none font-semibold text-[#334155]">
                    {t(
                      'Referencia técnica de diagnóstico (opcional)',
                      'Technical diagnostic reference (optional)'
                    )}
                    {translatedError.diagnosticRef
                      ? ` · ${translatedError.diagnosticRef}`
                      : ''}
                  </summary>
                  <div className="mt-1.5 space-y-1 font-mono text-[10px] break-all text-[#475569]">
                    {translatedError.diagnosticRef && (
                      <p>Ref: {translatedError.diagnosticRef}</p>
                    )}
                    {errorMeta?.code && <p>Code: {errorMeta.code}</p>}
                    {translatedError.technicalDetail && (
                      <p>{translatedError.technicalDetail}</p>
                    )}
                  </div>
                </details>
              )}
            </div>
          </div>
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

      {/* Accessible Navigation Tabs (`D3` WCAG ARIA Tablist) */}
      <div
        role="tablist"
        aria-label={t('Secciones del acuerdo', 'Agreement sections')}
        className="flex flex-wrap gap-2 border-b border-[#E2E8F0]"
      >
        <button
          id="tab-btn-seguimiento"
          role="tab"
          type="button"
          aria-selected={activeTab === 'seguimiento'}
          aria-controls="tabpanel-seguimiento"
          onClick={() => setActiveTab('seguimiento')}
          data-testid="tab-seguimiento"
          className={`min-h-[44px] border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4 ${
            activeTab === 'seguimiento'
              ? 'border-[#047857] text-[#047857]'
              : 'border-transparent text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          {t(
            `Seguimiento e hitos (${milestones.length})`,
            `Tracking & milestones (${milestones.length})`
          )}
        </button>
        <button
          id="tab-btn-comprobantes"
          role="tab"
          type="button"
          aria-selected={activeTab === 'comprobantes'}
          aria-controls="tabpanel-comprobantes"
          onClick={() => setActiveTab('comprobantes')}
          data-testid="tab-comprobantes"
          className={`min-h-[44px] border-b-2 px-3 py-2.5 text-xs font-semibold transition sm:px-4 ${
            activeTab === 'comprobantes'
              ? 'border-[#047857] text-[#047857]'
              : 'border-transparent text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          {isAdvancedView
            ? t(
                `Comprobantes y transacciones (${transactions.length})`,
                `Receipts & transactions (${transactions.length})`
              )
            : t(
                `Comprobantes (${transactions.length})`,
                `Receipts (${transactions.length})`
              )}
        </button>
      </div>

      {activeTab === 'seguimiento' ? (
        <div
          id="tabpanel-seguimiento"
          role="tabpanel"
          aria-labelledby="tab-btn-seguimiento"
          className="grid gap-6 lg:grid-cols-12"
        >
          {/* Left 8 Cols: Primary Flow & Milestones */}
          <div className="min-w-0 space-y-5 lg:col-span-8">
            {/* Testnet Quick Readiness Helper (Active open agreements only; Client & Provider only; Arbitrator never holds USDC) */}
            {agreementActions.canPrepareTestnetAccount &&
              session &&
              readiness &&
              !readiness.hasUsdcTrustline && (
              <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-5">
                <p className="text-xs font-bold text-[#92400E]">
                  {t(
                    'Preparación requerida en Stellar Testnet',
                    'Stellar Testnet account setup needed'
                  )}
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  {t(
                    'Activa la recepción de USDC en tu billetera conectada antes de depositar o recibir pagos.',
                    'Enable USDC reception on your connected wallet before depositing or receiving payouts.'
                  )}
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
                  className="mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  {isClient
                    ? t(
                        'Habilitar cuenta y obtener USDC de prueba',
                        'Enable account & get free Testnet USDC'
                      )
                    : t(
                        'Habilitar recepción de USDC en mi cuenta',
                        'Enable USDC reception on my account'
                      )}
                </button>
              </div>
            )}

            {/* Counterparty Acceptance Card (Bidirectional) */}
            {!isReadOnlyDemo && agreement.status === 'awaiting_acceptance' && (
              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#047857]">
                  <UserCheck className="h-4 w-4 shrink-0" />
                  {isProviderInitiated
                    ? t(
                        'Propuesta del prestador lista para aceptación del contratante',
                        'Provider proposal ready for client acceptance'
                      )
                    : t(
                        'Acuerdo listo para aceptación del prestador',
                        'Agreement ready for provider acceptance'
                      )}
                </div>
                <p className="mt-2 text-sm text-[#475569]">
                  {isProviderInitiated
                    ? isProvider
                      ? t(
                          `Comparte el enlace de invitación con ${agreement.clientLabel}. Cuando lo abra desde su sesión y acepte, podrá depositar los ${agreement.totalAmountUsdc} USDC en custodia.`,
                          `Share this invitation link with ${agreement.clientLabel}. Once they open it in their session and accept, they can deposit ${agreement.totalAmountUsdc} USDC into escrow.`
                        )
                      : t(
                          `${agreement.providerLabel} te envió esta propuesta para "${agreement.eventName}" por ${agreement.totalAmountUsdc} USDC dividida en ${milestones.length} hitos verificables.`,
                          `${agreement.providerLabel} sent you this proposal for "${agreement.eventName}" totaling ${agreement.totalAmountUsdc} USDC across ${milestones.length} verifiable milestones.`
                        )
                    : isClient
                      ? t(
                          `Comparte el enlace de invitación con ${agreement.providerLabel}. Cuando acepte desde su propia sesión (o cambies de rol en la Demo Guiada), podrás depositar la custodia.`,
                          `Share this invitation link with ${agreement.providerLabel}. Once they accept from their session (or you switch roles in Guided Demo), you can fund the escrow.`
                        )
                      : t(
                          `${agreement.clientLabel} te invita a "${agreement.eventName}" bajo custodia protegida de ${agreement.totalAmountUsdc} USDC dividida en ${milestones.length} hitos verificables.`,
                          `${agreement.clientLabel} invites you to "${agreement.eventName}" with ${agreement.totalAmountUsdc} USDC protected across ${milestones.length} verifiable milestones.`
                        )}
                </p>

                {agreementActions.canAcceptAgreement && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handleAcceptAgreement()}
                    data-testid="accept-agreement-btn"
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60 sm:w-auto"
                  >
                    {!session && <Fingerprint className="h-4 w-4 shrink-0" />}
                    {isProviderInitiated
                      ? t(
                          'Aceptar propuesta como contratante',
                          'Accept proposal as client'
                        )
                      : t(
                          'Aceptar condiciones como prestador',
                          'Accept agreement as provider'
                        )}
                  </button>
                )}

                {agreementActions.acceptDisabledReason === 'arbiter_conflict' && (
                  <div
                    data-testid="accept-disabled-arbiter-notice"
                    className="mt-4 space-y-1.5"
                  >
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-5 py-2.5 text-sm font-semibold text-[#64748B] sm:w-auto"
                    >
                      <Scale className="h-4 w-4 shrink-0" />
                      {t(
                        'Aceptación no disponible para el rol de Árbitro',
                        'Acceptance unavailable for Arbitrator role'
                      )}
                    </button>
                    <p className="text-xs text-[#64748B]">
                      {t(
                        'Por separación de funciones, la cuenta designada como árbitro no puede aceptar el acuerdo como contratante ni prestador.',
                        'To preserve separation of duties, the designated arbitrator account cannot accept the agreement as client or provider.'
                      )}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Client Escrow Funding Card */}
            {!isReadOnlyDemo &&
              agreement.status === 'accepted_awaiting_funding' && (
                <div className="rounded-2xl border border-[#A7F3D0] bg-white p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#047857]">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    {t(
                      'Activar custodia protegida en Stellar Testnet',
                      'Fund protected escrow on Stellar Testnet'
                    )}
                  </div>
                  <p className="mt-2 text-sm text-[#475569]">
                    {t(
                      `Ambas partes ya confirmaron el acuerdo. Al depositar, se despliega el contrato oficial Trustless Work Multi-Release V2 y quedan protegidos `,
                      `Both parties have accepted the agreement. Depositing deploys the official Trustless Work Multi-Release V2 contract and locks `
                    )}
                    <strong className="tabular-nums text-[#0F172A]">
                      {agreement.totalAmountUsdc} USDC
                    </strong>
                    {totalRefFormatted ? ` (${totalRefFormatted})` : ''}.
                  </p>

                  {/* Section 13: Pre-funding arbiter authority & limitations transparency */}
                  <div
                    data-testid="prefunding-arbiter-disclosure"
                    className="mt-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 text-xs text-[#475569]"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                      <Scale className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                      {t(
                        'Reglas de protección y desacuerdos antes de depositar:',
                        'Protection & dispute rules before funding:'
                      )}
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] leading-relaxed">
                      <li>
                        {isAdvancedView
                          ? t(
                              `Responsable de resolver disputas (dispute_resolver): ${
                                effectiveArbiterAddress
                                  ? shortHash(effectiveArbiterAddress, 8, 6)
                                  : 'Mediador oficial Testnet asignado al desplegar'
                              }. Solo puede intervenir si contratante o prestador abren una disputa formal.`,
                              `Designated dispute_resolver: ${
                                effectiveArbiterAddress
                                  ? shortHash(effectiveArbiterAddress, 8, 6)
                                  : 'Official Testnet mediator assigned at deploy'
                              }. Can act strictly if client or provider opens a formal dispute.`
                            )
                          : t(
                              'Si hubiera un desacuerdo antes de liberar un pago, únicamente la persona mediadora designada podrá evaluar el caso y repartir o devolver el dinero protegido.',
                              'If a disagreement occurs before releasing a payout, only the designated mediator can review the case and split or refund the protected money.'
                            )}
                      </li>
                      <li>
                        {t(
                          'El vencimiento de una fecha no devuelve fondos automáticamente, y TRAMA jamás tiene custodia ni acceso unilateral para mover tu dinero.',
                          'A past due date never auto-refunds funds, and TRAMA holds zero custody or unilateral access to move your money.'
                        )}
                      </li>
                    </ul>
                  </div>

                  {isClient ? (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            t(
                              'Preparando depósito protegido...',
                              'Preparing protected deposit...'
                            ),
                            t(
                              `Dinero protegido activado con ${agreement.totalAmountUsdc} USDC.`,
                              `Protected money funded with ${agreement.totalAmountUsdc} USDC.`
                            ),
                            { action: 'fund_escrow' }
                          )
                        }
                        data-testid="fund-escrow-btn"
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60"
                      >
                        <Lock className="h-4 w-4 shrink-0" />
                        {isAdvancedView
                          ? t(
                              `Depositar ${agreement.totalAmountUsdc} USDC en custodia`,
                              `Deposit ${agreement.totalAmountUsdc} USDC into escrow`
                            )
                          : t(
                              `Depositar ${agreement.totalAmountUsdc} USDC protegidos`,
                              `Deposit ${agreement.totalAmountUsdc} protected USDC`
                            )}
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
                                    Math.ceil(
                                      Number(agreement.totalAmountUsdc) + 2
                                    )
                                  )
                                )
                              )
                            }
                            data-testid="topup-testnet-usdc-btn"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5]"
                          >
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            {t(
                              'Obtener USDC de prueba primero',
                              'Get free Testnet USDC first'
                            )}
                          </button>
                        )}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs font-semibold text-[#92400E]">
                      {t(
                        `Esperando a que ${agreement.clientLabel} deposite los fondos en custodia.`,
                        `Waiting for ${agreement.clientLabel} to deposit funds into escrow.`
                      )}
                    </p>
                  )}
                </div>
              )}

            {/* Safe Pre-Funding Cancellation Option (`0 USDC` locked — Section 10 P2) */}
            {!isReadOnlyDemo &&
              !agreement.escrowContractId &&
              (isClient || isProvider) &&
              (agreement.status === 'awaiting_acceptance' ||
                agreement.status === 'accepted_awaiting_funding') && (
                <details className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-[#64748B] hover:text-[#0F172A]">
                    {t(
                      '¿Necesitas descartar esta propuesta antes de financiarla?',
                      'Need to cancel this proposal before funding?'
                    )}
                  </summary>
                  <p className="mt-1.5 text-[11px] text-[#475569]">
                    {t(
                      'Como aún no se ha desplegado contrato ni depositado USDC, cualquiera de las partes puede cancelar esta propuesta sin costo ni bloqueo de fondos.',
                      'Because no contract is deployed and 0 USDC is locked yet, either party can cancel this unfunded proposal cleanly.'
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() =>
                      void executeOffChainSignedExtensionAction(
                        t('Cancelando propuesta...', 'Cancelling proposal...'),
                        t(
                          'Propuesta no financiada cancelada.',
                          'Unfunded proposal cancelled.'
                        ),
                        {
                          action: 'cancel_unfunded',
                          reason: 'Cancelled prior to funding',
                        }
                      )
                    }
                    data-testid="cancel-unfunded-agreement-btn"
                    className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    {t(
                      'Cancelar propuesta no financiada',
                      'Cancel unfunded proposal'
                    )}
                  </button>
                </details>
              )}

            {/* Organizer Venue Check-in QR & PIN Card */}
            {agreementActions.canRevealCheckinCredentials &&
              !data.organizerCheckinCredentials && (
                <div
                  data-testid="organizer-reveal-credentials-card"
                  className="rounded-2xl border border-[#A7F3D0] bg-white p-5 sm:p-6"
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#047857]">
                    <KeyRound className="h-4 w-4 shrink-0" />
                    {t(
                      'Credencial de Check-in protegida para el Contratante',
                      'Protected Check-in Credential for Contracting Client'
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569]">
                    {t(
                      'Por seguridad, el PIN de 6 dígitos y el código QR presencial están cifrados y nunca se exponen públicamente. Confirma tu identidad para mostrarlos en pantalla.',
                      'For security, the 6-digit PIN and venue QR token are encrypted and never exposed publicly. Verify your account to display them on screen.'
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => void handleRevealOrganizerCredentials()}
                    data-testid="reveal-checkin-credentials-btn"
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                  >
                    <QrCode className="h-4 w-4 shrink-0" />
                    {t(
                      'Mostrar PIN y código QR de organizador',
                      'Reveal organizer PIN & QR code'
                    )}
                  </button>
                </div>
              )}

            {agreementActions.canRevealCheckinCredentials &&
              data.organizerCheckinCredentials && (
                <div
                  data-testid="organizer-checkin-credentials"
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6"
                >
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#047857]">
                    <QrCode className="h-4 w-4 shrink-0" />
                    {t(
                      'Credencial de Check-in presencial (Visible para ti como Contratante)',
                      'On-site Check-in Credential (Visible to you as Client)'
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569]">
                    {t(
                      'Muestra este código QR o dicta el PIN de 6 dígitos al prestador al iniciar el servicio en terreno.',
                      'Show this QR code or share the 6-digit PIN with the service provider when they arrive on-site.'
                    )}
                  </p>
                  <div className="mt-4 flex flex-col items-center gap-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 sm:flex-row">
                    {data.checkinQrDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={data.checkinQrDataUrl}
                        alt="TRAMA Check-in QR"
                        className="h-32 w-32 rounded-xl border border-[#E2E8F0] bg-white p-2 sm:h-36 sm:w-36"
                      />
                    )}
                    <div className="min-w-0 space-y-2 text-center sm:text-left">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {t('PIN presencial de 6 dígitos', '6-digit on-site PIN')}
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

            {/* Generalized N-Milestone Cards (2..5 Milestones) */}
            {milestones.map((m) => {
              const milestoneEvidence = evidences.find(
                (ev) => ev.milestoneIndex === m.index
              );
              const milestoneExtensions = extensionRequests.filter(
                (ext) => ext.milestoneIndex === m.index
              );
              const pendingExtension = milestoneExtensions.find(
                (ext) => ext.status === 'pending'
              );

              const mActions = evaluateMilestoneLifecycleActions({
                agreement,
                milestones,
                milestone: m,
                viewerRole,
                isReadOnlyDemo,
                pendingExtensionRequestedByRole:
                  pendingExtension?.requestedByRole ?? null,
              });

              const canProviderCheckin = mActions.canProviderCheckin;
              const canProviderSubmitDelivery =
                mActions.canProviderSubmitDelivery;
              const canClientApprove = mActions.canClientApprove;
              const canClientRelease = mActions.canClientRelease;

              const defaultGuidedDemoSampleUrl = isGuidedDemoAgreement
                ? buildGuidedDemoDeliverableUrl({
                    slug,
                    milestoneNumber: m.index + 1,
                    appOrigin:
                      typeof window !== 'undefined'
                        ? window.location.origin
                        : undefined,
                  })
                : '';
              const mDeliveryUrl =
                deliveryUrlByIdx[m.index] ?? defaultGuidedDemoSampleUrl;
              const trimmedDeliveryUrl = mDeliveryUrl.trim();
              const isLocalhostInput =
                trimmedDeliveryUrl.startsWith('http://localhost') ||
                trimmedDeliveryUrl.startsWith('http://127.0.0.1');
              const isHttpsOrLocalInput =
                trimmedDeliveryUrl.startsWith('https://') || isLocalhostInput;
              const isFictionalInput =
                isFictionalPlaceholderDeliverableUrl(trimmedDeliveryUrl);
              const isDeliveryUrlInputValid =
                Boolean(trimmedDeliveryUrl) &&
                isHttpsOrLocalInput &&
                !isFictionalInput;
              const mDeliverableCount =
                deliverableCountByIdx[m.index] ??
                (agreement.category === 'event_photography' ? '120' : '1');
              const mEvidenceSummary =
                evidenceSummaryByIdx[m.index] ??
                (locale === 'en'
                  ? `Completed deliverable for Milestone ${m.index + 1} (${m.title}) according to agreed scope.`
                  : `Entrega completada del Hito ${m.index + 1} (${m.title}) conforme al alcance acordado.`);

              const canRespondExtension = mActions.canRespondPendingExtension;

              return (
                <div
                  key={m.id}
                  data-testid={`milestone-card-${m.index}`}
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-6"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                          {t(`Hito ${m.index + 1}`, `Milestone ${m.index + 1}`)}
                        </span>
                        <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]">
                          {m.verificationType === 'checkin_pin_qr'
                            ? 'QR / PIN'
                            : isAdvancedView
                              ? 'SHA-256'
                              : t('Entrega digital', 'Digital delivery')}
                        </span>
                        {m.dueDate && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                            <Clock className="h-3 w-3 shrink-0 text-[#475569]" />
                            {t('Plazo:', 'Due:')} {m.dueDate}
                          </span>
                        )}
                        {m.status === 'released' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            {t(
                              'Pagado · Comprobante verificado',
                              'Paid · Verified receipt'
                            )}
                          </span>
                        )}
                        {m.status === 'resolved' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                            <Scale className="h-3 w-3 shrink-0" />
                            {t(
                              'Resuelto por árbitro · Distribuido',
                              'Resolved by arbiter · Distributed'
                            )}
                          </span>
                        )}
                        {m.status === 'disputed' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                            <Scale className="h-3 w-3 shrink-0" />
                            {t(
                              'En disputa · Pendiente de árbitro',
                              'Disputed · Awaiting arbiter'
                            )}
                          </span>
                        )}
                        {m.status === 'approved' && (
                          <span className="rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                            {t(
                              'Aprobado · Listo para liberar pago',
                              'Approved · Ready to release payout'
                            )}
                          </span>
                        )}
                        {m.status === 'evidence_submitted' && (
                          <span className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                            {t(
                              'Evidencia registrada · Esperando aprobación',
                              'Evidence submitted · Awaiting client approval'
                            )}
                          </span>
                        )}
                        {m.status === 'pending' && (
                          <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAF9] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
                            {t('Pendiente de ejecución', 'Pending execution')}
                          </span>
                        )}
                      </div>

                      <h3 className="font-heading mt-2 text-base font-bold text-[#0F172A] sm:text-lg">
                        {m.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        {m.description}
                      </p>
                    </div>

                    <div className="shrink-0 text-left sm:text-right">
                      <p className="tabular-nums font-heading text-xl font-bold text-[#0F172A]">
                        {m.amountUsdc} USDC
                      </p>
                      {formatRef(m.amountUsdc) && (
                        <p className="tabular-nums text-[11px] text-[#64748B]">
                          {formatRef(m.amountUsdc)}
                        </p>
                      )}
                      {m.releasedNetAmountUsdc ? (
                        <p className="tabular-nums mt-0.5 text-[11px] font-semibold text-[#047857]">
                          {t('Neto recibido:', 'Net received:')}{' '}
                          {m.releasedNetAmountUsdc} USDC
                        </p>
                      ) : (
                        m.estimatedNetUsdc && (
                          <p className="tabular-nums mt-0.5 text-[11px] text-[#64748B]">
                            {t('Neto est.:', 'Est. net:')} {m.estimatedNetUsdc}{' '}
                            USDC
                          </p>
                        )
                      )}
                    </div>
                  </div>

                  {/* Pending Bilateral Deadline Extension Banner (`P2` — strictly while milestone is `pending` & agreement open) */}
                  {pendingExtension && mActions.showPendingExtensionBanner && (
                    <div
                      data-testid={`pending-extension-banner-${m.index}`}
                      className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs"
                    >
                      <p className="font-bold text-[#92400E]">
                        {t(
                          `Solicitud de prórroga pendiente → Nuevo plazo propuesto: ${pendingExtension.proposedDueDate}`,
                          `Pending deadline extension request → Proposed new date: ${pendingExtension.proposedDueDate}`
                        )}
                      </p>
                      <p className="mt-1 text-[#78350F]">
                        {t('Solicitada por:', 'Requested by:')}{' '}
                        {pendingExtension.requestedByRole === 'provider'
                          ? t('Prestador', 'Provider')
                          : t('Contratante', 'Client')}{' '}
                        · {pendingExtension.reason}
                      </p>
                      {canRespondExtension ? (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={Boolean(actionBusy)}
                            onClick={() =>
                              void executeOffChainSignedExtensionAction(
                                t(
                                  'Confirmando aceptación de prórroga...',
                                  'Confirming deadline extension approval...'
                                ),
                                t(
                                  `Prórroga aceptada bilateralmente. Nuevo plazo del Hito ${m.index + 1}: ${pendingExtension.proposedDueDate}.`,
                                  `Extension bilaterally approved. New Milestone ${m.index + 1} due date: ${pendingExtension.proposedDueDate}.`
                                ),
                                {
                                  action: 'respond_extension',
                                  requestId: pendingExtension.id,
                                  decision: 'accepted',
                                }
                              )
                            }
                            data-testid={`accept-extension-${m.index}-btn`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t('Aceptar nuevo plazo', 'Approve new due date')}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(actionBusy)}
                            onClick={() =>
                              void executeOffChainSignedExtensionAction(
                                t(
                                  'Registrando rechazo de prórroga...',
                                  'Recording extension rejection...'
                                ),
                                t(
                                  'Solicitud de prórroga rechazada; se mantiene la fecha original.',
                                  'Extension request declined; original due date remains.'
                                ),
                                {
                                  action: 'respond_extension',
                                  requestId: pendingExtension.id,
                                  decision: 'rejected',
                                }
                              )
                            }
                            data-testid={`reject-extension-${m.index}-btn`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569] hover:bg-[#F8FAF9]"
                          >
                            {t('Rechazar', 'Decline')}
                          </button>
                        </div>
                      ) : (
                        mActions.showPendingExtensionWaitingForCounterparty && (
                          <div
                            data-testid={`extension-awaiting-counterparty-${m.index}`}
                            className="mt-2.5 space-y-1"
                          >
                            <button
                              type="button"
                              disabled
                              className="inline-flex min-h-[34px] cursor-not-allowed items-center gap-1.5 rounded-lg border border-[#FDE68A] bg-white/80 px-3 py-1 text-[11px] font-semibold text-[#92400E]"
                            >
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              {t(
                                'Solicitud enviada · Esperando respuesta de la contraparte',
                                'Request sent · Awaiting counterparty response'
                              )}
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* Registered Evidence Summary */}
                  {milestoneEvidence && (
                    <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                          <FileCheck2 className="h-4 w-4 shrink-0 text-[#047857]" />
                          {t(
                            'Evidencia verificable registrada',
                            'Verifiable evidence recorded'
                          )}
                        </span>
                        {milestoneEvidence.integrityVerified && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            {t(
                              'Integridad SHA-256 verificada',
                              'SHA-256 integrity verified'
                            )}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-[#475569]">
                        {milestoneEvidence.summary}
                      </p>
                      {milestoneEvidence.deliverableCount && (
                        <p className="mt-1 text-xs font-medium text-[#0F172A]">
                          {t('Entregables reportados:', 'Deliverables count:')}{' '}
                          {milestoneEvidence.deliverableCount}
                        </p>
                      )}

                      {(() => {
                        const urlClass = classifyDeliverableUrl(
                          milestoneEvidence.deliveryUrl,
                          {
                            slug,
                            milestoneNumber: m.index + 1,
                            isGuidedDemoOrShowcase:
                              isGuidedDemoAgreement || isReadOnlyDemo,
                          }
                        );

                        const availabilityText = milestoneEvidence.deliveryUrlProtected
                          ? t(
                              'Privado entre las partes del acuerdo (oculto al público)',
                              'Private between agreement parties (hidden from public visitors)'
                            )
                          : urlClass.kind === 'guided_demo_sample'
                            ? t(
                                'Muestra demostrativa alojada en TRAMA (contenido de ejemplo, no servicio real)',
                                'TRAMA-hosted demo sample (simulated preview, not a real service)'
                              )
                            : urlClass.kind === 'fictional_placeholder'
                              ? t(
                                  'URI histórica de prueba no alojada externamente (conservada intacta para no alterar el hash SHA-256)',
                                  'Non-hosted historical placeholder URI (preserved unaltered to keep SHA-256 hash intact)'
                                )
                              : urlClass.kind === 'external_https'
                                ? t(
                                    'Enlace HTTPS externo declarado por el prestador (el contratante debe comprobar acceso real antes de aprobar)',
                                    'External HTTPS link declared by provider (client must verify real file access before approving)'
                                  )
                                : t(
                                    'Check-in presencial verificado (sin archivo externo)',
                                    'On-site presence verified (no external file)'
                                  );

                        const acceptanceText =
                          m.status === 'approved' || m.status === 'released'
                            ? t(
                                'Aceptado por el contratante',
                                'Accepted by client'
                              )
                            : m.status === 'disputed'
                              ? t(
                                  'Objetado · En disputa formal ante árbitro',
                                  'Contested · Under formal arbitral review'
                                )
                              : m.status === 'resolved'
                                ? t(
                                    'Cerrado mediante resolución arbitral (resolve_dispute)',
                                    'Settled via arbitral resolution (resolve_dispute)'
                                  )
                                : t(
                                    'Pendiente de revisión y conformidad del contratante',
                                    'Pending client review & acceptance'
                                  );

                        return (
                          <>
                            {milestoneEvidence.deliveryUrlProtected && (
                              <div
                                data-testid={`protected-deliverable-box-${m.index}`}
                                className="mt-2 rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs"
                              >
                                <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                                  {t(
                                    'Enlace privado del entregable protegido (no expuesto públicamente)',
                                    'Private deliverable link protected (not publicly exposed)'
                                  )}
                                </p>
                                {(isClient || isProvider || isArbiter) && (
                                  <button
                                    type="button"
                                    disabled={Boolean(actionBusy)}
                                    onClick={() =>
                                      void handleRevealPrivateDeliverable()
                                    }
                                    data-testid="reveal-private-deliverable-btn"
                                    className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#065F46] disabled:opacity-50"
                                  >
                                    <KeyRound className="h-3 w-3 shrink-0" />
                                    {t(
                                      'Verificar mi cuenta para ver enlace privado',
                                      'Verify my account to view private link'
                                    )}
                                  </button>
                                )}
                              </div>
                            )}

                            {!milestoneEvidence.deliveryUrlProtected &&
                              urlClass.kind === 'fictional_placeholder' &&
                              urlClass.rawUrl && (
                                <div
                                  data-testid={`fictional-deliverable-reference-${m.index}`}
                                  className="mt-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5"
                                >
                                  <p className="text-[11px] font-semibold text-[#475569]">
                                    {t(
                                      'Referencia histórica de ejemplo (dominio ficticio no alojado; conservada sin cambios para verificar el hash SHA-256 original):',
                                      'Historical placeholder URI (non-hosted fictional domain; preserved unaltered to verify original SHA-256 hash):'
                                    )}
                                  </p>
                                  <p className="mt-0.5 break-all font-mono text-[11px] text-[#64748B]">
                                    {urlClass.rawUrl}
                                  </p>
                                  {urlClass.fallbackGuidedDemoPreviewPath && (
                                    <Link
                                      href={
                                        urlClass.fallbackGuidedDemoPreviewPath
                                      }
                                      data-testid={`open-fallback-demo-sample-${m.index}`}
                                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
                                    >
                                      {t(
                                        'Ver entregable demostrativo de ejemplo en TRAMA (Contenido simulado)',
                                        'Open sample demo deliverable preview on TRAMA (Simulated content)'
                                      )}{' '}
                                      <ExternalLink className="h-3 w-3" />
                                    </Link>
                                  )}
                                </div>
                              )}

                            {!milestoneEvidence.deliveryUrlProtected &&
                              urlClass.kind === 'guided_demo_sample' &&
                              urlClass.rawUrl && (
                                <div className="mt-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5">
                                  <a
                                    href={urlClass.rawUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    data-testid={`open-demo-sample-deliverable-${m.index}`}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
                                  >
                                    {t(
                                      'Abrir entregable demostrativo de ejemplo (Demo Guiada)',
                                      'Open sample demo deliverable (Guided Demo)'
                                    )}{' '}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                  <p className="mt-0.5 text-[10px] font-medium text-[#92400E]">
                                    {t(
                                      'Muestra simulada alojada en TRAMA para evaluación · No corresponde a un servicio realmente prestado.',
                                      'Simulated preview hosted on TRAMA for evaluation · Not an actually rendered service.'
                                    )}
                                  </p>
                                </div>
                              )}

                            {!milestoneEvidence.deliveryUrlProtected &&
                              urlClass.kind === 'external_https' &&
                              urlClass.rawUrl && (
                                <div className="mt-2">
                                  <a
                                    href={urlClass.rawUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    data-testid={`open-real-deliverable-${m.index}`}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:underline"
                                  >
                                    {t(
                                      'Abrir enlace HTTPS del entregable',
                                      'Open HTTPS deliverable link'
                                    )}{' '}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              )}

                            <dl
                              data-testid={`evidence-3dim-breakdown-${m.index}`}
                              className="mt-3 grid gap-1.5 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-[11px]"
                            >
                              <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-2">
                                <dt className="font-semibold text-[#64748B]">
                                  {t(
                                    '1. Integridad criptográfica (SHA-256):',
                                    '1. Cryptographic integrity (SHA-256):'
                                  )}
                                </dt>
                                <dd className="font-semibold text-[#047857] sm:text-right">
                                  {milestoneEvidence.integrityVerified
                                    ? t(
                                        'Verificada · Registro inalterado on-chain',
                                        'Verified · Metadata unaltered on-chain'
                                      )
                                    : t(
                                        'Alerta de integridad',
                                        'Integrity mismatch'
                                      )}
                                </dd>
                              </div>
                              <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-2">
                                <dt className="font-semibold text-[#64748B]">
                                  {t(
                                    '2. Disponibilidad del entregable:',
                                    '2. Deliverable availability:'
                                  )}
                                </dt>
                                <dd className="text-[#0F172A] sm:text-right">
                                  {availabilityText}
                                </dd>
                              </div>
                              <div className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-2">
                                <dt className="font-semibold text-[#64748B]">
                                  {t(
                                    '3. Aceptación del contratante:',
                                    '3. Client service acceptance:'
                                  )}
                                </dt>
                                <dd className="font-semibold text-[#0F172A] sm:text-right">
                                  {acceptanceText}
                                </dd>
                              </div>
                            </dl>
                          </>
                        );
                      })()}
                      {isAdvancedView && (
                        <p className="mt-2 break-all font-mono text-[11px] text-[#475569]">
                          {t('Sello on-chain:', 'On-chain seal:')}{' '}
                          {milestoneEvidence.sha256Commitment}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Provider On-Site PIN / QR Check-in Form */}
                  {canProviderCheckin && (
                    <div className="mt-5 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#0F172A]">
                          {t(
                            `Registrar Check-in presencial (Hito ${m.index + 1})`,
                            `Record on-site Check-in (Milestone ${m.index + 1})`
                          )}
                        </p>
                        <div
                          role="group"
                          aria-label={t('Modo de Check-in', 'Check-in mode')}
                          className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 text-[11px]"
                        >
                          <button
                            type="button"
                            aria-pressed={checkinMode === 'pin'}
                            onClick={() => setCheckinMode('pin')}
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              checkinMode === 'pin'
                                ? 'bg-[#047857] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            {t('PIN 6 dígitos', '6-digit PIN')}
                          </button>
                          <button
                            type="button"
                            aria-pressed={checkinMode === 'qr'}
                            onClick={() => setCheckinMode('qr')}
                            className={`rounded-md px-2.5 py-1 font-semibold ${
                              checkinMode === 'qr'
                                ? 'bg-[#047857] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            {t('Token QR', 'QR Token')}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`checkin-code-${m.index}`}
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          {checkinMode === 'pin'
                            ? t(
                                'Ingresa el PIN de 6 dígitos mostrado por el contratante',
                                'Enter the 6-digit PIN displayed by the client'
                              )
                            : t(
                                'Pega o escanea el código QR del recinto',
                                'Paste or scan the venue QR token'
                              )}
                        </label>
                        <input
                          id={`checkin-code-${m.index}`}
                          type="text"
                          value={checkinCode}
                          onChange={(e) => setCheckinCode(e.target.value)}
                          placeholder={
                            checkinMode === 'pin'
                              ? 'e.g. 482910'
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
                          {t(
                            'Nota operativa de inicio (opcional)',
                            'Operational arrival note (optional)'
                          )}
                        </label>
                        <input
                          id={`checkin-note-${m.index}`}
                          type="text"
                          value={checkinNote}
                          onChange={(e) => setCheckinNote(e.target.value)}
                          placeholder={t(
                            'Ej: Llegada puntual confirmada en recinto.',
                            'e.g., On-time arrival confirmed at venue.'
                          )}
                          className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#475569]"
                        />
                      </div>

                      <p
                        data-testid="checkin-direct-auth-notice"
                        className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/70 px-3 py-2 text-[11px] text-[#065F46]"
                      >
                        {t(
                          'Autorización directa en 1 paso: al confirmar firmarás criptográficamente el registro verificable de llegada en el contrato del acuerdo (0 USDC transferidos · costo de red $0 cubierto por TRAMA).',
                          'Direct 1-step authorization: confirming cryptographically signs your verifiable arrival record on the agreement contract (0 USDC moved · $0 network fee covered by TRAMA).'
                        )}
                      </p>

                      <button
                        type="button"
                        disabled={Boolean(actionBusy) || !checkinCode.trim()}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            t(
                              `Validando código presencial y sellando Hito ${m.index + 1}...`,
                              `Validating venue code and anchoring Milestone ${m.index + 1}...`
                            ),
                            t(
                              'Check-in presencial registrado en Stellar Testnet. Listo para aprobación del contratante.',
                              'On-site Check-in anchored on Stellar Testnet. Ready for client approval.'
                            ),
                            {
                              action: 'milestone_checkin',
                              checkinMode,
                              checkinCode,
                              checkinNote:
                                checkinNote.trim() ||
                                t(
                                  'Presencia en recinto validada mediante PIN/QR.',
                                  'On-site presence validated via PIN/QR.'
                                ),
                            },
                            m.index
                          )
                        }
                        data-testid="submit-checkin-btn"
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-50"
                      >
                        <QrCode className="h-4 w-4 shrink-0" />
                        {t(
                          `Confirmar Check-in presencial (Hito ${m.index + 1})`,
                          `Confirm on-site Check-in (Milestone ${m.index + 1})`
                        )}
                      </button>
                    </div>
                  )}

                  {/* Temporarily Unavailable Provider Submission Notice (Requirement #4: Disabled + Explanation) */}
                  {mActions.providerTemporarilyBlockedReason ===
                    'previous_milestone_pending' && (
                    <div
                      data-testid={`milestone-blocked-prev-pending-${m.index}`}
                      className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3.5 text-xs"
                    >
                      <button
                        type="button"
                        disabled
                        className="inline-flex min-h-[40px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] px-4 py-2 text-xs font-semibold text-[#64748B]"
                      >
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        {t(
                          `Entrega habilitada al registrar el avance del Hito ${m.index}`,
                          `Delivery unlocks after recording Milestone ${m.index} progress`
                        )}
                      </button>
                      <p className="mt-1.5 text-[11px] text-[#64748B]">
                        {t(
                          `Para mantener el orden contractual del acuerdo, completa primero el registro del Hito ${m.index} antes de entregar este hito.`,
                          `To preserve milestone sequence, record Milestone ${m.index} progress first before submitting this milestone.`
                        )}
                      </p>
                    </div>
                  )}

                  {mActions.providerTemporarilyBlockedReason ===
                    'agreement_in_dispute' && (
                    <div
                      data-testid={`milestone-paused-by-dispute-${m.index}`}
                      className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs"
                    >
                      <button
                        type="button"
                        disabled
                        className="inline-flex min-h-[40px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#FDE68A] bg-white/80 px-4 py-2 text-xs font-semibold text-[#92400E]"
                      >
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                        {t(
                          'Entrega temporalmente en pausa por disputa activa',
                          'Submission temporarily paused during active dispute'
                        )}
                      </button>
                      <p className="mt-1.5 text-[11px] text-[#78350F]">
                        {t(
                          'El registro de nuevos avances se reanudará automáticamente cuando el árbitro resuelva el hito en disputa.',
                          'Progress submission for remaining milestones resumes automatically once the arbitrator resolves the disputed milestone.'
                        )}
                      </p>
                    </div>
                  )}

                  {/* Provider Deliverable Evidence Form (`SHA-256`) */}
                  {canProviderSubmitDelivery && (
                    <div className="mt-5 space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                      <p className="text-xs font-bold text-[#0F172A]">
                        {t(
                          `Registrar evidencia verificable (Hito ${m.index + 1})`,
                          `Submit verifiable deliverable evidence (Milestone ${m.index + 1})`
                        )}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {t(
                          'Los enlaces y descripciones permanecen privados fuera de la blockchain; en Soroban solo se sella el hash criptográfico SHA-256.',
                          'Links and descriptions stay private off-chain; only the cryptographic SHA-256 commitment is anchored on Soroban.'
                        )}
                      </p>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="min-w-0 sm:col-span-2">
                          <label
                            htmlFor={`delivery-url-${m.index}`}
                            className="block text-[11px] font-semibold text-[#475569]"
                          >
                            {isGuidedDemoAgreement
                              ? t(
                                  'Enlace demostrativo de entrega (Demo Guiada)',
                                  'Sample deliverable preview URL (Guided Demo)'
                                )
                              : t(
                                  'URL HTTPS privada de entrega (galería, repo o acta)',
                                  'Private HTTPS deliverable URL (gallery, repo, or report)'
                                )}
                          </label>
                          <input
                            id={`delivery-url-${m.index}`}
                            type="url"
                            value={mDeliveryUrl}
                            aria-invalid={
                              Boolean(
                                !isGuidedDemoAgreement &&
                                  trimmedDeliveryUrl &&
                                  !isDeliveryUrlInputValid
                              ) || undefined
                            }
                            aria-describedby={
                              !isGuidedDemoAgreement &&
                              trimmedDeliveryUrl &&
                              !isDeliveryUrlInputValid
                                ? `delivery-url-error-${m.index}`
                                : undefined
                            }
                            placeholder={
                              isGuidedDemoAgreement
                                ? defaultGuidedDemoSampleUrl
                                : t(
                                    'https://... (ingresa la URL HTTPS real de tu entregable)',
                                    'https://... (enter the real HTTPS URL of your deliverable)'
                                  )
                            }
                            onChange={(e) =>
                              setDeliveryUrlByIdx((prev) => ({
                                ...prev,
                                [m.index]: e.target.value,
                              }))
                            }
                            data-testid="input-delivery-url"
                            className="mt-1 min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                          />
                          {isGuidedDemoAgreement ? (
                            <p className="mt-1 text-[11px] text-[#78350F]">
                              {t(
                                'En Demo Guiada se prellena un entregable de ejemplo alojado en TRAMA (contenido simulado, no servicio real). ',
                                'Guided Demo pre-fills a TRAMA-hosted sample deliverable (simulated preview, not a real service). '
                              )}
                              <a
                                href={defaultGuidedDemoSampleUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-[#047857] underline"
                              >
                                {t('Ver muestra ↗', 'Preview sample ↗')}
                              </a>
                            </p>
                          ) : (
                            trimmedDeliveryUrl &&
                            !isDeliveryUrlInputValid && (
                              <p
                                id={`delivery-url-error-${m.index}`}
                                className="mt-1 text-[11px] font-medium text-red-800"
                              >
                                {isFictionalInput
                                  ? t(
                                      'No utilices dominios ficticios de ejemplo. Ingresa una URL HTTPS real donde esté alojada tu entrega.',
                                      'Do not use fictional placeholder domains. Enter a real HTTPS URL where your deliverable is hosted.'
                                    )
                                  : t(
                                      'Ingresa una URL válida que comience con https://',
                                      'Enter a valid URL starting with https://'
                                    )}
                              </p>
                            )
                          )}
                        </div>
                        <div className="min-w-0">
                          <label
                            htmlFor={`deliverable-count-${m.index}`}
                            className="block text-[11px] font-semibold text-[#475569]"
                          >
                            {t('Cantidad / ítems', 'Items / count')}
                          </label>
                          <input
                            id={`deliverable-count-${m.index}`}
                            type="number"
                            min="1"
                            value={mDeliverableCount}
                            onChange={(e) =>
                              setDeliverableCountByIdx((prev) => ({
                                ...prev,
                                [m.index]: e.target.value,
                              }))
                            }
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
                          {t(
                            'Resumen de cumplimiento',
                            'Completion summary'
                          )}
                        </label>
                        <textarea
                          id={`evidence-summary-${m.index}`}
                          rows={2}
                          value={mEvidenceSummary}
                          onChange={(e) =>
                            setEvidenceSummaryByIdx((prev) => ({
                              ...prev,
                              [m.index]: e.target.value,
                            }))
                          }
                          data-testid="input-evidence-summary"
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                        />
                      </div>

                      <p
                        data-testid="evidence-direct-auth-notice"
                        className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/70 px-3 py-2 text-[11px] text-[#065F46]"
                      >
                        {t(
                          'Autorización directa en 1 paso: al registrar firmarás criptográficamente el sello SHA-256 de tu entrega en el contrato del acuerdo (0 USDC transferidos · costo de red $0 cubierto por TRAMA).',
                          'Direct 1-step authorization: submitting cryptographically signs the SHA-256 seal of your delivery on the agreement contract (0 USDC moved · $0 network fee covered by TRAMA).'
                        )}
                      </p>

                      <button
                        type="button"
                        disabled={
                          Boolean(actionBusy) || !isDeliveryUrlInputValid
                        }
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            t(
                              `Generando huella SHA-256 y registrando Hito ${m.index + 1}...`,
                              `Generating SHA-256 seal and anchoring Milestone ${m.index + 1}...`
                            ),
                            t(
                              `Evidencia del Hito ${m.index + 1} sellada y registrada en Stellar Testnet.`,
                              `Milestone ${m.index + 1} evidence anchored on Stellar Testnet.`
                            ),
                            {
                              action: 'milestone_evidence',
                              summary: mEvidenceSummary,
                              deliveryUrl: mDeliveryUrl,
                              deliverableCount: Number(mDeliverableCount) || 1,
                            },
                            m.index
                          )
                        }
                        data-testid="submit-evidence-btn"
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-50"
                      >
                        <FileCheck2 className="h-4 w-4 shrink-0" />
                        {isAdvancedView
                          ? t(
                              `Sellar evidencia SHA-256 y notificar entrega (Hito ${m.index + 1})`,
                              `Anchor SHA-256 evidence & submit Milestone ${m.index + 1}`
                            )
                          : t(
                              `Registrar entrega verificable y avisar al cliente (Hito ${m.index + 1})`,
                              `Submit verified delivery & notify client (Milestone ${m.index + 1})`
                            )}
                      </button>
                    </div>
                  )}

                  {/* Client Approve & Release Actions (1-Signature Default + 2-Step Option) */}
                  {canClientApprove && (
                    <div className="mt-5 space-y-2.5">
                      <button
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() =>
                          void executeSignedSorobanFlow(
                            t(
                              `Aprobando y liberando ${m.amountUsdc} USDC del Hito ${m.index + 1} en una sola firma...`,
                              `Approving and releasing ${m.amountUsdc} USDC for Milestone ${m.index + 1} in one signature...`
                            ),
                            t(
                              `Hito ${m.index + 1} aprobado y pago de ${m.amountUsdc} USDC transferido al prestador.`,
                              `Milestone ${m.index + 1} approved and ${m.amountUsdc} USDC payout released to provider.`
                            ),
                            { action: 'milestone_approve_and_release' },
                            m.index
                          )
                        }
                        data-testid={`approve-and-release-milestone-${m.index}-btn`}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60 sm:text-sm"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        {isAdvancedView
                          ? t(
                              `Aprobar y liberar ${m.amountUsdc} USDC al prestador (1 firma)`,
                              `Approve & release ${m.amountUsdc} USDC to provider (1 signature)`
                            )
                          : t(
                              `Confirmar entrega y enviar pago de ${m.amountUsdc} USDC`,
                              `Confirm delivery & send ${m.amountUsdc} USDC payment`
                            )}
                      </button>
                      <p className="text-[11px] text-[#475569]">
                        {t(
                          'Esta confirmación aprueba la evidencia y transfiere de inmediato ',
                          'Confirming this approves the evidence and immediately transfers '
                        )}
                        <strong className="tabular-nums text-[#0F172A]">
                          {m.estimatedNetUsdc || m.amountUsdc} USDC{' '}
                          {t('netos', 'net')}
                        </strong>{' '}
                        {t(
                          'desde la custodia hacia la cuenta del prestador.',
                          'from escrow to the service provider account.'
                        )}
                      </p>

                      <details className="rounded-lg border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-2 text-xs">
                        <summary className="cursor-pointer font-semibold text-[#475569]">
                          {t(
                            'Opción en dos pasos: solo aprobar evidencia sin liberar fondos todavía',
                            'Two-step option: approve evidence now without releasing funds yet'
                          )}
                        </summary>
                        <p className="mt-1.5 text-[11px] text-[#64748B]">
                          {t(
                            'Si deseas registrar conformidad hoy y autorizar la salida del dinero después, puedes aprobar sin liberar:',
                            'If you want to record conformity today and release the payout separately later:'
                          )}
                        </p>
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() =>
                            void executeSignedSorobanFlow(
                              t(
                                `Registrando aprobación del Hito ${m.index + 1}...`,
                                `Recording Milestone ${m.index + 1} approval...`
                              ),
                              t(
                                `Hito ${m.index + 1} aprobado. Los fondos permanecen en custodia hasta que autorices su liberación.`,
                                `Milestone ${m.index + 1} approved. Funds remain protected in escrow until you release them.`
                              ),
                              { action: 'milestone_approve' },
                              m.index
                            )
                          }
                          data-testid={`approve-milestone-${m.index}-btn`}
                          className="mt-2 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAF9] disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#047857]" />
                          {t(
                            `Solo aprobar evidencia (mantener ${m.amountUsdc} USDC en custodia)`,
                            `Approve evidence only (keep ${m.amountUsdc} USDC in escrow)`
                          )}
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
                            t(
                              `Liberando ${m.amountUsdc} USDC del Hito ${m.index + 1}...`,
                              `Releasing ${m.amountUsdc} USDC for Milestone ${m.index + 1}...`
                            ),
                            t(
                              `Pago de ${m.amountUsdc} USDC liberado exitosamente al prestador.`,
                              `${m.amountUsdc} USDC payout released to provider.`
                            ),
                            { action: 'milestone_release' },
                            m.index
                          )
                        }
                        data-testid={`release-milestone-${m.index}-btn`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        {t(
                          `Liberar pago de ${m.amountUsdc} USDC (Hito ${m.index + 1})`,
                          `Release ${m.amountUsdc} USDC payout (Milestone ${m.index + 1})`
                        )}
                      </button>
                    </div>
                  )}

                  {mActions.clientTemporarilyBlockedReason ===
                    'agreement_in_dispute' && (
                    <div
                      data-testid={`client-release-paused-by-dispute-${m.index}`}
                      className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-xs"
                    >
                      <button
                        type="button"
                        disabled
                        className="inline-flex min-h-[40px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#FDE68A] bg-white/80 px-4 py-2 text-xs font-semibold text-[#92400E]"
                      >
                        <Scale className="h-3.5 w-3.5 shrink-0" />
                        {t(
                          'Aprobación y liberación en pausa por disputa activa',
                          'Approval & release paused during active dispute'
                        )}
                      </button>
                      <p className="mt-1.5 text-[11px] text-[#78350F]">
                        {t(
                          'Esta acción volverá a habilitarse en cuanto el árbitro resuelva el hito actualmente en disputa.',
                          'This action re-enables as soon as the arbitrator resolves the currently disputed milestone.'
                        )}
                      </p>
                    </div>
                  )}

                  {/* P2 — Off-Chain Bilateral Deadline Extension Request (`pending` milestones only!) + Official Dispute/Refund Drawer */}
                  {(mActions.canRequestExtension || mActions.canOpenDispute) && (
                      <div className="mt-4 flex flex-col gap-2">
                        {mActions.canRequestExtension && (
                          <details className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 text-xs">
                            <summary className="cursor-pointer font-semibold text-[#475569]">
                              {t(
                                'Solicitar prórroga de plazo en este hito (acuerdo bilateral)',
                                'Request deadline extension for this milestone (bilateral)'
                              )}
                            </summary>
                            <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                              <div>
                                <label
                                  htmlFor={`ext-date-${m.index}`}
                                  className="block text-[11px] font-semibold text-[#475569]"
                                >
                                  {t('Nueva fecha propuesta', 'Proposed date')}
                                </label>
                                <input
                                  id={`ext-date-${m.index}`}
                                  type="date"
                                  value={extDateByIdx[m.index] || ''}
                                  onChange={(e) =>
                                    setExtDateByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: e.target.value,
                                    }))
                                  }
                                  data-testid={`input-ext-date-${m.index}`}
                                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <label
                                  htmlFor={`ext-reason-${m.index}`}
                                  className="block text-[11px] font-semibold text-[#475569]"
                                >
                                  {t('Motivo', 'Reason')}
                                </label>
                                <input
                                  id={`ext-reason-${m.index}`}
                                  type="text"
                                  value={extReasonByIdx[m.index] || ''}
                                  onChange={(e) =>
                                    setExtReasonByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: e.target.value,
                                    }))
                                  }
                                  placeholder={t(
                                    'Ej: Reprogramación por clima o ajuste de alcance',
                                    'e.g., Weather reschedule or scope adjustment'
                                  )}
                                  data-testid={`input-ext-reason-${m.index}`}
                                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs"
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={
                                Boolean(actionBusy) ||
                                !(extDateByIdx[m.index] || '').trim() ||
                                (extReasonByIdx[m.index] || '').trim().length < 6
                              }
                              onClick={() =>
                                void executeOffChainSignedExtensionAction(
                                  t(
                                    'Registrando solicitud de prórroga...',
                                    'Submitting extension request...'
                                  ),
                                  t(
                                    'Solicitud de prórroga registrada. Queda pendiente de aceptación por la contraparte.',
                                    'Extension request recorded. Awaiting counterparty approval.'
                                  ),
                                  {
                                    action: 'request_extension',
                                    milestoneIndex: m.index,
                                    proposedDueDate: extDateByIdx[m.index],
                                    reason: extReasonByIdx[m.index],
                                  }
                                )
                              }
                              data-testid={`request-extension-${m.index}-btn`}
                              className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {t(
                                'Enviar solicitud de prórroga',
                                'Send extension request'
                              )}
                            </button>
                          </details>
                        )}

                        {mActions.canOpenDispute && (
                          <details className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs">
                            <summary className="cursor-pointer font-semibold text-[#92400E]">
                              {t(
                                'Abrir disputa formal o solicitar devolución oficial sobre este hito',
                                'Open formal dispute or request official refund on this milestone'
                              )}
                            </summary>
                            <p className="mt-1.5 text-[11px] leading-relaxed text-[#78350F]">
                              {t(
                                'En Trustless Work V2 el vencimiento de una fecha no devuelve fondos automáticamente ni permite retiros unilaterales sobre hitos pendientes: cualquier devolución o distribución parcial se tramita mediante disputa oficial (dispute_milestone + resolve_dispute por el árbitro designado).',
                                'In Trustless Work V2, a past due date never auto-refunds funds or allows unilateral withdrawals on unresolved milestones: any refund or split uses official dispute_milestone + resolve_dispute by the configured dispute_resolver.'
                              )}
                            </p>
                            <label
                              htmlFor={`dispute-reason-${m.index}`}
                              className="mt-2 block text-[11px] font-semibold text-[#475569]"
                            >
                              {t(
                                'Motivo (sin datos personales; se registra on-chain)',
                                'Reason (no personal data; anchored on-chain)'
                              )}
                            </label>
                            <input
                              id={`dispute-reason-${m.index}`}
                              type="text"
                              value={
                                disputeReason ||
                                t(
                                  'Solicitud formal de mediación sobre alcance/plazo.',
                                  'Formal mediation request regarding scope/deadline.'
                                )
                              }
                              onChange={(e) => setDisputeReason(e.target.value)}
                              className="mt-1 min-h-[40px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs"
                            />
                            <button
                              type="button"
                              disabled={Boolean(actionBusy)}
                              onClick={() =>
                                void executeSignedSorobanFlow(
                                  t(
                                    `Abriendo disputa sobre Hito ${m.index + 1}...`,
                                    `Opening dispute on Milestone ${m.index + 1}...`
                                  ),
                                  t(
                                    'Disputa registrada on-chain. Los fondos quedan protegidos hasta la resolución del árbitro.',
                                    'Dispute anchored on-chain. Funds remain locked until arbiter resolution.'
                                  ),
                                  {
                                    action: 'milestone_dispute',
                                    disputeReason:
                                      disputeReason ||
                                      'Formal dispute opened in TRAMA',
                                  },
                                  m.index
                                )
                              }
                              data-testid={`dispute-milestone-${m.index}-btn`}
                              className="mt-2 inline-flex min-h-[40px] items-center rounded-lg border border-[#B45309] bg-white px-3 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                            >
                              {t(
                                'Confirmar apertura de disputa',
                                'Confirm formal dispute'
                              )}
                            </button>
                          </details>
                        )}
                      </div>
                    )}

                  {m.status === 'resolved' && (
                    <div
                      data-testid={`resolved-milestone-summary-${m.index}`}
                      className="mt-4 space-y-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs"
                    >
                      <p className="flex items-center gap-1.5 font-bold text-[#047857]">
                        <Scale className="h-4 w-4 shrink-0" />
                        {t(
                          'Disputa resuelta on-chain · Fondos distribuidos',
                          'Dispute resolved on-chain · Funds distributed'
                        )}
                      </p>
                      {(m.resolvedClientNetUsdc || m.resolvedProviderNetUsdc) && (
                        <div className="grid gap-2 rounded-lg border border-[#A7F3D0] bg-white p-2.5 sm:grid-cols-2">
                          <div>
                            <span className="text-[11px] text-[#64748B]">
                              {t('Neto restituido al Contratante:', 'Net refunded to Client:')}
                            </span>
                            <p className="tabular-nums font-bold text-[#0F172A]">
                              {m.resolvedClientNetUsdc || '0.00'} USDC
                            </p>
                          </div>
                          <div>
                            <span className="text-[11px] text-[#64748B]">
                              {t('Neto pagado al Prestador:', 'Net paid to Provider:')}
                            </span>
                            <p className="tabular-nums font-bold text-[#047857]">
                              {m.resolvedProviderNetUsdc || '0.00'} USDC
                            </p>
                          </div>
                        </div>
                      )}
                      {m.resolutionReasonOffChain && (
                        <p className="text-[11px] text-[#065F46]">
                          <strong>
                            {t('Fundamento (off-chain):', 'Resolution rationale (off-chain):')}
                          </strong>{' '}
                          {m.resolutionReasonOffChain}
                        </p>
                      )}
                      {isGuidedDemoAgreement &&
                        activeGuidedDemo &&
                        activeGuidedDemo.activeRole === 'arbitrator' &&
                        milestones.some(
                          (other) =>
                            other.status !== 'released' &&
                            other.status !== 'resolved'
                        ) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[11px] font-semibold text-[#047857]">
                              {t(
                                'Continúa con los hitos restantes:',
                                'Continue with remaining milestones:'
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleGuidedDemoSwitchRole('client')
                              }
                              data-testid={`return-to-client-after-resolve-${m.index}`}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46]"
                            >
                              {t('Volver a Contratante', 'Return to Client')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleGuidedDemoSwitchRole('provider')
                              }
                              data-testid={`return-to-provider-after-resolve-${m.index}`}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#047857] bg-white px-3 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#F8FAF9]"
                            >
                              {t('Volver a Prestador', 'Return to Provider')}
                            </button>
                          </div>
                        )}
                    </div>
                  )}

                  {m.status === 'disputed' && !isArbiter && (
                    <div
                      data-testid={`disputed-milestone-callout-${m.index}`}
                      className="mt-4 space-y-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 font-bold text-[#92400E]">
                          <Scale className="h-4 w-4 shrink-0 text-[#92400E]" />
                          {t(
                            `Hito ${m.index + 1} en disputa · ${m.amountUsdc} USDC protegidos en custodia`,
                            `Milestone ${m.index + 1} in dispute · ${m.amountUsdc} USDC protected in escrow`
                          )}
                        </p>
                      </div>
                      <p className="leading-relaxed text-[#78350F]">
                        {t(
                          'Mientras la disputa esté abierta, ni el contratante ni el prestador pueden liberar unilateralmente estos fondos. La distribución corresponde exclusivamente al árbitro designado en el contrato.',
                          'While this dispute is active, neither the client nor the provider can unilaterally release these funds. Distribution authority belongs strictly to the contract’s designated arbitrator.'
                        )}
                      </p>
                      {m.disputeReason && (
                        <p className="rounded-lg border border-[#FDE68A] bg-white px-3 py-2 text-[11px] text-[#78350F]">
                          <strong>
                            {t('Motivo registrado:', 'Recorded reason:')}
                          </strong>{' '}
                          {m.disputeReason}
                        </p>
                      )}

                      {isGuidedDemoAgreement && activeGuidedDemo ? (
                        isLegacyTwoRoleGuidedDemo ? (
                          <button
                            type="button"
                            disabled={Boolean(actionBusy)}
                            onClick={() => void handleGuidedDemoReset()}
                            data-testid={`reset-legacy-demo-btn-${m.index}`}
                            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#B45309] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B45309]"
                          >
                            <RotateCcw className="h-4 w-4 shrink-0" />
                            {t(
                              'Reiniciar Demo con Árbitro habilitado',
                              'Reset Demo with Arbitrator enabled'
                            )}
                          </button>
                        ) : (
                          <div className="pt-1">
                            <button
                              type="button"
                              disabled={Boolean(actionBusy)}
                              onClick={() =>
                                void handleGuidedDemoSwitchRole('arbitrator')
                              }
                              data-testid={`resolve-as-arbitrator-cta-${m.index}`}
                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#065F46] sm:w-auto sm:text-sm"
                            >
                              <Scale className="h-4 w-4 shrink-0" />
                              {t(
                                'Resolver como árbitro',
                                'Resolve as arbitrator'
                              )}
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="space-y-2 pt-1">
                          <p className="text-[11px] font-semibold text-[#92400E]">
                            {isAdvancedView
                              ? t(
                                  `Siguiente paso: comparte este acuerdo con la cuenta árbitro designada (${
                                    effectiveArbiterAddress
                                      ? shortHash(effectiveArbiterAddress, 8, 6)
                                      : 'dispute_resolver'
                                  }) para que ingrese con su Passkey o billetera y firme la distribución.`,
                                  `Next step: share this agreement with the designated arbitrator account (${
                                    effectiveArbiterAddress
                                      ? shortHash(effectiveArbiterAddress, 8, 6)
                                      : 'dispute_resolver'
                                  }) so they can sign in with their Passkey or wallet and execute the distribution.`
                                )
                              : t(
                                  'Siguiente paso: comparte el enlace de este acuerdo con la persona mediadora designada para que ingrese con su cuenta y resuelva el reparto o devolución del dinero protegido.',
                                  'Next step: share this agreement link with the designated mediator so they can sign in with their account and resolve the payout or refund.'
                                )}
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleCopyShareLink()}
                            data-testid="copy-mediator-link-btn"
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#B45309] bg-white px-3 py-1.5 text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                          >
                            {copiedLink ? (
                              <>
                                <Check className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                                {t('Enlace copiado', 'Link copied')}
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 shrink-0" />
                                {t(
                                  'Copiar enlace para la persona mediadora',
                                  'Copy link for designated mediator'
                                )}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {mActions.canArbiterResolve &&
                    (() => {
                      const milestoneTotalStroops = parseUsdcToStroops(
                        m.amountUsdc
                      );
                      const activeMode =
                        resolveModeByIdx[m.index] || 'partial_split';
                      const defaultHalfClientStroops =
                        milestoneTotalStroops / 2n;
                      const defaultHalfProviderStroops =
                        milestoneTotalStroops - defaultHalfClientStroops;

                      let clientInputUsdc =
                        resolveClientUsdcByIdx[m.index] ??
                        (activeMode === 'refund_client'
                          ? m.amountUsdc
                          : activeMode === 'pay_provider'
                            ? '0.00'
                            : formatExactStroopsToUsdc(
                                defaultHalfClientStroops
                              ));
                      let providerInputUsdc =
                        resolveProviderUsdcByIdx[m.index] ??
                        (activeMode === 'refund_client'
                          ? '0.00'
                          : activeMode === 'pay_provider'
                            ? m.amountUsdc
                            : formatExactStroopsToUsdc(
                                defaultHalfProviderStroops
                              ));

                      if (activeMode === 'refund_client') {
                        clientInputUsdc = m.amountUsdc;
                        providerInputUsdc = '0.00';
                      } else if (activeMode === 'pay_provider') {
                        clientInputUsdc = '0.00';
                        providerInputUsdc = m.amountUsdc;
                      }

                      const applyClientStroops = (
                        nextClientStroops: bigint,
                        nextMode:
                          | 'refund_client'
                          | 'pay_provider'
                          | 'partial_split'
                      ) => {
                        const clamped =
                          nextClientStroops < 0n
                            ? 0n
                            : nextClientStroops > milestoneTotalStroops
                              ? milestoneTotalStroops
                              : nextClientStroops;
                        const comp = milestoneTotalStroops - clamped;
                        const pctNum =
                          Number((clamped * 10000n) / milestoneTotalStroops) /
                          100;
                        setResolveModeByIdx((prev) => ({
                          ...prev,
                          [m.index]: nextMode,
                        }));
                        setResolveClientPctByIdx((prev) => ({
                          ...prev,
                          [m.index]: String(pctNum),
                        }));
                        setResolveClientUsdcByIdx((prev) => ({
                          ...prev,
                          [m.index]:
                            clamped === 0n
                              ? '0.00'
                              : formatExactStroopsToUsdc(clamped),
                        }));
                        setResolveProviderUsdcByIdx((prev) => ({
                          ...prev,
                          [m.index]:
                            comp === 0n
                              ? '0.00'
                              : formatExactStroopsToUsdc(comp),
                        }));
                      };

                      const candidateDistributions: Array<{
                        recipientAddress: string;
                        amountUsdc: string;
                      }> = [];
                      if (
                        clientInputUsdc.trim() !== '' &&
                        Number(clientInputUsdc) > 0
                      ) {
                        candidateDistributions.push({
                          recipientAddress: agreement.clientAddress,
                          amountUsdc: clientInputUsdc.trim(),
                        });
                      }
                      if (
                        agreement.providerAddress &&
                        providerInputUsdc.trim() !== '' &&
                        Number(providerInputUsdc) > 0
                      ) {
                        candidateDistributions.push({
                          recipientAddress: agreement.providerAddress,
                          amountUsdc: providerInputUsdc.trim(),
                        });
                      }

                      let liveBreakdown: DisputeResolutionBreakdown | null =
                        null;
                      let breakdownValidationError: string | null = null;
                      try {
                        liveBreakdown = calculateDisputeResolutionBreakdown({
                          milestoneAmountUsdc: m.amountUsdc,
                          clientAddress: agreement.clientAddress,
                          providerAddress: agreement.providerAddress,
                          distributions: candidateDistributions,
                          platformFeeBps: agreement.platformFeeBps ?? 0,
                        });
                      } catch (err) {
                        breakdownValidationError =
                          err instanceof Error
                            ? err.message
                            : t(
                                'Verifica que los montos sumen exactamente el total en disputa.',
                                'Ensure amounts sum to the exact disputed milestone balance.'
                              );
                      }

                      const currentClientPct = liveBreakdown
                        ? Math.round(
                            Number(
                              (liveBreakdown.clientGrossStroops * 10000n) /
                                milestoneTotalStroops
                            ) / 100
                          )
                        : Number(resolveClientPctByIdx[m.index] ?? '50') || 50;
                      const currentProviderPct = Math.max(
                        0,
                        Math.round((100 - currentClientPct) * 100) / 100
                      );

                      const resolutionNote =
                        resolveReasonByIdx[m.index] ??
                        (locale === 'en'
                          ? `Resolution determined after reviewing submitted Milestone ${m.index + 1} scope and evidence.`
                          : `Resolución determinada tras revisar el alcance comprometido y las evidencias del Hito ${m.index + 1}.`);

                      const otherMilestonesSummary = milestones
                        .filter((other) => other.index !== m.index)
                        .map((other) =>
                          t(
                            `Hito ${other.index + 1} (${other.amountUsdc} USDC): ${other.status}`,
                            `Milestone ${other.index + 1} (${other.amountUsdc} USDC): ${other.status}`
                          )
                        )
                        .join(' · ');

                      return (
                        <div
                          data-testid={`arbitrator-resolution-panel-${m.index}`}
                          className="mt-5 space-y-4 rounded-2xl border-2 border-[#047857]/40 bg-[#F8FAF9] p-4 sm:p-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#047857]">
                              <Scale className="h-4 w-4 shrink-0" />
                              {t(
                                `Panel de Resolución de Disputa · Hito ${m.index + 1}`,
                                `Dispute Resolution Panel · Milestone ${m.index + 1}`
                              )}
                            </p>
                            <span className="tabular-nums rounded-full border border-[#A7F3D0] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                              {t('Monto protegido:', 'Protected balance:')}{' '}
                              {m.amountUsdc} USDC
                            </span>
                          </div>

                          {/* Context Summary: Agreement, Scope, Dispute Reason, Evidence, Parties & Other Milestones */}
                          <div className="grid gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-xs sm:grid-cols-2">
                            <div>
                              <span className="text-[11px] font-semibold text-[#64748B]">
                                {t('Acuerdo e hito en disputa:', 'Agreement & disputed milestone:')}
                              </span>
                              <p className="mt-0.5 font-semibold text-[#0F172A]">
                                {agreement.title} ({agreement.engagementId})
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                {t(`Hito ${m.index + 1}:`, `Milestone ${m.index + 1}:`)}{' '}
                                {m.title} — {m.description}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold text-[#64748B]">
                                {t('Partes y estado de otros hitos:', 'Parties & remaining milestones:')}
                              </span>
                              <p className="mt-0.5 text-[11px] text-[#0F172A]">
                                <strong>{t('Contratante:', 'Client:')}</strong>{' '}
                                {agreement.clientLabel} (
                                {shortHash(agreement.clientAddress, 6, 4)})
                              </p>
                              <p className="text-[11px] text-[#0F172A]">
                                <strong>{t('Prestador:', 'Provider:')}</strong>{' '}
                                {agreement.providerLabel} (
                                {agreement.providerAddress
                                  ? shortHash(agreement.providerAddress, 6, 4)
                                  : '—'}
                                )
                              </p>
                              {otherMilestonesSummary && (
                                <p className="mt-1 text-[10px] text-[#64748B]">
                                  {otherMilestonesSummary}
                                </p>
                              )}
                            </div>
                            <div className="sm:col-span-2 border-t border-[#F1F5F9] pt-2 text-[11px]">
                              <p className="text-[#78350F]">
                                <strong>
                                  {t('Motivo de la disputa:', 'Dispute reason:')}
                                </strong>{' '}
                                {m.disputeReason ||
                                  t(
                                    'Disputa abierta formalmente en el contrato.',
                                    'Formal dispute opened on-chain.'
                                  )}
                              </p>
                              <p className="mt-0.5 text-[#475569]">
                                <strong>
                                  {t('Evidencia presentada:', 'Submitted evidence:')}
                                </strong>{' '}
                                {milestoneEvidence
                                  ? `${milestoneEvidence.summary} (${milestoneEvidence.sha256Commitment})`
                                  : t(
                                      'Sin evidencia registrada en este hito antes de la disputa.',
                                      'No deliverable evidence submitted prior to dispute.'
                                    )}
                              </p>
                            </div>
                          </div>

                          {/* 3 Resolution Presets (`Option A`, `Option C 50/50`, `Option B`) */}
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                              {t(
                                '1. Selecciona la modalidad de distribución',
                                '1. Choose distribution mode'
                              )}
                            </p>
                            <div className="mt-2 grid gap-2 sm:grid-cols-3">
                              <button
                                type="button"
                                aria-pressed={activeMode === 'refund_client'}
                                onClick={() =>
                                  applyClientStroops(
                                    milestoneTotalStroops,
                                    'refund_client'
                                  )
                                }
                                data-testid={`preset-refund-client-${m.index}`}
                                className={`min-h-[44px] rounded-xl border p-2.5 text-left text-xs transition ${
                                  activeMode === 'refund_client'
                                    ? 'border-[#047857] bg-[#ECFDF5] font-bold text-[#047857]'
                                    : 'border-[#E2E8F0] bg-white font-semibold text-[#0F172A] hover:border-[#047857]'
                                }`}
                              >
                                <span className="block">
                                  {t(
                                    'Opción A · Devolución total',
                                    'Option A · Full refund'
                                  )}
                                </span>
                                <span className="text-[11px] font-normal text-[#475569]">
                                  100% {t('Contratante', 'Client')} ({m.amountUsdc}{' '}
                                  USDC)
                                </span>
                              </button>

                              <button
                                type="button"
                                aria-pressed={activeMode === 'partial_split'}
                                onClick={() =>
                                  applyClientStroops(
                                    defaultHalfClientStroops,
                                    'partial_split'
                                  )
                                }
                                data-testid={`preset-split-5050-${m.index}`}
                                className={`min-h-[44px] rounded-xl border p-2.5 text-left text-xs transition ${
                                  activeMode === 'partial_split'
                                    ? 'border-[#047857] bg-[#ECFDF5] font-bold text-[#047857]'
                                    : 'border-[#E2E8F0] bg-white font-semibold text-[#0F172A] hover:border-[#047857]'
                                }`}
                              >
                                <span className="block">
                                  {t(
                                    'Opción C · División parcial (50/50)',
                                    'Option C · Partial split (50/50)'
                                  )}
                                </span>
                                <span className="text-[11px] font-normal text-[#475569]">
                                  {t(
                                    'Porcentajes o montos editables',
                                    'Editable % or exact USDC amounts'
                                  )}
                                </span>
                              </button>

                              <button
                                type="button"
                                aria-pressed={activeMode === 'pay_provider'}
                                onClick={() =>
                                  applyClientStroops(0n, 'pay_provider')
                                }
                                data-testid={`preset-pay-provider-${m.index}`}
                                className={`min-h-[44px] rounded-xl border p-2.5 text-left text-xs transition ${
                                  activeMode === 'pay_provider'
                                    ? 'border-[#047857] bg-[#ECFDF5] font-bold text-[#047857]'
                                    : 'border-[#E2E8F0] bg-white font-semibold text-[#0F172A] hover:border-[#047857]'
                                }`}
                              >
                                <span className="block">
                                  {t(
                                    'Opción B · Pago total',
                                    'Option B · Full payout'
                                  )}
                                </span>
                                <span className="text-[11px] font-normal text-[#475569]">
                                  100% {t('Prestador', 'Provider')} ({m.amountUsdc}{' '}
                                  USDC)
                                </span>
                              </button>
                            </div>
                          </div>

                          {/* Visual Distribution Bar + Slider + Editable % and Stroop-Exact USDC Inputs */}
                          <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="text-[#0F172A]">
                                {t('Contratante:', 'Client:')} {currentClientPct}%
                              </span>
                              <span className="text-[#047857]">
                                {t('Prestador:', 'Provider:')}{' '}
                                {currentProviderPct}%
                              </span>
                            </div>
                            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="bg-[#0F172A] transition-all"
                                style={{ width: `${currentClientPct}%` }}
                              />
                              <div
                                className="bg-[#047857] transition-all"
                                style={{ width: `${currentProviderPct}%` }}
                              />
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              aria-label={t(
                                'Porcentaje asignado al contratante',
                                'Percentage allocated to client'
                              )}
                              value={Math.round(currentClientPct)}
                              onChange={(e) => {
                                const pct = Math.min(
                                  100,
                                  Math.max(0, Number(e.target.value) || 0)
                                );
                                const cStroops =
                                  (milestoneTotalStroops * BigInt(pct)) / 100n;
                                applyClientStroops(
                                  cStroops,
                                  pct === 100
                                    ? 'refund_client'
                                    : pct === 0
                                      ? 'pay_provider'
                                      : 'partial_split'
                                );
                              }}
                              data-testid={`resolve-slider-${m.index}`}
                              className="w-full accent-[#059669]"
                            />

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label
                                  htmlFor={`resolve-client-usdc-${m.index}`}
                                  className="block text-[11px] font-semibold text-[#475569]"
                                >
                                  {t(
                                    'Monto bruto al Contratante (USDC, hasta 7 decimales)',
                                    'Gross USDC to Client (up to 7 decimals)'
                                  )}
                                </label>
                                <input
                                  id={`resolve-client-usdc-${m.index}`}
                                  type="text"
                                  inputMode="decimal"
                                  value={clientInputUsdc}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setResolveModeByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: 'partial_split',
                                    }));
                                    setResolveClientUsdcByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: val,
                                    }));
                                    try {
                                      const cSt =
                                        val.trim() === '0' ||
                                        val.trim() === '0.00'
                                          ? 0n
                                          : parseUsdcToStroops(val);
                                      if (cSt <= milestoneTotalStroops) {
                                        const rem = milestoneTotalStroops - cSt;
                                        setResolveProviderUsdcByIdx((prev) => ({
                                          ...prev,
                                          [m.index]:
                                            rem === 0n
                                              ? '0.00'
                                              : formatExactStroopsToUsdc(rem),
                                        }));
                                      }
                                    } catch {
                                      // let live validation banner surface precision/sum errors
                                    }
                                  }}
                                  data-testid={`input-resolve-client-usdc-${m.index}`}
                                  className="tabular-nums mt-1 min-h-[40px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A]"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor={`resolve-provider-usdc-${m.index}`}
                                  className="block text-[11px] font-semibold text-[#475569]"
                                >
                                  {t(
                                    'Monto bruto al Prestador (USDC, hasta 7 decimales)',
                                    'Gross USDC to Provider (up to 7 decimals)'
                                  )}
                                </label>
                                <input
                                  id={`resolve-provider-usdc-${m.index}`}
                                  type="text"
                                  inputMode="decimal"
                                  value={providerInputUsdc}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setResolveModeByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: 'partial_split',
                                    }));
                                    setResolveProviderUsdcByIdx((prev) => ({
                                      ...prev,
                                      [m.index]: val,
                                    }));
                                    try {
                                      const pSt =
                                        val.trim() === '0' ||
                                        val.trim() === '0.00'
                                          ? 0n
                                          : parseUsdcToStroops(val);
                                      if (pSt <= milestoneTotalStroops) {
                                        const rem = milestoneTotalStroops - pSt;
                                        setResolveClientUsdcByIdx((prev) => ({
                                          ...prev,
                                          [m.index]:
                                            rem === 0n
                                              ? '0.00'
                                              : formatExactStroopsToUsdc(rem),
                                        }));
                                      }
                                    } catch {
                                      // let live validation banner surface precision/sum errors
                                    }
                                  }}
                                  data-testid={`input-resolve-provider-usdc-${m.index}`}
                                  className="tabular-nums mt-1 min-h-[40px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A]"
                                />
                              </div>
                            </div>

                            {breakdownValidationError ? (
                              <p
                                role="alert"
                                data-testid={`resolve-validation-error-${m.index}`}
                                className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] font-semibold text-red-700"
                              >
                                {breakdownValidationError}
                              </p>
                            ) : (
                              liveBreakdown && (
                                <div
                                  data-testid={`resolve-net-preview-${m.index}`}
                                  className="grid gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-[11px] sm:grid-cols-3"
                                >
                                  <div>
                                    <span className="text-[#475569]">
                                      {t('Neto Contratante:', 'Net to Client:')}
                                    </span>
                                    <p className="tabular-nums font-bold text-[#0F172A]">
                                      {liveBreakdown.clientNetUsdc} USDC
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-[#475569]">
                                      {t('Neto Prestador:', 'Net to Provider:')}
                                    </span>
                                    <p className="tabular-nums font-bold text-[#047857]">
                                      {liveBreakdown.providerNetUsdc} USDC
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-[#475569]">
                                      {activePlatformFeeBps > 0
                                        ? t(
                                            `Comisiones 0.3% TW + ${data?.feePolicy?.platformFeePercentLabel || `${activePlatformFeeBps / 100}%`} parámetro:`,
                                            `0.3% TW + ${data?.feePolicy?.platformFeePercentLabel || `${activePlatformFeeBps / 100}%`} param fees:`
                                          )
                                        : t(
                                            'Comisión 0.3% TW · 0% TRAMA:',
                                            '0.3% TW fee · 0% TRAMA:'
                                          )}
                                    </span>
                                    <p className="tabular-nums font-semibold text-[#475569]">
                                      {liveBreakdown.totalCombinedFeeUsdc} USDC
                                    </p>
                                  </div>
                                </div>
                              )
                            )}
                          </div>

                          {/* Off-Chain Resolution Rationale + Explicit Off-Chain vs On-Chain Distinction */}
                          <div className="space-y-2">
                            <label
                              htmlFor={`resolve-reason-${m.index}`}
                              className="block text-[11px] font-bold text-[#0F172A]"
                            >
                              {t(
                                '2. Fundamento de la resolución (almacenado solo off-chain)',
                                '2. Resolution rationale (stored strictly off-chain)'
                              )}
                            </label>
                            <textarea
                              id={`resolve-reason-${m.index}`}
                              rows={2}
                              value={resolutionNote}
                              onChange={(e) =>
                                setResolveReasonByIdx((prev) => ({
                                  ...prev,
                                  [m.index]: e.target.value,
                                }))
                              }
                              data-testid={`input-resolve-reason-${m.index}`}
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A]"
                            />
                            <div className="grid gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-[10px] text-[#475569] sm:grid-cols-2">
                              <div>
                                <strong className="text-[#0F172A]">
                                  {t(
                                    'Privado off-chain (PostgreSQL):',
                                    'Private off-chain (PostgreSQL):'
                                  )}
                                </strong>{' '}
                                {t(
                                  'Tu fundamento escrito jamás se publica en la blockchain pública (cero PII en Stellar).',
                                  'Your written rationale is never published to the public blockchain (zero PII on Stellar).'
                                )}
                              </div>
                              <div>
                                <strong className="text-[#047857]">
                                  {t(
                                    'Verificable on-chain (Stellar Testnet):',
                                    'Verifiable on-chain (Stellar Testnet):'
                                  )}
                                </strong>{' '}
                                {t(
                                  'Operación oficial resolve_dispute, firma del dispute_resolver y transferencia exacta de USDC.',
                                  'Official resolve_dispute call, dispute_resolver signature, and exact USDC transfers.'
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={
                              Boolean(actionBusy) ||
                              !liveBreakdown ||
                              Boolean(breakdownValidationError)
                            }
                            onClick={() => {
                              if (!liveBreakdown) return;
                              void executeSignedSorobanFlow(
                                t(
                                  `Ejecutando resolución arbitral sobre Hito ${m.index + 1} en Stellar Testnet...`,
                                  `Executing arbitral resolution on Milestone ${m.index + 1} on Stellar Testnet...`
                                ),
                                t(
                                  `Disputa del Hito ${m.index + 1} resuelta y fondos distribuidos on-chain en Stellar Testnet.`,
                                  `Milestone ${m.index + 1} dispute resolved and funds distributed on-chain on Stellar Testnet.`
                                ),
                                {
                                  action: 'dispute_resolve',
                                  distributions:
                                    liveBreakdown.canonicalDistributions,
                                  resolutionReasonOffChain: resolutionNote,
                                },
                                m.index
                              );
                            }}
                            data-testid={`confirm-resolve-dispute-${m.index}-btn`}
                            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#047857] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#065F46] disabled:opacity-50 sm:text-sm"
                          >
                            <Scale className="h-4 w-4 shrink-0" />
                            {t(
                              `Revisar resumen y resolver disputa (${m.amountUsdc} USDC)`,
                              `Review summary & resolve dispute (${m.amountUsdc} USDC)`
                            )}
                          </button>
                        </div>
                      );
                    })()}
                </div>
              );
            })}
          </div>

          {/* Right 4 Cols: Scope, Participants, FX/Koywe Clarity & Compact Receipts */}
          <aside className="min-w-0 space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                {t('Alcance y participantes', 'Scope & participants')}
              </h3>
              <p className="mt-2 break-words text-xs leading-relaxed text-[#475569]">
                {agreement.serviceScope}
              </p>

              <dl className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4 text-xs">
                <div>
                  <dt className="font-semibold text-[#475569]">
                    {t(
                      'Contratante (Deposita, aprueba y libera)',
                      'Client (Funds, approves & releases)'
                    )}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">
                    {agreement.clientLabel}
                  </dd>
                  {(isAdvancedView || isClientPending) && (
                    <dd className="font-mono text-[11px] text-[#475569]">
                      {isClientPending
                        ? t('Pendiente de aceptación', 'Pending acceptance')
                        : shortHash(agreement.clientAddress, 8, 6)}
                    </dd>
                  )}
                </div>

                <div>
                  <dt className="font-semibold text-[#475569]">
                    {t(
                      'Prestador (Cumple hitos y recibe pago)',
                      'Provider (Delivers & receives payouts)'
                    )}
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#0F172A]">
                    {agreement.providerLabel}
                  </dd>
                  {(isAdvancedView || !agreement.providerAddress) && (
                    <dd className="font-mono text-[11px] text-[#475569]">
                      {agreement.providerAddress
                        ? shortHash(agreement.providerAddress, 8, 6)
                        : t('Pendiente de aceptación', 'Pending acceptance')}
                    </dd>
                  )}
                </div>

                <div>
                  <dt className="inline-flex items-center gap-1 font-semibold text-[#475569]">
                    <Scale className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                    {isAdvancedView
                      ? t(
                          'Resolución de disputas (No custodial)',
                          'Non-custodial dispute resolution'
                        )
                      : t('Mediación ante desacuerdos', 'Dispute mediation')}
                  </dt>
                  <dd className="mt-0.5 text-[11px] text-[#475569]">
                    {isAdvancedView
                      ? agreement.arbiterAddress
                        ? `${t('Árbitro designado:', 'Designated arbiter:')} ${shortHash(
                            agreement.arbiterAddress,
                            8,
                            6
                          )}`
                        : agreement.escrowResolverAddress
                          ? `${t('Mediador Testnet:', 'Testnet mediator:')} ${shortHash(
                              agreement.escrowResolverAddress,
                              8,
                              6
                            )}`
                          : t(
                              'Rol dispute_resolver oficial Trustless Work V2 (solo actúa ante disputa abierta).',
                              'Official Trustless Work V2 dispute_resolver role (acts strictly upon formal dispute).'
                            )
                      : agreement.arbiterAddress
                        ? t(
                            'Persona mediadora externa acordada (solo interviene si se abre una disputa).',
                            'Agreed external mediator (acts strictly if a dispute is opened).'
                          )
                        : t(
                            'Mediador independiente de práctica (solo interviene si alguna parte abre una disputa).',
                            'Independent practice mediator (acts strictly if either party opens a dispute).'
                          )}
                  </dd>
                </div>

                {agreement.escrowContractId && isAdvancedView && (
                  <div>
                    <dt className="font-semibold text-[#475569]">
                      {t(
                        'Contrato oficial Trustless Work V2',
                        'Official Trustless Work V2 Contract'
                      )}
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-[11px] text-[#047857]">
                      {shortHash(agreement.escrowContractId, 10, 8)}
                    </dd>
                    {agreement.trustlessWorkViewerUrl && (
                      <dd className="mt-1.5">
                        <a
                          href={agreement.trustlessWorkViewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          data-testid="sidebar-tw-viewer-link"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] hover:underline"
                        >
                          {t(
                            'Auditar en Trustless Work Viewer',
                            'Audit on Trustless Work Viewer'
                          )}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </dd>
                    )}
                  </div>
                )}

                {data.feePolicy && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3">
                    <dt className="font-semibold text-[#0F172A]">
                      {t(
                        'Comisiones transparentes y monto neto',
                        'Transparent fees & estimated net payout'
                      )}
                    </dt>
                    <dd className="mt-1 text-[11px] leading-relaxed text-[#475569]">
                      {t('Protocolo de custodia:', 'Escrow protocol:')}{' '}
                      <strong>{data.feePolicy.protocolFeePercentLabel}</strong> (
                      {data.feePolicy.protocolFeeTotalUsdc} USDC) ·{' '}
                      {data.feePolicy.platformFeeBps > 0 ? (
                        activeFeeRegime ===
                        'historical_stellar_chile_v020_baseline' ? (
                          <>
                            {t(
                              'Parámetro histórico Stellar Chile (v0.2.0-testnet):',
                              'Historical Stellar Chile parameter (v0.2.0-testnet):'
                            )}{' '}
                            <strong>
                              {data.feePolicy.platformFeePercentLabel}
                            </strong>{' '}
                            ({data.feePolicy.platformFeeTotalUsdc} USDC).
                          </>
                        ) : (
                          <>
                            {t(
                              'Parámetro configurable de prueba TRAMA:',
                              'Configurable TRAMA test parameter:'
                            )}{' '}
                            <strong>
                              {data.feePolicy.platformFeePercentLabel}
                            </strong>{' '}
                            ({data.feePolicy.platformFeeTotalUsdc} USDC).
                          </>
                        )
                      ) : (
                        <>
                          {t('Comisión TRAMA:', 'TRAMA fee:')}{' '}
                          <strong>0%</strong> (0.00 USDC).
                        </>
                      )}
                    </dd>
                    {activeFeeRegime ===
                      'historical_stellar_chile_v020_baseline' && (
                      <dd className="mt-1 text-[10px] leading-relaxed text-[#475569]">
                        {t(
                          'Registro histórico preservado sin alteración: las nuevas operaciones en Full Orbit aplican 0% de comisión TRAMA.',
                          'Historical record preserved unaltered: new Full Orbit operations apply a 0% TRAMA fee.'
                        )}
                      </dd>
                    )}
                    <dd className="tabular-nums mt-1 text-[11px] font-semibold text-[#047857]">
                      {t(
                        'Neto total estimado prestador:',
                        'Total estimated net to provider:'
                      )}{' '}
                      {data.feePolicy.estimatedNetProviderTotalUsdc} USDC
                    </dd>
                    <dd className="mt-1 text-[10px] font-medium text-[#047857]">
                      {t(
                        '✓ Costo de red cubierto por TRAMA ($0).',
                        '✓ Network processing cost covered by TRAMA ($0).'
                      )}
                    </dd>
                  </div>
                )}

                {/* Reference Currency vs USDC Clarity Box */}
                {activeQuote && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-3 text-[11px] text-[#475569]">
                    <p className="flex items-center gap-1 font-semibold text-[#0F172A]">
                      <Info className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                      {t(
                        `Moneda referencial (${currency}) vs. USDC`,
                        `Reference currency (${currency}) vs. USDC`
                      )}
                    </p>
                    <p className="tabular-nums mt-1">
                      1 USDC ≈ {currencyMeta.symbol}
                      {activeQuote.unitsPerUsd.toLocaleString(
                        currencyMeta.localeFormat,
                        {
                          minimumFractionDigits: currencyMeta.decimals,
                          maximumFractionDigits: currencyMeta.decimals,
                        }
                      )}{' '}
                      {currency}
                      {isAdvancedView
                        ? ` (${activeQuote.source.split(' ')[0]} · ${new Date(
                            activeQuote.updatedAtIso
                          ).toLocaleDateString(
                            locale === 'en' ? 'en-US' : 'es-CL'
                          )})`
                        : ''}
                      .
                    </p>
                    <p className="mt-1 text-[10px] text-[#475569]">
                      {isAdvancedView
                        ? t(
                            'Referencia informativa (no cotización bancaria garantizada). Conversión fiduciaria Koywe Crypto API desacoplada vía RampPort (pendiente credenciales Sandbox).',
                            'Informative reference only (not a guaranteed bank quote). Koywe Crypto API fiat ramp decoupled behind RampPort (pending Sandbox credentials).'
                          )
                        : t(
                            'Equivalencia orientativa de referencia. Los pagos protegidos se liquidan siempre en dólares digitales (USDC).',
                            'Informative local currency reference. Protected payouts always settle in digital dollars (USDC).'
                          )}
                    </p>
                  </div>
                )}

                {!isAdvancedView && (
                  <button
                    type="button"
                    onClick={() => setViewMode('advanced')}
                    data-testid="switch-to-advanced-audit-btn"
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#047857] hover:bg-white"
                  >
                    <Code2 className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
                    {t(
                      'Ver contrato y auditoría blockchain →',
                      'View contract & blockchain audit →'
                    )}
                  </button>
                )}
              </dl>
            </div>

            {/* Compact Verifiable Receipts Card */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold text-[#0F172A]">
                  {t('Comprobantes verificables', 'Verifiable receipts')}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('comprobantes')}
                  className="text-xs font-semibold text-[#047857] hover:underline"
                >
                  {t(
                    `Ver detalle (${transactions.length})`,
                    `View all (${transactions.length})`
                  )}
                </button>
              </div>

              {transactions.length === 0 ? (
                <p className="mt-3 text-xs text-[#475569]">
                  {t(
                    'Los comprobantes aparecerán aquí en cuanto se deposite el dinero protegido.',
                    'Receipts will appear here as soon as protected funds are deposited.'
                  )}
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#E2E8F0]">
                  {transactions.slice(-4).map((tx) => (
                    <div key={tx.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#0F172A]">
                          {opLabels[tx.operationType] || tx.operationType}
                        </span>
                        {tx.amountUsdc && (
                          <span className="tabular-nums shrink-0 font-bold text-[#047857]">
                            {tx.amountUsdc} USDC
                          </span>
                        )}
                      </div>
                      {isAdvancedView ? (
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#475569]">
                          <span>Ledger #{tx.ledger}</span>
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[#047857] hover:underline"
                          >
                            {shortHash(tx.txHash, 6, 4)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-[#475569]">
                          {new Date(tx.createdAt).toLocaleDateString(
                            locale === 'en' ? 'en-US' : 'es-CL'
                          )}{' '}
                          · {t('Confirmado', 'Confirmed')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Full Verifiable Receipts, Evidence Integrity & Live On-Chain Audit View */
        <div
          id="tabpanel-comprobantes"
          role="tabpanel"
          aria-labelledby="tab-btn-comprobantes"
          className="space-y-6"
          data-testid="receipts-audit-view"
        >
          {!isAdvancedView && (
            <div
              data-testid="receipts-simple-mode-banner"
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#CBD5E1] bg-[#F8FAF9] p-4 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-xs font-bold text-[#0F172A]">
                  {t(
                    'Estás viendo el resumen claro de comprobantes (Modo Simple)',
                    'Viewing clean payment & fulfillment receipts (Simple Mode)'
                  )}
                </p>
                <p className="mt-0.5 text-xs text-[#475569]">
                  {t(
                    'Si eres evaluador técnico o deseas inspeccionar hashes SHA-256, Ledgers, Stellar Expert y consultas en vivo a Soroban RPC, activa la vista de auditoría.',
                    'If you are a technical judge or want to inspect raw SHA-256 hashes, Ledgers, Stellar Expert, and live Soroban RPC queries, switch to Audit view.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('advanced')}
                data-testid="receipts-enable-advanced-btn"
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
              >
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                {t('Activar Auditoría · Web3', 'Enable Audit · Web3')}
              </button>
            </div>
          )}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-bold text-[#0F172A]">
                  {t(
                    'Auditoría y trazabilidad verificable',
                    'Audit & verifiable on-chain traceability'
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {t(
                    'Todos los comprobantes se persisten en PostgreSQL para conservar la trazabilidad más allá de la ventana de 7 días de Stellar RPC.',
                    'All receipts are persisted immediately in PostgreSQL so audit evidence survives beyond the 7-day Stellar RPC retention window.'
                  )}
                </p>
              </div>
              {agreement.escrowContractId && (
                <div className="flex flex-wrap items-center gap-2">
                  {settlementSummary.canIssueCertificate && (
                    <button
                      type="button"
                      onClick={() => setCertificateOpen(true)}
                      data-testid="audit-open-certificate-btn"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                      {t(
                        'Comprobante digital (PDF / JSON)',
                        'Digital certificate (PDF / JSON)'
                      )}
                    </button>
                  )}
                  {isAdvancedView && agreement.trustlessWorkViewerUrl && (
                    <a
                      href={agreement.trustlessWorkViewerUrl}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="audit-tw-viewer-btn"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#047857]"
                    >
                      Trustless Work Viewer
                      <ExternalLink className="h-3.5 w-3.5 text-[#047857]" />
                    </a>
                  )}
                  {isAdvancedView && (
                    <button
                      type="button"
                      disabled={verifyingChain}
                      onClick={() => void handleVerifyLiveOnChain()}
                      data-testid="verify-live-onchain-btn"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#047857] hover:bg-[#D1FAE5]"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          verifyingChain ? 'animate-spin' : ''
                        }`}
                      />
                      {t(
                        'Consultar contrato en vivo (Stellar RPC)',
                        'Query live contract (Stellar RPC)'
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>

            {isAdvancedView && (
              <div className="mt-4 grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-[#475569]">
                    {t(
                      'Huella criptográfica del acuerdo (Cero PII on-chain):',
                      'Agreement cryptographic commitment (Zero PII on-chain):'
                    )}
                  </span>
                  <p className="mt-1 break-all font-mono text-[11px] text-[#0F172A]">
                    {agreement.agreementCommitmentHash}
                  </p>
                </div>
                <div>
                  <span className="font-semibold text-[#475569]">
                    {t(
                      'Contrato Soroban (Trustless Work Multi-Release V2):',
                      'Soroban Contract (Trustless Work Multi-Release V2):'
                    )}
                  </span>
                  <p className="mt-1 break-all font-mono text-[11px] text-[#047857]">
                    {agreement.escrowContractId ||
                      t('Aún no desplegado', 'Not yet deployed')}
                  </p>
                </div>
              </div>
            )}

            {liveOnChain && (
              <div
                data-testid="live-onchain-card"
                className="mt-4 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs"
              >
                <p className="font-bold text-[#047857]">
                  {t(
                    'Lectura verificada en tiempo real desde soroban-testnet.stellar.org',
                    'Live verified contract state from soroban-testnet.stellar.org'
                  )}
                </p>
                <p className="tabular-nums mt-1 text-[#0F172A]">
                  {t(
                    'Saldo actual en contrato SAC USDC:',
                    'Current USDC SAC contract balance:'
                  )}{' '}
                  <strong>{liveOnChain.balanceUsdc} USDC</strong> · Engagement
                  ID: <code>{liveOnChain.engagementId}</code>
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {liveOnChain.milestones.map((lm) => (
                    <div
                      key={lm.index}
                      className="rounded-lg border border-[#A7F3D0] bg-white p-2.5"
                    >
                      <p className="font-semibold text-[#0F172A]">
                        {t(`Hito ${lm.index + 1}`, `Milestone ${lm.index + 1}`)}{' '}
                        · {lm.amountUsdc} USDC
                      </p>
                      <p className="text-[11px] text-[#475569]">
                        {t('Estado on-chain:', 'On-chain status:')}{' '}
                        <code>{lm.status}</code> ·{' '}
                        {t('Aprobaciones:', 'Approvals:')} {lm.approvalCount}/
                        {lm.approvalsTarget} · {t('Liberado:', 'Released:')}{' '}
                        <strong>
                          {lm.released ? t('Sí', 'Yes') : t('No', 'No')}
                        </strong>
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Evidence Commitments */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
            <h3 className="font-heading text-base font-bold text-[#0F172A]">
              {t(
                `Evidencias de cumplimiento selladas (${evidences.length})`,
                `Anchored milestone evidences (${evidences.length})`
              )}
            </h3>
            {evidences.length === 0 ? (
              <p className="mt-3 text-xs text-[#64748B]">
                {t(
                  'Aún no se han registrado evidencias para este acuerdo.',
                  'No milestone evidence has been anchored yet.'
                )}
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
                        {t(
                          `Hito ${ev.milestoneIndex + 1}`,
                          `Milestone ${ev.milestoneIndex + 1}`
                        )}{' '}
                        · {ev.verificationMethod}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        {ev.integrityVerified
                          ? isAdvancedView
                            ? t('Hash SHA-256 verificado', 'SHA-256 hash verified')
                            : t('Integridad verificada', 'Integrity verified')
                          : t('Alerta de integridad', 'Integrity warning')}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#475569]">{ev.summary}</p>
                    {isAdvancedView && (
                      <>
                        <p className="mt-1.5 break-all font-mono text-[11px] text-[#475569]">
                          {t('Compromiso:', 'Commitment:')} {ev.sha256Commitment}
                        </p>
                        <p className="mt-1 text-[11px] text-[#475569]">
                          {t(
                            'Nota: El hash SHA-256 acredita integridad del registro sellado; la disponibilidad del entregable y la aceptación del contratante se verifican de forma independiente.',
                            'Note: The SHA-256 hash proves anchored metadata integrity; deliverable availability and client acceptance are verified independently.'
                          )}
                        </p>
                        {ev.onChainTxHash && (
                          <p className="mt-1 break-all font-mono text-[11px] text-[#047857]">
                            {t('Tx anclada:', 'Anchored Tx:')} {ev.onChainTxHash}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Persisted Transactions Table */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
            <h3 className="font-heading text-base font-bold text-[#0F172A]">
              {t(
                `Recibos de transacciones en Stellar Testnet (${transactions.length})`,
                `Stellar Testnet transaction receipts (${transactions.length})`
              )}
            </h3>

            {transactions.length === 0 ? (
              <p className="mt-3 text-xs text-[#64748B]">
                {t(
                  'No hay transacciones registradas todavía.',
                  'No transactions recorded yet.'
                )}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#E2E8F0]">
                {transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-col justify-between gap-2 py-3.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A]">
                        {opLabels[tx.operationType] || tx.operationType}
                        {tx.milestoneIndex !== null
                          ? ` (${t(
                              `Hito ${tx.milestoneIndex + 1}`,
                              `Milestone ${tx.milestoneIndex + 1}`
                            )})`
                          : ''}
                      </p>
                      {isAdvancedView ? (
                        <>
                          <p className="mt-0.5 break-all font-mono text-[11px] text-[#475569]">
                            Tx: {tx.txHash}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#475569]">
                            Ledger #{tx.ledger} · {t('Firmante:', 'Signer:')}{' '}
                            {shortHash(tx.signerAddress, 6, 5)} ·{' '}
                            {tx.feeSponsored
                              ? t(
                                  'Comisión de red cubierta por TRAMA',
                                  'Network fee covered by TRAMA'
                                )
                              : 'Testnet XLM'}
                          </p>
                        </>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-[#475569]">
                          {new Date(tx.createdAt).toLocaleString(
                            locale === 'en' ? 'en-US' : 'es-CL'
                          )}{' '}
                          ·{' '}
                          {t(
                            'Costo de red cubierto por TRAMA ($0)',
                            'Network cost covered by TRAMA ($0)'
                          )}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {tx.amountUsdc && (
                        <span className="tabular-nums text-sm font-bold text-[#047857]">
                          {tx.amountUsdc} USDC
                        </span>
                      )}
                      {isAdvancedView && tx.trustlessWorkViewerUrl && (
                        <a
                          href={tx.trustlessWorkViewerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 font-semibold text-[#047857] hover:border-[#047857]"
                        >
                          TW Viewer <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {isAdvancedView && (
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] px-3 py-1.5 font-semibold text-[#0F172A] hover:border-[#047857]"
                        >
                          Stellar Expert <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </>
  );
}
