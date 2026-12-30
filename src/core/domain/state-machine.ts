import { StrKey } from '@stellar/stellar-sdk';
import type {
  AgreementInitiatorRole,
  AgreementStatus,
  MilestoneStatus,
} from '@/db/schema';

export const PENDING_CLIENT_PLACEHOLDER = 'PENDING_CLIENT';

export interface DomainErrorDetails {
  retryable?: boolean;
  fundsSafeVerified?: boolean;
  diagnosticRef?: string;
  technicalDetail?: string;
  feeTier?:
    | 'LEVEL_1_NORMAL'
    | 'LEVEL_2_ACCEPTABLE_VARIANCE'
    | 'LEVEL_3_ECONOMIC_RISK';
}

export class DomainRuleError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;
  public readonly details?: DomainErrorDetails;

  constructor(
    code: string,
    message: string,
    httpStatus = 400,
    details?: DomainErrorDetails
  ) {
    super(message);
    this.name = 'DomainRuleError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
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
  dueDate?: string | null;
  verificationType?: 'checkin_pin_qr' | 'deliverable_evidence';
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

/**
 * Operations that strictly anchor verifiable milestone status/evidence on-chain
 * (`change_milestone_status`) without transferring, approving, or freezing funds.
 * P0.2 removes redundant Pre-Sign summary modals on these non-financial operations
 * while preserving 100% of required on-chain cryptographic signatures (`require_auth`).
 */
export const NON_FINANCIAL_EVIDENCE_OPERATIONS: ReadonlySet<string> = new Set([
  'milestone_checkin',
  'milestone_evidence',
]);

export function requiresExplicitPreSignModal(operationType: string): boolean {
  return !NON_FINANCIAL_EVIDENCE_OPERATIONS.has(operationType.trim());
}

export function parseUsdcToStroops(amountUsdc: string | number): bigint {
  if (typeof amountUsdc === 'string') {
    const trimmed = amountUsdc.trim();
    if (/^\d+(?:\.\d{1,7})?$/.test(trimmed)) {
      const [wholePart, fracPart = ''] = trimmed.split('.');
      const stroopsBig =
        BigInt(wholePart) * 10_000_000n +
        BigInt(fracPart.padEnd(7, '0'));
      if (stroopsBig <= 0n) {
        throw new DomainRuleError(
          'INVALID_AMOUNT',
          'El monto en USDC debe ser mayor que cero.',
          400
        );
      }
      return stroopsBig;
    }
  }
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
 * Lossless 7-decimal stroop formatter (`1` stroop = `"0.0000001"` USDC, minimum 2 decimals).
 */
export function formatExactStroopsToUsdc(stroops: bigint): string {
  const safe = stroops < 0n ? 0n : stroops;
  const whole = safe / 10_000_000n;
  const frac = safe % 10_000_000n;
  const fracStr = frac.toString().padStart(7, '0').replace(/0+$/, '');
  if (fracStr.length <= 2) {
    return `${whole}.${fracStr.padEnd(2, '0')}`;
  }
  return `${whole}.${fracStr}`;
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
  if (milestoneIndex > 0) {
    const prev = milestones.find((m) => m.index === milestoneIndex - 1);
    if (!prev || prev.status === 'pending') {
      throw new DomainRuleError(
        'PREVIOUS_MILESTONE_INCOMPLETE',
        milestoneIndex === 1
          ? 'Primero debes realizar el check-in o registrar el avance del Hito 1 antes de entregar el Hito 2.'
          : `Primero debes registrar el avance del Hito ${milestoneIndex} antes de entregar el Hito ${milestoneIndex + 1}.`,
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
  if (target.status === 'disputed' || target.status === 'resolved') {
    throw new DomainRuleError(
      'MILESTONE_IN_DISPUTE_OR_RESOLVED',
      'Este hito se encuentra en disputa o ya fue resuelto por el árbitro.',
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
  if (target.status === 'disputed' || target.status === 'resolved') {
    throw new DomainRuleError(
      'MILESTONE_IN_DISPUTE_OR_RESOLVED',
      'Este hito se encuentra en disputa o ya fue resuelto por el árbitro.',
      409
    );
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
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released'
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_ACTIVE',
      'El acuerdo no se encuentra en estado activo para liberar pagos.',
      409
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status === 'released' || target.status === 'resolved') {
    throw new DomainRuleError(
      'DUPLICATE_RELEASE_FORBIDDEN',
      'El pago de este hito ya fue liberado o resuelto. Operación duplicada bloqueada.',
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

export function assertCanDisputeMilestone(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string
): MilestoneStateSnapshot {
  const isParticipant =
    actorAddress === agreement.clientAddress ||
    (Boolean(agreement.providerAddress) &&
      actorAddress === agreement.providerAddress);
  if (!isParticipant) {
    throw new DomainRuleError(
      'UNAUTHORIZED_DISPUTE_ACTOR',
      'Solo el contratante o el prestador del acuerdo pueden abrir una disputa sobre un hito activo.',
      403
    );
  }
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released' &&
    agreement.status !== 'disputed'
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_DISPUTABLE',
      'Solo se pueden disputar hitos de acuerdos con fondos activos en custodia.',
      409
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status === 'released' || target.status === 'resolved') {
    throw new DomainRuleError(
      'MILESTONE_ALREADY_SETTLED',
      'Este hito ya fue liquidado y no puede entrar en disputa.',
      409
    );
  }
  if (target.status === 'disputed') {
    throw new DomainRuleError(
      'MILESTONE_ALREADY_DISPUTED',
      'Este hito ya se encuentra en disputa activa.',
      409
    );
  }
  return target;
}

export function assertCanResolveDispute(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  actorAddress: string,
  effectiveResolverAddress: string | null | undefined
): MilestoneStateSnapshot {
  if (!effectiveResolverAddress || actorAddress !== effectiveResolverAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_DISPUTE_RESOLVER',
      'Solo la cuenta árbitro (dispute_resolver) designada en el contrato puede resolver la disputa.',
      403
    );
  }
  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'El hito indicado no existe.', 404);
  }
  if (target.status !== 'disputed') {
    throw new DomainRuleError(
      'MILESTONE_NOT_IN_DISPUTE',
      'El hito indicado no se encuentra en estado de disputa.',
      409
    );
  }
  return target;
}

export function assertCanWithdrawRemainingFunds(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  actorAddress: string,
  effectiveResolverAddress: string | null | undefined
): void {
  if (!effectiveResolverAddress || actorAddress !== effectiveResolverAddress) {
    throw new DomainRuleError(
      'UNAUTHORIZED_REMAINING_FUNDS_RESOLVER',
      'Solo el árbitro no custodial (dispute_resolver) autorizado puede ejecutar la devolución/retiro de fondos restantes.',
      403
    );
  }
  if (
    agreement.status !== 'funded_active' &&
    agreement.status !== 'milestone_1_released' &&
    agreement.status !== 'disputed'
  ) {
    throw new DomainRuleError(
      'NO_REMAINING_CUSTODY_FUNDS',
      'El acuerdo no mantiene fondos restantes en custodia para retirar.',
      409
    );
  }
  const hasUnreleased = milestones.some(
    (m) => m.status !== 'released' && m.status !== 'resolved'
  );
  if (!hasUnreleased) {
    throw new DomainRuleError(
      'ALL_MILESTONES_ALREADY_SETTLED',
      'Todos los hitos del acuerdo ya fueron liquidados.',
      409
    );
  }
}

export function isTerminalAgreementStatus(
  status: AgreementStatus | string
): boolean {
  return (
    status === 'completed' ||
    status === 'dispute_resolved' ||
    status === 'cancelled'
  );
}

/**
 * BUG-FO-006: Validates bilateral deadline extension requests on the server and domain layer.
 * Extensions are strictly permitted ONLY after both parties have accepted the agreement,
 * while the agreement is not closed or frozen in dispute, and ONLY on milestones whose
 * status is still `'pending'` (never after evidence submission, approval, dispute, or settlement).
 */
export function assertCanRequestMilestoneExtension<
  T extends MilestoneStateSnapshot,
>(
  agreement: AgreementStateSnapshot,
  milestones: T[],
  milestoneIndex: number,
  actorAddress: string
): T {
  if (isTerminalAgreementStatus(agreement.status)) {
    throw new DomainRuleError(
      'AGREEMENT_ALREADY_CLOSED',
      'No se pueden solicitar prórrogas en un acuerdo ya finalizado o cancelado.',
      409
    );
  }

  const cleanActor = actorAddress.trim();
  const isClient =
    cleanActor === agreement.clientAddress &&
    cleanActor !== PENDING_CLIENT_PLACEHOLDER;
  const isProvider = Boolean(
    agreement.providerAddress && cleanActor === agreement.providerAddress
  );

  if (!isClient && !isProvider) {
    throw new DomainRuleError(
      'UNAUTHORIZED_EXTENSION_REQUESTER',
      'Solo el contratante o el prestador del acuerdo pueden solicitar una prórroga de plazo.',
      403
    );
  }

  if (
    agreement.status === 'awaiting_acceptance' ||
    !agreement.providerAddress ||
    agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER
  ) {
    throw new DomainRuleError(
      'AGREEMENT_NOT_ACCEPTED_YET',
      'La contraparte debe aceptar primero el acuerdo antes de gestionar prórrogas bilaterales.',
      409
    );
  }

  if (agreement.status === 'disputed') {
    throw new DomainRuleError(
      'AGREEMENT_IN_DISPUTE',
      'No se pueden solicitar prórrogas mientras exista una disputa formal abierta en el acuerdo.',
      409
    );
  }

  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'Hito no encontrado.', 404);
  }

  if (
    target.status === 'released' ||
    target.status === 'resolved'
  ) {
    throw new DomainRuleError(
      'MILESTONE_ALREADY_SETTLED',
      'No se puede prorrogar un hito cuyos fondos ya fueron liquidados.',
      409
    );
  }

  if (target.status !== 'pending') {
    throw new DomainRuleError(
      'MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION',
      'Solo se puede solicitar prórroga en hitos pendientes de entrega. La evidencia de este hito ya fue entregada, aprobada o se encuentra en disputa.',
      409
    );
  }

  return target;
}

export function assertCanRespondMilestoneExtension(
  agreement: AgreementStateSnapshot,
  milestones: MilestoneStateSnapshot[],
  milestoneIndex: number,
  requestedByRole: 'client' | 'provider',
  actorAddress: string
): MilestoneStateSnapshot {
  if (isTerminalAgreementStatus(agreement.status)) {
    throw new DomainRuleError(
      'AGREEMENT_ALREADY_CLOSED',
      'No se pueden responder prórrogas en un acuerdo ya finalizado o cancelado.',
      409
    );
  }

  const cleanActor = actorAddress.trim();
  const expectedResponder =
    requestedByRole === 'provider'
      ? agreement.clientAddress
      : agreement.providerAddress;

  if (
    !expectedResponder ||
    expectedResponder === PENDING_CLIENT_PLACEHOLDER ||
    cleanActor !== expectedResponder
  ) {
    throw new DomainRuleError(
      'UNAUTHORIZED_EXTENSION_RESPONDER',
      'Solo la contraparte del acuerdo puede aceptar o rechazar una prórroga solicitada.',
      403
    );
  }

  if (agreement.status === 'disputed') {
    throw new DomainRuleError(
      'AGREEMENT_IN_DISPUTE',
      'No se pueden aprobar o rechazar prórrogas mientras exista una disputa formal abierta.',
      409
    );
  }

  const target = milestones.find((m) => m.index === milestoneIndex);
  if (!target) {
    throw new DomainRuleError('MILESTONE_NOT_FOUND', 'Hito no encontrado.', 404);
  }

  if (target.status !== 'pending') {
    throw new DomainRuleError(
      'MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION',
      'Este hito ya no está pendiente de entrega, por lo que la solicitud de prórroga dejó de aplicar.',
      409
    );
  }

  return target;
}

export type LifecycleViewerRole =
  | 'client'
  | 'provider'
  | 'arbiter'
  | 'observer';

export interface AgreementLifecycleActionAvailability {
  isClosed: boolean;
  isActiveFundedExecution: boolean;
  canCopyInvitation: boolean;
  showAcceptanceCard: boolean;
  canAcceptAgreement: boolean;
  acceptDisabledReason: 'arbiter_conflict' | null;
  showFundingCard: boolean;
  canFundEscrow: boolean;
  canCancelUnfunded: boolean;
  canPrepareTestnetAccount: boolean;
  canRevealCheckinCredentials: boolean;
}

export interface MilestoneLifecycleActionAvailability {
  canProviderCheckin: boolean;
  canProviderSubmitDelivery: boolean;
  providerTemporarilyBlockedReason:
    | 'previous_milestone_pending'
    | 'agreement_in_dispute'
    | null;
  canClientApprove: boolean;
  canClientRelease: boolean;
  clientTemporarilyBlockedReason: 'agreement_in_dispute' | null;
  canRequestExtension: boolean;
  showPendingExtensionBanner: boolean;
  canRespondPendingExtension: boolean;
  showPendingExtensionWaitingForCounterparty: boolean;
  canOpenDispute: boolean;
  canArbiterResolve: boolean;
}

export interface LifecycleAgreementInput {
  status: AgreementStatus | string;
  initiatorRole?: AgreementInitiatorRole | string;
  clientAddress: string;
  providerAddress: string | null;
  totalAmountUsdc: string;
  escrowContractId: string | null;
}

export interface LifecycleMilestoneInput {
  index: number;
  title: string;
  amountUsdc: string;
  status: MilestoneStatus | string;
  verificationType?: 'checkin_pin_qr' | 'deliverable_evidence' | string;
  releasedNetAmountUsdc?: string | null;
}

/**
 * BUG-FO-006: Single-source-of-truth Action Matrix by Agreement Status × Milestone Status × Viewer Role.
 */
export function evaluateAgreementLifecycleActions(params: {
  agreement: LifecycleAgreementInput;
  milestones: LifecycleMilestoneInput[];
  viewerRole: LifecycleViewerRole;
  isReadOnlyDemo: boolean;
}): AgreementLifecycleActionAvailability {
  const { agreement, milestones, viewerRole, isReadOnlyDemo } = params;
  const isClosed = isTerminalAgreementStatus(agreement.status);
  const isActiveFundedExecution =
    !isReadOnlyDemo &&
    (agreement.status === 'funded_active' ||
      agreement.status === 'milestone_1_released');

  const isProviderInitiated =
    agreement.initiatorRole === 'provider' ||
    agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER;

  const canCopyInvitation =
    !isReadOnlyDemo && agreement.status === 'awaiting_acceptance';

  const showAcceptanceCard =
    !isReadOnlyDemo && agreement.status === 'awaiting_acceptance';

  const isOriginatorViewingOwnProposal =
    (isProviderInitiated && viewerRole === 'provider') ||
    (!isProviderInitiated && viewerRole === 'client');

  const acceptDisabledReason: 'arbiter_conflict' | null =
    showAcceptanceCard && viewerRole === 'arbiter' ? 'arbiter_conflict' : null;

  const canAcceptAgreement =
    showAcceptanceCard &&
    !isOriginatorViewingOwnProposal &&
    viewerRole !== 'arbiter';

  const showFundingCard =
    !isReadOnlyDemo && agreement.status === 'accepted_awaiting_funding';

  const canFundEscrow = showFundingCard && viewerRole === 'client';

  const canCancelUnfunded =
    !isReadOnlyDemo &&
    !agreement.escrowContractId &&
    (viewerRole === 'client' || viewerRole === 'provider') &&
    (agreement.status === 'awaiting_acceptance' ||
      agreement.status === 'accepted_awaiting_funding');

  const canPrepareTestnetAccount =
    !isReadOnlyDemo && !isClosed && viewerRole !== 'arbiter';

  const hasPendingCheckinMilestone = milestones.some(
    (m) => m.verificationType === 'checkin_pin_qr' && m.status === 'pending'
  );

  const canRevealCheckinCredentials =
    !isReadOnlyDemo &&
    viewerRole === 'client' &&
    (agreement.status === 'funded_active' ||
      agreement.status === 'milestone_1_released' ||
      agreement.status === 'disputed') &&
    hasPendingCheckinMilestone;

  return {
    isClosed,
    isActiveFundedExecution,
    canCopyInvitation,
    showAcceptanceCard,
    canAcceptAgreement,
    acceptDisabledReason,
    showFundingCard,
    canFundEscrow,
    canCancelUnfunded,
    canPrepareTestnetAccount,
    canRevealCheckinCredentials,
  };
}

export function evaluateMilestoneLifecycleActions(params: {
  agreement: LifecycleAgreementInput;
  milestones: LifecycleMilestoneInput[];
  milestone: LifecycleMilestoneInput;
  viewerRole: LifecycleViewerRole;
  isReadOnlyDemo: boolean;
  pendingExtensionRequestedByRole?: 'client' | 'provider' | string | null;
}): MilestoneLifecycleActionAvailability {
  const {
    agreement,
    milestones,
    milestone: m,
    viewerRole,
    isReadOnlyDemo,
    pendingExtensionRequestedByRole,
  } = params;

  const isClosed = isTerminalAgreementStatus(agreement.status);
  const isParticipant = viewerRole === 'client' || viewerRole === 'provider';
  const isActiveFundedExecution =
    !isReadOnlyDemo &&
    (agreement.status === 'funded_active' ||
      agreement.status === 'milestone_1_released');
  const isAgreementInDispute =
    !isReadOnlyDemo && agreement.status === 'disputed';

  const previousMilestonesAdvanced =
    m.index === 0 ||
    milestones
      .filter((prev) => prev.index < m.index)
      .every((prev) => prev.status !== 'pending');

  const canProviderCheckin =
    viewerRole === 'provider' &&
    isActiveFundedExecution &&
    m.verificationType === 'checkin_pin_qr' &&
    m.status === 'pending' &&
    previousMilestonesAdvanced;

  const canProviderSubmitDelivery =
    viewerRole === 'provider' &&
    isActiveFundedExecution &&
    m.verificationType === 'deliverable_evidence' &&
    m.status === 'pending' &&
    previousMilestonesAdvanced;

  let providerTemporarilyBlockedReason:
    | 'previous_milestone_pending'
    | 'agreement_in_dispute'
    | null = null;
  if (!isReadOnlyDemo && viewerRole === 'provider' && m.status === 'pending') {
    if (isAgreementInDispute) {
      providerTemporarilyBlockedReason = 'agreement_in_dispute';
    } else if (isActiveFundedExecution && !previousMilestonesAdvanced) {
      providerTemporarilyBlockedReason = 'previous_milestone_pending';
    }
  }

  const canClientApprove =
    viewerRole === 'client' &&
    isActiveFundedExecution &&
    m.status === 'evidence_submitted';

  const canClientRelease =
    viewerRole === 'client' &&
    isActiveFundedExecution &&
    m.status === 'approved';

  const clientTemporarilyBlockedReason: 'agreement_in_dispute' | null =
    !isReadOnlyDemo &&
    viewerRole === 'client' &&
    isAgreementInDispute &&
    (m.status === 'evidence_submitted' || m.status === 'approved')
      ? 'agreement_in_dispute'
      : null;

  // Extensions apply strictly to open, bilaterally accepted agreements on `pending` milestones
  const isMilestoneEligibleForExtension =
    !isReadOnlyDemo &&
    !isClosed &&
    (agreement.status === 'accepted_awaiting_funding' ||
      agreement.status === 'funded_active' ||
      agreement.status === 'milestone_1_released') &&
    m.status === 'pending' &&
    Boolean(agreement.providerAddress) &&
    agreement.clientAddress !== PENDING_CLIENT_PLACEHOLDER;

  const hasLivePendingExtension =
    isMilestoneEligibleForExtension &&
    Boolean(pendingExtensionRequestedByRole);

  const canRequestExtension =
    isParticipant &&
    isMilestoneEligibleForExtension &&
    !hasLivePendingExtension;

  const showPendingExtensionBanner = hasLivePendingExtension;

  const canRespondPendingExtension =
    hasLivePendingExtension &&
    ((pendingExtensionRequestedByRole === 'provider' &&
      viewerRole === 'client') ||
      (pendingExtensionRequestedByRole === 'client' &&
        viewerRole === 'provider'));

  const showPendingExtensionWaitingForCounterparty =
    hasLivePendingExtension &&
    isParticipant &&
    !canRespondPendingExtension;

  const canOpenDispute =
    !isReadOnlyDemo &&
    isParticipant &&
    (isActiveFundedExecution || isAgreementInDispute) &&
    (m.status === 'pending' ||
      m.status === 'evidence_submitted' ||
      m.status === 'approved');

  const canArbiterResolve =
    !isReadOnlyDemo && viewerRole === 'arbiter' && m.status === 'disputed';

  return {
    canProviderCheckin,
    canProviderSubmitDelivery,
    providerTemporarilyBlockedReason,
    canClientApprove,
    canClientRelease,
    clientTemporarilyBlockedReason,
    canRequestExtension,
    showPendingExtensionBanner,
    canRespondPendingExtension,
    showPendingExtensionWaitingForCounterparty,
    canOpenDispute,
    canArbiterResolve,
  };
}

export interface AgreementGuidanceSummary {
  totalCommittedUsdc: string;
  inCustodyUsdc: string;
  releasedUsdc: string;
  pendingDepositUsdc: string;
  completedMilestonesCount: number;
  totalMilestonesCount: number;
  nextStepTitle: string;
  nextStepDescription: string;
  nextStepTitleEn: string;
  nextStepDescriptionEn: string;
  responsibleRole: 'contratante' | 'prestador' | 'arbitro' | 'ninguno';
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
    agreement.status === 'disputed' ||
    agreement.status === 'dispute_resolved' ||
    agreement.status === 'completed' ||
    (agreement.status === 'cancelled' && Boolean(agreement.escrowContractId));

  const settledMilestones = sorted.filter(
    (m) => m.status === 'released' || m.status === 'resolved'
  );
  const settledStroops = settledMilestones.reduce(
    (acc, m) => acc + parseUsdcToStroops(m.amountUsdc),
    0n
  );

  const inCustodyStroops =
    agreement.status === 'completed' || agreement.status === 'cancelled'
      ? 0n
      : isFundedOrLater
        ? totalStroops - settledStroops
        : 0n;
  const pendingDepositStroops =
    agreement.status === 'cancelled' || isFundedOrLater ? 0n : totalStroops;

  let nextStepTitle = 'Acuerdo finalizado';
  let nextStepDescription =
    'Todos los hitos fueron verificados y los pagos han sido liberados en su totalidad.';
  let nextStepTitleEn = 'Agreement completed';
  let nextStepDescriptionEn =
    'All milestones have been verified and funds have been released in full.';
  let responsibleRole: 'contratante' | 'prestador' | 'arbitro' | 'ninguno' =
    'ninguno';

  if (sorted.some((m) => m.status === 'disputed') || (agreement.status === 'disputed' && sorted.some((m) => m.status !== 'released' && m.status !== 'resolved'))) {
    nextStepTitle = 'Disputa activa · Pendiente de resolución del árbitro';
    nextStepDescription =
      'Los fondos no liberados permanecen protegidos en el contrato Trustless Work V2 hasta que el árbitro (dispute_resolver) firme la distribución.';
    nextStepTitleEn = 'Active dispute · Pending arbiter resolution';
    nextStepDescriptionEn =
      'Unreleased funds remain protected in the official Trustless Work V2 escrow until the designated arbiter (dispute_resolver) signs the distribution.';
    responsibleRole = 'arbitro';
  } else if (
    agreement.status === 'dispute_resolved' &&
    sorted.every((m) => m.status === 'released' || m.status === 'resolved')
  ) {
    nextStepTitle = 'Disputa resuelta y acuerdo finalizado';
    nextStepDescription =
      'El árbitro distribuyó los fondos del hito en disputa y todos los hitos del acuerdo han quedado liquidados on-chain.';
    nextStepTitleEn = 'Dispute resolved & agreement settled';
    nextStepDescriptionEn =
      'The arbiter distributed the disputed milestone funds and all milestones in this agreement are now settled on-chain.';
    responsibleRole = 'ninguno';
  } else if (agreement.status === 'cancelled') {
    nextStepTitle = agreement.escrowContractId
      ? 'Acuerdo cerrado con devolución de saldo restante'
      : 'Acuerdo cancelado antes de depositar custodia';
    nextStepDescription = agreement.escrowContractId
      ? 'Los fondos restantes no liberados fueron restituidos desde el contrato oficial Trustless Work V2.'
      : 'El acuerdo fue cancelado sin fondos bloqueados en custodia.';
    nextStepTitleEn = agreement.escrowContractId
      ? 'Agreement closed with remaining balance refunded'
      : 'Agreement cancelled prior to escrow funding';
    nextStepDescriptionEn = agreement.escrowContractId
      ? 'Unreleased funds were returned from the official Trustless Work V2 escrow.'
      : 'This agreement was cancelled before any funds were locked in escrow.';
    responsibleRole = 'ninguno';
  } else if (agreement.status === 'awaiting_acceptance') {
    const isProviderOriginated =
      agreement.initiatorRole === 'provider' ||
      agreement.clientAddress === PENDING_CLIENT_PLACEHOLDER;
    if (isProviderOriginated) {
      nextStepTitle = 'Compartir propuesta y esperar confirmación del contratante';
      nextStepDescription =
        'Envía el enlace de la propuesta a tu cliente para que confirme las condiciones y active la custodia.';
      nextStepTitleEn = 'Share proposal & await client confirmation';
      nextStepDescriptionEn =
        'Send the shareable proposal link to your client so they can review the milestones, accept, and fund escrow.';
      responsibleRole = 'contratante';
    } else {
      nextStepTitle = 'Compartir enlace y esperar aceptación del prestador';
      nextStepDescription =
        'Envía el enlace del acuerdo al profesional o prestador para que revise los hitos y confirme su cuenta.';
      nextStepTitleEn = 'Share link & await provider acceptance';
      nextStepDescriptionEn =
        'Send the agreement link to the service provider so they can review the milestones and confirm their account.';
      responsibleRole = 'prestador';
    }
  } else if (agreement.status === 'accepted_awaiting_funding') {
    const formattedTotal = formatStroopsToUsdc(totalStroops);
    nextStepTitle = `Depositar ${formattedTotal} USDC en custodia`;
    nextStepDescription =
      'Las condiciones fueron aceptadas por ambas partes. El contratante debe fondear la custodia para activar la cobertura.';
    nextStepTitleEn = `Fund ${formattedTotal} USDC into protected escrow`;
    nextStepDescriptionEn =
      'Terms have been accepted by both parties. The client must now deposit the agreed funds into escrow to start execution.';
    responsibleRole = 'contratante';
  } else {
    for (const m of sorted) {
      const hNum = m.index + 1;
      const isCheckin = m.verificationType === 'checkin_pin_qr';
      if (m.status === 'pending') {
        if (isCheckin) {
          nextStepTitle = `Realizar check-in presencial (Hito ${hNum})`;
          nextStepDescription =
            'Al llegar al lugar acordado, el prestador valida el código PIN de 6 dígitos o QR mostrado por el contratante.';
          nextStepTitleEn = `Complete on-site venue check-in (Milestone ${hNum})`;
          nextStepDescriptionEn =
            'Upon arrival at the venue, the provider validates the 6-digit PIN or QR code displayed by the client.';
        } else {
          nextStepTitle = `Registrar evidencia verificable del Hito ${hNum}`;
          nextStepDescription =
            'El prestador debe registrar el enlace o resumen del entregable y generar la huella criptográfica SHA-256.';
          nextStepTitleEn = `Submit verifiable deliverable evidence (Milestone ${hNum})`;
          nextStepDescriptionEn =
            'The provider must submit the deliverable link/summary to anchor its SHA-256 cryptographic seal.';
        }
        responsibleRole = 'prestador';
        break;
      }
      if (m.status === 'evidence_submitted') {
        nextStepTitle = `Aprobar cumplimiento y liberar pago del Hito ${hNum} (${m.amountUsdc} USDC)`;
        nextStepDescription =
          'Evidencia verificada. El contratante puede aprobar y transferir el pago al prestador en una sola firma (o aprobar por separado).';
        nextStepTitleEn = `Approve & release Milestone ${hNum} payout (${m.amountUsdc} USDC)`;
        nextStepDescriptionEn =
          'Evidence verified. The client can approve and transfer this payout to the provider in a single signature (or approve separately).';
        responsibleRole = 'contratante';
        break;
      }
      if (m.status === 'approved') {
        nextStepTitle = `Liberar pago del Hito ${hNum} (${m.amountUsdc} USDC)`;
        nextStepDescription = `Hito ${hNum} aprobado. El contratante debe autorizar la transferencia desde la custodia hacia el prestador.`;
        nextStepTitleEn = `Release Milestone ${hNum} payout (${m.amountUsdc} USDC)`;
        nextStepDescriptionEn = `Milestone ${hNum} is approved. The client must authorize releasing funds from escrow to the provider.`;
        responsibleRole = 'contratante';
        break;
      }
    }
  }

  return {
    totalCommittedUsdc: formatStroopsToUsdc(totalStroops),
    inCustodyUsdc: formatStroopsToUsdc(inCustodyStroops),
    releasedUsdc: formatStroopsToUsdc(settledStroops),
    pendingDepositUsdc: formatStroopsToUsdc(pendingDepositStroops),
    completedMilestonesCount: settledMilestones.length,
    totalMilestonesCount: sorted.length,
    nextStepTitle,
    nextStepDescription,
    nextStepTitleEn,
    nextStepDescriptionEn,
    responsibleRole,
  };
}
