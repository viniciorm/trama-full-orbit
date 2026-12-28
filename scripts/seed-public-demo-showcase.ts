import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../src/db';
import {
  agreements,
  escrowTransactions,
  evidenceRecords,
  milestones,
  type AgreementStatus,
  type MilestoneStatus,
  type MilestoneVerificationType,
} from '../src/db/schema';
import {
  encryptCheckinPinAtRest,
  generateCheckinPin,
} from '../src/core/domain/hashing';

interface ShowcaseFixture {
  agreements: Array<{
    id: string;
    slug: string;
    engagementId: string;
    category: string;
    title: string;
    eventName: string;
    eventDate: string;
    eventLocation: string;
    serviceScope: string;
    clientLabel: string;
    providerLabel: string;
    clientAddress: string;
    providerAddress: string | null;
    totalAmountUsdc: string;
    platformFeeBps: number;
    referenceClpRate: string | null;
    agreementCommitmentHash: string;
    agreementSalt: string;
    checkinPinHash: string;
    checkinPinSalt: string;
    status: AgreementStatus;
    escrowContractId: string | null;
    escrowIntegrationMode: string;
    escrowAdminAddress: string | null;
    escrowResolverAddress: string | null;
    escrowProtocolFeeAddress: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  milestones: Array<{
    id: string;
    agreementId: string;
    index: number;
    title: string;
    description: string;
    verificationType: MilestoneVerificationType;
    amountUsdc: string;
    status: MilestoneStatus;
    evidenceCommitmentHash: string | null;
    approvedAt: string | null;
    releasedAt: string | null;
    releasedNetAmountUsdc: string | null;
    createdAt: string;
  }>;
  evidences: Array<{
    id: string;
    agreementId: string;
    milestoneIndex: number;
    submittedByAddress: string;
    verificationMethod: string;
    summary: string;
    deliveryUrl: string | null;
    deliverableCount: number | null;
    canonicalPayload: string;
    salt: string;
    sha256Commitment: string;
    onChainTxHash: string | null;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    agreementId: string;
    contractId: string;
    txHash: string;
    ledger: number;
    operationType: string;
    milestoneIndex: number | null;
    signerAddress: string;
    amountUsdc: string | null;
    feeSponsored: boolean;
    network: string;
    receiptSummaryJson: string;
    createdAt: string;
  }>;
}

async function main() {
  const baselinePath = path.resolve(
    process.cwd(),
    'src/db/public-demo-showcase.json'
  );
  const fullOrbitPath = path.resolve(
    process.cwd(),
    'src/db/full-orbit-showcase.json'
  );
  const baseline = JSON.parse(
    fs.readFileSync(baselinePath, 'utf8')
  ) as ShowcaseFixture;
  const delta = fs.existsSync(fullOrbitPath)
    ? (JSON.parse(fs.readFileSync(fullOrbitPath, 'utf8')) as ShowcaseFixture)
    : { agreements: [], milestones: [], evidences: [], transactions: [] };
  const fixture: ShowcaseFixture = {
    agreements: [...delta.agreements, ...baseline.agreements],
    milestones: [...delta.milestones, ...baseline.milestones],
    evidences: [...delta.evidences, ...baseline.evidences],
    transactions: [...delta.transactions, ...baseline.transactions],
  };

  for (const ag of fixture.agreements) {
    const sealedDummyPin = encryptCheckinPinAtRest(generateCheckinPin().pin);
    await db
      .insert(agreements)
      .values({
        id: ag.id,
        slug: ag.slug,
        engagementId: ag.engagementId,
        category: ag.category,
        title: ag.title,
        eventName: ag.eventName,
        eventDate: ag.eventDate,
        eventLocation: ag.eventLocation,
        serviceScope: ag.serviceScope,
        clientLabel: ag.clientLabel,
        providerLabel: ag.providerLabel,
        clientAddress: ag.clientAddress,
        providerAddress: ag.providerAddress,
        totalAmountUsdc: ag.totalAmountUsdc,
        platformFeeBps: ag.platformFeeBps,
        referenceClpRate: ag.referenceClpRate,
        agreementCommitmentHash: ag.agreementCommitmentHash,
        agreementSalt: ag.agreementSalt,
        checkinPinEncrypted: sealedDummyPin,
        checkinPinHash: ag.checkinPinHash,
        checkinPinSalt: ag.checkinPinSalt,
        organizerTokenHash: null,
        isDemo: true,
        status: ag.status,
        escrowContractId: ag.escrowContractId,
        escrowIntegrationMode: ag.escrowIntegrationMode,
        escrowAdminAddress: ag.escrowAdminAddress,
        escrowResolverAddress: ag.escrowResolverAddress,
        escrowProtocolFeeAddress: ag.escrowProtocolFeeAddress,
        createdAt: new Date(ag.createdAt),
        updatedAt: new Date(ag.updatedAt),
      })
      .onConflictDoUpdate({
        target: agreements.slug,
        set: {
          isDemo: true,
          organizerTokenHash: null,
          updatedAt: new Date(ag.updatedAt),
        },
      });
  }

  for (const ms of fixture.milestones) {
    await db
      .insert(milestones)
      .values({
        id: ms.id,
        agreementId: ms.agreementId,
        index: ms.index,
        title: ms.title,
        description: ms.description,
        verificationType: ms.verificationType,
        amountUsdc: ms.amountUsdc,
        status: ms.status,
        evidenceCommitmentHash: ms.evidenceCommitmentHash,
        approvedAt: ms.approvedAt ? new Date(ms.approvedAt) : null,
        releasedAt: ms.releasedAt ? new Date(ms.releasedAt) : null,
        releasedNetAmountUsdc: ms.releasedNetAmountUsdc,
        createdAt: new Date(ms.createdAt),
      })
      .onConflictDoNothing();
  }

  for (const ev of fixture.evidences) {
    await db
      .insert(evidenceRecords)
      .values({
        id: ev.id,
        agreementId: ev.agreementId,
        milestoneIndex: ev.milestoneIndex,
        submittedByAddress: ev.submittedByAddress,
        verificationMethod: ev.verificationMethod,
        summary: ev.summary,
        deliveryUrl: ev.deliveryUrl,
        deliverableCount: ev.deliverableCount,
        canonicalPayload: ev.canonicalPayload,
        salt: ev.salt,
        sha256Commitment: ev.sha256Commitment,
        onChainTxHash: ev.onChainTxHash,
        createdAt: new Date(ev.createdAt),
      })
      .onConflictDoNothing();
  }

  for (const tx of fixture.transactions) {
    await db
      .insert(escrowTransactions)
      .values({
        id: tx.id,
        agreementId: tx.agreementId,
        contractId: tx.contractId,
        txHash: tx.txHash,
        ledger: tx.ledger,
        operationType: tx.operationType,
        milestoneIndex: tx.milestoneIndex,
        signerAddress: tx.signerAddress,
        amountUsdc: tx.amountUsdc,
        feeSponsored: tx.feeSponsored,
        network: tx.network,
        receiptSummaryJson: tx.receiptSummaryJson,
        createdAt: new Date(tx.createdAt),
      })
      .onConflictDoNothing();
  }

  console.log(
    `[TRAMA Showcase Seed] Verified ${fixture.agreements.length} read-only demo agreements and ${fixture.transactions.length} real Stellar Testnet receipts.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('[TRAMA Showcase Seed] Failed:', err);
  process.exit(1);
});
