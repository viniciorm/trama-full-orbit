/**
 * Live Stellar Testnet Verification for TRAMA v0.3.6 (`feature/v0.3.6-auth-ux-p0`):
 * 1. Client `C...` leftover USDC gasless withdrawal (`0 XLM`) after `fund_escrow` voucher grant.
 * 2. Provider `C...` gasless USDC withdrawal (`0 XLM`) after milestone release voucher grant.
 * 3. Pre-signature sponsorship preflight rejecting unfunded accounts, missing destination trustline,
 *    excess withdrawal amount, and revoked/invalid credentials BEFORE any WebAuthn signature.
 * 4. Second-device empty-storage Passkey reconnection on live Soroban Testnet in 1 WebAuthn prompt
 *    with full `SmartAccountKit` `verifyWalletBirth` & live `ContextRule` provenance intact.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as StellarSdk from '@stellar/stellar-sdk';
import { MemoryStorage, SmartAccountKit } from 'smart-account-kit';
import { describe, expect, it } from 'vitest';
import { USDC_SAC } from '@/adapters/escrow/trustless-work-v2-adapter';
import { ozRelayerService } from '@/adapters/stellar/oz-relayer-service';
import {
  OZ_SMART_ACCOUNT_WASM_V080,
  OZ_WEBAUTHN_VERIFIER_TESTNET,
  lookupVerifiedSchema2ByCredentialHex,
  registerVerifiedSmartAccountBirth,
} from '@/adapters/stellar/smart-account-registry';
import {
  TESTNET_USDC_ASSET,
  creditTestnetUsdcFromIsolatedTreasury,
} from '@/adapters/stellar/testnet-account-helper';
import { AgreementService } from '@/core/services/agreement-service';
import type { WebAuthnOffChainProof } from '@/core/ports/wallet-auth-port';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const NETWORK = StellarSdk.Networks.TESTNET;
const TEST_ORIGIN = 'https://trama-full-orbit.vercel.app';
const TEST_RP_ID = 'trama-full-orbit.vercel.app';

const bytesToBase64Url = (buf: Uint8Array | Buffer): string =>
  Buffer.from(buf).toString('base64url');

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`v0.3.6 LIVE TESTNET PROOF FAILED: ${msg}`);
}

function countSorobanAuthInvocations(
  inv: StellarSdk.xdr.SorobanAuthorizedInvocation
): number {
  let count = 1;
  for (const sub of inv.subInvocations ?? []) {
    count += countSorobanAuthInvocations(sub);
  }
  return count;
}

async function readSacBalance(
  rpc: StellarSdk.rpc.Server,
  holderAddr: string
): Promise<bigint> {
  const dummy = new StellarSdk.Account(
    'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    '0'
  );
  const contract = new StellarSdk.Contract(USDC_SAC);
  const tx = new StellarSdk.TransactionBuilder(dummy, {
    fee: '100',
    networkPassphrase: NETWORK,
  })
    .addOperation(
      contract.call('balance', new StellarSdk.Address(holderAddr).toScVal())
    )
    .setTimeout(30)
    .build();
  const sim = await rpc.simulateTransaction(tx);
  if (!StellarSdk.rpc.Api.isSimulationSuccess(sim) || !sim.result) return 0n;
  return BigInt(StellarSdk.scValToNative(sim.result.retval).toString());
}

async function createClassicAccountOnTestnet(
  sponsorKp: StellarSdk.Keypair,
  withUsdcTrustline: boolean
): Promise<StellarSdk.Keypair> {
  const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);
  const freshKp = StellarSdk.Keypair.random();
  const sponsorAcc = await horizon.loadAccount(sponsorKp.publicKey());

  const txBuilder = new StellarSdk.TransactionBuilder(sponsorAcc, {
    fee: '10000',
    networkPassphrase: NETWORK,
  }).addOperation(
    StellarSdk.Operation.createAccount({
      destination: freshKp.publicKey(),
      startingBalance: '2.0000000',
    })
  );

  if (withUsdcTrustline) {
    txBuilder.addOperation(
      StellarSdk.Operation.changeTrust({
        source: freshKp.publicKey(),
        asset: TESTNET_USDC_ASSET,
      })
    );
  }

  const tx = txBuilder.setTimeout(60).build();
  tx.sign(sponsorKp);
  if (withUsdcTrustline) {
    tx.sign(freshKp);
  }
  await horizon.submitTransaction(tx);
  return freshKp;
}

async function createLivePasskeyActor(label: string, seedByte: number) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const rawPub = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]);
  const credBytes = crypto.randomBytes(32);
  credBytes[0] = seedByte;
  const credentialId = bytesToBase64Url(credBytes);

  let authPromptCount = 0;

  const makeWebAuthn = () => ({
    async startRegistration({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string };
    }) {
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: optionsJSON.challenge,
          origin: TEST_ORIGIN,
          crossOrigin: false,
        })
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: bytesToBase64Url(clientDataJSON),
          attestationObject: bytesToBase64Url(Buffer.alloc(32)),
          publicKey: bytesToBase64Url(rawPub),
          publicKeyAlgorithm: -7,
          transports: ['internal' as const],
        },
      };
    },
    async startAuthentication({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string; rpId?: string };
    }) {
      authPromptCount++;
      const rpHash = crypto
        .createHash('sha256')
        .update(optionsJSON.rpId || TEST_RP_ID)
        .digest();
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x05]),
        Buffer.from([0, 0, 0, 1]),
      ]);
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: optionsJSON.challenge,
          origin: TEST_ORIGIN,
          crossOrigin: false,
        })
      );
      const sig = crypto.sign(
        'sha256',
        Buffer.concat([
          authData,
          crypto.createHash('sha256').update(clientDataJSON).digest(),
        ]),
        { key: privateKey, dsaEncoding: 'der' }
      );
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key' as const,
        authenticatorAttachment: 'platform' as const,
        clientExtensionResults: {},
        response: {
          authenticatorData: bytesToBase64Url(authData),
          clientDataJSON: bytesToBase64Url(clientDataJSON),
          signature: bytesToBase64Url(sig),
        },
      };
    },
  });

  const storage = new MemoryStorage();
  const kit = new SmartAccountKit({
    rpcUrl: RPC_URL,
    horizonUrl: HORIZON_URL,
    networkPassphrase: NETWORK,
    accountWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
    acceptedWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    acceptedBirthWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    webauthnVerifierAddress: OZ_WEBAUTHN_VERIFIER_TESTNET,
    rpId: TEST_RP_ID,
    rpName: 'TRAMA',
    allowedOrigins: [TEST_ORIGIN],
    storage,
    webAuthn: makeWebAuthn() as never,
  });

  const created = await kit.createWallet('TRAMA', label, { autoSubmit: false });
  assert(created.relayerPayload?.func, `${label} missing relayerPayload`);

  return {
    label,
    kit,
    storage,
    privateKey,
    rawPub,
    credentialId,
    contractId: created.contractId,
    pendingDeployPayload: created.relayerPayload!,
    makeWebAuthn,
    getAuthPromptCount: () => authPromptCount,
    resetAuthPromptCount: () => {
      authPromptCount = 0;
    },
    signOffChainChallenge(challengeBase64Url: string): WebAuthnOffChainProof {
      const rpHash = crypto.createHash('sha256').update(TEST_RP_ID).digest();
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x05]),
        Buffer.from([0, 0, 0, 1]),
      ]);
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: challengeBase64Url,
          origin: TEST_ORIGIN,
          crossOrigin: false,
        })
      );
      const sigDer = crypto.sign(
        'sha256',
        Buffer.concat([
          authData,
          crypto.createHash('sha256').update(clientDataJSON).digest(),
        ]),
        { key: privateKey, dsaEncoding: 'der' }
      );
      return {
        kind: 'webauthn_p256',
        credentialId,
        authenticatorData: bytesToBase64Url(authData),
        clientDataJSON: bytesToBase64Url(clientDataJSON),
        signature: bytesToBase64Url(sigDer),
      };
    },
    async hydrateStorageFromBirth(creationTxHash: string) {
      const birth = await registerVerifiedSmartAccountBirth({
        creationTxHash,
        expectedContractId: created.contractId,
      });
      await storage.update(credentialId, {
        deploymentStatus: 'deployed',
        deploymentError: undefined,
        birthWasmHash: birth.birthWasmHash,
        deploymentTransactionHash: birth.creationTxHash,
        creationTransactionHash: birth.creationTxHash,
        creationLedger: birth.creationLedger,
        birthConstructorArgsHash: birth.constructorArgsHash,
      });
      await kit.connectWallet({
        credentialId,
        contractId: created.contractId,
      });
      return birth;
    },
    async signAuthEntries(
      authEntriesXdr: string[],
      expirationLedger?: number
    ): Promise<string[]> {
      const rpc = new StellarSdk.rpc.Server(RPC_URL);
      const exp =
        expirationLedger ?? (await rpc.getLatestLedger()).sequence + 120;
      const signed: string[] = [];
      for (const entryB64 of authEntriesXdr) {
        const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
          entryB64,
          'base64'
        );
        const c = entry.credentials;
        const ac =
          c.type === 'sorobanCredentialsAddress'
            ? c.address
            : (c.type as string) === 'sorobanCredentialsAddressV2'
              ? (
                  c as unknown as {
                    addressV2: StellarSdk.xdr.SorobanAddressCredentials;
                  }
                ).addressV2
              : null;
        if (
          ac &&
          StellarSdk.Address.fromScAddress(ac.address).toString() ===
            created.contractId
        ) {
          const numContexts = countSorobanAuthInvocations(entry.rootInvocation);
          signed.push(
            await kit.signAuthEntry(entryB64, {
              contextRuleIds: Array(numContexts).fill(0),
              expiration: exp,
            })
          );
        } else {
          signed.push(entryB64);
        }
      }
      return signed;
    },
    async executeGaslessUsdcWithdraw(
      destinationAddr: string,
      amountUsdc: number
    ) {
      const rpc = new StellarSdk.rpc.Server(RPC_URL);
      const latest = await rpc.getLatestLedger();
      const amountStroops = BigInt(Math.round(amountUsdc * 1e7));
      const usdcContract = new StellarSdk.Contract(USDC_SAC);
      const dummy = new StellarSdk.Account(
        'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        '0'
      );
      const simTx = new StellarSdk.TransactionBuilder(dummy, {
        fee: '1000',
        networkPassphrase: NETWORK,
      })
        .addOperation(
          usdcContract.call(
            'transfer',
            new StellarSdk.Address(created.contractId).toScVal(),
            new StellarSdk.Address(destinationAddr).toScVal(),
            StellarSdk.nativeToScVal(amountStroops, { type: 'i128' })
          )
        )
        .setTimeout(60)
        .build();
      const sim = await rpc.simulateTransaction(simTx);
      assert(
        StellarSdk.rpc.Api.isSimulationSuccess(sim) && sim.result,
        `USDC transfer simulation failed for ${label}`
      );
      const rawOp = simTx
        .operations[0] as StellarSdk.Operation.InvokeHostFunction;
      const funcXdr = rawOp.func.toXDR('base64');
      const rawAuth = (sim.result.auth || []).map((a) => a.toXDR('base64'));
      const signedAuth = await this.signAuthEntries(
        rawAuth,
        latest.sequence + 120
      );
      return ozRelayerService.sponsorAndSubmitFuncAuth({
        funcXdr,
        authEntriesXdr: signedAuth,
        callerContext: 'public_http',
        clientIp: '127.0.0.1',
      });
    },
  };
}

describe('TRAMA v0.3.6 — Live Stellar Testnet Gasless Withdrawals, Preflight & Empty-Storage Reconnect', () => {
  it(
    'executes live Client leftover USDC withdrawal, Provider payout withdrawal, abuse/revocation preflight blocks, and 1-prompt empty-storage Passkey reconnect on Stellar Testnet',
    async () => {
      process.env.TRAMA_PLATFORM_FEE_PERCENT = '0';
      process.env.TRAMA_PLATFORM_FEE_BPS = '0';
      process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS =
        process.env.TW_TESTNET_PROTOCOL_FEE_ADDRESS ||
        'GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF';
      process.env.TRAMA_PIN_ENCRYPTION_SECRET =
        process.env.TRAMA_PIN_ENCRYPTION_SECRET &&
        process.env.TRAMA_PIN_ENCRYPTION_SECRET.length >= 32
          ? process.env.TRAMA_PIN_ENCRYPTION_SECRET
          : crypto.randomBytes(32).toString('hex');

      const rpc = new StellarSdk.rpc.Server(RPC_URL);
      const sponsorKp = StellarSdk.Keypair.random();
      const adminKp = StellarSdk.Keypair.random();
      const resolverKp = StellarSdk.Keypair.random();
      const feeReceiverKp = StellarSdk.Keypair.random();
      const fbResults = await Promise.all([
        fetch(`https://friendbot.stellar.org?addr=${sponsorKp.publicKey()}`),
        fetch(`https://friendbot.stellar.org?addr=${adminKp.publicKey()}`),
        fetch(`https://friendbot.stellar.org?addr=${resolverKp.publicKey()}`),
      ]);
      assert(
        fbResults.every((r) => r.ok),
        'Friendbot failed for ephemeral Testnet accounts'
      );
      process.env.TRAMA_TESTNET_ADMIN_SECRET = adminKp.secret();
      process.env.TRAMA_TESTNET_RESOLVER_SECRET = resolverKp.secret();
      process.env.TRAMA_PLATFORM_FEE_RECEIVER_ADDRESS =
        feeReceiverKp.publicKey();
      const service = new AgreementService();

      const recipientWithTrustlineKp = await createClassicAccountOnTestnet(
        sponsorKp,
        true
      );
      const recipientWithoutTrustlineKp = await createClassicAccountOnTestnet(
        sponsorKp,
        false
      );

      const [client, provider, attacker] = await Promise.all([
        createLivePasskeyActor('v0.3.6 Client C', 0xc1),
        createLivePasskeyActor('v0.3.6 Provider C', 0xc2),
        createLivePasskeyActor('v0.3.6 Attacker C', 0xc3),
      ]);

      // 1. Unfunded Attacker preflight rejected (`403 USDC_EGRESS_VOUCHER_REQUIRED`)
      await creditTestnetUsdcFromIsolatedTreasury(attacker.contractId, '1.00');
      let attackerBlockedCode = '';
      try {
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: attacker.contractId,
          destinationAddress: recipientWithTrustlineKp.publicKey(),
          amountUsdc: '0.50',
        });
      } catch (err) {
        attackerBlockedCode = (err as { code?: string }).code || '';
      }
      expect(attackerBlockedCode).toBe('USDC_EGRESS_VOUCHER_REQUIRED');

      // 2. Credit Client with `1.80 USDC` Testnet, create `1.00 USDC` agreement (`0.80 USDC` leftover!)
      await creditTestnetUsdcFromIsolatedTreasury(client.contractId, '1.80');

      const draft = await service.createAgreement({
        title: 'v0.3.6 Validacion Retiros y Auth UX Testnet',
        eventName: 'Sesion Editorial v0.3.6',
        eventDate: '2027-02-15',
        eventLocation: 'Santiago, Chile',
        serviceScope:
          'Verificacion empirica en Stellar Testnet de retiro sobrante contratante, retiro prestador y reconexion Passkey sin storage local.',
        clientLabel: 'Contratante Passkey v0.3.6',
        providerLabel: 'Prestador Passkey v0.3.6',
        initiatorRole: 'provider',
        initiatorAddress: provider.contractId,
        pendingDeployPayload: provider.pendingDeployPayload,
        milestones: [
          {
            title: 'Hito 1 Check-in presencial',
            description: 'Llegada verificada con PIN',
            amountUsdc: '0.40',
            verificationType: 'checkin_pin_qr',
          },
          {
            title: 'Hito 2 Entrega digital',
            description: 'Sello SHA-256 verificable',
            amountUsdc: '0.60',
            verificationType: 'deliverable_evidence',
          },
        ],
      });
      const slug = draft.agreement.slug;

      const clientDeployReceipt =
        await ozRelayerService.sponsorAndSubmitFuncAuth({
          funcXdr: client.pendingDeployPayload.func,
          authEntriesXdr: client.pendingDeployPayload.auth,
          callerContext: 'public_http',
          clientIp: '127.0.0.1',
        });
      const providerDeployReceipt =
        await ozRelayerService.sponsorAndSubmitFuncAuth({
          funcXdr: provider.pendingDeployPayload.func,
          authEntriesXdr: provider.pendingDeployPayload.auth,
          callerContext: 'public_http',
          clientIp: '127.0.0.1',
        });
      client.resetAuthPromptCount();
      provider.resetAuthPromptCount();
      const [clientBirth] = await Promise.all([
        client.hydrateStorageFromBirth(clientDeployReceipt.txHash),
        provider.hydrateStorageFromBirth(providerDeployReceipt.txHash),
      ]);
      expect(client.getAuthPromptCount()).toBe(0);
      expect(provider.getAuthPromptCount()).toBe(0);

      const acceptChallenge = await service.buildAcceptanceChallenge({
        slug,
        actorAddress: client.contractId,
      });
      assert(
        acceptChallenge.challengeBase64Url,
        'Expected WebAuthn acceptance challenge'
      );
      await service.acceptAgreement(slug, client.contractId, {
        webAuthnProof: client.signOffChainChallenge(
          acceptChallenge.challengeBase64Url
        ),
        challengeIssuedAt: acceptChallenge.challengeIssuedAt,
        challengeMac: acceptChallenge.challengeMac,
        expectedOrigin: TEST_ORIGIN,
        expectedRpId: TEST_RP_ID,
        requireCryptographicProof: true,
      });

      const prepFund = await service.prepareFundingTransaction(
        slug,
        client.contractId
      );
      const signedFundAuth = await client.signAuthEntries(
        prepFund.authEntriesXdr || [],
        prepFund.expirationLedger
      );
      const funded = await service.confirmAndPersistSignedOperation({
        slug,
        actorAddress: client.contractId,
        funcXdr: prepFund.funcXdr,
        signedAuthEntriesXdr: signedFundAuth,
        operationType: 'fund_escrow',
        prepareToken: prepFund.prepareToken,
        predictedContractId: prepFund.contractId,
        invocationTargetContractId: prepFund.invocationTargetContractId,
        adminAddress: prepFund.adminAddress,
        resolverAddress: prepFund.resolverAddress,
      });
      const fundTxHash =
        funded.transactions[funded.transactions.length - 1]?.txHash || '';
      const escrowContractId = funded.agreement.escrowContractId!;

      // 3. Verify Client received `2` egress vouchers upon `fund_escrow`, verify negative preflights, and withdraw `0.50 USDC` leftover!
      const clientVouchersBefore =
        await ozRelayerService.getUsdcEgressVoucherStatus(client.contractId);
      expect(clientVouchersBefore.remainingVouchers).toBe(2);

      let noTrustlineCode = '';
      try {
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: client.contractId,
          destinationAddress: recipientWithoutTrustlineKp.publicKey(),
          amountUsdc: '0.25',
          credentialId: client.credentialId,
        });
      } catch (err) {
        noTrustlineCode = (err as { code?: string }).code || '';
      }
      expect(noTrustlineCode).toBe('DESTINATION_USDC_TRUSTLINE_MISSING');

      let revokedCredCode = '';
      try {
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: client.contractId,
          destinationAddress: recipientWithTrustlineKp.publicKey(),
          amountUsdc: '0.25',
          credentialId: 'cred_revoked_nonexistent_id',
        });
      } catch (err) {
        revokedCredCode = (err as { code?: string }).code || '';
      }
      expect(revokedCredCode).toBe('PASSKEY_CREDENTIAL_REVOKED_OR_INVALID');

      let excessBalanceCode = '';
      try {
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: client.contractId,
          destinationAddress: recipientWithTrustlineKp.publicKey(),
          amountUsdc: '5.00',
          credentialId: client.credentialId,
        });
      } catch (err) {
        excessBalanceCode = (err as { code?: string }).code || '';
      }
      expect(excessBalanceCode).toBe('INSUFFICIENT_USDC_BALANCE');

      const clientPreflightOk =
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: client.contractId,
          destinationAddress: recipientWithTrustlineKp.publicKey(),
          amountUsdc: '0.50',
          credentialId: client.credentialId,
        });
      expect(clientPreflightOk.eligible).toBe(true);

      const clientWithdrawReceipt = await client.executeGaslessUsdcWithdraw(
        recipientWithTrustlineKp.publicKey(),
        0.5
      );
      const recipientBalAfterClient = await readSacBalance(
        rpc,
        recipientWithTrustlineKp.publicKey()
      );
      const clientBalAfterWithdraw = await readSacBalance(
        rpc,
        client.contractId
      );
      const clientVouchersAfter =
        await ozRelayerService.getUsdcEgressVoucherStatus(client.contractId);
      expect(recipientBalAfterClient).toBe(5_000_000n);
      expect(clientBalAfterWithdraw).toBe(3_000_000n);
      expect(clientVouchersAfter.remainingVouchers).toBe(1);

      // 4. Complete M0 check-in + approve_and_release, then execute real Provider `0.25 USDC` gasless withdrawal!
      const pinChallenge = service.buildOrganizerRevealChallenge({
        slug,
        actorAddress: client.contractId,
      });
      assert(
        pinChallenge.challengeBase64Url,
        'Expected WebAuthn organizer reveal challenge'
      );
      const revealed =
        await service.revealOrganizerCheckinCredentialsWithChallenge({
          slug,
          actorAddress: client.contractId,
          webAuthnProof: client.signOffChainChallenge(
            pinChallenge.challengeBase64Url
          ),
          challengeIssuedAt: pinChallenge.challengeIssuedAt,
          challengeMac: pinChallenge.challengeMac,
          expectedOrigin: TEST_ORIGIN,
          expectedRpId: TEST_RP_ID,
        });

      const prepCheckin = await service.prepareCheckinTransaction({
        slug,
        milestoneIndex: 0,
        actorAddress: provider.contractId,
        mode: 'pin',
        codeValue: revealed.organizerCheckinCredentials.pin,
        checkinNote: 'Llegada puntual verificada en Testnet v0.3.6',
      });
      const signedCheckinAuth = await provider.signAuthEntries(
        prepCheckin.authEntriesXdr || [],
        prepCheckin.expirationLedger
      );
      await service.confirmAndPersistSignedOperation({
        slug,
        actorAddress: provider.contractId,
        funcXdr: prepCheckin.funcXdr,
        signedAuthEntriesXdr: signedCheckinAuth,
        operationType: 'milestone_checkin',
        prepareToken: prepCheckin.prepareToken,
        predictedContractId: prepCheckin.contractId,
        invocationTargetContractId: prepCheckin.invocationTargetContractId,
        milestoneIndex: 0,
        pendingEvidence: prepCheckin.pendingEvidence,
      });

      const prepApproveRelease =
        await service.prepareApproveAndReleaseTransaction({
          slug,
          milestoneIndex: 0,
          actorAddress: client.contractId,
        });
      const signedApproveRelease = await client.signAuthEntries(
        prepApproveRelease.authEntriesXdr || [],
        prepApproveRelease.expirationLedger
      );
      const releasedM0 = await service.confirmAndPersistSignedOperation({
        slug,
        actorAddress: client.contractId,
        funcXdr: prepApproveRelease.funcXdr,
        signedAuthEntriesXdr: signedApproveRelease,
        operationType: 'milestone_approve_and_release',
        prepareToken: prepApproveRelease.prepareToken,
        predictedContractId: prepApproveRelease.contractId,
        invocationTargetContractId:
          prepApproveRelease.invocationTargetContractId,
        milestoneIndex: 0,
      });
      const releaseM0TxHash =
        releasedM0.transactions[releasedM0.transactions.length - 1]?.txHash ||
        '';

      const providerPreflightOk =
        await ozRelayerService.preflightUsdcEgressSponsorship({
          contractId: provider.contractId,
          destinationAddress: recipientWithTrustlineKp.publicKey(),
          amountUsdc: '0.25',
          credentialId: provider.credentialId,
        });
      expect(providerPreflightOk.eligible).toBe(true);

      const providerWithdrawReceipt = await provider.executeGaslessUsdcWithdraw(
        recipientWithTrustlineKp.publicKey(),
        0.25
      );
      const recipientBalFinal = await readSacBalance(
        rpc,
        recipientWithTrustlineKp.publicKey()
      );
      expect(recipientBalFinal).toBe(7_500_000n);

      // 5. Live Second-Device Empty-Storage Reconnection against live Soroban Testnet RPC + Schema-2 DB Indexer!
      let secondDevicePrompts = 0;
      const origFetch = globalThis.fetch;
      globalThis.fetch = async (
        input: RequestInfo | URL,
        init?: RequestInit
      ) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const lookupPrefix = '/api/smart-accounts/indexer/api/lookup/';
        const idx = url.indexOf(lookupPrefix);
        if (idx >= 0) {
          const credHex = url.slice(idx + lookupPrefix.length).split('?')[0];
          const schema2 = await lookupVerifiedSchema2ByCredentialHex(credHex);
          return new Response(JSON.stringify(schema2), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return origFetch(input, init);
      };

      try {
        const emptySecondDeviceStorage = new MemoryStorage();
        const baseWebAuthn = client.makeWebAuthn();
        const secondDeviceKit = new SmartAccountKit({
          rpcUrl: RPC_URL,
          horizonUrl: HORIZON_URL,
          networkPassphrase: NETWORK,
          accountWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
          acceptedWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
          acceptedBirthWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
          webauthnVerifierAddress: OZ_WEBAUTHN_VERIFIER_TESTNET,
          indexerUrl: `${TEST_ORIGIN}/api/smart-accounts/indexer`,
          rpId: TEST_RP_ID,
          rpName: 'TRAMA',
          allowedOrigins: [TEST_ORIGIN],
          storage: emptySecondDeviceStorage,
          webAuthn: {
            ...baseWebAuthn,
            async startAuthentication(arg: {
              optionsJSON: { challenge: string; rpId?: string };
            }) {
              secondDevicePrompts++;
              return baseWebAuthn.startAuthentication(arg);
            },
          } as never,
        });

        const reconnectedOnSecondDevice = await secondDeviceKit.connectWallet({
          fresh: true,
        });
        expect(reconnectedOnSecondDevice?.contractId).toBe(client.contractId);
        expect(secondDevicePrompts).toBe(1);
        const secondStored = await emptySecondDeviceStorage.get(
          client.credentialId
        );
        expect(secondStored?.birthWasmHash).toBe(OZ_SMART_ACCOUNT_WASM_V080);
        expect(Boolean(secondStored?.birthConstructorArgsHash)).toBe(true);
      } finally {
        globalThis.fetch = origFetch;
      }

      const evidenceOut = {
        verifiedAtUtc: new Date().toISOString(),
        network: 'Stellar Testnet',
        branch: 'feature/v0.3.6-auth-ux-p0',
        tramaPlatformFeeBps: 0,
        agreementSlug: slug,
        escrowContractId,
        smartAccounts: {
          client: {
            contractId: client.contractId,
            deployTxHash: clientDeployReceipt.txHash,
            deployLedger: clientDeployReceipt.ledger,
          },
          provider: {
            contractId: provider.contractId,
            deployTxHash: providerDeployReceipt.txHash,
            deployLedger: providerDeployReceipt.ledger,
          },
          unfundedAttackerBlocked: {
            contractId: attacker.contractId,
            rejectedCode: attackerBlockedCode,
          },
        },
        escrowTransactions: {
          fundEscrowTxHash: fundTxHash,
          approveAndReleaseM0TxHash: releaseM0TxHash,
        },
        gaslessWithdrawalsVerified: {
          recipientClassicG: recipientWithTrustlineKp.publicKey(),
          clientLeftoverWithdrawal: {
            amountUsdc: '0.50',
            txHash: clientWithdrawReceipt.txHash,
            ledger: clientWithdrawReceipt.ledger,
            providerUsed: clientWithdrawReceipt.providerUsed,
          },
          providerPayoutWithdrawal: {
            amountUsdc: '0.25',
            txHash: providerWithdrawReceipt.txHash,
            ledger: providerWithdrawReceipt.ledger,
            providerUsed: providerWithdrawReceipt.providerUsed,
          },
          recipientFinalBalanceUsdc: '0.75',
        },
        preflightRejectionsVerifiedBeforeSignature: {
          unfundedZeroVouchers: attackerBlockedCode,
          missingDestinationTrustline: noTrustlineCode,
          revokedOrInvalidCredential: revokedCredCode,
          excessWithdrawalBalance: excessBalanceCode,
        },
        emptyStorageSecondDeviceReconnect: {
          verifiedAgainstLiveSorobanTestnet: true,
          webAuthnPromptsCount: secondDevicePrompts,
          verifiedBirthWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
          verifiedCreationTxHash: clientBirth.creationTxHash,
        },
      };

      const outPath = path.join(
        process.cwd(),
        'docs',
        'evidence',
        'v036-auth-ux-testnet-withdrawals-and-reconnect.json'
      );
      fs.writeFileSync(
        outPath,
        `${JSON.stringify(evidenceOut, null, 2)}\n`,
        'utf8'
      );
    },
    240_000
  );
});
