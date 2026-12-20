import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { AgreementService } from '@/core/services/agreement-service';
import { getTrustlessWorkViewerUrl } from '@/core/domain/fees';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { db } from '@/db';
import { agreements } from '@/db/schema';

function createDeterministicEscrowPortStub(): EscrowPort {
  let balance = 0;
  let counter = 1;
  const fakeContractId =
    'CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU';
  const officialFeeWallet = Keypair.random().publicKey();

  return {
    isOfficialSdkConfigured() {
      return true;
    },
    async prepareDeployEscrow(input) {
      return {
        unsignedXdr: 'UNSIGNED_SDK_FACTORY_DEPLOY_XDR',
        contractId: fakeContractId,
        invocationTargetContractId:
          'CC2GJZ542YODRMWBM3IHDDIFSEYXK47A7X5Z35YDNJKYBKTUVMJNEP37',
        operationType: 'deploy_escrow',
        expectedSigner: input.clientAddress,
        routeUsed: 'trustless-work-sdk-v2',
        adminAddress: Keypair.random().publicKey(),
        resolverAddress: Keypair.random().publicKey(),
      };
    },
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: Keypair.random().publicKey(),
        resolverAddress: Keypair.random().publicKey(),
        protocolFeeAddress: officialFeeWallet,
        deployTxHash: `deploy_tx_${Date.now()}_${counter++}`,
        deployLedger: 6320700 + counter,
        initTxHash: `init_tx_${Date.now()}_${counter++}`,
        initLedger: 6320700 + counter,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareFundEscrow(params) {
      balance = Number(params.amountUsdc);
      return {
        unsignedXdr: 'UNSIGNED_FUND_XDR',
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        unsignedXdr: `UNSIGNED_STATUS_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    },
    async prepareApproveMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'trustless-work-sdk-v2',
      };
    },
    async prepareApproveAndReleaseMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_APPROVE_AND_RELEASE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress: officialFeeWallet,
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress: officialFeeWallet,
      };
    },
    async submitSignedTransaction(params) {
      return {
        txHash: `confirmed_tx_${Date.now()}_${counter++}`,
        ledger: 6320800 + counter,
        contractId: params.contractId,
        feeSponsored: false,
        onChainBalanceUsdc: balance.toFixed(2),
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress:
          params.operationType === 'milestone_release' ||
          params.operationType === 'milestone_approve_and_release'
            ? officialFeeWallet
            : null,
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-TEST',
        balanceUsdc: balance.toFixed(2),
        viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
        milestones: [],
      };
    },
  };
}

describe('AgreementService + PostgreSQL hybrid SDK lifecycle integration', () => {
  it('executes SDK deploy + fund, 1-signature approve-and-release on M0, 2-step approve+release on M1, and enforces viewer URLs & anti-duplicate rules', async () => {
    const clientKp = Keypair.random();
    const clientAddress = clientKp.publicKey();
    const providerAddress = Keypair.random().publicKey();
    const intruderKp = Keypair.random();
    const intruderAddress = intruderKp.publicKey();

    const service = new AgreementService(createDeterministicEscrowPortStub());

    // 1. Client creates agreement
    const created = await service.createAgreement({
      title: 'Cobertura Fotográfica Concierto Test Híbrido',
      eventName: 'Concierto Test Integración SDK',
      eventDate: '2026-12-28 20:00',
      eventLocation: 'Teatro Caupolicán, Santiago',
      serviceScope: 'Cobertura completa de 4 horas y entrega de 100 fotos editadas.',
      clientLabel: 'Productora Sur',
      providerLabel: 'Estudio Luz',
      clientAddress,
      milestone1Title: 'Check-in presencial',
      milestone1Description: 'Validación con PIN en puerta',
      milestone1AmountUsdc: '40.00',
      milestone2Title: 'Entrega galería final',
      milestone2Description: 'Galería con sello SHA-256',
      milestone2AmountUsdc: '60.00',
      referenceClpRate: '1012.67',
    });

    const slug = created.agreement.slug;
    expect(created.agreement.totalAmountUsdc).toBe('100.00');
    expect(created.feePolicy.protocolFeePercentLabel).toBe('0.3%');
    expect(created.feePolicy.isTestReferenceValue).toBe(true);

    // 2. Self-acceptance fails; provider acceptance succeeds
    await expect(service.acceptAgreement(slug, clientAddress)).rejects.toThrow(
      /cuenta distinta/
    );
    const accepted = await service.acceptAgreement(slug, providerAddress);
    expect(accepted.agreement.status).toBe('accepted_awaiting_funding');

    // 3. SDK Primary Route: Step 1 returns `deploy_escrow` signed by client, Step 2 returns `fund_escrow`
    const prepStep1 = await service.prepareFundingTransaction(
      slug,
      clientAddress
    );
    expect(prepStep1.operationType).toBe('deploy_escrow');
    expect(prepStep1.routeUsed).toBe('trustless-work-sdk-v2');

    const afterDeploy = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepStep1.unsignedXdr}`,
      operationType: 'deploy_escrow',
      predictedContractId: prepStep1.contractId,
      invocationTargetContractId: prepStep1.invocationTargetContractId,
      adminAddress: prepStep1.adminAddress,
      resolverAddress: prepStep1.resolverAddress,
    });
    expect(afterDeploy.agreement.escrowContractId).toBe(prepStep1.contractId);
    expect(afterDeploy.agreement.trustlessWorkViewerUrl).toContain(
      `https://viewer.trustlesswork.com/testnet/v2/${prepStep1.contractId}`
    );

    const prepStep2 = await service.prepareFundingTransaction(
      slug,
      clientAddress
    );
    expect(prepStep2.operationType).toBe('fund_escrow');

    const funded = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepStep2.unsignedXdr}`,
      operationType: 'fund_escrow',
    });
    expect(funded.agreement.status).toBe('funded_active');
    // Unauthenticated public view spoofing `?viewer=clientAddress` MUST NOT leak PIN/QR
    const unauthSpoofView = await service.getAgreementPublicView(
      slug,
      clientAddress
    );
    expect(unauthSpoofView.organizerCheckinCredentials).toBeNull();

    // Valid organizerAccessToken issued at creation unlocks PIN/QR
    const tokenAuthView = await service.getAgreementPublicView(slug, {
      viewerAddress: clientAddress,
      organizerAccessToken: created.organizerAccessToken,
    });
    expect(tokenAuthView.organizerCheckinCredentials?.pin).toBe(
      funded.organizerCheckinCredentials!.pin
    );

    // Cryptographically signed wallet challenge recovers PIN/QR on a second device (and blocks intruder)
    const challenge = service.buildOrganizerRevealChallenge({
      slug,
      actorAddress: clientAddress,
    });
    const badTx = TransactionBuilder.fromXDR(
      challenge.challengeXdr,
      Networks.TESTNET
    );
    badTx.sign(intruderKp);
    await expect(
      service.revealOrganizerCheckinCredentialsWithChallenge({
        slug,
        actorAddress: clientAddress,
        signedChallengeXdr: badTx.toXDR(),
      })
    ).rejects.toThrow(/firma no corresponde/);

    const goodTx = TransactionBuilder.fromXDR(
      challenge.challengeXdr,
      Networks.TESTNET
    );
    goodTx.sign(clientKp);
    const revealed =
      await service.revealOrganizerCheckinCredentialsWithChallenge({
        slug,
        actorAddress: clientAddress,
        signedChallengeXdr: goodTx.toXDR(),
      });
    expect(revealed.organizerCheckinCredentials.pin).toBe(
      funded.organizerCheckinCredentials!.pin
    );

    // 4. Provider PIN check-in on Milestone 0
    const prepCheckin = await service.prepareCheckinTransaction({
      slug,
      actorAddress: providerAddress,
      mode: 'pin',
      codeValue: funded.organizerCheckinCredentials!.pin,
      checkinNote: 'Presente en escenario principal',
    });
    await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerAddress,
      signedXdr: `SIGNED:${prepCheckin.unsignedXdr}`,
      operationType: 'milestone_checkin',
      milestoneIndex: 0,
      pendingEvidence: prepCheckin.pendingEvidence,
    });

    // 5. Intruder cannot approve-and-release; Client executes combined 1-signature approve_and_release on Milestone 0!
    await expect(
      service.prepareApproveAndReleaseTransaction({
        slug,
        actorAddress: intruderAddress,
        milestoneIndex: 0,
      })
    ).rejects.toThrow(/Solo el contratante/);

    const prepCombined0 = await service.prepareApproveAndReleaseTransaction({
      slug,
      actorAddress: clientAddress,
      milestoneIndex: 0,
    });
    expect(prepCombined0.operationType).toBe('milestone_approve_and_release');

    const afterM0 = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepCombined0.unsignedXdr}`,
      operationType: 'milestone_approve_and_release',
      milestoneIndex: 0,
    });

    expect(afterM0.agreement.status).toBe('milestone_1_released');
    expect(afterM0.guidance.releasedUsdc).toBe('40.00');
    expect(afterM0.guidance.inCustodyUsdc).toBe('60.00');
    expect(afterM0.milestones[0].releasedNetAmountUsdc).toBe('39.48');
    expect(afterM0.agreement.escrowProtocolFeeAddress).toBeTruthy();

    // Duplicate approve-and-release or release on Milestone 0 must fail
    await expect(
      service.prepareApproveAndReleaseTransaction({
        slug,
        actorAddress: clientAddress,
        milestoneIndex: 0,
      })
    ).rejects.toThrow(/duplicada bloqueada/);

    // 6. Provider submits Milestone 1 evidence -> Client uses classic 2-step approve + release
    const prepEv1 = await service.prepareDeliverableEvidenceTransaction({
      slug,
      actorAddress: providerAddress,
      summary: '128 fotos editadas en alta resolución',
      deliveryUrl: 'https://galeria.ejemplo.cl/entrega-128',
      deliverableCount: 128,
    });
    await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: providerAddress,
      signedXdr: `SIGNED:${prepEv1.unsignedXdr}`,
      operationType: 'milestone_evidence',
      milestoneIndex: 1,
      pendingEvidence: prepEv1.pendingEvidence,
    });

    const prepApp1 = await service.prepareApproveTransaction({
      slug,
      actorAddress: clientAddress,
      milestoneIndex: 1,
    });
    await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepApp1.unsignedXdr}`,
      operationType: 'milestone_approve',
      milestoneIndex: 1,
    });

    const prepRel1 = await service.prepareReleaseTransaction({
      slug,
      actorAddress: clientAddress,
      milestoneIndex: 1,
    });
    const completed = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepRel1.unsignedXdr}`,
      operationType: 'milestone_release',
      milestoneIndex: 1,
    });

    expect(completed.agreement.status).toBe('completed');
    expect(completed.guidance.inCustodyUsdc).toBe('0.00');
    expect(completed.guidance.releasedUsdc).toBe('100.00');
    // deploy + fund + checkin + approve_and_release0 + evidence1 + approve1 + release1 = 7 receipts (saved 2 txs!)
    expect(completed.transactions).toHaveLength(7);

    // 7. Read-only Demo flag (`isDemo = true`) blocks all mutations and hides PIN/QR
    await db
      .update(agreements)
      .set({ isDemo: true })
      .where(eq(agreements.id, created.agreement.id));

    const demoView = await service.getAgreementPublicView(slug, {
      viewerAddress: clientAddress,
      organizerAccessToken: revealed.organizerAccessToken,
      verifiedWalletProof: true,
    });
    expect(demoView.agreement.isDemo).toBe(true);
    expect(demoView.organizerCheckinCredentials).toBeNull();

    await expect(
      service.prepareFundingTransaction(slug, clientAddress)
    ).rejects.toThrow(/solo lectura/);

    // Clean up test fixture only
    await db
      .delete(agreements)
      .where(eq(agreements.id, created.agreement.id));
  });
});
