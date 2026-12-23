import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  deriveIsolatedSandboxKeypair,
  signGuidedDemoTestnetTx,
} from '@/adapters/stellar/demo-sandbox-service';
import { NETWORK_PASSPHRASE } from '@/adapters/escrow/trustless-work-v2-adapter';
import { calculateDisputeResolutionBreakdown } from '@/core/domain/fees';
import {
  AgreementService,
} from '@/core/services/agreement-service';
import {
  computeAgreementGuidance,
  formatExactStroopsToUsdc,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { db } from '@/db';
import {
  agreements,
  demoSandboxSessions,
  milestones,
  sponsorshipReservations,
} from '@/db/schema';

function buildSorobanCallXdr(
  signerKp: StellarSdk.Keypair,
  contractId: string,
  fnName: string
): string {
  const acc = new StellarSdk.Account(signerKp.publicKey(), '100');
  const contract = new StellarSdk.Contract(contractId);
  const tx = new StellarSdk.TransactionBuilder(acc, {
    fee: '10000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(fnName))
    .setTimeout(60)
    .build();
  return tx.toXDR();
}

describe('BUG-FO-001 — Guided Demo Arbitrator Role, Stroop-Exact Splits, Security Firewall & 3-Milestone Continuity', () => {
  it('computes stroop-exact fee breakdowns for Option A (100% refund), Option B (100% payout), Option C (partial & 7-decimal stroop split), and rejects unauthorized recipients or sum mismatches', () => {
    const client = StellarSdk.Keypair.random().publicKey();
    const provider = StellarSdk.Keypair.random().publicKey();
    const attacker = StellarSdk.Keypair.random().publicKey();

    // Option A: 100% Refund to Client on 1.00 USDC (0% TRAMA fee, 0.3% TW fee)
    const optA = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.00',
      clientAddress: client,
      providerAddress: provider,
      distributions: [{ recipientAddress: client, amountUsdc: '1.00' }],
      platformFeeBps: 0,
    });
    expect(optA.clientGrossStroops).toBe(10_000_000n);
    expect(optA.clientNetStroops).toBe(9_970_000n);
    expect(optA.clientNetUsdc).toBe('0.997');
    expect(optA.providerNetStroops).toBe(0n);
    expect(optA.totalProtocolFeeStroops).toBe(30_000n);

    // Option B: 100% Payout to Provider on 1.00 USDC
    const optB = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.00',
      clientAddress: client,
      providerAddress: provider,
      distributions: [{ recipientAddress: provider, amountUsdc: '1.00' }],
      platformFeeBps: 0,
    });
    expect(optB.providerNetStroops).toBe(9_970_000n);
    expect(optB.clientNetStroops).toBe(0n);

    // Option C1: 60% / 40% Split on 1.00 USDC -> matches live Soroban tw_disp_resolve event (5,982,000 + 3,988,000 + 30,000 = 10,000,000)
    const optC6040 = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.00',
      clientAddress: client,
      providerAddress: provider,
      distributions: [
        { recipientAddress: client, amountUsdc: '0.60' },
        { recipientAddress: provider, amountUsdc: '0.40' },
      ],
      platformFeeBps: 0,
    });
    expect(optC6040.clientNetStroops).toBe(5_982_000n);
    expect(optC6040.providerNetStroops).toBe(3_988_000n);
    expect(
      optC6040.clientNetStroops +
        optC6040.providerNetStroops +
        optC6040.totalProtocolFeeStroops
    ).toBe(10_000_000n);

    // Option C2: 7-decimal minimum-unit stroop precision (0.3333333 + 0.6666667 = 1.0000000 USDC)
    expect(parseUsdcToStroops('0.3333333')).toBe(3_333_333n);
    expect(formatExactStroopsToUsdc(3_333_333n)).toBe('0.3333333');
    const optStroopExact = calculateDisputeResolutionBreakdown({
      milestoneAmountUsdc: '1.00',
      clientAddress: client,
      providerAddress: provider,
      distributions: [
        { recipientAddress: client, amountUsdc: '0.3333333' },
        { recipientAddress: provider, amountUsdc: '0.6666667' },
      ],
      platformFeeBps: 0,
    });
    expect(
      optStroopExact.clientGrossStroops + optStroopExact.providerGrossStroops
    ).toBe(10_000_000n);

    // Security: Reject 3rd-party attacker recipient
    expect(() =>
      calculateDisputeResolutionBreakdown({
        milestoneAmountUsdc: '1.00',
        clientAddress: client,
        providerAddress: provider,
        distributions: [{ recipientAddress: attacker, amountUsdc: '1.00' }],
        platformFeeBps: 0,
      })
    ).toThrowError(/contratante y el prestador/);

    // Security: Reject under-allocation & over-allocation
    expect(() =>
      calculateDisputeResolutionBreakdown({
        milestoneAmountUsdc: '1.00',
        clientAddress: client,
        providerAddress: provider,
        distributions: [{ recipientAddress: client, amountUsdc: '0.99' }],
        platformFeeBps: 0,
      })
    ).toThrowError(/coincidir exactamente/);

    expect(() =>
      calculateDisputeResolutionBreakdown({
        milestoneAmountUsdc: '1.00',
        clientAddress: client,
        providerAddress: provider,
        distributions: [{ recipientAddress: client, amountUsdc: '1.0000001' }],
        platformFeeBps: 0,
      })
    ).toThrowError(/coincidir exactamente/);
  });

  it('enforces per-session Arbitrator HKDF isolation, blocks Client/Provider from signing resolve_dispute, blocks Arbitrator from non-resolution calls or foreign sessions, and blocks legacy pre-BUG-FO-001 sessions cleanly', async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    const sessionAId = crypto.randomUUID();
    const sessionBId = crypto.randomUUID();
    const legacySessionId = crypto.randomUUID();

    const tokenA = `tok-arb-a-${suffix}`;
    const tokenB = `tok-arb-b-${suffix}`;
    const tokenLegacy = `tok-legacy-${suffix}`;
    const sha = (s: string) =>
      crypto.createHash('sha256').update(s, 'utf8').digest('hex');

    const clientAKp = deriveIsolatedSandboxKeypair(sessionAId, 'client');
    const providerAKp = deriveIsolatedSandboxKeypair(sessionAId, 'provider');
    const arbAKp = deriveIsolatedSandboxKeypair(sessionAId, 'arbitrator');

    const clientBKp = deriveIsolatedSandboxKeypair(sessionBId, 'client');
    const providerBKp = deriveIsolatedSandboxKeypair(sessionBId, 'provider');
    const arbBKp = deriveIsolatedSandboxKeypair(sessionBId, 'arbitrator');

    // Distinct per-session arbitrator keys
    expect(arbAKp.publicKey()).not.toBe(arbBKp.publicKey());
    expect(arbAKp.publicKey()).not.toBe(clientAKp.publicKey());
    expect(arbAKp.publicKey()).not.toBe(providerAKp.publicKey());

    const contractA =
      'CBBQ3HF2DFK7UJHIRN5N67B3YAF7FMJ3ZFKT3EFGRRQWVE5TJV72LAAP';
    const contractB =
      'CBBB4BORUKFVSLBXF3V7OFXZ4IMRTN3RNRNBFUFQVJDZHMO3C4L3NJWT';
    const contractNormal =
      'CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS';

    const [agA] = await db
      .insert(agreements)
      .values({
        slug: `bugfo001-a-${suffix}`,
        engagementId: `FO1A-${suffix}`,
        title: 'Sandbox Session A',
        eventName: 'Demo A',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Software Dev Sandbox A',
        clientLabel: 'Client A',
        providerLabel: 'Provider A',
        clientAddress: clientAKp.publicKey(),
        providerAddress: providerAKp.publicKey(),
        arbiterAddress: arbAKp.publicKey(),
        escrowResolverAddress: arbAKp.publicKey(),
        totalAmountUsdc: '2.50',
        agreementCommitmentHash:
          's256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        agreementSalt: '0'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '0'.repeat(64),
        checkinPinSalt: '0'.repeat(32),
        isSandbox: true,
        status: 'disputed',
        escrowContractId: contractA,
      })
      .returning();

    const [agLegacy] = await db
      .insert(agreements)
      .values({
        slug: `bugfo001-leg-${suffix}`,
        engagementId: `FO1L-${suffix}`,
        title: 'Legacy 2-Role Sandbox Session',
        eventName: 'Legacy Demo',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Legacy pre-BUG-FO-001 session',
        clientLabel: 'Legacy Client',
        providerLabel: 'Legacy Provider',
        clientAddress: clientBKp.publicKey(),
        providerAddress: providerBKp.publicKey(),
        arbiterAddress: null,
        escrowResolverAddress: StellarSdk.Keypair.random().publicKey(),
        totalAmountUsdc: '2.50',
        agreementCommitmentHash:
          's256:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        agreementSalt: '1'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '1'.repeat(64),
        checkinPinSalt: '1'.repeat(32),
        isSandbox: true,
        status: 'disputed',
        escrowContractId: contractB,
      })
      .returning();

    try {
      await db.insert(demoSandboxSessions).values([
        {
          id: sessionAId,
          tokenHash: sha(tokenA),
          templateId: 'software_development',
          clientAddress: clientAKp.publicKey(),
          providerAddress: providerAKp.publicKey(),
          arbitratorAddress: arbAKp.publicKey(),
          agreementSlug: agA.slug,
          opsExecuted: 4,
          expiresAt: new Date(Date.now() + 3600_000),
        },
        {
          id: legacySessionId,
          tokenHash: sha(tokenLegacy),
          templateId: 'software_development',
          clientAddress: clientBKp.publicKey(),
          providerAddress: providerBKp.publicKey(),
          arbitratorAddress: null,
          agreementSlug: agLegacy.slug,
          opsExecuted: 4,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      ]);

      // 1. Authorized Arbitrator of Session A CAN sign `resolve_dispute` on Contract A
      const validResolveXdr = buildSorobanCallXdr(
        arbAKp,
        contractA,
        'resolve_dispute'
      );
      const signed = await signGuidedDemoTestnetTx({
        sandboxSessionId: sessionAId,
        sandboxToken: tokenA,
        role: 'arbitrator',
        unsignedXdr: validResolveXdr,
      });
      expect(signed.signedXdr).toBeTruthy();

      // 2. Arbitrator CANNOT sign non-arbitrator functions (`approve_and_release_milestones` / `fund_escrow`)
      const forbiddenReleaseByArb = buildSorobanCallXdr(
        arbAKp,
        contractA,
        'approve_and_release_milestones'
      );
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionAId,
          sandboxToken: tokenA,
          role: 'arbitrator',
          unsignedXdr: forbiddenReleaseByArb,
        })
      ).rejects.toThrowError(/solo puede firmar operaciones oficiales de resolución/);

      // 3. Client / Provider CANNOT sign `resolve_dispute`
      const forbiddenResolveByClient = buildSorobanCallXdr(
        clientAKp,
        contractA,
        'resolve_dispute'
      );
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionAId,
          sandboxToken: tokenA,
          role: 'client',
          unsignedXdr: forbiddenResolveByClient,
        })
      ).rejects.toThrowError(/solo el rol de Árbitro/);

      // 4. Arbitrator of Session A CANNOT sign `resolve_dispute` on a normal agreement or another session's contract
      const foreignContractXdr = buildSorobanCallXdr(
        arbAKp,
        contractNormal,
        'resolve_dispute'
      );
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionAId,
          sandboxToken: tokenA,
          role: 'arbitrator',
          unsignedXdr: foreignContractXdr,
        })
      ).rejects.toThrowError(/contrato Trustless Work V2 de esta sesión/);

      // 5. Wrong token (cross-session hijack attempt) rejected
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionAId,
          sandboxToken: tokenB,
          role: 'arbitrator',
          unsignedXdr: validResolveXdr,
        })
      ).rejects.toThrowError(/inválida/);

      // 6. Legacy 2-role session rejects interactive arbitrator signing without exposing shared mediator keys
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: legacySessionId,
          sandboxToken: tokenLegacy,
          role: 'arbitrator',
          unsignedXdr: validResolveXdr,
        })
      ).rejects.toThrowError(/Reiniciar Demo/);
    } finally {
      await db
        .delete(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, sessionAId));
      await db
        .delete(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, legacySessionId));
      await db.delete(agreements).where(eq(agreements.id, agA.id));
      await db.delete(agreements).where(eq(agreements.id, agLegacy.id));
    }
  });

  it('preserves 3-milestone Software Development continuity & Pool C reservation after resolving Milestone 2 dispute, then settles Milestone 3 to completed', async () => {
    const clientKp = StellarSdk.Keypair.random();
    const providerKp = StellarSdk.Keypair.random();
    const arbiterKp = StellarSdk.Keypair.random();
    const contractId =
      'CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM';
    let txSeq = 1;

    const mockPort: EscrowPort = {
      isOfficialSdkConfigured: () => false,
      ensureEscrowDeployed: async () => ({
        contractId,
        adminAddress: StellarSdk.Keypair.random().publicKey(),
        resolverAddress: arbiterKp.publicKey(),
        protocolFeeAddress:
          'GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF',
        deployTxHash: 'a'.repeat(64),
        deployLedger: 7001,
        usedOfficialFactory: true,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareFundEscrow: async (p) => ({
        unsignedXdr: `FUND:${p.contractId}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'fund_escrow',
        expectedSigner: p.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareUpdateMilestoneStatus: async (p) => ({
        unsignedXdr: `EV:${p.milestoneIndex}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType:
          p.milestoneIndex === 0 ? 'milestone_checkin' : 'milestone_evidence',
        expectedSigner: p.serviceProviderAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareApproveMilestone: async (p) => ({
        unsignedXdr: `APP:${p.milestoneIndex}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'milestone_approve',
        expectedSigner: p.approverAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareApproveAndReleaseMilestone: async (p) => ({
        unsignedXdr: `APPREL:${p.milestoneIndex}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'milestone_approve_and_release',
        expectedSigner: p.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareReleaseMilestone: async (p) => ({
        unsignedXdr: `REL:${p.milestoneIndex}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'milestone_release',
        expectedSigner: p.releaseSignerAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareDisputeMilestone: async (p) => ({
        unsignedXdr: `DISP:${p.milestoneIndex}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'milestone_dispute',
        expectedSigner: p.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareResolveDispute: async (p) => ({
        unsignedXdr: `RES:${p.milestoneIndices[0]}`,
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'dispute_resolve',
        expectedSigner: p.disputeResolverAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      submitSignedTransaction: async (p) => {
        const hash = crypto
          .createHash('sha256')
          .update(`${p.operationType}:${txSeq++}:${Date.now()}`)
          .digest('hex');
        return {
          txHash: hash,
          ledger: 7000 + txSeq,
          contractId: p.contractId,
          feeSponsored: true,
          onChainBalanceUsdc: '2.50',
          routeUsed: 'soroban-rpc-direct',
        };
      },
      getOnChainEscrowState: async () => ({
        contractId,
        engagementId: 'TEST',
        balanceUsdc: '0.00',
        viewerUrl: '',
        milestones: [],
      }),
    };

    const svc = new AgreementService(mockPort);
    const created = await svc.createAgreement({
      category: 'software_development',
      isSandbox: true,
      initiatorRole: 'client',
      initiatorAddress: clientKp.publicKey(),
      arbiterAddress: arbiterKp.publicKey(),
      title: '[Guided Demo] Software Development 3-Milestone Continuity',
      eventName: 'Booking Portal v1.0',
      eventDate: '2026-12-29',
      eventLocation: 'Remote',
      serviceScope: '3-milestone software build verifying intermediate dispute continuity.',
      clientLabel: 'Client Co',
      providerLabel: 'Dev Studio',
      milestones: [
        {
          title: 'M1 Prototype',
          description: 'Clickable prototype',
          amountUsdc: '0.75',
          verificationType: 'deliverable_evidence',
        },
        {
          title: 'M2 Staging Build',
          description: 'Staging functional release',
          amountUsdc: '1.00',
          verificationType: 'deliverable_evidence',
        },
        {
          title: 'M3 Final Production',
          description: 'Final repo & production handover',
          amountUsdc: '0.75',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const slug = created.agreement.slug;
    try {
      await svc.acceptAgreement(slug, providerKp.publicKey());

      // Simulate funded state + active Pool C reservation directly in DB
      await db
        .update(agreements)
        .set({
          status: 'milestone_1_released',
          escrowContractId: contractId,
          escrowResolverAddress: arbiterKp.publicKey(),
        })
        .where(eq(agreements.id, created.agreement.id));
      await db
        .update(milestones)
        .set({ status: 'released', releasedNetAmountUsdc: '0.7477' })
        .where(eq(milestones.id, created.milestones[0].id));
      await db.insert(sponsorshipReservations).values({
        agreementId: created.agreement.id,
        slug,
        pendingMilestonesCount: 3,
        reservedStroops: '3500000',
        rentRateSnapshotStroops: '100',
        status: 'active',
      });

      // Provider initiates dispute on Milestone 2 (`index = 1`)
      const prepDisp = await svc.prepareDisputeTransaction({
        slug,
        actorAddress: providerKp.publicKey(),
        milestoneIndex: 1,
        reason: 'Scope disagreement on staging API integration',
      });
      const afterDispute = await svc.confirmAndPersistSignedOperation({
        slug,
        actorAddress: providerKp.publicKey(),
        signedXdr: `SIG:${prepDisp.unsignedXdr}`,
        operationType: 'milestone_dispute',
        prepareToken: prepDisp.prepareToken,
        requirePrepareToken: true,
        milestoneIndex: 1,
        pendingDisputeReason: prepDisp.pendingDisputeReason,
      });
      expect(afterDispute.agreement.status).toBe('disputed');
      expect(afterDispute.guidance.responsibleRole).toBe('arbitro');

      // Unauthorized Client attempt to resolve dispute MUST fail 403
      await expect(
        svc.prepareResolveDisputeTransaction({
          slug,
          actorAddress: clientKp.publicKey(),
          milestoneIndex: 1,
          distributions: [
            { recipientAddress: clientKp.publicKey(), amountUsdc: '1.00' },
          ],
        })
      ).rejects.toThrowError(/Solo la cuenta árbitro/);

      // Authorized Arbitrator resolves Milestone 2 with 50/50 split (`0.50` / `0.50 USDC`)
      const prepRes = await svc.prepareResolveDisputeTransaction({
        slug,
        actorAddress: arbiterKp.publicKey(),
        milestoneIndex: 1,
        distributions: [
          { recipientAddress: clientKp.publicKey(), amountUsdc: '0.50' },
          { recipientAddress: providerKp.publicKey(), amountUsdc: '0.50' },
        ],
        resolutionReasonOffChain:
          '50% staging core completed; 50% refunded to client (stored strictly off-chain).',
      });
      const afterResolveM2 = await svc.confirmAndPersistSignedOperation({
        slug,
        actorAddress: arbiterKp.publicKey(),
        signedXdr: `SIG:${prepRes.unsignedXdr}`,
        operationType: 'dispute_resolve',
        prepareToken: prepRes.prepareToken,
        requirePrepareToken: true,
        milestoneIndex: 1,
        pendingResolution: prepRes.pendingResolution,
      });

      // CRITICAL CONTINUITY CHECKS:
      // 1. Agreement returns to `'milestone_1_released'` (NOT prematurely terminal!)
      expect(afterResolveM2.agreement.status).toBe('milestone_1_released');
      expect(afterResolveM2.milestones[1].status).toBe('resolved');
      expect(afterResolveM2.milestones[1].resolvedClientNetUsdc).toBe('0.4985');
      expect(afterResolveM2.milestones[1].resolvedProviderNetUsdc).toBe(
        '0.4985'
      );
      expect(afterResolveM2.milestones[1].resolutionReasonOffChain).toContain(
        'off-chain'
      );
      // 2. Remaining custody accurately shows Milestone 3's 0.75 USDC & next responsible role is Provider!
      expect(afterResolveM2.guidance.inCustodyUsdc).toBe('0.75');
      expect(afterResolveM2.guidance.responsibleRole).toBe('prestador');
      // 3. Pool C reservation MUST still be `'active'` (NOT prematurely settled!)
      const [poolCMid] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, created.agreement.id));
      expect(poolCMid.status).toBe('active');

      // 4. Provider submits Milestone 3 (`index = 2`) evidence & Client approves+releases Milestone 3!
      const prepEv3 = await svc.prepareDeliverableEvidenceTransaction({
        slug,
        actorAddress: providerKp.publicKey(),
        milestoneIndex: 2,
        summary: 'Final production repository & test suite delivered',
        deliveryUrl: 'https://github.com/example/final-handover',
        deliverableCount: 1,
      });
      await svc.confirmAndPersistSignedOperation({
        slug,
        actorAddress: providerKp.publicKey(),
        signedXdr: `SIG:${prepEv3.unsignedXdr}`,
        operationType: 'milestone_evidence',
        prepareToken: prepEv3.prepareToken,
        requirePrepareToken: true,
        milestoneIndex: 2,
        pendingEvidence: prepEv3.pendingEvidence,
      });

      const prepRel3 = await svc.prepareApproveAndReleaseTransaction({
        slug,
        actorAddress: clientKp.publicKey(),
        milestoneIndex: 2,
      });
      const finalCompleted = await svc.confirmAndPersistSignedOperation({
        slug,
        actorAddress: clientKp.publicKey(),
        signedXdr: `SIG:${prepRel3.unsignedXdr}`,
        operationType: 'milestone_approve_and_release',
        prepareToken: prepRel3.prepareToken,
        requirePrepareToken: true,
        milestoneIndex: 2,
      });

      expect(finalCompleted.agreement.status).toBe('completed');
      expect(finalCompleted.guidance.inCustodyUsdc).toBe('0.00');
      expect(finalCompleted.guidance.releasedUsdc).toBe('2.50');

      // 5. Pool C reservation is ONLY NOW transitioned to `'settled'`!
      const [poolCFinal] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, created.agreement.id));
      expect(poolCFinal.status).toBe('settled');
    } finally {
      await db
        .delete(agreements)
        .where(eq(agreements.id, created.agreement.id));
    }
  });
});
