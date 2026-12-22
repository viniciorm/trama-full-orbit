import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  getOrBootstrapTramaRoleInfra,
  verifySignedEscrowXdrFirewall,
} from '@/adapters/escrow/trustless-work-v2-adapter';
import { getTrustlessWorkViewerUrl } from '@/core/domain/fees';
import {
  createPrepareOperationToken,
  encryptCheckinPinAtRest,
  verifyPrepareOperationToken,
} from '@/core/domain/hashing';
import type { EscrowPort } from '@/core/ports/escrow-port';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { agreements } from '@/db/schema';
import { resetRateLimiterForTests } from '@/lib/rate-limit';

function buildSorobanInvokeEnvelopeXdr(params: {
  sourceKp: StellarSdk.Keypair;
  targetContractId: string;
  fnName: string;
  authEntries: StellarSdk.xdr.SorobanAuthorizationEntry[];
  signOuter?: boolean;
}): string {
  const account = new StellarSdk.Account(params.sourceKp.publicKey(), '100');
  const hostFunc = StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
    new StellarSdk.xdr.InvokeContractArgs({
      contractAddress: StellarSdk.Address.fromString(
        params.targetContractId
      ).toScAddress(),
      functionName: params.fnName,
      args: [],
    })
  );

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: '10000',
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(
      StellarSdk.Operation.invokeHostFunction({
        func: hostFunc,
        auth: params.authEntries,
      })
    )
    .setTimeout(60)
    .build();

  if (params.signOuter !== false) {
    tx.sign(params.sourceKp);
  }
  return tx.toXDR();
}

function buildSmartAccountAuthEntry(params: {
  smartAccountId: string;
  targetContractId: string;
  fnName: string;
  includeNonEmptySignature: boolean;
}): StellarSdk.xdr.SorobanAuthorizationEntry {
  const scAddress = StellarSdk.Address.fromString(
    params.smartAccountId
  ).toScAddress();
  const signatureScVal = params.includeNonEmptySignature
    ? StellarSdk.xdr.ScVal.scvMap([
        new StellarSdk.xdr.ScMapEntry({
          key: StellarSdk.xdr.ScVal.scvSymbol('sig'),
          val: StellarSdk.xdr.ScVal.scvBytes(crypto.randomBytes(64)),
        }),
      ])
    : StellarSdk.xdr.ScVal.scvVoid();

  const credentials =
    StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
      new StellarSdk.xdr.SorobanAddressCredentials({
        address: scAddress,
        nonce: 12345n,
        signatureExpirationLedger: 9_999_999,
        signature: signatureScVal,
      })
    );

  const rootInvocation = new StellarSdk.xdr.SorobanAuthorizedInvocation({
    function:
      StellarSdk.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new StellarSdk.xdr.InvokeContractArgs({
          contractAddress: StellarSdk.Address.fromString(
            params.targetContractId
          ).toScAddress(),
          functionName: params.fnName,
          args: [],
        })
      ),
    subInvocations: [],
  });

  return new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation,
  });
}

function createCustomizableEscrowStub(options?: {
  simulatedOnChainBalanceUsdc?: string;
  feeSponsored?: boolean;
}): EscrowPort {
  const fakeContractId = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x33));
  const officialFeeWallet = StellarSdk.Keypair.random().publicKey();
  let counter = 1;
  let storedBalance = '100.00';

  return {
    isOfficialSdkConfigured() {
      return false;
    },
    async ensureEscrowDeployed() {
      return {
        contractId: fakeContractId,
        adminAddress: StellarSdk.Keypair.random().publicKey(),
        resolverAddress: StellarSdk.Keypair.random().publicKey(),
        protocolFeeAddress: officialFeeWallet,
        deployTxHash: `sec_deploy_${Date.now()}_${counter++}`,
        deployLedger: 700_000 + counter,
        initTxHash: `sec_init_${Date.now()}_${counter++}`,
        initLedger: 700_001 + counter,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareFundEscrow(params) {
      storedBalance = options?.simulatedOnChainBalanceUsdc ?? params.amountUsdc;
      return {
        unsignedXdr: 'UNSIGNED_FUND_XDR',
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'fund_escrow',
        expectedSigner: params.signerAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareUpdateMilestoneStatus(params) {
      return {
        unsignedXdr: `UNSIGNED_UPDATE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType:
          params.milestoneIndex === 0 ? 'milestone_checkin' : 'milestone_evidence',
        expectedSigner: params.serviceProviderAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_APPROVE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve',
        expectedSigner: params.approverAddress,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async prepareApproveAndReleaseMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_COMBINED_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_approve_and_release',
        expectedSigner: params.signerAddress,
        routeUsed: 'trustless-work-sdk-v2',
        extractedProtocolFeeAddress: officialFeeWallet,
      };
    },
    async prepareReleaseMilestone(params) {
      return {
        unsignedXdr: `UNSIGNED_RELEASE_${params.milestoneIndex}`,
        contractId: params.contractId,
        invocationTargetContractId: params.contractId,
        operationType: 'milestone_release',
        expectedSigner: params.releaseSignerAddress,
        routeUsed: 'soroban-rpc-direct',
        extractedProtocolFeeAddress: officialFeeWallet,
      };
    },
    async submitSignedTransaction(params) {
      return {
        txHash: `sec_tx_${Date.now()}_${counter++}`,
        ledger: 700_100 + counter,
        contractId: params.contractId,
        feeSponsored: Boolean(options?.feeSponsored),
        onChainBalanceUsdc: storedBalance,
        routeUsed: 'soroban-rpc-direct',
      };
    },
    async getOnChainEscrowState(contractId) {
      return {
        contractId,
        engagementId: 'TRAMA-SEC',
        balanceUsdc: storedBalance,
        viewerUrl: getTrustlessWorkViewerUrl(contractId, 'testnet', 'v2'),
        milestones: [],
      };
    },
  };
}

describe('Wave 1 Security Closure Regressions (SEC-01 through SEC-05) & Bidirectional Photographer Flow', () => {
  it('SEC-01: enforces cryptographic acceptance signatures, 64-bit random slugs, private user agreement listing exclusion, and bidirectional photographer origination', async () => {
    const service = new AgreementService(createCustomizableEscrowStub());
    const photographerKp = StellarSdk.Keypair.random();
    const clientKp = StellarSdk.Keypair.random();
    const attackerKp = StellarSdk.Keypair.random();

    // Photographer originates proposal (`initiatorRole: 'provider'`)
    const created = await service.createAgreement({
      title: 'Propuesta Fotografía Documental Festival',
      eventName: 'Festival Sur',
      eventDate: '2026-12-27 19:00',
      eventLocation: 'Valdivia, Chile',
      serviceScope: 'Cobertura documental de 5 horas y entrega de 120 fotos.',
      clientLabel: 'Producciones Río',
      providerLabel: 'Danilo Fotografía',
      initiatorRole: 'provider',
      initiatorAddress: photographerKp.publicKey(),
      milestone1Title: 'Check-in recinto',
      milestone1Description: 'Validación PIN presencial',
      milestone1AmountUsdc: '40.00',
      milestone2Title: 'Galería final',
      milestone2Description: 'Entrega sellada SHA-256',
      milestone2AmountUsdc: '60.00',
    });

    const slug = created.agreement.slug;
    // 64-bit random hex suffix (16 hex chars)
    expect(slug).toMatch(/-[0-9a-f]{16}$/);
    // Photographer MUST NOT receive client's organizer check-in PIN token
    expect(created.organizerAccessToken).toBeNull();
    expect(created.agreement.providerAddress).toBe(photographerKp.publicKey());

    // Public directory (`listRecentAgreements`) MUST NOT leak private user agreements
    const publicList = await service.listRecentAgreements(25);
    expect(publicList.some((item) => item.slug === slug)).toBe(false);

    // Unsigned HTTP acceptance (`requireCryptographicProof: true`) is rejected (401)
    await expect(
      service.acceptAgreement(slug, attackerKp.publicKey(), {
        requireCryptographicProof: true,
      })
    ).rejects.toThrow(/confirmar criptográficamente/);

    // Challenge signed by wrong keypair (spoofing `clientKp`) is rejected (403)
    const challenge = await service.buildAcceptanceChallenge({
      slug,
      actorAddress: clientKp.publicKey(),
    });
    const forgedTx = StellarSdk.TransactionBuilder.fromXDR(
      challenge.challengeXdr,
      StellarSdk.Networks.TESTNET
    );
    forgedTx.sign(attackerKp);
    await expect(
      service.acceptAgreement(slug, clientKp.publicKey(), {
        signedChallengeXdr: forgedTx.toXDR(),
        requireCryptographicProof: true,
      })
    ).rejects.toThrow(/firma criptográfica no corresponde/);

    // Valid client signature accepts proposal and issues organizerAccessToken exclusively to client
    const validTx = StellarSdk.TransactionBuilder.fromXDR(
      challenge.challengeXdr,
      StellarSdk.Networks.TESTNET
    );
    validTx.sign(clientKp);
    const accepted = await service.acceptAgreement(slug, clientKp.publicKey(), {
      signedChallengeXdr: validTx.toXDR(),
      requireCryptographicProof: true,
    });
    expect(accepted.agreement.status).toBe('accepted_awaiting_funding');
    expect(accepted.agreement.clientAddress).toBe(clientKp.publicKey());
    expect('organizerAccessToken' in accepted && accepted.organizerAccessToken).toBeTruthy();
  });

  it('SEC-02: blocks unsigned/wrong Smart Account C... XDRs, blocks sorobanCredentialsSourceAccount, enforces prepareToken HMAC binding, and blocks underfunded escrows', async () => {
    const sponsorKp = StellarSdk.Keypair.random();
    const expectedSmartAccount = StellarSdk.StrKey.encodeContract(
      Buffer.alloc(32, 0x11)
    );
    const attackerSmartAccount = StellarSdk.StrKey.encodeContract(
      Buffer.alloc(32, 0x22)
    );
    const escrowContractId = StellarSdk.StrKey.encodeContract(
      Buffer.alloc(32, 0x44)
    );

    // 1. Unsigned C... auth entry (`scvVoid` signature) MUST be rejected by firewall
    const unsignedSmartXdr = buildSorobanInvokeEnvelopeXdr({
      sourceKp: sponsorKp,
      targetContractId: escrowContractId,
      fnName: 'change_milestone_status',
      authEntries: [
        buildSmartAccountAuthEntry({
          smartAccountId: expectedSmartAccount,
          targetContractId: escrowContractId,
          fnName: 'change_milestone_status',
          includeNonEmptySignature: false,
        }),
      ],
    });
    expect(() =>
      verifySignedEscrowXdrFirewall({
        signedXdr: unsignedSmartXdr,
        expectedSigner: expectedSmartAccount,
        expectedTargetContractId: escrowContractId,
        expectedOperationType: 'milestone_checkin',
      })
    ).toThrow(/Smart Account/);

    // 2. Wrong C... signer (`attackerSmartAccount`) MUST be rejected
    const wrongSmartXdr = buildSorobanInvokeEnvelopeXdr({
      sourceKp: sponsorKp,
      targetContractId: escrowContractId,
      fnName: 'change_milestone_status',
      authEntries: [
        buildSmartAccountAuthEntry({
          smartAccountId: attackerSmartAccount,
          targetContractId: escrowContractId,
          fnName: 'change_milestone_status',
          includeNonEmptySignature: true,
        }),
      ],
    });
    expect(() =>
      verifySignedEscrowXdrFirewall({
        signedXdr: wrongSmartXdr,
        expectedSigner: expectedSmartAccount,
        expectedTargetContractId: escrowContractId,
        expectedOperationType: 'milestone_checkin',
      })
    ).toThrow(/Smart Account/);

    // 3. `sorobanCredentialsSourceAccount` injection MUST be rejected for C... operations
    const sourceAccountInjectedXdr = buildSorobanInvokeEnvelopeXdr({
      sourceKp: sponsorKp,
      targetContractId: escrowContractId,
      fnName: 'change_milestone_status',
      authEntries: [
        new StellarSdk.xdr.SorobanAuthorizationEntry({
          credentials:
            StellarSdk.xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
          rootInvocation: buildSmartAccountAuthEntry({
            smartAccountId: expectedSmartAccount,
            targetContractId: escrowContractId,
            fnName: 'change_milestone_status',
            includeNonEmptySignature: true,
          }).rootInvocation,
        }),
      ],
    });
    expect(() =>
      verifySignedEscrowXdrFirewall({
        signedXdr: sourceAccountInjectedXdr,
        expectedSigner: expectedSmartAccount,
        expectedTargetContractId: escrowContractId,
        expectedOperationType: 'milestone_checkin',
      })
    ).toThrow(/patrocinadora/);

    // 4. Valid signed C... auth entry succeeds
    const validSmartXdr = buildSorobanInvokeEnvelopeXdr({
      sourceKp: sponsorKp,
      targetContractId: escrowContractId,
      fnName: 'change_milestone_status',
      authEntries: [
        buildSmartAccountAuthEntry({
          smartAccountId: expectedSmartAccount,
          targetContractId: escrowContractId,
          fnName: 'change_milestone_status',
          includeNonEmptySignature: true,
        }),
      ],
    });
    const verified = verifySignedEscrowXdrFirewall({
      signedXdr: validSmartXdr,
      expectedSigner: expectedSmartAccount,
      expectedTargetContractId: escrowContractId,
      expectedOperationType: 'milestone_checkin',
    });
    expect(verified.functionName).toBe('change_milestone_status');

    // 5. `prepareToken` HMAC binding rejects tampered evidence / operationType
    const token = createPrepareOperationToken({
      slug: 'acuerdo-1',
      operationType: 'milestone_checkin',
      actorAddress: expectedSmartAccount,
      contractId: escrowContractId,
      invocationTargetContractId: escrowContractId,
      milestoneIndex: 0,
      evidenceCommitment: 'sha256:aaaa',
    });
    expect(() =>
      verifyPrepareOperationToken(token, {
        slug: 'acuerdo-1',
        operationType: 'milestone_checkin',
        actorAddress: expectedSmartAccount,
        contractId: escrowContractId,
        invocationTargetContractId: escrowContractId,
        milestoneIndex: 0,
        evidenceCommitment: 'sha256:bbbb',
      })
    ).toThrow(/no coinciden/);

    // 6. Partial funding (`0.01 USDC` on `100.00 USDC` agreement) MUST be rejected
    const underfundedService = new AgreementService(
      createCustomizableEscrowStub({ simulatedOnChainBalanceUsdc: '0.01' })
    );
    const clientAddr = StellarSdk.Keypair.random().publicKey();
    const providerAddr = StellarSdk.Keypair.random().publicKey();
    const ag = await underfundedService.createAgreement({
      title: 'Test Anti-Underfunding',
      eventName: 'Evento Anti-Underfunding',
      eventDate: '2026-12-28',
      eventLocation: 'Santiago',
      serviceScope: 'Cobertura fotográfica completa con 2 hitos verificables.',
      clientLabel: 'Cliente',
      providerLabel: 'Prestador',
      clientAddress: clientAddr,
      milestone1Title: 'Hito 1',
      milestone1Description: 'Check-in PIN',
      milestone1AmountUsdc: '40.00',
      milestone2Title: 'Hito 2',
      milestone2Description: 'Galería SHA-256',
      milestone2AmountUsdc: '60.00',
    });
    await underfundedService.acceptAgreement(ag.agreement.slug, providerAddr);
    const prepFund = await underfundedService.prepareFundingTransaction(
      ag.agreement.slug,
      clientAddr
    );
    await expect(
      underfundedService.confirmAndPersistSignedOperation({
        slug: ag.agreement.slug,
        actorAddress: clientAddr,
        signedXdr: 'SIGNED_UNDERFUNDED_XDR',
        operationType: 'fund_escrow',
        prepareToken: prepFund.prepareToken,
        requirePrepareToken: true,
      })
    ).rejects.toThrow(/menor al monto total comprometido/);
  });

  it('SEC-03 & SEC-05: fails closed on Vercel/production without explicit server secrets and blocks arbiter conflicts of interest', async () => {
    const prevVercel = process.env.VERCEL;
    const prevPinSecret = process.env.TRAMA_PIN_ENCRYPTION_SECRET;
    const prevAdminSecret = process.env.TRAMA_TESTNET_ADMIN_SECRET;
    const prevResolverSecret = process.env.TRAMA_TESTNET_RESOLVER_SECRET;

    try {
      process.env.VERCEL = '1';
      process.env.TRAMA_PIN_ENCRYPTION_SECRET = '';
      process.env.TRAMA_TESTNET_ADMIN_SECRET = '';
      process.env.TRAMA_TESTNET_RESOLVER_SECRET = '';

      expect(() => encryptCheckinPinAtRest('482910')).toThrow(
        /TRAMA_PIN_ENCRYPTION_SECRET/
      );
      await expect(getOrBootstrapTramaRoleInfra()).rejects.toThrow(
        /TRAMA_TESTNET_ADMIN_SECRET/
      );
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevPinSecret === undefined) delete process.env.TRAMA_PIN_ENCRYPTION_SECRET;
      else process.env.TRAMA_PIN_ENCRYPTION_SECRET = prevPinSecret;
      if (prevAdminSecret === undefined) delete process.env.TRAMA_TESTNET_ADMIN_SECRET;
      else process.env.TRAMA_TESTNET_ADMIN_SECRET = prevAdminSecret;
      if (prevResolverSecret === undefined)
        delete process.env.TRAMA_TESTNET_RESOLVER_SECRET;
      else process.env.TRAMA_TESTNET_RESOLVER_SECRET = prevResolverSecret;
    }

    // Arbiter conflict-of-interest check
    const service = new AgreementService(createCustomizableEscrowStub());
    const clientAddr = StellarSdk.Keypair.random().publicKey();
    await expect(
      service.createAgreement({
        title: 'Acuerdo Conflicto Árbitro',
        eventName: 'Evento Árbitro',
        eventDate: '2026-12-28',
        eventLocation: 'Santiago',
        serviceScope: 'Alcance verificable de prueba de conflicto de interés.',
        clientLabel: 'Cliente',
        providerLabel: 'Prestador',
        clientAddress: clientAddr,
        arbiterAddress: clientAddr,
        milestone1Title: 'Hito 1',
        milestone1Description: 'Check-in PIN',
        milestone1AmountUsdc: '10.00',
        milestone2Title: 'Hito 2',
        milestone2Description: 'Entrega SHA-256',
        milestone2AmountUsdc: '20.00',
      })
    ).rejects.toThrow(/árbitro no custodial no puede ser la misma cuenta/);
  });

  it('SEC-04 & SEC-05: persists 6-digit PIN lockout in PostgreSQL across memory resets and enforces per-agreement sponsorship cap', async () => {
    const service = new AgreementService(
      createCustomizableEscrowStub({ feeSponsored: true })
    );
    const clientAddr = StellarSdk.Keypair.random().publicKey();
    const providerAddr = StellarSdk.Keypair.random().publicKey();

    const created = await service.createAgreement({
      title: 'Acuerdo Prueba Lockout Persistente',
      eventName: 'Evento Lockout PG',
      eventDate: '2026-12-28',
      eventLocation: 'Concepción',
      serviceScope: 'Prueba de bloqueo persistente de PIN en PostgreSQL.',
      clientLabel: 'Cliente',
      providerLabel: 'Prestador',
      clientAddress: clientAddr,
      milestone1Title: 'Hito 1',
      milestone1Description: 'Check-in PIN',
      milestone1AmountUsdc: '10.00',
      milestone2Title: 'Hito 2',
      milestone2Description: 'Entrega SHA-256',
      milestone2AmountUsdc: '15.00',
    });

    const slug = created.agreement.slug;
    await service.acceptAgreement(slug, providerAddr);
    const prepFund = await service.prepareFundingTransaction(slug, clientAddr);
    const funded = await service.confirmAndPersistSignedOperation({
      slug,
      actorAddress: clientAddr,
      signedXdr: 'SIGNED_FUND',
      operationType: 'fund_escrow',
      prepareToken: prepFund.prepareToken,
      requirePrepareToken: true,
    });

    const authView = await service.getAgreementPublicView(slug, {
      viewerAddress: clientAddr,
      organizerAccessToken: created.organizerAccessToken,
    });
    const realPin = authView.organizerCheckinCredentials!.pin;
    const wrongPin = realPin === '999999' ? '111111' : '999999';

    // Simulate 5 wrong PIN guesses across cold starts (resetting in-memory limiter every single time!)
    for (let attempt = 1; attempt <= 5; attempt++) {
      resetRateLimiterForTests();
      await expect(
        service.prepareCheckinTransaction({
          slug,
          actorAddress: providerAddr,
          mode: 'pin',
          codeValue: wrongPin,
        })
      ).rejects.toThrow();
    }

    // Even with a fresh serverless instance AND the real PIN, the agreement remains locked in PostgreSQL!
    resetRateLimiterForTests();
    await expect(
      service.prepareCheckinTransaction({
        slug,
        actorAddress: providerAddr,
        mode: 'pin',
        codeValue: realPin,
      })
    ).rejects.toThrow(/10 minutos/);

    // Verify SEC-05 per-agreement sponsorship cap (`sponsoredOpsCount >= 40`)
    await db
      .update(agreements)
      .set({ sponsoredOpsCount: 40 })
      .where(eq(agreements.id, funded.agreement.id));

    await expect(
      service.confirmAndPersistSignedOperation({
        slug,
        actorAddress: providerAddr,
        signedXdr: 'SIGNED_CHECKIN_OVER_CAP',
        operationType: 'milestone_checkin',
        milestoneIndex: 0,
      })
    ).rejects.toThrow(/límite máximo de operaciones patrocinadas/);
  });
});
