import { formatExactStroopsToUsdc, parseUsdcToStroops } from './state-machine';
import {
  resolveAgreementFeeRegime,
  type AgreementFeeRegime,
} from './fees';

export type SettlementCertificateKind =
  | 'PARTIAL_SETTLEMENT'
  | 'FULL_SETTLEMENT'
  | 'ARBITRATED_PARTIAL_SETTLEMENT'
  | 'ARBITRATED_FULL_SETTLEMENT';

export interface CertificateAgreementInput {
  engagementId: string;
  slug?: string | null;
  isDemo?: boolean | null;
  category?: string;
  status: string;
  totalAmountUsdc: string;
  platformFeeBps?: number;
  clientAddress: string;
  providerAddress: string | null;
  arbiterAddress?: string | null;
  escrowResolverAddress?: string | null;
  escrowProtocolFeeAddress?: string | null;
  agreementCommitmentHash: string;
  escrowContractId: string | null;
  trustlessWorkViewerUrl?: string | null;
  contractExplorerUrl?: string | null;
  createdAt: string;
}

export interface CertificateMilestoneInput {
  index: number;
  verificationType: 'checkin_pin_qr' | 'deliverable_evidence';
  amountUsdc: string;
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
  resolvedClientGrossUsdc?: string | null;
  resolvedProviderGrossUsdc?: string | null;
  resolvedClientNetUsdc?: string | null;
  resolvedProviderNetUsdc?: string | null;
}

export interface CertificateEvidenceInput {
  milestoneIndex: number;
  verificationMethod: string;
  sha256Commitment: string;
  integrityVerified: boolean;
  onChainTxHash: string | null;
}

export interface CertificateTransactionInput {
  contractId: string;
  txHash: string;
  ledger: number;
  operationType: string;
  milestoneIndex: number | null;
  signerAddress: string;
  amountUsdc: string | null;
  feeSponsored: boolean;
  explorerUrl: string;
  contractExplorerUrl?: string;
  trustlessWorkViewerUrl?: string;
  createdAt: string;
}

export interface SettlementDistributionSummary {
  canIssueCertificate: boolean;
  settlementKind: SettlementCertificateKind;
  hasArbitratedMilestone: boolean;
  isFullySettled: boolean;
  settledMilestonesCount: number;
  totalMilestonesCount: number;
  totalCommittedUsdc: string;
  settledGrossUsdc: string;
  remainingInCustodyUsdc: string;
  providerNetTotalUsdc: string;
  clientRefundNetTotalUsdc: string;
  totalFeesDeductedUsdc: string;
  milestoneBreakdowns: Array<{
    index: number;
    milestoneNumber: number;
    verificationType: 'checkin_pin_qr' | 'deliverable_evidence';
    status: CertificateMilestoneInput['status'];
    grossAmountUsdc: string;
    providerNetUsdc: string;
    clientRefundNetUsdc: string;
    feesDeductedUsdc: string;
    evidenceCommitmentHash: string | null;
    approvedAt: string | null;
    settledAt: string | null;
  }>;
}

export interface VerifiableSettlementCertificate {
  schema: 'trama.settlement-certificate.v1';
  certificateId: string;
  generatedAtIso: string;
  settlementKind: SettlementCertificateKind;
  network: {
    name: 'Stellar Testnet';
    networkPassphrase: 'Test SDF Network ; September 2015';
    settlementAsset: 'USDC';
    usdcSacContractId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
    noRealMonetaryValue: true;
  };
  privacyAndIntegrity: {
    zeroPiiIncluded: true;
    verificationDigestSha256: string;
    notice: string;
  };
  agreement: {
    engagementId: string;
    category: string;
    agreementStatus: string;
    createdAtIso: string;
    agreementCommitmentHash: string;
    escrowProtocol: 'Trustless Work Multi-Release V2';
    escrowContractId: string | null;
    trustlessWorkViewerUrl: string | null;
    stellarExpertContractUrl: string | null;
  };
  participants: {
    clientAddress: string;
    providerAddress: string | null;
    disputeResolverAddress: string | null;
    protocolFeeRecipientAddress: string | null;
  };
  financialSummary: {
    totalCommittedUsdc: string;
    settledGrossUsdc: string;
    remainingInCustodyUsdc: string;
    providerNetReceivedUsdc: string;
    clientNetRefundedUsdc: string;
    protocolAndPlatformFeesDeductedUsdc: string;
    protocolFeeBps: number;
    platformFeeBps: number;
    feePolicyRegime: AgreementFeeRegime;
    networkGasSponsoredByTrama: boolean;
  };
  milestones: Array<{
    milestoneNumber: number;
    verificationType: 'checkin_pin_qr' | 'deliverable_evidence';
    status: string;
    grossAmountUsdc: string;
    providerNetUsdc: string;
    clientRefundNetUsdc: string;
    feesDeductedUsdc: string;
    evidenceCommitmentHash: string | null;
    evidenceIntegrityVerified: boolean;
    evidenceAnchoredTxHash: string | null;
    approvedAtIso: string | null;
    settledAtIso: string | null;
  }>;
  onChainReceipts: Array<{
    sequence: number;
    operationType: string;
    milestoneNumber: number | null;
    amountUsdc: string | null;
    txHash: string;
    ledger: number;
    signerAddress: string;
    feeSponsored: boolean;
    createdAtIso: string;
    stellarExpertTxUrl: string;
    trustlessWorkViewerUrl: string | null;
  }>;
}

const PROTOCOL_FEE_BPS = 30;
const STELLAR_EXPERT_TESTNET_CONTRACT_BASE =
  'https://stellar.expert/explorer/testnet/contract/';
const STELLAR_EXPERT_TESTNET_TX_BASE =
  'https://stellar.expert/explorer/testnet/tx/';
const TW_VIEWER_TESTNET_V2_BASE =
  'https://viewer.trustlesswork.com/testnet/v2/';

// Pure, dependency-free synchronous SHA-256 (FIPS 180-4) for browser & Node deterministic digesting
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256HexSync(utf8Text: string): string {
  const bytes = new TextEncoder().encode(utf8Text);
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;
  const paddedLen = (((bytes.length + 9 + 63) >> 6) << 6);
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, bitLenHi, false);
  dv.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function safeParsePositiveStroops(val?: string | null): bigint {
  if (!val) return 0n;
  const trimmed = val.trim();
  if (!trimmed || Number(trimmed) <= 0) return 0n;
  try {
    return parseUsdcToStroops(trimmed);
  } catch {
    return 0n;
  }
}

export function computeSettlementDistributionSummary(params: {
  agreement: Pick<
    CertificateAgreementInput,
    'status' | 'totalAmountUsdc' | 'platformFeeBps' | 'escrowContractId'
  >;
  milestones: CertificateMilestoneInput[];
  transactions?: Array<Pick<CertificateTransactionInput, 'operationType'>>;
}): SettlementDistributionSummary {
  const { agreement } = params;
  const platformFeeBps = agreement.platformFeeBps ?? 0;
  const sorted = [...params.milestones].sort((a, b) => a.index - b.index);
  const totalDeductionBps = BigInt(PROTOCOL_FEE_BPS + platformFeeBps);

  let totalCommittedStroops = 0n;
  let settledGrossStroops = 0n;
  let providerNetTotalStroops = 0n;
  let clientRefundNetTotalStroops = 0n;
  let totalFeesDeductedStroops = 0n;
  let settledMilestonesCount = 0;
  let hasArbitratedMilestone = false;

  const hasRemainingFundsWithdrawal = Boolean(
    params.transactions?.some(
      (tx) => tx.operationType === 'withdraw_remaining_funds'
    )
  );

  const milestoneBreakdowns = sorted.map((m) => {
    const grossStroops = safeParsePositiveStroops(m.amountUsdc);
    totalCommittedStroops += grossStroops;

    let providerNetStroops = 0n;
    let clientRefundNetStroops = 0n;
    let feesStroops = 0n;

    if (m.status === 'released') {
      settledMilestonesCount += 1;
      settledGrossStroops += grossStroops;
      const recordedNet = safeParsePositiveStroops(m.releasedNetAmountUsdc);
      if (recordedNet > 0n && recordedNet <= grossStroops) {
        providerNetStroops = recordedNet;
      } else {
        const fee = (grossStroops * totalDeductionBps) / 10_000n;
        providerNetStroops = grossStroops - fee;
      }
      feesStroops =
        grossStroops > providerNetStroops
          ? grossStroops - providerNetStroops
          : 0n;
    } else if (m.status === 'resolved') {
      hasArbitratedMilestone = true;
      settledMilestonesCount += 1;
      settledGrossStroops += grossStroops;

      const hasExplicitResolutionSplit =
        m.resolvedProviderNetUsdc != null ||
        m.resolvedClientNetUsdc != null ||
        m.resolvedProviderGrossUsdc != null ||
        m.resolvedClientGrossUsdc != null;

      if (hasExplicitResolutionSplit) {
        providerNetStroops = safeParsePositiveStroops(m.resolvedProviderNetUsdc);
        clientRefundNetStroops = safeParsePositiveStroops(m.resolvedClientNetUsdc);
      } else if (safeParsePositiveStroops(m.releasedNetAmountUsdc) > 0n) {
        providerNetStroops = safeParsePositiveStroops(m.releasedNetAmountUsdc);
      } else if (grossStroops > 0n) {
        // Fallback when remaining funds were refunded 100% to client by arbiter
        const fee = (grossStroops * totalDeductionBps) / 10_000n;
        clientRefundNetStroops = grossStroops - fee;
      }

      const combinedNet = providerNetStroops + clientRefundNetStroops;
      feesStroops =
        grossStroops > combinedNet ? grossStroops - combinedNet : 0n;
    }

    providerNetTotalStroops += providerNetStroops;
    clientRefundNetTotalStroops += clientRefundNetStroops;
    totalFeesDeductedStroops += feesStroops;

    return {
      index: m.index,
      milestoneNumber: m.index + 1,
      verificationType: m.verificationType,
      status: m.status,
      grossAmountUsdc: formatExactStroopsToUsdc(grossStroops),
      providerNetUsdc: formatExactStroopsToUsdc(providerNetStroops),
      clientRefundNetUsdc: formatExactStroopsToUsdc(clientRefundNetStroops),
      feesDeductedUsdc: formatExactStroopsToUsdc(feesStroops),
      evidenceCommitmentHash: m.evidenceCommitmentHash ?? null,
      approvedAt: m.approvedAt ?? null,
      settledAt: m.releasedAt ?? null,
    };
  });

  if (hasRemainingFundsWithdrawal) {
    hasArbitratedMilestone = true;
  }

  const isFundedOrSettled =
    agreement.status === 'funded_active' ||
    agreement.status === 'milestone_1_released' ||
    agreement.status === 'disputed' ||
    agreement.status === 'dispute_resolved' ||
    agreement.status === 'completed' ||
    (agreement.status === 'cancelled' && Boolean(agreement.escrowContractId));

  const remainingInCustodyStroops =
    agreement.status === 'completed' ||
    agreement.status === 'cancelled' ||
    !isFundedOrSettled
      ? 0n
      : totalCommittedStroops > settledGrossStroops
        ? totalCommittedStroops - settledGrossStroops
        : 0n;

  const isFullySettled =
    sorted.length > 0 &&
    settledMilestonesCount === sorted.length &&
    remainingInCustodyStroops === 0n;

  const canIssueCertificate =
    settledMilestonesCount > 0 ||
    agreement.status === 'completed' ||
    agreement.status === 'dispute_resolved' ||
    hasRemainingFundsWithdrawal;

  const settlementKind: SettlementCertificateKind = hasArbitratedMilestone
    ? isFullySettled
      ? 'ARBITRATED_FULL_SETTLEMENT'
      : 'ARBITRATED_PARTIAL_SETTLEMENT'
    : isFullySettled
      ? 'FULL_SETTLEMENT'
      : 'PARTIAL_SETTLEMENT';

  return {
    canIssueCertificate,
    settlementKind,
    hasArbitratedMilestone,
    isFullySettled,
    settledMilestonesCount,
    totalMilestonesCount: sorted.length,
    totalCommittedUsdc: formatExactStroopsToUsdc(totalCommittedStroops),
    settledGrossUsdc: formatExactStroopsToUsdc(settledGrossStroops),
    remainingInCustodyUsdc: formatExactStroopsToUsdc(remainingInCustodyStroops),
    providerNetTotalUsdc: formatExactStroopsToUsdc(providerNetTotalStroops),
    clientRefundNetTotalUsdc: formatExactStroopsToUsdc(
      clientRefundNetTotalStroops
    ),
    totalFeesDeductedUsdc: formatExactStroopsToUsdc(totalFeesDeductedStroops),
    milestoneBreakdowns,
  };
}

export function buildVerifiableSettlementCertificate(params: {
  agreement: CertificateAgreementInput;
  milestones: CertificateMilestoneInput[];
  evidences: CertificateEvidenceInput[];
  transactions: CertificateTransactionInput[];
  generatedAtIso?: string;
}): VerifiableSettlementCertificate {
  const { agreement } = params;
  const generatedAtIso = params.generatedAtIso ?? new Date().toISOString();
  const summary = computeSettlementDistributionSummary({
    agreement,
    milestones: params.milestones,
    transactions: params.transactions,
  });

  const contractId = agreement.escrowContractId;
  const trustlessWorkViewerUrl =
    agreement.trustlessWorkViewerUrl ||
    (contractId ? `${TW_VIEWER_TESTNET_V2_BASE}${contractId}` : null);
  const stellarExpertContractUrl =
    agreement.contractExplorerUrl ||
    (contractId ? `${STELLAR_EXPERT_TESTNET_CONTRACT_BASE}${contractId}` : null);

  const evidenceByMilestone = new Map<number, CertificateEvidenceInput>();
  for (const ev of params.evidences) {
    evidenceByMilestone.set(ev.milestoneIndex, ev);
  }

  const basePayload = {
    schema: 'trama.settlement-certificate.v1' as const,
    certificateId: `TRAMA-CERT-${agreement.engagementId}`,
    generatedAtIso,
    settlementKind: summary.settlementKind,
    network: {
      name: 'Stellar Testnet' as const,
      networkPassphrase: 'Test SDF Network ; September 2015' as const,
      settlementAsset: 'USDC' as const,
      usdcSacContractId:
        'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA' as const,
      noRealMonetaryValue: true as const,
    },
    agreement: {
      engagementId: agreement.engagementId,
      category: agreement.category || 'service_agreement',
      agreementStatus: agreement.status,
      createdAtIso: agreement.createdAt,
      agreementCommitmentHash: agreement.agreementCommitmentHash,
      escrowProtocol: 'Trustless Work Multi-Release V2' as const,
      escrowContractId: contractId,
      trustlessWorkViewerUrl,
      stellarExpertContractUrl,
    },
    participants: {
      clientAddress: agreement.clientAddress,
      providerAddress: agreement.providerAddress,
      disputeResolverAddress:
        agreement.arbiterAddress || agreement.escrowResolverAddress || null,
      protocolFeeRecipientAddress: agreement.escrowProtocolFeeAddress || null,
    },
    financialSummary: {
      totalCommittedUsdc: summary.totalCommittedUsdc,
      settledGrossUsdc: summary.settledGrossUsdc,
      remainingInCustodyUsdc: summary.remainingInCustodyUsdc,
      providerNetReceivedUsdc: summary.providerNetTotalUsdc,
      clientNetRefundedUsdc: summary.clientRefundNetTotalUsdc,
      protocolAndPlatformFeesDeductedUsdc: summary.totalFeesDeductedUsdc,
      protocolFeeBps: PROTOCOL_FEE_BPS,
      platformFeeBps: agreement.platformFeeBps ?? 0,
      feePolicyRegime: resolveAgreementFeeRegime({
        platformFeeBps: agreement.platformFeeBps ?? 0,
        slug: agreement.slug,
        isDemo: agreement.isDemo,
        createdAt: agreement.createdAt,
      }),
      networkGasSponsoredByTrama: params.transactions.some(
        (tx) => tx.feeSponsored
      ),
    },
    milestones: summary.milestoneBreakdowns.map((mb) => {
      const ev = evidenceByMilestone.get(mb.index);
      return {
        milestoneNumber: mb.milestoneNumber,
        verificationType: mb.verificationType,
        status: mb.status,
        grossAmountUsdc: mb.grossAmountUsdc,
        providerNetUsdc: mb.providerNetUsdc,
        clientRefundNetUsdc: mb.clientRefundNetUsdc,
        feesDeductedUsdc: mb.feesDeductedUsdc,
        evidenceCommitmentHash:
          ev?.sha256Commitment ?? mb.evidenceCommitmentHash,
        evidenceIntegrityVerified: Boolean(ev?.integrityVerified),
        evidenceAnchoredTxHash: ev?.onChainTxHash ?? null,
        approvedAtIso: mb.approvedAt,
        settledAtIso: mb.settledAt,
      };
    }),
    onChainReceipts: params.transactions.map((tx, idx) => ({
      sequence: idx + 1,
      operationType: tx.operationType,
      milestoneNumber:
        tx.milestoneIndex !== null ? tx.milestoneIndex + 1 : null,
      amountUsdc: tx.amountUsdc,
      txHash: tx.txHash,
      ledger: tx.ledger,
      signerAddress: tx.signerAddress,
      feeSponsored: tx.feeSponsored,
      createdAtIso: tx.createdAt,
      stellarExpertTxUrl:
        tx.explorerUrl || `${STELLAR_EXPERT_TESTNET_TX_BASE}${tx.txHash}`,
      trustlessWorkViewerUrl:
        tx.trustlessWorkViewerUrl ||
        (tx.contractId ? `${TW_VIEWER_TESTNET_V2_BASE}${tx.contractId}` : null),
    })),
  };

  const digestHex = sha256HexSync(JSON.stringify(basePayload));

  return {
    schema: basePayload.schema,
    certificateId: basePayload.certificateId,
    generatedAtIso: basePayload.generatedAtIso,
    settlementKind: basePayload.settlementKind,
    network: basePayload.network,
    privacyAndIntegrity: {
      zeroPiiIncluded: true,
      verificationDigestSha256: `sha256:${digestHex}`,
      notice:
        'Zero PII included. Personal names, private delivery URLs, check-in PINs, and off-chain dispute notes are excluded by design. Verify contract state and transaction hashes directly on Stellar Testnet via Stellar Expert and Trustless Work Viewer.',
    },
    agreement: basePayload.agreement,
    participants: basePayload.participants,
    financialSummary: basePayload.financialSummary,
    milestones: basePayload.milestones,
    onChainReceipts: basePayload.onChainReceipts,
  };
}
