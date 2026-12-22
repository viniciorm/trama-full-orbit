import { StrKey } from '@stellar/stellar-sdk';
import type {
  AgreementInitiatorRole,
  AgreementStatus,
  MilestoneStatus,
} from '@/db/schema';

export const PENDING_CLIENT_PLACEHOLDER = 'PENDING_CLIENT';

export class DomainRuleError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus = 400) {
    super(message);
    this.name = 'DomainRuleError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface AgreementStateSnapshot {
  status: AgreementStatus;
  initiatorRole?: AgreementInitiatorRole;
  clientAddress: string;
  providerAddress: string | null;
  totalAmountUsdc: string;
  escrowContractId: string | null;
}

export interface MilestoneStateSnapshot {
  index: number;
  title: string;
  amountUsdc: string;
  status: MilestoneStatus;
  releasedNetAmountUsdc?: string | null;
}

export function isValidStellarAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
}

export function isValidClassicStellarAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address);
}

export function isSmartAccountContractAddress(address: string): boolean {
  return StrKey.isValidContract(address);
}

export function parseUsdcToStroops(amountUsdc: string | number): bigint {
  const num = typeof amountUsdc === 'number' ? amountUsdc : Number(amountUsdc);
  if (!Number.isFinite(num) || num <= 0) {
    throw new DomainRuleError(
      'INVALID_AMOUNT',
      'El monto en USDC debe ser mayor que cero.',
      400
    );
  }
  const stroops = Math.round(num * 1e7);
  if (stroops <= 0) {
    throw new DomainRuleError('INVALID_AMOUNT', 'Monto demasiado pequeño.', 400);
  }
  return BigInt(stroops);
}

export function formatStroopsToUsdc(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const frac = stroops % 10_000_000n;
  const fracStr = frac.toString().padStart(7, '0').replace(/0+$/, '');
  if (fracStr.length <= 2) {
    return `${whole}.${fracStr.padEnd(2, '0')}`;
  }
  return `${whole}.${fracStr.slice(0, 4)}`;
}

/**
 * Validates agreement acceptance across both directions:
 * - Default (`initiatorRole === 'client'`): invited Provider (`G...` or `C...`) accepts.
 * - Provider-originated quote (`initiatorRole === 'provider'`): invited Client (`G...` or `C...`) accepts.
 */
export function assertCanAcceptAgreement(
  agreement: AgreementStateSnapshot,
  actorAddress: string
): void {
  if (!isValidStellarAddress(actorAddress)) {
    throw new DomainRuleError(
      'INVALID_PROVIDER_ADDRESS',
      'Conecta una cuenta Stellar válida (G... o Smart Account C...) para aceptar el acuerdo.',
      400
    );
  }
  if (agreement.status !== 'awaiting_acceptance') {
    throw new DomainRuleError(
      'AGREEMENT_ALREADY_ACCEPTED',
      'Este acuerdo ya fue aceptado o no admite nuevas aceptaciones.',
      409
    );
  }
  const isProviderOriginated =
    agreement.initiatorRole === 'provider' ||
    agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER;

  if (isProviderOriginated) {
    if (actorAddress === agreement.providerAddress) {
      throw new DomainRuleError(
        'SELF_DEALING_FORBIDDEN',
        'El contratante debe ser una cuenta distinta a la del prestador que creó la propuesta.',
        403
      );
    }
  } else if (actorAddress === agreement.clientAddress) {
    throw new DomainRuleError(
      'SELF_DEALING_FORBIDDEN',
      'El prestador debe ser una cuenta distinta a la del contratante.',
      403
    );
  }
}

export function assertCanFundAgreement(
  agreement: AgreementStateSnapshot,
  actorAddress: string
): void {
  if (
    !agreement.clientAddress ||
    agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER ||
    actorAddress !== agreement.clientAddress
  ) {
    throw new DomainRuleError(
      'UNAUTHORIZED_FUNDER',
      'Solo el contratante titular del acuerdo puede depositar los fondos en custodia.',
      403
    );
  }
  if (agreement.status === 'awaiting_acceptance' || !agreement.providerAddress) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_ACCEPTED',
      'La contraparte debe aceptar las condiciones antes de depositar la custodia.',
      409
    );
  }
  if (agreement.status !== 'accepted_awaiting_funding') {
    throw new DomainRuleError(
      'ESCROW_ALREADY_FUNDED',
      'Los fondos de este acuerdo ya fueron depositados en custodia.',
      409
    );
  }
}

export function assertCanSubmitMilestoneEvidence(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string
): MilestoneStateSnapshot {
  if (!agreement.providerAddress || actorAddress !== agreement.providerAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_PROVIDER',
      'Solo el prestador asignado al acuerdo puede registrar avances o evidencias.',
      403
    );
  }
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released'
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_IN_EXECUTION',
      'El acuerdo debe estar fondeado en custodia activa para registrar cumplimiento.',
      409
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status !== 'pending') {
    throw new DomainRuleError(
      'DUPLICATE_EVIDENCE_SUBMISSION',
      'Este hito ya tiene evidencia registrada o ya fue procesado.',
      409
    );
  }
  if (milestoneIndex === 1) {
    const m0 = milestones.find((m) => m.index === 0);
    if (!m0 || m0.status === 'pending') {
      throw new DomainRuleError(
        'PREVIOUS_MILESTONE_INCOMPLETE',
        'Primero debes realizar el check-in del Hito 1 antes de registrar la entrega final.',
        409
      );
    }
  }
  return target;
}

export function assertCanApproveMilestone(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string
): MilestoneStateSnapshot {
  if (actorAddress !== agreement.clientAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_APPROVER',
      'Solo el contratante autorizado puede aprobar hitos del acuerdo.',
      403
    );
  }
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released'
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_ACTIVE',
      'El acuerdo no se encuentra en estado activo con custodia.',
      409
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status === 'pending') {
    throw new DomainRuleError(
      'EVIDENCE_REQUIRED_BEFORE_APPROVAL',
      'El prestador aún no ha registrado evidencia verificable para este hito.',
      409
    );
  }
  if (target.status === 'approved' || target.status === 'released') {
    throw new DomainRuleError(
      'MILESTONE_ALREADY_APPROVED',
      'Este hito ya fue aprobado previamente.',
      409
    );
  }
  return target;
}

export function assertCanDeployAgreementEscrow(
  agreement: AgreementStateSnapshot,
  actorAddress: string
): void {
  assertCanFundAgreement(agreement, actorAddress);
  if (agreement.escrowContractId) {
    throw new DomainRuleError(
      'ESCROW_ALREADY_DEPLOYED',
      'Este acuerdo ya cuenta con un contrato de custodia desplegado.',
      409
    );
  }
}

export function assertCanApproveAndReleaseMilestone(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string
): MilestoneStateSnapshot {
  if (actorAddress !== agreement.clientAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_APPROVER_AND_RELEASER',
      'Solo el contratante autorizado (aprobador y liberador) puede aprobar y liberar el hito en una sola firma.',
      403
    );
  }
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released'
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_ACTIVE',
      'El acuerdo no se encuentra en estado activo con custodia.',
      409
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status === 'released') {
    throw new DomainRuleError(
      'DUPLICATE_RELEASE_FORBIDDEN',
      'El pago de este hito ya fue liberado. Operación duplicada bloqueada.',
      409
    );
  }
  if (target.status === 'pending') {
    throw new DomainRuleError(
      'EVIDENCE_REQUIRED_BEFORE_APPROVAL',
      'El prestador debe registrar primero la evidencia verificable antes de aprobar y liberar.',
      409
    );
  }
  if (target.status === 'approved') {
    throw new DomainRuleError(
      'MILESTONE_ALREADY_APPROVED_USE_RELEASE',
      'Este hito ya cuenta con aprobación registrada; utiliza la acción de liberar pago para evitar una aprobación duplicada.',
      409
    );
  }
  return target;
}

export function assertCanReleaseMilestone(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string
): MilestoneStateSnapshot {
  if (actorAddress !== agreement.clientAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_RELEASE_SIGNER',
      'Solo el contratante autorizado puede liberar pagos de la custodia.',
      403
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status === 'released') {
    throw new DomainRuleError(
      'DUPLICATE_RELEASE_FORBIDDEN',
      'El pago de este hito ya fue liberado. Operación duplicada bloqueada.',
      409
    );
  }
  if (target.status !== 'approved') {
    throw new DomainRuleError(
      'MILESTONE_NOT_APPROVED',
      'El hito debe estar aprobado antes de liberar los fondos.',
      409
    );
  }
  return target;
}

export interface AgreementGuidanceSummary {
  totalCommittedUsdc: string;
  inCustodyUsdc: string;
  releasedUsdc: string;
  pendingDepositUsdc: string;
  nextStepTitle: string;
  nextStepDescription: string;
  responsibleRole: 'contratante' | 'prestador' | 'ninguno';
}

export function computeAgreementGuidance(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[]
): AgreementGuidanceSummary {
  const sorted = [...milestones].sort((a, b) => a.index - b.index);
  const totalStroops = sorted.reduce(
    (acc, m) => acc + parseUsdcToStroops(m.amountUsdc),
    0n
  );

  const isFundedOrLater =
    agreement.status === 'funded_active' ||
    agreement.status === 'milestone_1_released' ||
    agreement.status === 'completed';

  const releasedStroops = sorted
    .filter((m) => m.status === 'released')
    .reduce((acc, m) => acc + parseUsdcToStroops(m.amountUsdc), 0n);

  const inCustodyStroops = isFundedOrLater ? totalStroops - releasedStroops : 0n;
  const pendingDepositStroops = isFundedOrLater ? 0n : totalStroops;

  let nextStepTitle = 'Acuerdo finalizado';
  let nextStepDescription =
    'Todos los hitos fueron verificados y los pagos han sido liberados en su totalidad.';
  let responsibleRole: 'contratante' | 'prestador' | 'ninguno' = 'ninguno';

  if (agreement.status === 'awaiting_acceptance') {
    const isProviderOriginated =
      agreement.initiatorRole === 'provider' ||
      agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER;
    if (isProviderOriginated) {
      nextStepTitle = 'Compartir propuesta y esperar confirmación del contratante';
      nextStepDescription =
        'Envía el enlace de la propuesta a tu cliente para que confirme las condiciones y active la custodia.';
      responsibleRole = 'contratante';
    } else {
      nextStepTitle = 'Compartir enlace y esperar aceptación del prestador';
      nextStepDescription =
        'Envía el enlace del acuerdo al fotógrafo o prestador para que revise los hitos y confirme su cuenta.';
      responsibleRole = 'prestador';
    }
  } else if (agreement.status === 'accepted_awaiting_funding') {
    nextStepTitle = `Depositar ${formatStroopsToUsdc(totalStroops)} USDC en custodia`;
    nextStepDescription =
      'Las condiciones fueron aceptadas por ambas partes. El contratante debe fondear la custodia para activar la cobertura.';
    responsibleRole = 'contratante';
  } else {
    const m0 = sorted[0];
    const m1 = sorted[1];
    if (m0 && m0.status === 'pending') {
      nextStepTitle = 'Realizar check-in presencial (Hito 1)';
      nextStepDescription =
        'Al llegar al recinto del evento, el prestador valida el código PIN o QR mostrado por el contratante.';
      responsibleRole = 'prestador';
    } else if (m0 && m0.status === 'evidence_submitted') {
      nextStepTitle = `Aprobar Hito 1 (${m0.amountUsdc} USDC)`;
      nextStepDescription =
        'Check-in verificado. El contratante debe confirmar y aprobar el primer hito.';
      responsibleRole = 'contratante';
    } else if (m0 && m0.status === 'approved') {
      nextStepTitle = `Liberar pago parcial del Hito 1 (${m0.amountUsdc} USDC)`;
      nextStepDescription =
        'Hito 1 aprobado. El contratante debe autorizar la liberación parcial desde la custodia.';
      responsibleRole = 'contratante';
    } else if (m1 && m1.status === 'pending') {
      nextStepTitle = 'Registrar entrega final de fotografías (Hito 2)';
      nextStepDescription =
        'El prestador debe registrar el enlace de entrega y generar la huella verificable SHA-256.';
      responsibleRole = 'prestador';
    } else if (m1 && m1.status === 'evidence_submitted') {
      nextStepTitle = `Revisar evidencia y aprobar Hito 2 (${m1.amountUsdc} USDC)`;
      nextStepDescription =
        'Entrega registrada con sello SHA-256. El contratante debe revisar y aprobar el segundo hito.';
      responsibleRole = 'contratante';
    } else if (m1 && m1.status === 'approved') {
      nextStepTitle = `Liberar pago final del Hito 2 (${m1.amountUsdc} USDC)`;
      nextStepDescription =
        'Hito 2 aprobado. El contratante debe autorizar la liberación del saldo restante.';
      responsibleRole = 'contratante';
    }
  }

  return {
    totalCommittedUsdc: formatStroopsToUsdc(totalStroops),
    inCustodyUsdc: formatStroopsToUsdc(inCustodyStroops),
    releasedUsdc: formatStroopsToUsdc(releasedStroops),
    pendingDepositUsdc: formatStroopsToUsdc(pendingDepositStroops),
    nextStepTitle,
    nextStepDescription,
    responsibleRole,
  };
}
