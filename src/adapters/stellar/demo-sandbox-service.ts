import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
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

function deriveIsolatedSandboxKeypair(
  sandboxSessionId: string,
  role: 'client' | 'provider'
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

async function provisionIsolatedSandboxTestnetPair(params: {
  clientKp: StellarSdk.Keypair;
  providerKp: StellarSdk.Keypair;
}): Promise<void> {
  assertTestnetOnlyEnvironment();
  const clientPub = params.clientKp.publicKey();
  const providerPub = params.providerKp.publicKey();

  const [fbClient, fbProvider] = await Promise.all([
    fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(clientPub)}`),
    fetch(
      `https://friendbot.stellar.org?addr=${encodeURIComponent(providerPub)}`
    ),
  ]);

  if (!fbClient.ok || !fbProvider.ok) {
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
  activeRole: 'client' | 'provider';
  clientAddress: string;
  providerAddress: string;
  agreementSlug: string;
  organizerAccessToken: string | null;
  templateId: SmartBriefTemplateId;
  expiresAt: string;
}

/**
 * Cleans up expired Guided Demo sandbox sessions and releases accounting Pool C
 * reservations ONLY for expired or explicitly reset `isSandbox: true` demo agreements,
 * preventing abandoned evaluator demos from starving Pool C while NEVER touching
 * real user agreements (`isSandbox === false`).
 */
export async function cleanupExpiredOrResetSandboxSessions(options?: {
  previousSandboxSessionId?: string | null;
  previousSandboxToken?: string | null;
}): Promise<{ expiredSessionsCleaned: number; releasedSandboxReservations: number }> {
  if (!isDatabaseConfigured()) {
    return { expiredSessionsCleaned: 0, releasedSandboxReservations: 0 };
  }

  const now = new Date();

  // 1. If caller explicitly resets their own authenticated sandbox session, expire it immediately
  if (
    options?.previousSandboxSessionId?.trim() &&
    options?.previousSandboxToken?.trim()
  ) {
    const [prev] = await db
      .select()
      .from(demoSandboxSessions)
      .where(
        eq(demoSandboxSessions.id, options.previousSandboxSessionId.trim())
      )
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
        await db
          .update(demoSandboxSessions)
          .set({ expiresAt: new Date(now.getTime() - 1000) })
          .where(eq(demoSandboxSessions.id, prev.id));
      }
    }
  }

  // 2. Find all expired sandbox sessions and release active Pool C reservations strictly for `isSandbox: true` agreements
  const expiredRows = await db
    .select({
      id: demoSandboxSessions.id,
      agreementSlug: demoSandboxSessions.agreementSlug,
    })
    .from(demoSandboxSessions)
    .where(lt(demoSandboxSessions.expiresAt, now));

  const expiredSlugs = expiredRows
    .map((r) => r.agreementSlug)
    .filter((s): s is string => Boolean(s));

  let releasedCount = 0;
  if (expiredSlugs.length > 0) {
    const sandboxAgreements = await db
      .select({ id: agreements.id })
      .from(agreements)
      .where(
        and(
          inArray(agreements.slug, expiredSlugs),
          eq(agreements.isSandbox, true)
        )
      );
    const sandboxIds = sandboxAgreements.map((a) => a.id);
    if (sandboxIds.length > 0) {
      const released = await db
        .update(sponsorshipReservations)
        .set({ status: 'released', updatedAt: now })
        .where(
          and(
            inArray(sponsorshipReservations.agreementId, sandboxIds),
            eq(sponsorshipReservations.status, 'active')
          )
        )
        .returning({ agreementId: sponsorshipReservations.agreementId });
      releasedCount = released.length;
    }
  }

  // 3. Prune expired sandbox session rows older than 24 hours
  const pruneCutoff = new Date(now.getTime() - 24 * 3600_000);
  await db
    .delete(demoSandboxSessions)
    .where(lt(demoSandboxSessions.expiresAt, pruneCutoff));

  return {
    expiredSessionsCleaned: expiredRows.length,
    releasedSandboxReservations: releasedCount,
  };
}

export async function startOrResetGuidedDemoSession(params: {
  initialRole: 'client' | 'provider';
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

  await provisionIsolatedSandboxTestnetPair({ clientKp, providerKp });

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
    agreementSlug: created.agreement.slug,
    organizerAccessToken: created.organizerAccessToken ?? null,
    templateId: template.id,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function signGuidedDemoTestnetTx(params: {
  sandboxSessionId: string;
  sandboxToken: string;
  role: 'client' | 'provider';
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

  const expectedSigner =
    params.role === 'client' ? session.clientAddress : session.providerAddress;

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

  // Strict allowlist: ONLY off-chain SEP-10 challenge OR Soroban invocation on this sandbox agreement
  const isSep10Challenge =
    parsed.sequence === '1' &&
    parsed.operations.length === 1 &&
    parsed.operations[0].type === 'manageData' &&
    ['trama_checkin_auth', 'trama_accept_auth', 'trama_ext_auth'].includes(
      parsed.operations[0].name
    );

  if (!isSep10Challenge) {
    const invokeInfo = inspectSorobanInvokeXdr(params.unsignedXdr);
    const isInitialFactoryDeploy =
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
