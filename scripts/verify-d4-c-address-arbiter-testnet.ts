/**
 * Reproducible Live Stellar Testnet Verification for Decision D4 (`v0.3.5-full-orbit`):
 * External Passkey Smart Account (`C...`) Arbitrator (`dispute_resolver`) on Official
 * Trustless Work Multi-Release V2 (`tw_new_multi_release_escrow`).
 *
 * Run: `pnpm exec tsx scripts/verify-d4-c-address-arbiter-testnet.ts`
 */
import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { sorobanDirectEscrowAdapter } from '@/adapters/escrow/trustless-work-v2-adapter';
import { creditTestnetUsdcFromIsolatedTreasury } from '@/adapters/stellar/testnet-account-helper';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const NETWORK = StellarSdk.Networks.TESTNET;
const OZ_WASM =
  'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const VERIFIER = 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const bytesToBase64Url = (buf: Uint8Array | Buffer): string =>
  Buffer.from(buf).toString('base64url');

class MemoryStorage {
  private map = new Map<string, unknown>();
  async get<T>(k: string): Promise<T | null> {
    return (this.map.get(k) as T | undefined) ?? null;
  }
  async set(k: string, v: unknown): Promise<void> {
    this.map.set(k, v);
  }
  async delete(k: string): Promise<void> {
    this.map.delete(k);
  }
  async clear(): Promise<void> {
    this.map.clear();
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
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

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`D4 PROOF FAILED: ${msg}`);
}

async function sponsorFuncAuthDirect(
  sponsorKp: StellarSdk.Keypair,
  funcXdr: string,
  authEntriesXdr: string[]
) {
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const acc = await rpc.getAccount(sponsorKp.publicKey());
  const tx = new StellarSdk.TransactionBuilder(acc, {
    fee: '100000',
    networkPassphrase: NETWORK,
  })
    .addOperation(
      StellarSdk.Operation.invokeHostFunction({
        func: StellarSdk.xdr.HostFunction.fromXDR(funcXdr, 'base64'),
        auth: authEntriesXdr.map((a) =>
          StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(a, 'base64')
        ),
      })
    )
    .setTimeout(120)
    .build();

  const sim = await rpc.simulateTransaction(tx);
  if (!StellarSdk.rpc.Api.isSimulationSuccess(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }
  const assembled = StellarSdk.rpc.assembleTransaction(tx, sim).build();
  assembled.sign(sponsorKp);
  const sent = await rpc.sendTransaction(assembled);
  if (sent.status === 'ERROR') {
    throw new Error(`sendTransaction ERROR: ${JSON.stringify(sent)}`);
  }
  const polled = await rpc.pollTransaction(sent.hash, { attempts: 35 });
  assert(polled.status === 'SUCCESS', `pollTransaction failed: ${polled.status}`);
  return { txHash: sent.hash, ledger: polled.ledger };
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

async function createPasskeyActor(
  label: string,
  seedByte: number,
  sponsorKp: StellarSdk.Keypair
) {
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

  const webAuthn = {
    async startRegistration({
      optionsJSON,
    }: {
      optionsJSON: { challenge: string };
    }) {
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: optionsJSON.challenge,
          origin: 'https://trama-full-orbit.vercel.app',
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
      const rpHash = crypto
        .createHash('sha256')
        .update(optionsJSON.rpId || 'trama-full-orbit.vercel.app')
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
          origin: 'https://trama-full-orbit.vercel.app',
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
  };

  const { SmartAccountKit, MemoryStorage } = await import('smart-account-kit');
  const storage = new MemoryStorage();
  const kit = new SmartAccountKit({
    rpcUrl: RPC_URL,
    horizonUrl: HORIZON_URL,
    networkPassphrase: NETWORK,
    accountWasmHash: OZ_WASM,
    acceptedWasmHashes: [OZ_WASM],
    acceptedBirthWasmHashes: [OZ_WASM],
    webauthnVerifierAddress: VERIFIER,
    rpId: 'trama-full-orbit.vercel.app',
    rpName: 'TRAMA',
    allowedOrigins: ['https://trama-full-orbit.vercel.app'],
    storage,
    webAuthn: webAuthn as never,
  });

  const created = await kit.createWallet('TRAMA', label, { autoSubmit: false });
  assert(
    created.relayerPayload?.func,
    `${label} missing Lazy-Deploy relayerPayload`
  );
  let deployed = false;

  return {
    label,
    contractId: created.contractId,
    isDeployed: () => deployed,
    async deployJit() {
      if (deployed) return null;
      const res = await sponsorFuncAuthDirect(
        sponsorKp,
        created.relayerPayload!.func,
        created.relayerPayload!.auth
      );
      const hostFn = StellarSdk.xdr.HostFunction.fromXDR(
        created.relayerPayload!.func,
        'base64'
      );
      if (hostFn.type !== 'hostFunctionTypeCreateContractV2') {
        throw new Error('Expected hostFunctionTypeCreateContractV2');
      }
      const ctorArgs = hostFn.createContractV2.constructorArgs;
      const constructorArgsHash = Buffer.from(
        StellarSdk.hash(StellarSdk.xdr.ScVal.scvVec([...ctorArgs]).toXDR())
      )
        .toString('hex')
        .toLowerCase();
      await storage.update(created.credentialId, {
        deploymentStatus: 'deployed',
        deploymentError: undefined,
        birthWasmHash: OZ_WASM,
        deploymentTransactionHash: res.txHash,
        creationTransactionHash: res.txHash,
        creationLedger: res.ledger,
        birthConstructorArgsHash: constructorArgsHash,
      });
      deployed = true;
      return res;
    },
    async signAndSubmitPrepared(prepared: {
      unsignedXdr: string;
      funcXdr?: string;
      authEntriesXdr?: string[];
      expirationLedger?: number;
    }) {
      if (!deployed) {
        await this.deployJit();
      }
      if (!kit.isConnected || kit.contractId !== created.contractId) {
        await kit.connectWallet({
          credentialId: created.credentialId,
          contractId: created.contractId,
        });
      }
      const rpc = new StellarSdk.rpc.Server(RPC_URL);
      const expLedger =
        prepared.expirationLedger ??
        (await rpc.getLatestLedger()).sequence + 120;

      let funcB64 = prepared.funcXdr;
      let rawAuthList = prepared.authEntriesXdr;
      if (!funcB64 || !rawAuthList) {
        const parsed = StellarSdk.TransactionBuilder.fromXDR(
          prepared.unsignedXdr,
          NETWORK
        ) as StellarSdk.Transaction;
        const op = parsed
          .operations[0] as StellarSdk.Operation.InvokeHostFunction;
        funcB64 = op.func.toXDR('base64');
        rawAuthList = (op.auth || []).map((e) => e.toXDR('base64'));
      }

      const signedAuth: string[] = [];
      for (const entryB64 of rawAuthList) {
        const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
          entryB64,
          'base64'
        );
        const c = entry.credentials;
        const ac =
          c.type === 'sorobanCredentialsAddress'
            ? c.address
            : (c.type as string) === 'sorobanCredentialsAddressV2'
              ? (c as unknown as { addressV2: StellarSdk.xdr.SorobanAddressCredentials }).addressV2
              : null;
        if (
          ac &&
          StellarSdk.Address.fromScAddress(ac.address).toString() ===
            created.contractId
        ) {
          const numContexts = countSorobanAuthInvocations(entry.rootInvocation);
          const signedB64 = await kit.signAuthEntry(entryB64, {
            contextRuleIds: Array(numContexts).fill(0),
            expiration: expLedger,
          });
          signedAuth.push(signedB64);
          continue;
        }
        signedAuth.push(entryB64);
      }
      return sponsorFuncAuthDirect(sponsorKp, funcB64, signedAuth);
    },
  };
}

async function main() {
  process.env.TRAMA_PLATFORM_FEE_PERCENT = '0';
  process.env.TRAMA_PLATFORM_FEE_BPS = '0';

  console.log(
    '=== D4 Live Stellar Testnet Proof: External C-Address Passkey Arbitrator on Official TW V2 ==='
  );
  const rpc = new StellarSdk.rpc.Server(RPC_URL);
  const sponsorKp = StellarSdk.Keypair.random();
  const fbRes = await fetch(
    `https://friendbot.stellar.org?addr=${sponsorKp.publicKey()}`
  );
  assert(fbRes.ok, 'Friendbot failed for ephemeral D4 sponsor');

  const clientC = await createPasskeyActor('Client-C1', 0xa1, sponsorKp);
  const providerC = await createPasskeyActor('Provider-C2', 0xb2, sponsorKp);
  const arbiterC = await createPasskeyActor('Arbiter-C3', 0xc3, sponsorKp);

  console.log('Derived 3 Lazy-Deploy Passkey Smart Accounts (0 TXs so far):', {
    client: clientC.contractId,
    provider: providerC.contractId,
    externalArbiter: arbiterC.contractId,
  });

  await creditTestnetUsdcFromIsolatedTreasury(clientC.contractId, '1.50');
  const c1PreBal = await readSacBalance(rpc, clientC.contractId);
  assert(
    c1PreBal >= 15_000_000n,
    `Expected C1 >= 1.50 USDC pre-deploy, got ${c1PreBal}`
  );

  await clientC.deployJit();
  await providerC.deployJit();
  assert(
    !arbiterC.isDeployed(),
    'Arbiter C3 must still be undeployed at escrow Factory creation'
  );

  const adapter = sorobanDirectEscrowAdapter;

  // 1. Role-conflict guard check (`arbiter === client`)
  let conflictCaught = false;
  try {
    await adapter.ensureEscrowDeployed({
      engagementId: `D4-CONFLICT-${Date.now()}`,
      slug: 'd4-conflict-check',
      title: 'D4 Conflict Check',
      agreementCommitmentHash:
        's256:d4conflictcheck0000000000000000000000000000',
      clientAddress: clientC.contractId,
      providerAddress: providerC.contractId,
      arbiterAddress: clientC.contractId,
      platformFeeBps: 0,
      milestones: [
        {
          index: 0,
          description: 'M1',
          amountUsdc: '0.40',
          receiverAddress: providerC.contractId,
        },
        {
          index: 1,
          description: 'M2',
          amountUsdc: '0.60',
          receiverAddress: providerC.contractId,
        },
      ],
    });
  } catch (err) {
    conflictCaught = String((err as Error).message || err).includes(
      'Conflicto de roles'
    );
  }
  assert(
    conflictCaught,
    'Expected ROLE_CONFLICT when arbiterAddress === clientAddress'
  );
  console.log('[PASS] Role-conflict guard rejected arbiter === client');

  // 2. Deploy Official TW V2 Multi-Release Escrow with UNDEPLOYED External Arbiter `C3`!
  const deployed = await adapter.ensureEscrowDeployed({
    engagementId: `TRAMA-D4-${Date.now().toString(36).toUpperCase()}`,
    slug: 'd4-external-c-arbiter-proof',
    title: 'D4 External Passkey Arbiter Proof',
    agreementCommitmentHash:
      's256:d4externalcarbiterproof00000000000000000000',
    clientAddress: clientC.contractId,
    providerAddress: providerC.contractId,
    arbiterAddress: arbiterC.contractId,
    platformFeeBps: 0,
    milestones: [
      {
        index: 0,
        description: 'M1 Check-in',
        amountUsdc: '0.40',
        receiverAddress: providerC.contractId,
      },
      {
        index: 1,
        description: 'M2 Galeria',
        amountUsdc: '0.60',
        receiverAddress: providerC.contractId,
      },
    ],
  });
  console.log(
    '[PASS] Deployed Official TW V2 Escrow with undeployed C3 arbiter:',
    {
      escrowContractId: deployed.contractId,
      deployTxHash: deployed.deployTxHash,
    }
  );

  // 3. Fund 1.00 USDC signed by Client C1 Passkey
  const prepFund = await adapter.prepareFundEscrow({
    contractId: deployed.contractId,
    signerAddress: clientC.contractId,
    amountUsdc: '1.00',
  });
  const fundTx = await clientC.signAndSubmitPrepared(prepFund);
  const fundedBal = await readSacBalance(rpc, deployed.contractId);
  assert(
    fundedBal === 10_000_000n,
    `Expected 1.00 USDC in escrow, got ${fundedBal}`
  );
  console.log('[PASS] Funded 1.00 USDC from C1 Passkey:', fundTx.txHash);

  // 4. Verify TW V2 contract forbids `dispute_resolver` C3 from raising a dispute!
  await arbiterC.deployJit();
  let resolverDisputeBlocked = false;
  try {
    const illegalDispute = await adapter.prepareDisputeMilestone({
      contractId: deployed.contractId,
      signerAddress: arbiterC.contractId,
      milestoneIndex: 0,
      reason: 'Arbiter trying to open dispute',
    });
    await arbiterC.signAndSubmitPrepared(illegalDispute);
  } catch {
    resolverDisputeBlocked = true;
  }
  assert(
    resolverDisputeBlocked,
    'TW V2 contract MUST forbid dispute_resolver from calling dispute_milestone'
  );
  console.log(
    '[PASS] TW V2 contract blocked dispute_resolver C3 from raising a dispute'
  );

  // 5. Client C1 opens dispute on Milestone 0 (0.40 USDC)
  const prepDispute = await adapter.prepareDisputeMilestone({
    contractId: deployed.contractId,
    signerAddress: clientC.contractId,
    milestoneIndex: 0,
    reason: 'Desacuerdo parcial en Hito 1',
  });
  const disputeTx = await clientC.signAndSubmitPrepared(prepDispute);
  console.log(
    '[PASS] Client C1 opened dispute on Milestone 0:',
    disputeTx.txHash
  );

  // 6. External Passkey Arbiter C3 resolves Milestone 0 (`50/50` split: 0.20 C1 + 0.20 C2)
  const c1BeforeResolve = await readSacBalance(rpc, clientC.contractId);
  const prepResolve = await adapter.prepareResolveDispute({
    contractId: deployed.contractId,
    disputeResolverAddress: arbiterC.contractId,
    milestoneIndices: [0],
    distributions: [
      { recipientAddress: clientC.contractId, amountUsdc: '0.20' },
      { recipientAddress: providerC.contractId, amountUsdc: '0.20' },
    ],
  });
  const resolveTx = await arbiterC.signAndSubmitPrepared(prepResolve);
  const c1AfterResolve = await readSacBalance(rpc, clientC.contractId);
  const c2AfterResolve = await readSacBalance(rpc, providerC.contractId);
  const escrowAfterM0 = await readSacBalance(rpc, deployed.contractId);

  assert(
    c1AfterResolve - c1BeforeResolve === 1_994_000n,
    `Expected C1 +1,994,000 stroops, got ${c1AfterResolve - c1BeforeResolve}`
  );
  assert(
    c2AfterResolve === 1_994_000n,
    `Expected C2 1,994,000 stroops, got ${c2AfterResolve}`
  );
  assert(
    escrowAfterM0 === 6_000_000n,
    `Expected 0.60 USDC remaining in escrow for M2, got ${escrowAfterM0}`
  );
  console.log(
    '[PASS] External Passkey Arbiter C3 resolved M0 50/50 on-chain:',
    resolveTx.txHash
  );

  // 7. Complete Milestone 1 (0.60 USDC): C2 submits SHA-256 evidence -> C1 approves & releases in 1 sig!
  const prepEv = await adapter.prepareUpdateMilestoneStatus({
    contractId: deployed.contractId,
    serviceProviderAddress: providerC.contractId,
    milestoneIndex: 1,
    newStatus: 'evidence_submitted',
    evidenceCommitmentHash:
      's256:d4m2deliverable0000000000000000000000000000',
  });
  const evTx = await providerC.signAndSubmitPrepared(prepEv);
  const prepRel = await adapter.prepareApproveAndReleaseMilestone({
    contractId: deployed.contractId,
    signerAddress: clientC.contractId,
    milestoneIndex: 1,
  });
  const relTx = await clientC.signAndSubmitPrepared(prepRel);
  const finalEscrowBal = await readSacBalance(rpc, deployed.contractId);
  const finalC2Bal = await readSacBalance(rpc, providerC.contractId);
  assert(
    finalEscrowBal === 0n,
    `Expected 0.0000000 USDC final escrow balance, got ${finalEscrowBal}`
  );
  assert(
    finalC2Bal === 7_976_000n,
    `Expected C2 total net 7,976,000 stroops, got ${finalC2Bal}`
  );

  console.log(
    JSON.stringify(
      {
        d4Verified: true,
        escrowContractId: deployed.contractId,
        clientSmartAccount: clientC.contractId,
        providerSmartAccount: providerC.contractId,
        externalArbiterSmartAccount: arbiterC.contractId,
        txHashes: {
          deployFactory: deployed.deployTxHash,
          fund: fundTx.txHash,
          disputeM0: disputeTx.txHash,
          resolveDisputeByC3Arbiter: resolveTx.txHash,
          evidenceM1: evTx.txHash,
          approveAndReleaseM1: relTx.txHash,
        },
        finalBalancesStroops: {
          escrow: finalEscrowBal.toString(),
          providerNetTotal: finalC2Bal.toString(),
          clientNetRefundM0: (c1AfterResolve - c1BeforeResolve).toString(),
        },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
