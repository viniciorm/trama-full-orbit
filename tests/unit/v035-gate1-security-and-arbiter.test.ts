import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import { TrustlessWorkMultiReleaseV2Adapter } from '@/adapters/escrow/trustless-work-v2-adapter';
import { validateRelayerFuncAndAuthFirewall } from '@/adapters/stellar/oz-relayer-service';
import { createChallengeMac } from '@/core/domain/hashing';
import { AgreementService } from '@/core/services/agreement-service';

function invokeEscrowFunc(
  contractId: string,
  fn: string,
  args: StellarSdk.xdr.ScVal[] = []
) {
  return StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
    new StellarSdk.xdr.InvokeContractArgs({
      contractAddress: StellarSdk.Address.fromString(contractId).toScAddress(),
      functionName: fn,
      args,
    })
  );
}

function signedAddressAuth(
  signer: string,
  contractId: string,
  fn: string
) {
  return new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials: StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
      new StellarSdk.xdr.SorobanAddressCredentials({
        address: StellarSdk.Address.fromString(signer).toScAddress(),
        nonce: 42n,
        signatureExpirationLedger: 9_999_999,
        signature: StellarSdk.xdr.ScVal.scvBytes(crypto.randomBytes(64)),
      })
    ),
    rootInvocation: new StellarSdk.xdr.SorobanAuthorizedInvocation({
      function:
        StellarSdk.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new StellarSdk.xdr.InvokeContractArgs({
            contractAddress: StellarSdk.Address.fromString(contractId).toScAddress(),
            functionName: fn,
            args: [],
          })
        ),
      subInvocations: [],
    }),
  });
}

describe('v0.3.5 Gate 1 — Relayer callerContext Firewall, Challenge Domain Isolation, C-Arbiter & RPC Lag Retry', () => {
  it('[P1-01] rejects direct ALLOWED_ESCROW_FUNCTIONS on public_http /api/relayer callerContext to prevent AgreementService PIN/prepareToken bypass', async () => {
    const providerC = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x31));
    const escrowC = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x41));
    const func = invokeEscrowFunc(escrowC, 'change_milestone_status');
    const auth = signedAddressAuth(providerC, escrowC, 'change_milestone_status');

    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [auth.toXDR('base64')],
        callerContext: 'public_http',
      })
    ).rejects.toThrow(/RELAYER_DIRECT_ESCROW_BYPASS_FORBIDDEN|AgreementService/);

    // Default callerContext must also fail closed (`public_http`)
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [auth.toXDR('base64')],
      })
    ).rejects.toThrow(/AgreementService/);
  });

  it('[P1-03] isolates deliverable-reveal challenge domain from extension-mutation and cancel-unfunded (anti-cross-endpoint replay)', () => {
    const service = new AgreementService();
    const kp = StellarSdk.Keypair.random();
    const slug = 'encuentro-fotografia-test-99aa11bb';

    const delivChal = service.buildDeliverableAccessChallenge({
      slug,
      actorAddress: kp.publicKey(),
    });
    const extChal = service.buildOffChainMutationChallenge({
      slug,
      actorAddress: kp.publicKey(),
    });

    const delivTx = StellarSdk.TransactionBuilder.fromXDR(
      delivChal.challengeXdr,
      StellarSdk.Networks.TESTNET
    ) as StellarSdk.Transaction;
    const extTx = StellarSdk.TransactionBuilder.fromXDR(
      extChal.challengeXdr,
      StellarSdk.Networks.TESTNET
    ) as StellarSdk.Transaction;

    expect(
      (delivTx.operations[0] as StellarSdk.Operation.ManageData).name
    ).toBe('trama_deliv_auth');
    expect(
      (extTx.operations[0] as StellarSdk.Operation.ManageData).name
    ).toBe('trama_ext_auth');

    const cAccount = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x61));
    const delivWebAuthn = service.buildDeliverableAccessChallenge({
      slug,
      actorAddress: cAccount,
    });
    const extWebAuthn = service.buildOffChainMutationChallenge({
      slug,
      actorAddress: cAccount,
    });
    expect(delivWebAuthn.challengeMac).not.toBe(extWebAuthn.challengeMac);
    expect(delivWebAuthn.challengeBase64Url).not.toBe(
      extWebAuthn.challengeBase64Url
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const m1 = createChallengeMac(slug, cAccount, nowSec, 'deliverable-reveal');
    const m2 = createChallengeMac(slug, cAccount, nowSec, 'extension-mutation');
    const m3 = createChallengeMac(slug, cAccount, nowSec, 'cancel-unfunded');
    expect(new Set([m1, m2, m3]).size).toBe(3);
  });

  it('[D4] validates both C-address Smart Accounts and G-address Wallets as external arbiter while blocking initiator self-arbitration', async () => {
    const service = new AgreementService();
    const clientC = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x11));

    // Self-arbitration with same C-address must be rejected (`ARBITER_CONFLICT_OF_INTEREST`)
    await expect(
      service.createAgreement({
        title: 'Acuerdo con auto-arbitraje inválido',
        eventName: 'Evento Test',
        eventDate: '2027-02-01',
        eventLocation: 'Santiago',
        serviceScope: 'Alcance de prueba con conflicto de interés de árbitro.',
        clientLabel: 'Cliente',
        providerLabel: 'Prestador',
        initiatorRole: 'client',
        initiatorAddress: clientC,
        arbiterAddress: clientC,
        milestones: [
          {
            title: 'Hito 1',
            description: 'Llegada',
            amountUsdc: '0.40',
            verificationType: 'checkin_pin_qr',
          },
          {
            title: 'Hito 2',
            description: 'Entrega',
            amountUsdc: '0.60',
            verificationType: 'deliverable_evidence',
          },
        ],
      })
    ).rejects.toThrow(/misma cuenta que origina/);

    // Invalid non-Stellar arbiter string must be rejected (`INVALID_ARBITER_ADDRESS`)
    await expect(
      service.createAgreement({
        title: 'Acuerdo con árbitro inválido',
        eventName: 'Evento Test',
        eventDate: '2027-02-01',
        eventLocation: 'Santiago',
        serviceScope: 'Alcance de prueba con dirección árbitro malformada.',
        clientLabel: 'Cliente',
        providerLabel: 'Prestador',
        initiatorRole: 'client',
        initiatorAddress: clientC,
        arbiterAddress: 'not-a-stellar-address',
        milestones: [
          {
            title: 'Hito 1',
            description: 'Llegada',
            amountUsdc: '0.40',
            verificationType: 'checkin_pin_qr',
          },
          {
            title: 'Hito 2',
            description: 'Entrega',
            amountUsdc: '0.60',
            verificationType: 'deliverable_evidence',
          },
        ],
      })
    ).rejects.toThrow(/Smart Account C\.\.\. o billetera G\.\.\./);
  });

  it('[G5] retries post-funding USDC balance read across 1-ledger Soroban RPC replica lag', async () => {
    const adapter = new TrustlessWorkMultiReleaseV2Adapter();
    const contractId = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x88));

    const balances = [0n, 0n, 10_000_000n];
    let calls = 0;
    const spy = vi
      .spyOn(
        adapter as unknown as {
          readUsdcContractBalanceStroops: (id: string) => Promise<bigint>;
        },
        'readUsdcContractBalanceStroops'
      )
      .mockImplementation(async () => {
        const val = balances[Math.min(calls, balances.length - 1)];
        calls += 1;
        return val;
      });

    const resolved = await (
      adapter as unknown as {
        readUsdcBalancePostConfirm: (
          id: string,
          op?: string
        ) => Promise<bigint>;
      }
    ).readUsdcBalancePostConfirm(contractId, 'fund_escrow');

    expect(resolved).toBe(10_000_000n);
    expect(calls).toBe(3);
    spy.mockRestore();
  });
});
