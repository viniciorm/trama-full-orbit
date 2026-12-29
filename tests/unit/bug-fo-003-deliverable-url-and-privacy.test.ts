import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  buildGuidedDemoDeliverableUrl,
  classifyDeliverableUrl,
  isFictionalPlaceholderDeliverableUrl,
  validateSubmittedDeliverableUrl,
} from '@/core/domain/deliverable-url';
import { getTrustlessWorkViewerUrl } from '@/core/domain/fees';
import { DomainRuleError } from '@/core/domain/state-machine';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { agreements } from '@/db/schema';

function buildMockEscrowPort(): EscrowPort {
  const fakeContractId =
    'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY';
  const officialFeeWallet = StellarSdk.Keypair.random().publicKey();
  let counter = 1;

  return {
    isOfficialSdkConfigured: () => true,
    async prepareDeployEscrow(input) {
      return {
        contractId: fakeContractId,
        invocationTargetContractId:
          'CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W',
        unsignedXdr: `UNSIGNED_DEPLOY_${input.engagementId}`,
        operationType: 'deploy_escrow',
        expectedSigner: input.clientAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: StellarSdk.Keypair.random().publicKey(),
        resolverAddress: StellarSdk.Keypair.random().publicKey(),
        protocolFeeAddress: officialFeeWallet,
        deployTxHash: `deploy_${Date.now()}_${counter++}`,
        deployLedger: 6500100 + counter,
        initTxHash: `init_${Date.now()}_${counter++}`,
        initLedger: 6500100 + counter,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareFundEscrow(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_FUND_${params.contractId}`,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_STATUS_${params.milestoneIndex}`,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveAndReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_APP_REL_${params.milestoneIndex}`,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async submitSignedTransaction(params) {
      const seed = `${params.signedXdr || 'tx'}_${counter++}`;
      return {
        txHash: Buffer.from(seed, 'utf8')
          .toString('hex')
          .padEnd(64, 'a')
          .slice(0, 64),
        ledger: 6500100 + counter,
        contractId: params.contractId || fakeContractId,
        feeSponsored: true,
        onChainBalanceUsdc: '1.00',
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-MOCK',
        balanceUsdc: '1.00',
        viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
        milestones: [],
      };
    },
  };
}

describe('BUG-FO-003: Deliverable URL Classification, Official Demo Sample & Private Deliverable Protection', () => {
  it('detects legacy fictional URLs (entrega.trama.app / galeria.trama.cl) as non-clickable placeholders without mutating stored strings', () => {
    const reportedUrl =
      'https://entrega.trama.app/encuentro-escenico-santiago-c46a0f601cd28c53/hito-2';
    expect(isFictionalPlaceholderDeliverableUrl(reportedUrl)).toBe(true);
    expect(
      isFictionalPlaceholderDeliverableUrl(
        'https://galeria.trama.cl/encuentro-gam-134-fotos'
      )
    ).toBe(true);

    const classified = classifyDeliverableUrl(reportedUrl, {
      slug: 'encuentro-escenico-santiago-c46a0f601cd28c53',
      milestoneNumber: 2,
      isGuidedDemoOrShowcase: true,
    });
    expect(classified.kind).toBe('fictional_placeholder');
    expect(classified.isClickableFunctionalLink).toBe(false);
    expect(classified.rawUrl).toBe(reportedUrl);
    expect(classified.fallbackGuidedDemoPreviewPath).toBe(
      '/acuerdos/encuentro-escenico-santiago-c46a0f601cd28c53/demo-entregable/2'
    );
  });

  it('allows official TRAMA sample deliverable URLs in Guided Demo, blocks them in real agreements, and enforces HTTPS on real deliverables', () => {
    const demoUrl = buildGuidedDemoDeliverableUrl({
      slug: 'demo-session-abc123',
      milestoneNumber: 2,
      appOrigin: 'https://trama-full-orbit.vercel.app',
    });
    expect(demoUrl).toBe(
      'https://trama-full-orbit.vercel.app/acuerdos/demo-session-abc123/demo-entregable/2'
    );

    const demoClass = classifyDeliverableUrl(demoUrl);
    expect(demoClass.kind).toBe('guided_demo_sample');
    expect(demoClass.isSimulatedDemoSample).toBe(true);
    expect(demoClass.isClickableFunctionalLink).toBe(true);

    expect(
      validateSubmittedDeliverableUrl(demoUrl, { isGuidedDemo: true })
    ).toBe(demoUrl);

    expect(() =>
      validateSubmittedDeliverableUrl(demoUrl, { isGuidedDemo: false })
    ).toThrow(DomainRuleError);

    expect(() =>
      validateSubmittedDeliverableUrl(
        'https://entrega.trama.app/real-slug/hito-2',
        { isGuidedDemo: false }
      )
    ).toThrow(/ficticio/);

    expect(() =>
      validateSubmittedDeliverableUrl('http://insecure-host.org/files', {
        isGuidedDemo: false,
      })
    ).toThrow(/HTTPS/);

    expect(() =>
      validateSubmittedDeliverableUrl('', { isGuidedDemo: false })
    ).toThrow(/URL HTTPS/);

    const validReal = validateSubmittedDeliverableUrl(
      'https://drive.proton.me/urls/9K2F8M1A#key',
      { isGuidedDemo: false }
    );
    expect(validReal).toBe('https://drive.proton.me/urls/9K2F8M1A#key');
  });

  it('redacts private external deliverable URLs from public unauthenticated viewers & spoofed ?viewer= queries, unlocking only after cryptographic participant proof', async () => {
    const clientKp = StellarSdk.Keypair.random();
    const providerKp = StellarSdk.Keypair.random();
    const outsiderKp = StellarSdk.Keypair.random();

    const svc = new AgreementService(buildMockEscrowPort(), {
      enforceLiveNetworkPrechecks: false,
    });

    const created = await svc.createAgreement({
      category: 'event_photography',
      title: 'Private Wedding Coverage BUG-FO-003',
      eventName: 'Private Event',
      eventDate: '2027-01-15',
      eventLocation: 'Valparaiso',
      serviceScope:
        'Private photography coverage with confidential external HTTPS gallery link.',
      clientLabel: 'Client A',
      providerLabel: 'Provider B',
      initiatorRole: 'client',
      initiatorAddress: clientKp.publicKey(),
      milestones: [
        {
          title: 'Venue arrival check-in',
          description: 'PIN arrival',
          amountUsdc: '0.40',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Private gallery delivery',
          description: 'Confidential high-res album',
          amountUsdc: '0.60',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const slug = created.agreement.slug;
    const orgToken = created.organizerAccessToken!;

    await svc.acceptAgreement(slug, providerKp.publicKey(), {
      requireCryptographicProof: false,
    });
    await db
      .update(agreements)
      .set({
        status: 'milestone_1_released',
        escrowContractId:
          'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY',
      })
      .where(eq(agreements.slug, slug));

    const viewWithPin = await svc.getAgreementPublicView(slug, {
      viewerAddress: clientKp.publicKey(),
      organizerAccessToken: orgToken,
    });
    const prepCheckin = await svc.prepareCheckinTransaction({
      slug,
      actorAddress: providerKp.publicKey(),
      milestoneIndex: 0,
      mode: 'pin',
      codeValue: viewWithPin.organizerCheckinCredentials!.pin,
    });
    await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerKp.publicKey(),
      signedXdr: `SIG:${prepCheckin.unsignedXdr}`,
      operationType: 'milestone_checkin',
      milestoneIndex: 0,
      pendingEvidence: prepCheckin.pendingEvidence,
    });

    const privateUrl =
      'https://private-vault.studio-sur.cl/albums/secret-token-7f91e3a';
    const prepEv = await svc.prepareDeliverableEvidenceTransaction({
      slug,
      actorAddress: providerKp.publicKey(),
      milestoneIndex: 1,
      summary: '140 private high-resolution photographs uploaded',
      deliveryUrl: privateUrl,
      deliverableCount: 140,
    });
    const afterSubmit = await svc.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerKp.publicKey(),
      signedXdr: `SIG:${prepEv.unsignedXdr}`,
      operationType: 'milestone_evidence',
      milestoneIndex: 1,
      pendingEvidence: prepEv.pendingEvidence,
    });
    expect(afterSubmit.participantViewToken).toBeTruthy();

    // 1. Unauthenticated public visitor MUST NOT see privateUrl
    const publicView = await svc.getAgreementPublicView(slug);
    const pubEv = publicView.evidences.find((e) => e.milestoneIndex === 1)!;
    expect(pubEv.deliveryUrl).toBeNull();
    expect(pubEv.deliveryUrlProtected).toBe(true);
    expect(pubEv.integrityVerified).toBe(true);

    // 2. Spoofing `?viewer=<clientAddress>` WITHOUT cryptographic token MUST STILL redact privateUrl
    const spoofedView = await svc.getAgreementPublicView(slug, {
      viewerAddress: clientKp.publicKey(),
    });
    const spoofEv = spoofedView.evidences.find((e) => e.milestoneIndex === 1)!;
    expect(spoofEv.deliveryUrl).toBeNull();
    expect(spoofEv.deliveryUrlProtected).toBe(true);

    // 3. Outsider attempting cryptographic deliverable reveal MUST be rejected with 403
    const outChal = svc.buildDeliverableAccessChallenge({
      slug,
      actorAddress: outsiderKp.publicKey(),
    });
    const outParsed = StellarSdk.TransactionBuilder.fromXDR(
      outChal.challengeXdr,
      StellarSdk.Networks.TESTNET
    );
    outParsed.sign(outsiderKp);
    await expect(
      svc.revealPrivateDeliverableWithChallenge({
        slug,
        actorAddress: outsiderKp.publicKey(),
        signedChallengeXdr: outParsed.toXDR(),
      })
    ).rejects.toThrow(/partes autorizadas/);

    // 4. Legitimate provider on a new device unlocks privateUrl via cryptographic challenge
    const provChal = svc.buildDeliverableAccessChallenge({
      slug,
      actorAddress: providerKp.publicKey(),
    });
    const provParsed = StellarSdk.TransactionBuilder.fromXDR(
      provChal.challengeXdr,
      StellarSdk.Networks.TESTNET
    );
    provParsed.sign(providerKp);
    const unlocked = await svc.revealPrivateDeliverableWithChallenge({
      slug,
      actorAddress: providerKp.publicKey(),
      signedChallengeXdr: provParsed.toXDR(),
    });
    const unlockedEv = unlocked.evidences.find((e) => e.milestoneIndex === 1)!;
    expect(unlockedEv.deliveryUrl).toBe(privateUrl);
    expect(unlockedEv.deliveryUrlProtected).toBe(false);
  });
});
