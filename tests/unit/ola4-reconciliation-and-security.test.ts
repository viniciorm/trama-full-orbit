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

  it('enforces cross-session Guided Demo isolation and releases Pool C reservations ONLY on expired/reset sandbox sessions', async () => {
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 9999)}`;
    const clientA = StellarSdk.Keypair.random().publicKey();
    const providerA = StellarSdk.Keypair.random().publicKey();
    const clientReal = StellarSdk.Keypair.random().publicKey();
    const providerReal = StellarSdk.Keypair.random().publicKey();

    const tokenA = `tok-a-${suffix}`;
    const tokenHashA = crypto
      .createHash('sha256')
      .update(tokenA, 'utf8')
      .digest('hex');

    // Insert 1 sandbox agreement + 1 real user agreement, each with an active Pool C reservation
    const [sandboxAg] = await db
      .insert(agreements)
      .values({
        slug: `ola4-sbx-${suffix}`,
        engagementId: `SBX-${suffix}`,
        title: 'Sandbox Isolation Test',
        eventName: 'Sandbox Event',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Sandbox isolation test scope',
        clientLabel: 'Demo Client',
        providerLabel: 'Demo Provider',
        clientAddress: clientA,
        providerAddress: providerA,
        totalAmountUsdc: '2.50',
        agreementCommitmentHash:
          's256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        agreementSalt: '0'.repeat(64),
        checkinPinEncrypted: 'enc:v2:test',
        checkinPinHash: '0'.repeat(64),
        checkinPinSalt: '0'.repeat(32),
        isSandbox: true,
        status: 'funded_active',
        escrowContractId:
          'CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A',
      })
      .returning();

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

    await db.insert(sponsorshipReservations).values([
      {
        agreementId: sandboxAg.id,
        slug: sandboxAg.slug,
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

    const sessionIdA = crypto.randomUUID();
    await db.insert(demoSandboxSessions).values({
      id: sessionIdA,
      tokenHash: tokenHashA,
      templateId: 'event_photography',
      clientAddress: clientA,
      providerAddress: providerA,
      agreementSlug: sandboxAg.slug,
      opsExecuted: 2,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    // Cross-session token rejection: wrong token cannot sign on Session A
    await expect(
      signGuidedDemoTestnetTx({
        sandboxSessionId: sessionIdA,
        sandboxToken: 'wrong-attacker-token',
        role: 'client',
        unsignedXdr: 'AAAA',
      })
    ).rejects.toThrowError(/inválida/);

    // Resetting Session A with valid token expires Session A and releases ONLY sandboxAg's Pool C reserve
    const cleanupRes = await cleanupExpiredOrResetSandboxSessions({
      previousSandboxSessionId: sessionIdA,
      previousSandboxToken: tokenA,
    });
    expect(cleanupRes.releasedSandboxReservations).toBeGreaterThanOrEqual(1);

    const [sbxResAfter] = await db
      .select()
      .from(sponsorshipReservations)
      .where(eq(sponsorshipReservations.agreementId, sandboxAg.id));
    const [realResAfter] = await db
      .select()
      .from(sponsorshipReservations)
      .where(eq(sponsorshipReservations.agreementId, realAg.id));

    expect(sbxResAfter.status).toBe('released');
    expect(realResAfter.status).toBe('active'); // Real funded agreement remains 100% protected!

    // Subsequent sign attempt on reset/expired session fails closed with SANDBOX_SESSION_EXPIRED
    await expect(
      signGuidedDemoTestnetTx({
        sandboxSessionId: sessionIdA,
        sandboxToken: tokenA,
        role: 'client',
        unsignedXdr: 'AAAA',
      })
    ).rejects.toThrowError(/expiró/);
  });
});
