import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  buildOptimalFeeBumpTransaction,
  computeWriteRentRatePer1KbStroops,
  estimateOperationFeeStroops,
  evaluateSponsoredFeeTolerance,
  getRecentFeeToleranceDiagnostics,
  releaseUnfundedPoolCReservation,
  reservePoolCForAgreement,
  resolveEffectiveWriteRentRateStroops,
  TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS,
  type LiveSorobanCostRegime,
} from '@/adapters/stellar/soroban-economics-guard';
import { isEligibleForRelayerFailover } from '@/adapters/stellar/oz-relayer-service';
import { DomainRuleError } from '@/core/domain/state-machine';
import { AgreementService } from '@/core/services/agreement-service';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { db, isDatabaseConfigured } from '@/db';
import { agreements, sponsorshipLedger, sponsorshipReservations } from '@/db/schema';
import { translateRecoverableError } from '@/lib/i18n';

const TEST_PASSPHRASE = StellarSdk.Networks.TESTNET;

// Exact live Testnet regime observed on Dec 23, 2026 (#6406865) when targetStateBytes jumped to 13 GB:
// curve rate = 1n, Protocol 30 effective floor = 1,000 stroops/KB, denom = 1,215
const TESTNET_13GB_FLOOR_REGIME: LiveSorobanCostRegime = {
  network: 'testnet',
  fetchedAtMs: Date.now(),
  latestLedger: 6406865,
  avgLiveSorobanStateBytes: 7_866_061_183n,
  sorobanStateTargetSizeBytes: 13_000_000_000n,
  writeRentRatePer1KbStroops: computeWriteRentRatePer1KbStroops({
    avgLiveStateBytes: 7_866_061_183n,
    targetStateBytes: 13_000_000_000n,
    rentLow: -17_000n,
    rentHigh: 10_000n,
    growthFactor: 5_000n,
  }),
  persistentRentRateDenominator: 1_215n,
  sorobanInclusionP90Stroops: 100n,
  recommendedInclusionBaseFeeStroops: 1_000n,
  isStateAboveTarget: false,
};

const MAINNET_UNCHANGED_REGIME: LiveSorobanCostRegime = {
  network: 'mainnet',
  fetchedAtMs: Date.now(),
  latestLedger: 66153359,
  avgLiveSorobanStateBytes: 1_769_835_381n,
  sorobanStateTargetSizeBytes: 3_000_000_000n,
  writeRentRatePer1KbStroops: 1n,
  persistentRentRateDenominator: 1_215n,
  sorobanInclusionP90Stroops: 200n,
  recommendedInclusionBaseFeeStroops: 1_000n,
  isStateAboveTarget: false,
};

describe('BUG-FO-002: Bounded 3-level dynamic fee tolerance, anti-duplicate funding & human UX', () => {
  it('resolves Protocol 30 Testnet minimum rent floor (1,000 stroops/KB) without modifying Mainnet parameters', () => {
    expect(TESTNET_13GB_FLOOR_REGIME.writeRentRatePer1KbStroops).toBe(1n);
    expect(
      resolveEffectiveWriteRentRateStroops(TESTNET_13GB_FLOOR_REGIME)
    ).toBe(TESTNET_PROTOCOL_MIN_WRITE_RENT_1KB_STROOPS);
    // Mainnet configuration remains 100% untouched (Section 5)
    expect(resolveEffectiveWriteRentRateStroops(MAINNET_UNCHANGED_REGIME)).toBe(
      1n
    );

    const est2m = estimateOperationFeeStroops(
      'deploy_escrow_factory',
      TESTNET_13GB_FLOOR_REGIME,
      { milestoneCount: 2 }
    );
    const est5m = estimateOperationFeeStroops(
      'deploy_escrow_factory',
      TESTNET_13GB_FLOOR_REGIME,
      { milestoneCount: 5 }
    );

    // Explicitly distinguishes estimatedNetStroops vs estimatedDeclaredMaxStroops (+15% RPC refundable buffer) vs ceilings
    expect(est2m.estimatedDeclaredMaxStroops).toBeGreaterThan(
      est2m.estimatedNetStroops
    );
    expect(est2m.dynamicCeilingStroops).toBeGreaterThan(266_444n);
    expect(est5m.dynamicCeilingStroops).toBeGreaterThan(442_763n);
    // Non-surge Testnet hard cap is strictly bounded at 8.5M stroops (0.85 XLM), NOT 48 XLM
    expect(est2m.hardCapStroops).toBe(8_500_000n);
  });

  it('authorizes < 180,000 stroops and exact 266,444 stroops (BUG-FO-002) at Level 1 Normal without extra RPC retries', async () => {
    const lowFeeRes = await evaluateSponsoredFeeTolerance({
      operationKind: 'fund_escrow',
      declaredMaxFeeStroops: 149_366n,
      regime: TESTNET_13GB_FLOOR_REGIME,
      milestoneCount: 2,
      simLatestLedger: 6406863,
      fundsSafeVerified: true,
    });
    expect(lowFeeRes.tier).toBe('LEVEL_1_NORMAL');
    expect(lowFeeRes.rpcRefreshed).toBe(false);

    const bugFo002Res = await evaluateSponsoredFeeTolerance({
      operationKind: 'deploy_escrow_factory',
      declaredMaxFeeStroops: 266_444n,
      regime: TESTNET_13GB_FLOOR_REGIME,
      milestoneCount: 2,
      simLatestLedger: 6406864,
      fundsSafeVerified: true,
    });
    expect(bugFo002Res.tier).toBe('LEVEL_1_NORMAL');
    expect(bugFo002Res.authorizedMaxFeeStroops).toBe(266_444n);
    expect(bugFo002Res.rpcRefreshed).toBe(false);
  });

  it('handles Level 2 Acceptable Variance (refreshing RPC, reconciling contract state, and re-simulating stale RPC once)', async () => {
    let refreshCalls = 0;
    let reconcileCalls = 0;
    let resimulateCalls = 0;

    // Case A: Fee (620,000 stroops) exceeds 2-milestone Level 1 (450,000) but stays within Level 2 (990,000)
    const l2 = await evaluateSponsoredFeeTolerance({
      operationKind: 'deploy_escrow_factory',
      declaredMaxFeeStroops: 620_000n,
      regime: TESTNET_13GB_FLOOR_REGIME,
      milestoneCount: 2,
      simLatestLedger: 6406864,
      fundsSafeVerified: true,
      refreshRegimeFn: async () => {
        refreshCalls += 1;
        return { ...TESTNET_13GB_FLOOR_REGIME, latestLedger: 6406866 };
      },
      reconcileStateFn: async () => {
        reconcileCalls += 1;
      },
    });

    expect(l2.tier).toBe('LEVEL_2_ACCEPTABLE_VARIANCE');
    expect(refreshCalls).toBe(1);
    expect(reconcileCalls).toBe(1);
    expect(l2.resimulated).toBe(false);

    // Case B: Stale RPC simulation (> 12 ledgers old) triggers bounded single re-simulation
    const staleSimRes = await evaluateSponsoredFeeTolerance({
      operationKind: 'deploy_escrow_factory',
      declaredMaxFeeStroops: 266_444n,
      regime: { ...TESTNET_13GB_FLOOR_REGIME, latestLedger: 6406900 },
      milestoneCount: 2,
      simLatestLedger: 6406850, // 50 ledgers stale!
      fundsSafeVerified: true,
      refreshRegimeFn: async () => ({
        ...TESTNET_13GB_FLOOR_REGIME,
        latestLedger: 6406902,
      }),
      resimulateOnceFn: async () => {
        resimulateCalls += 1;
        return {
          declaredMaxFeeStroops: 510_000n,
          simLatestLedger: 6406902,
          preparedArtifact: { refreshed: true },
        };
      },
    });

    expect(resimulateCalls).toBe(1);
    expect(staleSimRes.resimulated).toBe(true);
    expect(staleSimRes.tier).toBe('LEVEL_2_ACCEPTABLE_VARIANCE');
    expect(staleSimRes.preparedArtifact).toEqual({ refreshed: true });
  });

  it('blocks Level 3 Economic Risk without progressive ratcheting and records internal diagnostics', async () => {
    // 1) Exceeds Level 2 variance ceiling (1,400,000 > 990,000 at floor)
    let caughtErr: DomainRuleError | null = null;
    try {
      await evaluateSponsoredFeeTolerance({
        operationKind: 'deploy_escrow_factory',
        declaredMaxFeeStroops: 1_400_000n,
        regime: TESTNET_13GB_FLOOR_REGIME,
        milestoneCount: 2,
        fundsSafeVerified: true,
        refreshRegimeFn: async () => TESTNET_13GB_FLOOR_REGIME,
      });
    } catch (err) {
      caughtErr = err as DomainRuleError;
    }

    expect(caughtErr).toBeInstanceOf(DomainRuleError);
    expect(caughtErr?.code).toBe('NETWORK_FEE_TEMPORARILY_HIGH');
    expect(caughtErr?.httpStatus).toBe(503);
    expect(caughtErr?.details?.feeTier).toBe('LEVEL_3_ECONOMIC_RISK');
    expect(caughtErr?.details?.retryable).toBe(true);
    expect(caughtErr?.details?.fundsSafeVerified).toBe(true);
    expect(caughtErr?.details?.diagnosticRef).toMatch(/^ECON-L3-/);

    // Repeating the same over-limit call MUST NOT ratchet the ceiling higher
    await expect(
      evaluateSponsoredFeeTolerance({
        operationKind: 'deploy_escrow_factory',
        declaredMaxFeeStroops: 1_400_000n,
        regime: TESTNET_13GB_FLOOR_REGIME,
        milestoneCount: 2,
        fundsSafeVerified: true,
        refreshRegimeFn: async () => TESTNET_13GB_FLOOR_REGIME,
      })
    ).rejects.toThrow(/costo de procesamiento de la red/);

    // 2) Exceeds non-surge hard cap (9,500,000 > 8,500,000)
    await expect(
      evaluateSponsoredFeeTolerance({
        operationKind: 'deploy_escrow_factory',
        declaredMaxFeeStroops: 9_500_000n,
        regime: TESTNET_13GB_FLOOR_REGIME,
        milestoneCount: 2,
        fundsSafeVerified: true,
        refreshRegimeFn: async () => TESTNET_13GB_FLOOR_REGIME,
      })
    ).rejects.toMatchObject({ code: 'NETWORK_FEE_TEMPORARILY_HIGH' });

    const diags = getRecentFeeToleranceDiagnostics();
    expect(diags.some((d) => d.tier === 'LEVEL_3_ECONOMIC_RISK')).toBe(true);
  });

  it('handles fee variation between simulation and FeeBump submission within Level 2 and blocks inflated inner bids', () => {
    const userKp = StellarSdk.Keypair.random();
    const sponsorKp = StellarSdk.Keypair.random();
    const acc = new StellarSdk.Account(userKp.publicKey(), '101');
    const innerTx = new StellarSdk.TransactionBuilder(acc, {
      fee: '1000',
      networkPassphrase: TEST_PASSPHRASE,
    })
      .addOperation(
        StellarSdk.Operation.invokeHostFunction({
          func: StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
            new StellarSdk.xdr.InvokeContractArgs({
              contractAddress: StellarSdk.Address.fromString(
                'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'
              ).toScAddress(),
              functionName: 'decimals',
              args: [],
            })
          ),
          auth: [],
        })
      )
      .setSorobanData(
        new StellarSdk.SorobanDataBuilder().setResourceFee('610000').build()
      )
      .setTimeout(120)
      .build();
    innerTx.sign(userKp);

    // Inclusion spike between simulation (1,000) and broadcast (15,000/op):
    // outerMaxFee = 15,000 * 2 + 610,000 = 640,000 > Level 1 (560,000) for fund_escrow, <= Level 2 (1,232,000)
    const spikedRegime: LiveSorobanCostRegime = {
      ...TESTNET_13GB_FLOOR_REGIME,
      recommendedInclusionBaseFeeStroops: 15_000n,
    };

    expect(() =>
      buildOptimalFeeBumpTransaction({
        sponsorKeypair: sponsorKp,
        innerTx,
        networkPassphrase: TEST_PASSPHRASE,
        operationKind: 'fund_escrow',
        regime: spikedRegime,
      })
    ).toThrow();

    const bumpedL2 = buildOptimalFeeBumpTransaction({
      sponsorKeypair: sponsorKp,
      innerTx,
      networkPassphrase: TEST_PASSPHRASE,
      operationKind: 'fund_escrow',
      regime: spikedRegime,
      allowLevel2Variance: true,
    });
    expect(bumpedL2.declaredMaxFeeStroops).toBe('640000');
  });

  it('prevents duplicate Factory deployment, prevents double funding, and enforces per-session cumulative budget & Pool C hygiene', async () => {
    if (!isDatabaseConfigured()) return;

    const clientKp = StellarSdk.Keypair.random();
    const providerKp = StellarSdk.Keypair.random();
    const arbiterKp = StellarSdk.Keypair.random();

    let deployCount = 0;
    let simulatedOnChainBalanceUsdc = '0.00';
    let failFirstDeploy = true;

    const mockEscrowContractId = StellarSdk.StrKey.encodeContract(
      Buffer.alloc(32, 0x42)
    );

    const mockPort: EscrowPort = {
      isOfficialSdkConfigured: () => false,
      ensureEscrowDeployed: async () => {
        await new Promise((r) => setTimeout(r, 40));
        if (failFirstDeploy) {
          failFirstDeploy = false;
          throw new DomainRuleError(
            'NETWORK_FEE_TEMPORARILY_HIGH',
            'El costo de procesamiento de la red ha aumentado temporalmente.',
            503,
            { retryable: true, fundsSafeVerified: true }
          );
        }
        deployCount += 1;
        return {
          contractId: mockEscrowContractId,
          adminAddress: StellarSdk.Keypair.random().publicKey(),
          resolverAddress: arbiterKp.publicKey(),
          protocolFeeAddress: null,
          deployTxHash: `mock-deploy-tx-${deployCount}-${Date.now()}`,
          deployLedger: 6406900,
          deployFeeChargedStroops: '232500',
          deployMaxFeeStroops: '266444',
          usedOfficialFactory: true,
          routeUsed: 'soroban-rpc-direct',
        };
      },
      prepareFundEscrow: async (p) => ({
        signingMode: 'classic_tx',
        unsignedXdr: 'AAAA',
        contractId: p.contractId,
        invocationTargetContractId: p.contractId,
        operationType: 'fund_escrow',
        expectedSigner: p.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      }),
      prepareUpdateMilestoneStatus: async () => {
        throw new Error('unused');
      },
      prepareApproveMilestone: async () => {
        throw new Error('unused');
      },
      prepareApproveAndReleaseMilestone: async () => {
        throw new Error('unused');
      },
      prepareReleaseMilestone: async () => {
        throw new Error('unused');
      },
      submitSignedTransaction: async () => {
        throw new Error('unused');
      },
      getOnChainEscrowState: async (cid) => ({
        contractId: cid,
        engagementId: 'TEST',
        balanceUsdc: simulatedOnChainBalanceUsdc,
        viewerUrl: 'https://viewer.trustlesswork.com',
        milestones: [],
      }),
    };

    const svc = new AgreementService(mockPort, {
      enforceLiveNetworkPrechecks: false,
    });
    const created = await svc.createAgreement({
      category: 'event_photography',
      isSandbox: true,
      title: 'Test BUG-FO-002 Event Photography 2.50 USDC',
      eventName: 'Encuentro Fotografico Test',
      eventDate: '2026-12-28',
      eventLocation: 'Santiago',
      serviceScope: 'Cobertura fotografica de prueba para validacion BUG-FO-002.',
      clientLabel: 'Contratante',
      providerLabel: 'Fotografo',
      initiatorRole: 'client',
      initiatorAddress: clientKp.publicKey(),
      arbiterAddress: arbiterKp.publicKey(),
      milestones: [
        {
          title: 'Hito 1 Check-in',
          description: 'Check-in presencial verificable',
          amountUsdc: '1.00',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Hito 2 Entrega',
          description: 'Galeria final editada',
          amountUsdc: '1.50',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const slug = created.agreement.slug;
    const agreementId = created.agreement.id;

    try {
      await svc.acceptAgreement(slug, providerKp.publicKey());

      // 1) Test Pool C reserve -> release on unfunded pre-deploy failure -> clean re-activation on retry
      const existingActive = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.status, 'active'));
      const preExistingActiveSum = existingActive.reduce(
        (acc, r) =>
          acc + (BigInt(r.reservedStroops) - BigInt(r.consumedStroops)),
        0n
      );
      const sponsorVaultBalance = preExistingActiveSum + 500_000_000n;

      await reservePoolCForAgreement({
        agreementId,
        slug,
        pendingMilestonesCount: 2,
        availablePoolCSponsorBalanceStroops: sponsorVaultBalance,
        regime: TESTNET_13GB_FLOOR_REGIME,
      });
      await releaseUnfundedPoolCReservation(agreementId);
      const [releasedRow] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, agreementId));
      expect(releasedRow?.status).toBe('released');

      await reservePoolCForAgreement({
        agreementId,
        slug,
        pendingMilestonesCount: 2,
        availablePoolCSponsorBalanceStroops: sponsorVaultBalance,
        regime: TESTNET_13GB_FLOOR_REGIME,
      });
      const [reactivatedRow] = await db
        .select()
        .from(sponsorshipReservations)
        .where(eq(sponsorshipReservations.agreementId, agreementId));
      expect(reactivatedRow?.status).toBe('active');
      expect(reactivatedRow?.rentRateSnapshotStroops).toBe('1000');

      // 2) First funding prepare fails transiently before deploy; agreement remains recoverable!
      await expect(
        svc.prepareFundingTransaction(slug, clientKp.publicKey())
      ).rejects.toMatchObject({ code: 'NETWORK_FEE_TEMPORARILY_HIGH' });
      expect(deployCount).toBe(0);

      // 3) Two simultaneous retry clicks fire concurrently -> serialized lock ensures AT MOST 1 Factory deploy!
      const [resA, resB] = await Promise.all([
        svc.prepareFundingTransaction(slug, clientKp.publicKey()),
        svc.prepareFundingTransaction(slug, clientKp.publicKey()),
      ]);
      expect(deployCount).toBe(1);
      expect(resA.contractId).toBe(mockEscrowContractId);
      expect(resB.contractId).toBe(mockEscrowContractId);

      // 4) Per-agreement / per-session cumulative sponsored fee budget blocks runaway spending in Pool B
      const mockLedgerTxHash = `mock-session-cap-${Date.now()}`;
      await db.insert(sponsorshipLedger).values({
        txHash: mockLedgerTxHash,
        pool: 'B',
        operationType: 'fund_escrow',
        agreementId,
        actorAddress: clientKp.publicKey(),
        providerUsed: 'test',
        estimatedFeeStroops: '24900000',
        declaredMaxFeeStroops: '24900000',
        inFlightRequiredStroops: '24900000',
        actualNetFeeStroops: '24900000', // 2.49 XLM already consumed out of 2.50 XLM session cap
        rentRatePer1KbStroops: '1000',
        network: 'testnet',
      });

      await expect(
        evaluateSponsoredFeeTolerance({
          operationKind: 'milestone_evidence',
          declaredMaxFeeStroops: 200_000n, // +0.02 XLM pushes over 2.50 XLM session cap!
          regime: TESTNET_13GB_FLOOR_REGIME,
          agreementId,
          fundsSafeVerified: true,
          refreshRegimeFn: async () => TESTNET_13GB_FLOOR_REGIME,
        })
      ).rejects.toMatchObject({ code: 'NETWORK_FEE_TEMPORARILY_HIGH' });

      // Pool C exit operations on an already-funded agreement are NEVER blocked by the Pool B session cap!
      const poolCExitAllowed = await evaluateSponsoredFeeTolerance({
        operationKind: 'dispute_resolve',
        declaredMaxFeeStroops: 250_000n,
        regime: TESTNET_13GB_FLOOR_REGIME,
        agreementId,
        fundsSafeVerified: true,
        refreshRegimeFn: async () => TESTNET_13GB_FLOOR_REGIME,
      });
      expect(poolCExitAllowed.authorizedMaxFeeStroops).toBe(250_000n);

      await db
        .delete(sponsorshipLedger)
        .where(eq(sponsorshipLedger.txHash, mockLedgerTxHash));

      // 5) Prevent double funding when contract already holds full USDC balance on-chain
      const svcWithPrechecks = new AgreementService(mockPort, {
        enforceLiveNetworkPrechecks: true,
      });
      simulatedOnChainBalanceUsdc = '2.50';
      await expect(
        svcWithPrechecks.prepareFundingTransaction(slug, clientKp.publicKey())
      ).rejects.toMatchObject({ code: 'ESCROW_ALREADY_FUNDED_ONCHAIN' });
    } finally {
      await db.delete(agreements).where(eq(agreements.id, agreementId));
    }
  });

  it('renders clear ES/EN messages without stroops jargon and asserts fund safety ONLY when verified', () => {
    const rawLegacyMsg =
      'La tarifa de despliegue Factory (266444 stroops) excede el techo dinámico de seguridad (180000 stroops).';

    const esVerified = translateRecoverableError(rawLegacyMsg, 'es', {
      code: 'NETWORK_FEE_TEMPORARILY_HIGH',
      fundsSafeVerified: true,
      retryable: true,
      diagnosticRef: 'ECON-L3-TEST',
    });
    expect(esVerified.detail).toBe(
      'El costo de procesamiento de la red ha aumentado temporalmente. Tus fondos están seguros y puedes volver a intentarlo.'
    );
    expect(esVerified.detail).not.toContain('stroops');
    expect(esVerified.detail).not.toContain('Factory');
    expect(esVerified.canSafeRetry).toBe(true);
    expect(esVerified.diagnosticRef).toBe('ECON-L3-TEST');

    const enVerified = translateRecoverableError(rawLegacyMsg, 'en', {
      code: 'NETWORK_FEE_TEMPORARILY_HIGH',
      fundsSafeVerified: true,
      retryable: true,
      diagnosticRef: 'ECON-L3-TEST',
    });
    expect(enVerified.detail).toBe(
      'Network processing costs are temporarily higher than expected. Your funds are safe, and you can try again.'
    );

    // When fund state is NOT yet verified, MUST NOT blindly claim funds are safe!
    const esUnverified = translateRecoverableError(rawLegacyMsg, 'es', {
      code: 'NETWORK_FEE_TEMPORARILY_HIGH',
      fundsSafeVerified: false,
      retryable: true,
    });
    expect(esUnverified.detail).not.toContain('Tus fondos están seguros');

    const enUnverified = translateRecoverableError(rawLegacyMsg, 'en', {
      code: 'NETWORK_FEE_TEMPORARILY_HIGH',
      fundsSafeVerified: false,
      retryable: true,
    });
    expect(enUnverified.detail).not.toContain('Your funds are safe');

    // OpenZeppelin Relayer failover predicate remains intact
    expect(
      isEligibleForRelayerFailover(
        new DomainRuleError('FEE_LIMIT_EXCEEDED', 'Quota reached', 429)
      )
    ).toBe(true);
  });
});
