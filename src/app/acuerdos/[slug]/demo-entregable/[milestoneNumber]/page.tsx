import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DemoDeliverablePreview } from '@/components/demo-deliverable-preview';
import { agreementService } from '@/core/services/agreement-service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'TRAMA — Sample Demo Deliverable Preview (Stellar Testnet)',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function DemoDeliverablePage(context: {
  params: Promise<{ slug: string; milestoneNumber: string }>;
}) {
  const { slug, milestoneNumber } = await context.params;
  const parsedNumber = Number.parseInt(milestoneNumber, 10);
  if (!Number.isInteger(parsedNumber) || parsedNumber < 1 || parsedNumber > 5) {
    notFound();
  }

  let view: Awaited<ReturnType<typeof agreementService.getAgreementPublicView>>;
  try {
    view = await agreementService.getAgreementPublicView(slug);
  } catch {
    notFound();
  }

  // Requirement 1 & 6: Sample demo deliverable previews exist STRICTLY for Guided Demo
  // (`isSandbox`) and curated Read-Only Showcase (`isDemo`) agreements—never for real user agreements.
  if (!view.agreement.isSandbox && !view.agreement.isDemo) {
    notFound();
  }

  const targetIndex = parsedNumber - 1;
  const milestone = view.milestones.find((m) => m.index === targetIndex);
  if (!milestone) {
    notFound();
  }

  const evidence =
    view.evidences.find((ev) => ev.milestoneIndex === targetIndex) ?? null;

  return (
    <DemoDeliverablePreview
      slug={view.agreement.slug}
      engagementId={view.agreement.engagementId}
      category={view.agreement.category}
      agreementTitle={view.agreement.title}
      agreementStatus={view.agreement.status}
      isGuidedDemo={Boolean(view.agreement.isSandbox)}
      milestoneNumber={parsedNumber}
      milestoneTitle={milestone.title}
      milestoneDescription={milestone.description}
      milestoneStatus={milestone.status}
      milestoneAmountUsdc={milestone.amountUsdc}
      deliverableCount={evidence?.deliverableCount ?? null}
      evidenceSummary={evidence?.summary ?? null}
      sha256Commitment={
        evidence?.sha256Commitment ?? milestone.evidenceCommitmentHash ?? null
      }
      integrityVerified={Boolean(evidence?.integrityVerified)}
      onChainTxHash={evidence?.onChainTxHash ?? null}
      escrowContractId={view.agreement.escrowContractId}
    />
  );
}
