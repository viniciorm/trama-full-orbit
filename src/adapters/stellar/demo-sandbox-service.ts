import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { and, asc, eq, inArray, lt, notInArray, sql } from 'drizzle-orm';
import {
  HORIZON_URL,
  NETWORK_PASSPHRASE,
  assertTestnetOnlyEnvironment,
  inspectSorobanInvokeXdr,
} from '@/adapters/escrow/trustless-work-v2-adapter';
import {
  evaluateTreasuryCircuitBreaker,
  extractIpSubnetPrefix,
} from '@/adapters/stellar/soroban-economics-guard';
import { TESTNET_USDC_ASSET } from '@/adapters/stellar/testnet-account-helper';
import {
  computeConsistentMilestoneAmounts,
  getSmartBriefTemplate,
  type SmartBriefTemplateId,
} from '@/core/domain/smart-brief-templates';
import { DomainRuleError } from '@/core/domain/state-machine';
import { agreementService } from '@/core/services/agreement-service';
import { db, isDatabaseConfigured } from '@/db';
import {
  agreements,
  demoSandboxSessions,
  milestones,
  sponsorshipReservations,
} from '@/db/schema';

const MAX_SANDBOX_OPS_PER_SESSION = 25;
const SANDBOX_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const SANDBOX_ESCROW_BUDGET_USDC = '2.50';
const SANDBOX_CLIENT_INITIAL_USDC = '4.00';

function getSandboxHkdfMasterSecret(): Buffer {
  const raw =
    process.env.TRAMA_SANDBOX_MASTER_SECRET?.trim() ||
    process.env.TRAMA_SERVER_HMAC_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'trama-local-dev-only-sandbox-hkdf-seed-v1';
  return crypto
    .createHash('sha256')
    .update(`TRAMA-GUIDED-DEMO-HKDF-V1:${raw}`, 'utf8')
    .digest();
}

export type GuidedDemoRole = 'client' | 'provider' | 'arbitrator';

export function deriveIsolatedSandboxKeypair(
  sandboxSessionId: string,
  role: GuidedDemoRole
): StellarSdk.Keypair {
  assertTestnetOnlyEnvironment();
  const master = getSandboxHkdfMasterSecret();
  const derived = crypto.hkdfSync(
    'sha256',
    master,
    Buffer.from(sandboxSessionId, 'utf8'),
    Buffer.from(`trama-judge-sandbox-v1:${role}`, 'utf8'),
    32
  );
  return StellarSdk.Keypair.fromRawEd25519Seed(Buffer.from(derived));
}

function hashSandboxToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

async function provisionIsolatedSandboxTestnetTrio(params: {
  clientKp: StellarSdk.Keypair;
  providerKp: StellarSdk.Keypair;
  arbitratorKp: StellarSdk.Keypair;
}): Promise<void> {
  assertTestnetOnlyEnvironment();
  const clientPub = params.clientKp.publicKey();
  const providerPub = params.providerKp.publicKey();
  const arbitratorPub = params.arbitratorKp.publicKey();

  const [fbClient, fbProvider, fbArbitrator] = await Promise.all([
    fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(clientPub)}`),
    fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(providerPub)}`
    ),
    fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(arbitratorPub)}`
    ),
  ]);

  if (!fbClient.ok || !fbProvider.ok || !fbArbitrator.ok) {
    throw new DomainRuleError(
      'FRIENDBOT_UNAVAILABLE',
      'Friendbot de Stellar Testnet no pudo inicializar las cuentas aisladas de demostración. Intenta nuevamente en unos segundos.',
      502
    );
  }

  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const [clientAcc, providerAcc] = await Promise.all([
    horizon.loadAccount(clientPub),
    horizon.loadAccount(providerPub),
  ]);

  const clientSetupTx = new StellarSdk.TransactionBuilder(clientAcc, {
    fee: '20000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.changeTrust({ asset: TESTNET_USDC_ASSET })
    )
    .addOperation(
      StellarSdk.Operation.pathPaymentStrictReceive({
        sendAsset: StellarSdk.Asset.native(),
        sendMax: '1200.0000000',
        destination: clientPub,
        destAsset: TESTNET_USDC_ASSET,
        destAmount: Number(SANDBOX_CLIENT_INITIAL_USDC).toFixed(7),
      })
    )
    .setTimeout(90)
    .build();
  clientSetupTx.sign(params.clientKp);

  const providerSetupTx = new StellarSdk.TransactionBuilder(providerAcc, {
    fee: '20000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.changeTrust({ asset: TESTNET_USDC_ASSET })
    )
    .setTimeout(90)
    .build();
  providerSetupTx.sign(params.providerKp);

  await Promise.all([
    horizon.submitTransaction(clientSetupTx),
    horizon.submitTransaction(providerSetupTx),
  ]);
}

export interface GuidedDemoSessionPayload {
  sandboxSessionId: string;
  sandboxToken: string;
  activeRole: GuidedDemoRole;
  clientAddress: string;
  providerAddress: string;
  arbitratorAddress: string;
  agreementSlug: string;
  organizerAccessToken: string | null;
  templateId: SmartBriefTemplateId;
  expiresAt: string;
}

const FUNDED_UNSETTLED_STATUSES = new Set([
  'funded_active',
  'milestone_1_released',
  'disputed',
]);

export function isFundedUnsettledSandboxAgreement(agreement: {
  isSandbox: boolean;
  escrowContractId: string | null;
  status: string;
}): boolean {
  return (
    Boolean(agreement.isSandbox) &&
    Boolean(agreement.escrowContractId) &&
    FUNDED_UNSETTLED_STATUSES.has(agreement.status)
  );
}

/**
 * Settles an abandoned/expired or explicitly reset funded Guided Demo (`isSandbox: true`)
 * escrow on Stellar Testnet via official Trustless Work V2 operations (`dispute_milestone`
 * signed by the session's isolated `clientKp` + `resolve_dispute` 100% refund signed by
 * `TRAMA_TESTNET_RESOLVER_SECRET`).
 *
 * Pool C reservations are ONLY transitioned to `'settled'` by `AgreementService` AFTER
 * all remaining unsettled milestones have been liquidated on-chain — never before!
 */
export async function settleAbandonedFundedSandboxEscrow(params: {
  sandboxSessionId: string;
  agreementSlug: string;
}): Promise<boolean> {
  assertTestnetOnlyEnvironment();

  const [agreement] = await db
    .select()
    .from(agreements)
    .where(
      and(
        eq(agreements.slug, params.agreementSlug),
        eq(agreements.isSandbox, true)
      )
    )
    .limit(1);

  if (!agreement || !isFundedUnsettledSandboxAgreement(agreement)) {
    return true;
  }

  const sessionArbitratorKp = deriveIsolatedSandboxKeypair(
    params.sandboxSessionId,
    'arbitrator'
  );
  const effectiveResolver =
    agreement.arbiterAddress || agreement.escrowResolverAddress;

  let resolverKp: StellarSdk.Keypair | null = null;
  if (effectiveResolver === sessionArbitratorKp.publicKey()) {
    resolverKp = sessionArbitratorKp;
  } else {
    const legacyResolverSecret = process.env.TRAMA_TESTNET_RESOLVER_SECRET?.trim();
    if (legacyResolverSecret) {
      const candidate = StellarSdk.Keypair.fromSecret(legacyResolverSecret);
      if (!effectiveResolver || effectiveResolver === candidate.publicKey()) {
        resolverKp = candidate;
      }
    }
  }
  if (!resolverKp) {
    return false;
  }

  const clientKp = deriveIsolatedSandboxKeypair(
    params.sandboxSessionId,
    'client'
  );
  if (clientKp.publicKey() !== agreement.clientAddress) {
    return false;
  }

  const milestoneRows = await db
    .select()
    .from(milestones)
    .where(eq(milestones.agreementId, agreement.id))
    .orderBy(asc(milestones.index));

  for (const m of milestoneRows) {
    if (m.status === 'released' || m.status === 'resolved') {
      continue;
    }

    if (m.status !== 'disputed') {
      const prepDispute = await agreementService.prepareDisputeTransaction({
        slug: agreement.slug,
        actorAddress: agreement.clientAddress,
        milestoneIndex: m.index,
        reason:
          'Liquidación automática de sesión Demo Guiada expirada/reiniciada (Testnet)',
      });
      if (!prepDispute.unsignedXdr) {
        return false;
      }
      const disputeTx = StellarSdk.TransactionBuilder.fromXDR(
        prepDispute.unsignedXdr,
        NETWORK_PASSPHRASE
      );
      disputeTx.sign(clientKp);

      await agreementService.confirmAndPersistSignedOperation({
        slug: agreement.slug,
        actorAddress: agreement.clientAddress,
        signedXdr: disputeTx.toXDR(),
        operationType: 'milestone_dispute',
        prepareToken: prepDispute.prepareToken,
        milestoneIndex: m.index,
        pendingDisputeReason: prepDispute.pendingDisputeReason,
      });
    }

    const prepResolve = await agreementService.prepareResolveDisputeTransaction({
      slug: agreement.slug,
      actorAddress: resolverKp.publicKey(),
      milestoneIndex: m.index,
      distributions: [
        {
          recipientAddress: agreement.clientAddress,
          amountUsdc: m.amountUsdc,
        },
      ],
      resolutionReasonOffChain:
        'Liquidación automática de sesión Demo Guiada expirada o reiniciada en Stellar Testnet (devolución 100% a cuenta contratante de demo).',
    });
    if (!prepResolve.unsignedXdr) {
      return false;
    }
    const resolveTx = StellarSdk.TransactionBuilder.fromXDR(
      prepResolve.unsignedXdr,
      NETWORK_PASSPHRASE
    );
    resolveTx.sign(resolverKp);

    await agreementService.confirmAndPersistSignedOperation({
      slug: agreement.slug,
      actorAddress: resolverKp.publicKey(),
      signedXdr: resolveTx.toXDR(),
      operationType: 'dispute_resolve',
      prepareToken: prepResolve.prepareToken,
      milestoneIndex: m.index,
      pendingResolution: prepResolve.pendingResolution,
    });
  }

  return true;
}

export interface SandboxCleanupSummary {
  expiredSessionsCleaned: number;
  releasedSandboxReservations: number;
  fundedSandboxEscrowsSettled: number;
  pendingFundedSandboxEscrows: number;
}

/**
 * Cleans up expired or explicitly reset Guided Demo sandbox sessions safely:
 *  - Unfunded or already-settled (`completed` / `dispute_resolved` / `cancelled`) sandbox
 *    agreements release any leftover active Pool C reservation (`status = 'released'`) and
 *    cancel abandoned unfunded drafts.
 *  - Funded & unsettled (`funded_active` / `milestone_1_released` / `disputed`) sandbox
 *    agreements NEVER release their Pool C reservation prematurely and NEVER have their
 *    `demo_sandbox_sessions` HKDF seed row pruned until on-chain settlement completes!
 *  - Real user agreements (`isSandbox === false`) are NEVER touched.
 */
export async function cleanupExpiredOrResetSandboxSessions(options?: {
  previousSandboxSessionId?: string | null;
  previousSandboxToken?: string | null;
  maxFundedAutoSettlements?: number;
  settlementExecutor?: (params: {
    sandboxSessionId: string;
    agreementSlug: string;
  }) => Promise<boolean>;
}): Promise<SandboxCleanupSummary> {
  if (!isDatabaseConfigured()) {
    return {
      expiredSessionsCleaned: 0,
      releasedSandboxReservations: 0,
      fundedSandboxEscrowsSettled: 0,
      pendingFundedSandboxEscrows: 0,
    };
  }

  const now = new Date();
  const explicitResetSessionId = options?.previousSandboxSessionId?.trim() || null;
  let verifiedExplicitResetId: string | null = null;

  // 1. If caller explicitly resets their own authenticated sandbox session, expire it immediately
  if (explicitResetSessionId && options?.previousSandboxToken?.trim()) {
    const [prev] = await db
      .select()
      .from(demoSandboxSessions)
      .where(eq(demoSandboxSessions.id, explicitResetSessionId))
      .limit(1);

    if (prev) {
      const expected = Buffer.from(prev.tokenHash, 'utf8');
      const provided = Buffer.from(
        hashSandboxToken(options.previousSandboxToken.trim()),
        'utf8'
      );
      if (
        expected.length === provided.length &&
        crypto.timingSafeEqual(expected, provided)
      ) {
        verifiedExplicitResetId = prev.id;
        await db
          .update(demoSandboxSessions)
          .set({ expiresAt: new Date(now.getTime() - 1000) })
          .where(eq(demoSandboxSessions.id, prev.id));
      }
    }
  }

  // 2. Inspect all expired sandbox sessions
  const expiredRows = await db
    .select({
      id: demoSandboxSessions.id,
      agreementSlug: demoSandboxSessions.agreementSlug,
      expiresAt: demoSandboxSessions.expiresAt,
    })
    .from(demoSandboxSessions)
    .where(lt(demoSandboxSessions.expiresAt, now));

  const expiredSlugs = expiredRows
    .map((r) => r.agreementSlug)
    .filter((s): s is string => Boolean(s));

  let releasedCount = 0;
  let fundedSettledCount = 0;
  let pendingFundedCount = 0;
  const protectedUnsettledSessionIds = new Set<string>();

  if (expiredSlugs.length > 0) {
    const sandboxAgreements = await db
      .select({
        id: agreements.id,
        slug: agreements.slug,
        isSandbox: agreements.isSandbox,
        escrowContractId: agreements.escrowContractId,
        status: agreements.status,
      })
      .from(agreements)
      .where(
        and(
          inArray(agreements.slug, expiredSlugs),
          eq(agreements.isSandbox, true)
        )
      );

    const agreementBySlug = new Map(sandboxAgreements.map((a) => [a.slug, a]));
    const safeToReleaseReservationIds: string[] = [];
    const unfundedDraftIdsToCancel: string[] = [];

    // Prioritize the caller's explicitly reset session first if it was funded
    const orderedSessions = [...expiredRows].sort((a, b) => {
      if (a.id === verifiedExplicitResetId) return -1;
      if (b.id === verifiedExplicitResetId) return 1;
      return a.expiresAt.getTime() - b.expiresAt.getTime();
    });

    const maxAutoSettlements = options?.maxFundedAutoSettlements ?? 1;
    const executor =
      options?.settlementExecutor ?? settleAbandonedFundedSandboxEscrow;
    let settlementAttempts = 0;

    for (const sess of orderedSessions) {
      if (!sess.agreementSlug) continue;
      const ag = agreementBySlug.get(sess.agreementSlug);
      if (!ag) continue;

      if (isFundedUnsettledSandboxAgreement(ag)) {
        // Attempt official on-chain settlement within batch cap; NEVER release Pool C prematurely!
        let settledNow = false;
        if (settlementAttempts < maxAutoSettlements) {
          settlementAttempts += 1;
          try {
            settledNow = await executor({
              sandboxSessionId: sess.id,
              agreementSlug: ag.slug,
            });
          } catch {
            settledNow = false;
          }
        }

        if (settledNow) {
          fundedSettledCount += 1;
        } else {
          pendingFundedCount += 1;
          protectedUnsettledSessionIds.add(sess.id);
        }
      } else {
        // Unfunded (`draft_created` / `accepted_awaiting_funding` / `!escrowContractId`)
        // or already terminal (`completed` / `dispute_resolved` / `cancelled`) -> safe to release any leftover active Pool C reservation
        safeToReleaseReservationIds.push(ag.id);
        if (
          !ag.escrowContractId &&
          (ag.status === 'awaiting_acceptance' ||
            ag.status === 'accepted_awaiting_funding')
        ) {
          unfundedDraftIdsToCancel.push(ag.id);
        }
      }
    }

    if (unfundedDraftIdsToCancel.length > 0) {
      await db
        .update(agreements)
        .set({ status: 'cancelled', updatedAt: now })
        .where(
          and(
            inArray(agreements.id, unfundedDraftIdsToCancel),
            eq(agreements.isSandbox, true)
          )
        );
    }

    if (safeToReleaseReservationIds.length > 0) {
      const released = await db
        .update(sponsorshipReservations)
        .set({ status: 'released', updatedAt: now })
        .where(
          and(
            inArray(
              sponsorshipReservations.agreementId,
              safeToReleaseReservationIds
            ),
            eq(sponsorshipReservations.status, 'active')
          )
        )
        .returning({ agreementId: sponsorshipReservations.agreementId });
      releasedCount = released.length;
    }
  }

  // 3. Prune expired sandbox session rows older than 24 hours ONLY when their escrow is NOT funded-unsettled!
  const pruneCutoff = new Date(now.getTime() - 24 * 3600_000);
  const protectedIds = [...protectedUnsettledSessionIds];
  if (protectedIds.length > 0) {
    await db
      .delete(demoSandboxSessions)
      .where(
        and(
          lt(demoSandboxSessions.expiresAt, pruneCutoff),
          notInArray(demoSandboxSessions.id, protectedIds)
        )
      );
  } else {
    await db
      .delete(demoSandboxSessions)
      .where(lt(demoSandboxSessions.expiresAt, pruneCutoff));
  }

  return {
    expiredSessionsCleaned: expiredRows.length,
    releasedSandboxReservations: releasedCount,
    fundedSandboxEscrowsSettled: fundedSettledCount,
    pendingFundedSandboxEscrows: pendingFundedCount,
  };
}

export async function startOrResetGuidedDemoSession(params: {
  initialRole: GuidedDemoRole;
  templateId?: SmartBriefTemplateId;
  locale?: 'es' | 'en';
  clientIp?: string | null;
  previousSandboxSessionId?: string | null;
  previousSandboxToken?: string | null;
}): Promise<GuidedDemoSessionPayload> {
  assertTestnetOnlyEnvironment();

  await cleanupExpiredOrResetSandboxSessions({
    previousSandboxSessionId: params.previousSandboxSessionId,
    previousSandboxToken: params.previousSandboxToken,
  }).catch(() => {});

  // Ola 3 Section 4 & 12: Apply Ola 2.5 economic circuit breaker to Guided Demo sessions too
  const cb = await evaluateTreasuryCircuitBreaker();
  if (cb.level === 'RED') {
    throw new DomainRuleError(
      'CIRCUIT_BREAKER_RED',
      cb.alerts[0] ||
        'El presupuesto diario de patrocinio alcanzó su límite preventivo. Intenta nuevamente más tarde.',
      429
    );
  }

  const sandboxSessionId = crypto.randomUUID();
  const sandboxToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashSandboxToken(sandboxToken);

  const clientKp = deriveIsolatedSandboxKeypair(sandboxSessionId, 'client');
  const providerKp = deriveIsolatedSandboxKeypair(sandboxSessionId, 'provider');
  const arbitratorKp = deriveIsolatedSandboxKeypair(
    sandboxSessionId,
    'arbitrator'
  );

  await provisionIsolatedSandboxTestnetTrio({
    clientKp,
    providerKp,
    arbitratorKp,
  });

  const template = getSmartBriefTemplate(
    params.templateId || 'event_photography'
  );
  const lang = params.locale === 'en' ? 'en' : 'es';
  const amounts = computeConsistentMilestoneAmounts(
    SANDBOX_ESCROW_BUDGET_USDC,
    template.milestones.map((m) => m.percent)
  );

  const baseDate = new Date();
  const fmtDate = (plusDays: number) => {
    const d = new Date(baseDate.getTime() + plusDays * 86_400_000);
    return d.toISOString().slice(0, 10);
  };

  const created = await agreementService.createAgreement({
    category: template.id,
    isSandbox: true,
    initiatorRole: 'client',
    initiatorAddress: clientKp.publicKey(),
    arbiterAddress: arbitratorKp.publicKey(),
    title:
      lang === 'en'
        ? `[Guided Demo] ${template.defaultTitle.en}`
        : `[Demo Guiada] ${template.defaultTitle.es}`,
    eventName: template.defaultProjectName[lang],
    eventDate: fmtDate(7),
    eventLocation: template.defaultLocation[lang],
    serviceScope: template.defaultScope[lang],
    clientLabel:
      lang === 'en'
        ? `${template.defaultClientLabel.en} (Demo)`
        : `${template.defaultClientLabel.es} (Demo)`,
    providerLabel:
      lang === 'en'
        ? `${template.defaultProviderLabel.en} (Demo)`
        : `${template.defaultProviderLabel.es} (Demo)`,
    milestones: template.milestones.map((m, idx) => ({
      title: m.title[lang],
      description: m.description[lang],
      amountUsdc: amounts[idx] || '0.50',
      dueDate: fmtDate(m.dueOffsetDays),
      verificationType: m.verificationType,
    })),
  });

  const expiresAt = new Date(Date.now() + SANDBOX_TTL_MS);

  await db.insert(demoSandboxSessions).values({
    id: sandboxSessionId,
    tokenHash,
    templateId: template.id,
    clientAddress: clientKp.publicKey(),
    providerAddress: providerKp.publicKey(),
    arbitratorAddress: arbitratorKp.publicKey(),
    agreementSlug: created.agreement.slug,
    clientIpSubnet: extractIpSubnetPrefix(params.clientIp),
    opsExecuted: 0,
    expiresAt,
  });

  return {
    sandboxSessionId,
    sandboxToken,
    activeRole: params.initialRole,
    clientAddress: clientKp.publicKey(),
    providerAddress: providerKp.publicKey(),
    arbitratorAddress: arbitratorKp.publicKey(),
    agreementSlug: created.agreement.slug,
    organizerAccessToken: created.organizerAccessToken ?? null,
    templateId: template.id,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function signGuidedDemoTestnetTx(params: {
  sandboxSessionId: string;
  sandboxToken: string;
  role: GuidedDemoRole;
  unsignedXdr: string;
}): Promise<{ signedXdr: string }> {
  assertTestnetOnlyEnvironment();

  const [session] = await db
    .select()
    .from(demoSandboxSessions)
    .where(eq(demoSandboxSessions.id, params.sandboxSessionId.trim()))
    .limit(1);

  if (!session) {
    throw new DomainRuleError(
      'SANDBOX_SESSION_NOT_FOUND',
      'La sesión de demostración guiada no existe o fue reiniciada.',
      404
    );
  }

  const expectedHash = Buffer.from(session.tokenHash, 'utf8');
  const providedHash = Buffer.from(
    hashSandboxToken(params.sandboxToken.trim()),
    'utf8'
  );
  if (
    expectedHash.length !== providedHash.length ||
    !crypto.timingSafeEqual(expectedHash, providedHash)
  ) {
    throw new DomainRuleError(
      'SANDBOX_TOKEN_INVALID',
      'Credencial de sesión de demostración inválida.',
      403
    );
  }

  if (session.expiresAt.getTime() < Date.now()) {
    throw new DomainRuleError(
      'SANDBOX_SESSION_EXPIRED',
      'Esta sesión de demostración expiró tras 2 horas. Haz clic en "Reiniciar Demo" para crear un entorno limpio.',
      403
    );
  }

  if (session.opsExecuted >= MAX_SANDBOX_OPS_PER_SESSION) {
    throw new DomainRuleError(
      'SANDBOX_OP_CAP_REACHED',
      'Se alcanzó el límite de seguridad de operaciones para esta sesión de demo. Reinicia la demo para continuar.',
      429
    );
  }

  if (!session.agreementSlug) {
    throw new DomainRuleError(
      'SANDBOX_AGREEMENT_MISSING',
      'La sesión de demostración no tiene un acuerdo asociado.',
      409
    );
  }

  const [sandboxAgreement] = await db
    .select()
    .from(agreements)
    .where(eq(agreements.slug, session.agreementSlug))
    .limit(1);

  if (!sandboxAgreement || !sandboxAgreement.isSandbox) {
    throw new DomainRuleError(
      'SANDBOX_ISOLATION_VIOLATION',
      'Aislamiento de seguridad: las cuentas de demostración solo pueden operar sobre su acuerdo aislado de prueba.',
      403
    );
  }

  if (params.role === 'arbitrator' && !session.arbitratorAddress) {
    throw new DomainRuleError(
      'LEGACY_SANDBOX_NO_ISOLATED_ARBITRATOR',
      'Esta sesión de Demo Guiada fue iniciada antes de habilitar el árbitro aislado por sesión (BUG-FO-001). Por seguridad no se otorga acceso a llaves compartidas de mediación: pulsa "Reiniciar Demo" para liquidar este contrato de prueba e iniciar una nueva Demo Guiada con Árbitro aislado.',
      409
    );
  }

  const expectedSigner =
    params.role === 'client'
      ? session.clientAddress
      : params.role === 'provider'
        ? session.providerAddress
        : session.arbitratorAddress!;

  if (params.role === 'arbitrator') {
    const designatedArbiter =
      sandboxAgreement.arbiterAddress || sandboxAgreement.escrowResolverAddress;
    if (!designatedArbiter || designatedArbiter !== expectedSigner) {
      throw new DomainRuleError(
        'SANDBOX_ARBITRATOR_MISMATCH',
        'Aislamiento de seguridad: la cuenta árbitro de esta sesión no coincide con el dispute_resolver autorizado del contrato.',
        403
      );
    }
  }

  let parsed: StellarSdk.Transaction | StellarSdk.FeeBumpTransaction;
  try {
    parsed = StellarSdk.TransactionBuilder.fromXDR(
      params.unsignedXdr,
      NETWORK_PASSPHRASE
    );
  } catch {
    throw new DomainRuleError(
      'SANDBOX_INVALID_XDR',
      'No se pudo decodificar la transacción de demostración.',
      400
    );
  }

  if (
    parsed instanceof StellarSdk.FeeBumpTransaction ||
    parsed.source !== expectedSigner
  ) {
    throw new DomainRuleError(
      'SANDBOX_SIGNER_MISMATCH',
      'La transacción solicitada no coincide con el rol activo de la demostración.',
      403
    );
  }

  // Strict allowlist: ONLY off-chain SEP-10 challenge (client/provider only) OR Soroban invocation on this sandbox agreement
  const isSep10Challenge =
    params.role !== 'arbitrator' &&
    parsed.sequence === '1' &&
    parsed.operations.length === 1 &&
    parsed.operations[0].type === 'manageData' &&
    ['trama_checkin_auth', 'trama_accept_auth', 'trama_ext_auth'].includes(
      parsed.operations[0].name
    );

  if (!isSep10Challenge) {
    const invokeInfo = inspectSorobanInvokeXdr(params.unsignedXdr);
    const isInitialFactoryDeploy =
      params.role !== 'arbitrator' &&
      !sandboxAgreement.escrowContractId &&
      [
        'tw_new_multi_release_escrow',
        'deploy_multi_release_escrow',
        'deploy_multi_release',
        'deploy_escrow',
      ].includes(invokeInfo.functionName);
    const isBoundSandboxEscrowCall =
      Boolean(sandboxAgreement.escrowContractId) &&
      invokeInfo.invokedContractId === sandboxAgreement.escrowContractId;

    if (!isInitialFactoryDeploy && !isBoundSandboxEscrowCall) {
      throw new DomainRuleError(
        'SANDBOX_TARGET_CONTRACT_FORBIDDEN',
        'Aislamiento de seguridad: el firmante de demostración solo puede autorizar operaciones sobre el contrato Trustless Work V2 de esta sesión.',
        403
      );
    }

    // Strict function-level role isolation (`Section 9`):
    // - `arbitrator` may ONLY invoke `resolve_dispute` or `withdraw_remaining_funds`.
    // - `client` / `provider` may NEVER invoke `resolve_dispute` or `withdraw_remaining_funds`.
    const isArbitratorOnlyFn =
      invokeInfo.functionName === 'resolve_dispute' ||
      invokeInfo.functionName === 'withdraw_remaining_funds';

    if (params.role === 'arbitrator' && !isArbitratorOnlyFn) {
      throw new DomainRuleError(
        'SANDBOX_ARBITRATOR_FUNCTION_FORBIDDEN',
        'Aislamiento de seguridad: el rol de Árbitro solo puede firmar operaciones oficiales de resolución de disputa (resolve_dispute).',
        403
      );
    }
    if (params.role !== 'arbitrator' && isArbitratorOnlyFn) {
      throw new DomainRuleError(
        'SANDBOX_PARTICIPANT_CANNOT_RESOLVE',
        'Aislamiento de seguridad: solo el rol de Árbitro (dispute_resolver) puede firmar la resolución de una disputa.',
        403
      );
    }
  }

  const kp = deriveIsolatedSandboxKeypair(session.id, params.role);
  parsed.sign(kp);

  await db
    .update(demoSandboxSessions)
    .set({
      opsExecuted: sql`${demoSandboxSessions.opsExecuted} + 1`,
    })
    .where(eq(demoSandboxSessions.id, session.id));

  return {
    signedXdr: parsed.toXDR(),
  };
}
