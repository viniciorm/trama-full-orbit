import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { assertTestnetOnlyEnvironment } from '@/adapters/escrow/trustless-work-v2-adapter';
import {
  cleanupExpiredOrResetSandboxSessions,
  signGuidedDemoTestnetTx,
} from '@/adapters/stellar/demo-sandbox-service';
import {
  DEFAULT_TEST_PLATFORM_FEE_PERCENT,
  TW_PROTOCOL_FEE_BPS,
  calculateEscrowFeeBreakdown,
  resolveConfiguredTramaPlatformFee,
} from '@/core/domain/fees';
import { DomainRuleError, parseUsdcToStroops } from '@/core/domain/state-machine';
import { db } from '@/db';
import {
  agreements,
  demoSandboxSessions,
  sponsorshipReservations,
} from '@/db/schema';

describe('Ola 4A — Financial Reconciliation (0.987 vs 0.997 USDC) & Pre-Publication Security Validation', () => {
  it('reconciles the exact 0.9870000 USDC Ola 3 E2E result (100 bps test param) and enforces 0% default TRAMA fee (0.9970000 USDC)', () => {
    // 1. Historical Ola 3 Photographer E2E (`CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS`):
    //    Gross 1.00 USDC = M1 (0.40 USDC) + M2 (0.60 USDC) under legacy 100 bps (1.0%) test parameter + 30 bps (0.3%) TW fee:
    const m1Legacy = calculateEscrowFeeBreakdown('0.40', 100);
    const m2Legacy = calculateEscrowFeeBreakdown('0.60', 100);

    expect(TW_PROTOCOL_FEE_BPS).toBe(30);
    expect(m1Legacy.protocolFeeUsdc).toBe('0.0012'); // 12,000 stroops -> GDDL743M...RCYF
    expect(m1Legacy.platformFeeUsdc).toBe('0.004'); // 40,000 stroops -> GD2GLADD...BX7X
    expect(m1Legacy.netReceiverUsdc).toBe('0.3948'); // 3,948,000 stroops -> CBIV5IKA...VTKT
    expect(m1Legacy.netReceiverStroops).toBe(3_948_000n);

    expect(m2Legacy.protocolFeeUsdc).toBe('0.0018'); // 18,000 stroops
    expect(m2Legacy.platformFeeUsdc).toBe('0.006'); // 60,000 stroops
    expect(m2Legacy.netReceiverUsdc).toBe('0.5922'); // 5,922,000 stroops
    expect(m2Legacy.netReceiverStroops).toBe(5_922_000n);

    const legacyNetTotalStroops =
      m1Legacy.netReceiverStroops + m2Legacy.netReceiverStroops;
    const legacyTwFeeStroops =
      parseUsdcToStroops(m1Legacy.protocolFeeUsdc) +
      parseUsdcToStroops(m2Legacy.protocolFeeUsdc);
    const legacyPlatformStroops =
      parseUsdcToStroops(m1Legacy.platformFeeUsdc) +
      parseUsdcToStroops(m2Legacy.platformFeeUsdc);

    expect(legacyNetTotalStroops).toBe(9_870_000n); // Exactly 0.987 USDC!
    expect(legacyTwFeeStroops).toBe(30_000n); // Exactly 0.003 USDC (0.30%)
    expect(legacyPlatformStroops).toBe(100_000n); // Exactly 0.010 USDC (1.00%)
    // Zero rounding remainder & 0.00 USDC left in escrow:
    expect(
      legacyNetTotalStroops + legacyTwFeeStroops + legacyPlatformStroops
    ).toBe(10_000_000n);

    // 2. Ola 4 Candidate Default: 0% TRAMA fee (0 bps), strictly 0.30% (30 bps) official Trustless Work fee:
    expect(DEFAULT_TEST_PLATFORM_FEE_PERCENT).toBe(0);
    const defaultFee = resolveConfiguredTramaPlatformFee({});
    expect(defaultFee.percent).toBe(0);
    expect(defaultFee.bps).toBe(0);

    const m1Zero = calculateEscrowFeeBreakdown('0.40', defaultFee.bps);
    const m2Zero = calculateEscrowFeeBreakdown('0.60', defaultFee.bps);
    expect(m1Zero.platformFeeUsdc).toBe('0.00');
    expect(m1Zero.netReceiverUsdc).toBe('0.3988'); // 3,988,000 stroops
    expect(m2Zero.platformFeeUsdc).toBe('0.00');
    expect(m2Zero.netReceiverUsdc).toBe('0.5982'); // 5,982,000 stroops
    expect(m1Zero.netReceiverStroops + m2Zero.netReceiverStroops).toBe(
      9_970_000n
    ); // 0.9970000 USDC net!
  });

  it('enforces Mainnet isolation guard (blocks Testnet infrastructure when passphrase !== TESTNET)', () => {
    const prev = process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE;
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE =
      StellarSdk.Networks.PUBLIC;
    try {
      expect(() => assertTestnetOnlyEnvironment()).toThrowError(
        DomainRuleError
      );
    } finally {
      if (prev === undefined) {
        delete process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE;
      } else {
        process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE = prev;
      }
    }
  });

  it('enforces cross-session Guided Demo isolation, NEVER prematurely releases Pool C on funded unsettled demo escrows, preserves HKDF session seed, and settles Pool C only after escrow liquidation', async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    const clientUnfunded = StellarSdk.Keypair.random().publicKey();
    const providerUnfunded = StellarSdk.Keypair.random().publicKey();
    const clientFunded = StellarSdk.Keypair.random().publicKey();
    const providerFunded = StellarSdk.Keypair.random().publicKey();
    const clientReal = StellarSdk.Keypair.random().publicKey();
    const providerReal = StellarSdk.Keypair.random().publicKey();

    const tokenUnfunded = `tok-unfunded-${suffix}`;
    const tokenHashUnfunded = crypto
      .createHash('sha256')
      .update(tokenUnfunded, 'utf8')
      .digest('hex');

    const tokenFunded = `tok-funded-${suffix}`;
    const tokenHashFunded = crypto
      .createHash('sha256')
      .update(tokenFunded, 'utf8')
      .digest('hex');

    // 1. Unfunded sandbox agreement (aborted pre-funding Pool C reservation -> safe to release)
    const [unfundedSandboxAg] = await db
      .insert(agreements)
      .values({
        slug: `ola4-sbx-unfunded-${suffix}`,
        engagementId: `SBXU-${suffix}`,
        title: 'Sandbox Unfunded Draft',
        eventName: 'Sandbox Event',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Unfunded sandbox draft scope',
        clientLabel: 'Demo Client',
        providerLabel: 'Demo Provider',
        clientAddress: clientUnfunded,
        providerAddress: providerUnfunded,
        totalAmountUsdc: '2.50',
        agreementCommitmentHash:
          's256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        agreementSalt: '0'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '0'.repeat(64),
        checkinPinSalt: '0'.repeat(32),
        isSandbox: true,
        status: 'accepted_awaiting_funding',
        escrowContractId: null,
      })
      .returning();

    // 2. Funded & unsettled sandbox agreement (MUST keep Pool C 'active' and session unpruned until settled!)
    const [fundedSandboxAg] = await db
      .insert(agreements)
      .values({
        slug: `ola4-sbx-funded-${suffix}`,
        engagementId: `SBXF-${suffix}`,
        title: 'Sandbox Funded Unsettled Escrow',
        eventName: 'Sandbox Funded Event',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Funded sandbox escrow that must NOT lose Pool C reserve prematurely',
        clientLabel: 'Demo Client',
        providerLabel: 'Demo Provider',
        clientAddress: clientFunded,
        providerAddress: providerFunded,
        totalAmountUsdc: '2.50',
        agreementCommitmentHash:
          's256:CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC',
        agreementSalt: '2'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '2'.repeat(64),
        checkinPinSalt: '2'.repeat(32),
        isSandbox: true,
        status: 'funded_active',
        escrowContractId:
          'CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A',
      })
      .returning();

    // 3. Real user funded agreement (`isSandbox: false` -> NEVER touched by sandbox cleanup)
    const [realAg] = await db
      .insert(agreements)
      .values({
        slug: `ola4-real-${suffix}`,
        engagementId: `REAL-${suffix}`,
        title: 'Real User Protected Agreement',
        eventName: 'Real Event',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Real agreement scope that must never lose Pool C reserve',
        clientLabel: 'Real Client',
        providerLabel: 'Real Provider',
        clientAddress: clientReal,
        providerAddress: providerReal,
        totalAmountUsdc: '100.00',
        agreementCommitmentHash:
          's256:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
        agreementSalt: '1'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '1'.repeat(64),
        checkinPinSalt: '1'.repeat(32),
        isSandbox: false,
        status: 'funded_active',
        escrowContractId:
          'CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS',
      })
      .returning();

    const sessionIdUnfunded = crypto.randomUUID();
    const sessionIdFunded = crypto.randomUUID();

    try {
      await db.insert(sponsorshipReservations).values([
        {
          agreementId: unfundedSandboxAg.id,
          slug: unfundedSandboxAg.slug,
          pendingMilestonesCount: 2,
          reservedStroops: '2500000',
          rentRateSnapshotStroops: '100',
          status: 'active',
        },
        {
          agreementId: fundedSandboxAg.id,
          slug: fundedSandboxAg.slug,
          pendingMilestonesCount: 2,
          reservedStroops: '2500000',
          rentRateSnapshotStroops: '100',
          status: 'active',
        },
        {
          agreementId: realAg.id,
          slug: realAg.slug,
          pendingMilestonesCount: 2,
          reservedStroops: '2500000',
          rentRateSnapshotStroops: '100',
          status: 'active',
        },
      ]);

      // Funded session expired 48 hours ago (> 24h prune cutoff) to verify it is NOT pruned while unsettled!
      await db.insert(demoSandboxSessions).values([
        {
          id: sessionIdUnfunded,
          tokenHash: tokenHashUnfunded,
          templateId: 'event_photography',
          clientAddress: clientUnfunded,
          providerAddress: providerUnfunded,
          agreementSlug: unfundedSandboxAg.slug,
          opsExecuted: 1,
          expiresAt: new Date(Date.now() + 3600_000),
        },
        {
          id: sessionIdFunded,
          tokenHash: tokenHashFunded,
          templateId: 'event_photography',
          clientAddress: clientFunded,
          providerAddress: providerFunded,
          agreementSlug: fundedSandboxAg.slug,
          opsExecuted: 3,
          expiresAt: new Date(Date.now() - 48 * 3600_000),
        },
      ]);

      // Cross-session token rejection: wrong token cannot sign on Session
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionIdUnfunded,
          sandboxToken: 'wrong-attacker-token',
          role: 'client',
          unsignedXdr: 'AAAA',
        })
      ).rejects.toThrowError(/inválida/);

      // Pass 1: On-chain settlement of funded escrow not yet executed (e.g. RPC offline / deferred)
      const pass1 = await cleanupExpiredOrResetSandboxSessions({
        previousSandboxSessionId: sessionIdUnfunded,
        previousSandboxToken: tokenUnfunded,
        settlementExecutor: async () => false,
      });

      expect(pass1.releasedSandboxReservations).toBeGreaterThanOrEqual(1);
      expect(pass1.pendingFundedSandboxEscrows).toBeGreaterThanOrEqual(1);

      const [unfundedResPass1] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, unfundedSandboxAg.id));
      const [fundedResPass1] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, fundedSandboxAg.id));
      const [realResPass1] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, realAg.id));
      const [fundedSessionStillExists] = await db
        .select()
        .from(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, sessionIdFunded));

      expect(unfundedResPass1.status).toBe('released');
      // CRITICAL: Funded unsettled sandbox agreement MUST retain its Pool C reservation & HKDF session seed!
      expect(fundedResPass1.status).toBe('active');
      expect(fundedSessionStillExists?.id).toBe(sessionIdFunded);
      expect(realResPass1.status).toBe('active');

      // Pass 2: Funded sandbox escrow settles via official TW V2 unwind (`dispute_resolved` + Pool C `'settled'`)
      const pass2 = await cleanupExpiredOrResetSandboxSessions({
        maxFundedAutoSettlements: 5,
        settlementExecutor: async ({ agreementSlug }) => {
          await db
            .update(agreements)
            .set({ status: 'dispute_resolved' })
            .where(eq(agreements.slug, agreementSlug));
          await db
            .update(sponsorshipReservations)
            .set({ status: 'settled' })
            .where(eq(sponsorshipReservations.slug, agreementSlug));
          return true;
        },
      });

      expect(pass2.fundedSandboxEscrowsSettled).toBeGreaterThanOrEqual(1);

      const [fundedResPass2] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, fundedSandboxAg.id));
      const [fundedSessionPrunedAfterSettle] = await db
        .select()
        .from(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, sessionIdFunded));
      const [realResPass2] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, realAg.id));

      expect(fundedResPass2.status).toBe('settled');
      expect(fundedSessionPrunedAfterSettle).toBeUndefined(); // Safe to prune >24h session AFTER escrow settled!
      expect(realResPass2.status).toBe('active');

      // Subsequent sign attempt on reset/expired session fails closed with SANDBOX_SESSION_EXPIRED
      await expect(
        signGuidedDemoTestnetTx({
          sandboxSessionId: sessionIdUnfunded,
          sandboxToken: tokenUnfunded,
          role: 'client',
          unsignedXdr: 'AAAA',
        })
      ).rejects.toThrowError(/expiró/);
    } finally {
      await db
        .delete(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, sessionIdUnfunded));
      await db
        .delete(demoSandboxSessions)
        .where(eq(demoSandboxSessions.id, sessionIdFunded));
      await db
        .delete(agreements)
        .where(eq(agreements.id, unfundedSandboxAg.id));
      await db.delete(agreements).where(eq(agreements.id, fundedSandboxAg.id));
      await db.delete(agreements).where(eq(agreements.id, realAg.id));
    }
  });
});
