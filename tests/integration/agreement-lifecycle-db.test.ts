import { Keypair } from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { AgreementService } from '@/core/services/agreement-service';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { db } from '@/db';
import { agreements } from '@/db/schema';

function createDeterministicEscrowPortStub(): EscrowPort {
  let balance = 0;
  let counter = 1;
  const fakeContractId =
    'CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU';

  return {
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: Keypair.random().publicKey(),
        resolverAddress: Keypair.random().publicKey(),
        protocolFeeAddress: Keypair.random().publicKey(),
        deployTxHash: `deploy_tx_${Date.now()}_${counter++}`,
        deployLedger: 6320700 + counter,
        initTxHash: `init_tx_${Date.now()}_${counter++}`,
        initLedger: 6320700 + counter,
      };
    },
    async prepareFundEscrow(params) {
      balance = Number(params.amountUsdc);
      return {
        unsignedXdr: 'UNSIGNED_FUND_XDR',
        contractId: params.contractId,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        unsignedXdr: `UNSIGNED_STATUS_${params.milestoneIndex}`,
        contractId: params.contractId,
        operationType:
          params.milestoneIndex === 0
            ? 'milestone_checkin'
            : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
      };
    },
    async prepareApproveMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        contractId: params.contractId,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        contractId: params.contractId,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
      };
    },
    async submitSignedTransaction(params) {
      return {
        txHash: `confirmed_tx_${Date.now()}_${counter++}`,
        ledger: 6320800 + counter,
        contractId: params.contractId,
        feeSponsored: true,
        onChainBalanceUsdc: balance.toFixed(2),
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-TEST',
        balanceUsdc: balance.toFixed(2),
        milestones: [],
      };
    },
  };
}

describe('AgreementService + PostgreSQL full 2-session lifecycle integration', () => {
  it('executes full 2-milestone lifecycle, persists receipts, and blocks unauthorized/duplicate ops', async () => {
    const clientAddress = Keypair.random().publicKey();
    const providerAddress = Keypair.random().publicKey();
    const intruderAddress = Keypair.random().publicKey();

    const service = new AgreementService(createDeterministicEscrowPortStub());

    // 1. Client creates agreement
    const created = await service.createAgreement({
      title: 'Cobertura Fotográfica Concierto Test',
      eventName: 'Concierto Test Integración',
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
    expect(created.milestones).toHaveLength(2);

    // 2. Self-acceptance by client fails; acceptance by provider succeeds
    await expect(service.acceptAgreement(slug, clientAddress)).rejects.toThrow(
      /cuenta distinta/
    );
    const accepted = await service.acceptAgreement(slug, providerAddress);
    expect(accepted.agreement.status).toBe('accepted_awaiting_funding');

    // 3. Unauthorized funder fails; client funds escrow
    await expect(
      service.prepareFundingTransaction(slug, providerAddress)
    ).rejects.toThrow(/Solo el contratante/);

    const prepFund = await service.prepareFundingTransaction(slug, clientAddress);
    const funded = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepFund.unsignedXdr}`,
      operationType: 'fund_escrow',
    });
    expect(funded.agreement.status).toBe('funded_active');
    expect(funded.organizerCheckinCredentials?.pin).toMatch(/^\d{6}$/);

    // Check-in PIN must NOT leak to anonymous or provider view
    const providerView = await service.getAgreementPublicView(
      slug,
      providerAddress
    );
    expect(providerView.organizerCheckinCredentials).toBeNull();

    // 4. Wrong PIN fails; valid PIN check-in by provider succeeds
    await expect(
      service.prepareCheckinTransaction({
        slug,
        actorAddress: providerAddress,
        mode: 'pin',
        codeValue: '000000',
      })
    ).rejects.toThrow();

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

    // 5. Intruder cannot approve; client approves & partially releases Milestone 0
    await expect(
      service.prepareApproveTransaction({
        slug,
        actorAddress: intruderAddress,
        milestoneIndex: 0,
      })
    ).rejects.toThrow(/Solo el contratante/);

    const prepApp0 = await service.prepareApproveTransaction({
      slug,
      actorAddress: clientAddress,
      milestoneIndex: 0,
    });
    await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepApp0.unsignedXdr}`,
      operationType: 'milestone_approve',
      milestoneIndex: 0,
    });

    const prepRel0 = await service.prepareReleaseTransaction({
      slug,
      actorAddress: clientAddress,
      milestoneIndex: 0,
    });
    const afterM0 = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddress,
      signedXdr: `SIGNED:${prepRel0.unsignedXdr}`,
      operationType: 'milestone_release',
      milestoneIndex: 0,
    });

    expect(afterM0.agreement.status).toBe('milestone_1_released');
    expect(afterM0.guidance.releasedUsdc).toBe('40.00');
    expect(afterM0.guidance.inCustodyUsdc).toBe('60.00');

    // Duplicate release of Milestone 0 must fail
    await expect(
      service.prepareReleaseTransaction({
        slug,
        actorAddress: clientAddress,
        milestoneIndex: 0,
      })
    ).rejects.toThrow(/duplicada bloqueada/);

    // 6. Provider submits Milestone 1 deliverable evidence -> Client approves & releases final balance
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
    expect(completed.evidences).toHaveLength(2);
    expect(completed.evidences.every((e) => e.integrityVerified)).toBe(true);
    // deploy + init + fund + checkin + approve0 + release0 + evidence1 + approve1 + release1 = 9 receipts
    expect(completed.transactions).toHaveLength(9);

    // Clean up integration test fixture so local DB never mixes test stubs with live Testnet records
    await db
      .delete(agreements)
      .where(eq(agreements.id, created.agreement.id));
  });
});
