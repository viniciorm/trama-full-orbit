import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import {
  DomainRuleError,
  type MilestoneStateSnapshot,
  assertCanAcceptAgreement,
  assertCanApproveMilestone,
  assertCanFundAgreement,
  assertCanReleaseMilestone,
  assertCanSubmitMilestoneEvidence,
  computeAgreementGuidance,
} from '@/core/domain/state-machine';

describe('Agreement state machine, role guards, and anti-duplicate rules', () => {
  const client = Keypair.random().publicKey();
  const provider = Keypair.random().publicKey();
  const intruder = Keypair.random().publicKey();

  it('blocks self-dealing acceptance and double acceptance', () => {
    const draft = {
      status: 'awaiting_acceptance' as const,
      clientAddress: client,
      providerAddress: null,
      totalAmountUsdc: '100.00',
      escrowContractId: null,
    };

    expect(() => assertCanAcceptAgreement(draft, client)).toThrowError(
      DomainRuleError
    );
    expect(() => assertCanAcceptAgreement(draft, provider)).not.toThrow();

    const accepted = {
      ...draft,
      status: 'accepted_awaiting_funding' as const,
      providerAddress: provider,
    };
    expect(() => assertCanAcceptAgreement(accepted, intruder)).toThrowError(
      DomainRuleError
    );
  });

  it('enforces client-only funding and blocks duplicate funding', () => {
    const accepted = {
      status: 'accepted_awaiting_funding' as const,
      clientAddress: client,
      providerAddress: provider,
      totalAmountUsdc: '100.00',
      escrowContractId: null,
    };

    expect(() => assertCanFundAgreement(accepted, provider)).toThrowError(
      /Solo el contratante/
    );
    expect(() => assertCanFundAgreement(accepted, client)).not.toThrow();

    const funded = { ...accepted, status: 'funded_active' as const };
    expect(() => assertCanFundAgreement(funded, client)).toThrowError(
      /ya fueron depositados/
    );
  });

  it('enforces milestone ordering, role authorization, and blocks duplicate releases', () => {
    const agreement = {
      status: 'funded_active' as const,
      clientAddress: client,
      providerAddress: provider,
      totalAmountUsdc: '250.00',
      escrowContractId: 'CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU',
    };

    const milestones: MilestoneStateSnapshot[] = [
      { index: 0, title: 'Hito 1', amountUsdc: '100.00', status: 'pending' },
      { index: 1, title: 'Hito 2', amountUsdc: '150.00', status: 'pending' },
    ];

    // Client or intruder cannot submit provider evidence
    expect(() =>
      assertCanSubmitMilestoneEvidence(agreement, milestones, 0, client)
    ).toThrowError(/Solo el prestador/);
    expect(() =>
      assertCanSubmitMilestoneEvidence(agreement, milestones, 0, intruder)
    ).toThrowError(/Solo el prestador/);

    // Provider cannot submit Milestone 2 before Milestone 1 check-in
    expect(() =>
      assertCanSubmitMilestoneEvidence(agreement, milestones, 1, provider)
    ).toThrowError(/Primero debes realizar el check-in/);

    // Client cannot approve before evidence is submitted
    expect(() =>
      assertCanApproveMilestone(agreement, milestones, 0, client)
    ).toThrowError(/aún no ha registrado evidencia/);

    // Valid Milestone 1 evidence -> approval -> release
    milestones[0] = { ...milestones[0], status: 'evidence_submitted' };
    expect(() =>
      assertCanApproveMilestone(agreement, milestones, 0, provider)
    ).toThrowError(/Solo el contratante/);
    expect(() =>
      assertCanApproveMilestone(agreement, milestones, 0, client)
    ).not.toThrow();

    // Cannot release before approval
    expect(() =>
      assertCanReleaseMilestone(agreement, milestones, 0, client)
    ).toThrowError(/debe estar aprobado/);

    milestones[0] = { ...milestones[0], status: 'approved' };
    expect(() =>
      assertCanReleaseMilestone(agreement, milestones, 0, intruder)
    ).toThrowError(/Solo el contratante/);
    expect(() =>
      assertCanReleaseMilestone(agreement, milestones, 0, client)
    ).not.toThrow();

    // Duplicate release is strictly blocked
    milestones[0] = { ...milestones[0], status: 'released' };
    expect(() =>
      assertCanReleaseMilestone(agreement, milestones, 0, client)
    ).toThrowError(/Operación duplicada bloqueada/);

    // Financial guidance reflects partial release accurately
    const guidance = computeAgreementGuidance(
      { ...agreement, status: 'milestone_1_released' },
      milestones
    );
    expect(guidance.totalCommittedUsdc).toBe('250.00');
    expect(guidance.releasedUsdc).toBe('100.00');
    expect(guidance.inCustodyUsdc).toBe('150.00');
    expect(guidance.responsibleRole).toBe('prestador');
  });
});
