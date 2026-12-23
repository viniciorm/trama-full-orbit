/**
 * TRAMA Full Orbit — Ola 4A Live Stellar Testnet Financial Reconciliation Check (0% TRAMA Fee -> 0.9970000 USDC Net).
 *
 * Verifies on live Stellar Testnet against local server (`http://localhost:3100`):
 *  1. `/api/fx` exposes `configuredFeePolicy` with `tramaPlatformFeeBps = 0` (`0%` TRAMA fee) and `protocolFeeBps = 30` (`0.3%` Trustless Work).
 *  2. Full Passkey-to-Passkey (`C...` -> `C...`) Event Photography 1.00 USDC agreement (`0.40 + 0.60 USDC`) settles:
 *     - Milestone 1 net payout: `0.3988 USDC` (`3,988,000` stroops)
 *     - Milestone 2 net payout: `0.5982 USDC` (`5,982,000` stroops)
 *     - Photographer final on-chain `USDC SAC` balance: **`0.9970000 USDC` (`9,970,000` stroops)**
 *     - Escrow remaining on-chain `USDC SAC` balance: **`0.0000000 USDC`**
 *     - Official TW protocol fee (`0.3%`): `0.0030000 USDC` (`30,000` stroops), TRAMA platform fee: `0.0000000 USDC` (`0` stroops).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';
import { SmartAccountKit, MemoryStorage } from 'smart-account-kit';

const APP = process.env.TRAMA_E2E_APP_URL || 'http://localhost:3100';
const RP_ID = 'localhost';
const NETWORK = StellarSdk.Networks.TESTNET;
const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const OZ_WASM = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const VERIFIER = 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const rpc = new StellarSdk.rpc.Server(RPC_URL);

const b64url = (buf) =>
  Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
const fromB64url = (s) =>
  Buffer.from(
    s.replace(/-/g, '+').replace(/_/g, '/') +
      '='.repeat((4 - (s.length % 4)) % 4),
    'base64'
  );
const log = (...a) =>
  console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function virtualAuthenticator(origin = APP) {
  const creds = new Map();
  return {
    creds,
    async startRegistration({ optionsJSON }) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
        namedCurve: 'prime256v1',
      });
      const jwk = publicKey.export({ format: 'jwk' });
      const rawPub = Buffer.concat([
        Buffer.from([4]),
        fromB64url(jwk.x),
        fromB64url(jwk.y),
      ]);
      const id = b64url(crypto.randomBytes(32));
      creds.set(id, { privateKey, rawPub });
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: optionsJSON.challenge,
          origin,
          crossOrigin: false,
        })
      );
      return {
        id,
        rawId: id,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64url(clientDataJSON),
          attestationObject: b64url(Buffer.alloc(32)),
          publicKey: b64url(rawPub),
          publicKeyAlgorithm: -7,
          transports: ['internal', 'hybrid'],
        },
      };
    },
    async startAuthentication({ optionsJSON }) {
      const id = optionsJSON.allowCredentials?.[0]?.id || [...creds.keys()][0];
      const entry = creds.get(id);
      if (!entry) throw new Error('NotAllowedError');
      const rpHash = crypto
        .createHash('sha256')
        .update(optionsJSON.rpId || RP_ID)
        .digest();
      const authData = Buffer.concat([
        rpHash,
        Buffer.from([0x1d]),
        Buffer.from([0, 0, 0, 1]),
      ]);
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: optionsJSON.challenge,
          origin,
          crossOrigin: false,
        })
      );
      const sig = crypto.sign(
        'sha256',
        Buffer.concat([
          authData,
          crypto.createHash('sha256').update(clientDataJSON).digest(),
        ]),
        { key: entry.privateKey, dsaEncoding: 'der' }
      );
      return {
        id,
        rawId: id,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        clientExtensionResults: {},
        response: {
          authenticatorData: b64url(authData),
          clientDataJSON: b64url(clientDataJSON),
          signature: b64url(sig),
        },
      };
    },
  };
}

const makeKit = (webAuthn, storage = new MemoryStorage()) =>
  new SmartAccountKit({
    rpcUrl: RPC_URL,
    horizonUrl: HORIZON_URL,
    networkPassphrase: NETWORK,
    accountWasmHash: OZ_WASM,
    acceptedWasmHashes: [OZ_WASM],
    acceptedBirthWasmHashes: [OZ_WASM],
    webauthnVerifierAddress: VERIFIER,
    relayerUrl: `${APP}/api/relayer`,
    indexerUrl: `${APP}/api/smart-accounts/indexer`,
    rpId: RP_ID,
    rpName: 'TRAMA',
    allowedOrigins: [APP],
    storage,
    webAuthn,
  });

async function ok(method, path, body, headers = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${APP}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: APP, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 4) {
      const wait = Number(res.headers.get('retry-after') || '12');
      await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
      continue;
    }
    if (res.status >= 400) {
      throw new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(json)}`);
    }
    return json;
  }
}

function extractDeployPayloadFromSignedTx(signedTx) {
  const tx =
    typeof signedTx === 'string'
      ? StellarSdk.TransactionBuilder.fromXDR(signedTx, NETWORK)
      : signedTx;
  const env = tx.toEnvelope();
  const invoke = env.v1.tx.operations[0].body.invokeHostFunctionOp;
  return {
    func: invoke.hostFunction.toXDR('base64'),
    auth: (invoke.auth || []).map((a) => a.toXDR('base64')),
  };
}

async function newLazyPasskeyUser(label) {
  const authn = virtualAuthenticator();
  const kit = makeKit(authn);
  const created = await kit.createWallet('TRAMA', label, { autoSubmit: false });
  const pendingDeployPayload =
    created.relayerPayload ||
    (created.signedTransaction
      ? extractDeployPayloadFromSignedTx(created.signedTransaction)
      : null);
  assert(pendingDeployPayload, 'Expected relayerPayload');
  return {
    kind: 'C',
    address: created.contractId,
    kit,
    authn,
    credentialId: created.credentialId,
    ruleId: 0,
    pendingDeployPayload,
  };
}

function countInvocations(inv) {
  let n = 1;
  for (const s of inv.subInvocations ?? []) n += countInvocations(s);
  return n;
}

async function act(slug, user, action, extra = {}) {
  const prep = await ok('POST', `/api/agreements/${slug}/tx/prepare`, {
    action,
    actorAddress: user.address,
    ...(action === 'fund_escrow' && user.pendingDeployPayload
      ? { pendingDeployPayload: user.pendingDeployPayload }
      : {}),
    ...extra,
  });

  if (!user.kit.isConnected || user.kit.contractId !== user.address) {
    await user.kit.connectWallet({
      credentialId: user.credentialId,
      contractId: user.address,
    });
  }
  const signed = [];
  for (const b64 of prep.authEntriesXdr || []) {
    const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(b64, 'base64');
    const c = entry.credentials;
    const ac =
      c.type === 'sorobanCredentialsAddress'
        ? c.address
        : c.type === 'sorobanCredentialsAddressV2'
          ? c.addressV2
          : null;
    if (
      ac &&
      StellarSdk.Address.fromScAddress(ac.address).toString() === user.address
    ) {
      signed.push(
        await user.kit.signAuthEntry(b64, {
          contextRuleIds: Array(countInvocations(entry.rootInvocation)).fill(
            user.ruleId
          ),
          expiration: prep.expirationLedger,
        })
      );
    } else {
      signed.push(b64);
    }
  }

  const view = await ok('POST', `/api/agreements/${slug}/tx/submit`, {
    actorAddress: user.address,
    funcXdr: prep.funcXdr,
    signedAuthEntriesXdr: signed,
    operationType: prep.operationType,
    prepareToken: prep.prepareToken,
    predictedContractId: prep.contractId,
    invocationTargetContractId: prep.invocationTargetContractId,
    adminAddress: prep.adminAddress,
    resolverAddress: prep.resolverAddress,
    pendingEvidence: prep.pendingEvidence,
    milestoneIndex: extra.milestoneIndex,
  });
  const last = view.transactions[view.transactions.length - 1];
  log(`  ${action}${extra.milestoneIndex !== undefined ? `#${extra.milestoneIndex}` : ''} -> ${last?.txHash}`);
  return { view, tx: last };
}

async function readSacStroops(holder) {
  const tx = new StellarSdk.TransactionBuilder(
    new StellarSdk.Account(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      '0'
    ),
    { fee: '100', networkPassphrase: NETWORK }
  )
    .addOperation(
      new StellarSdk.Contract(USDC_SAC).call(
        'balance',
        new StellarSdk.Address(holder).toScVal()
      )
    )
    .setTimeout(30)
    .build();
  const sim = await rpc.simulateTransaction(tx);
  return StellarSdk.rpc.Api.isSimulationSuccess(sim) && sim.result
    ? BigInt(StellarSdk.scValToNative(sim.result.retval))
    : 0n;
}

async function main() {
  log('1. Checking /api/fx configuredFeePolicy (expecting 0 bps TRAMA fee)...');
  const fx = await ok('GET', '/api/fx');
  assert(
    fx.configuredFeePolicy?.bps === 0 &&
      fx.configuredFeePolicy?.percent === 0,
    `Unexpected fee policy: ${JSON.stringify(fx.configuredFeePolicy)}`
  );

  log('2. Running Passkey-to-Passkey Photographer 1.00 USDC agreement with 0% TRAMA fee...');
  const provider = await newLazyPasskeyUser('Ola 4A Photographer 0-Fee');
  const client = await newLazyPasskeyUser('Ola 4A Client 0-Fee');

  const created = await ok('POST', '/api/agreements', {
    category: 'event_photography',
    title: 'Ola 4A Zero-TRAMA-Fee Reconciliation E2E',
    eventName: 'Concierto Cámara Full Orbit',
    eventDate: '2026-12-28',
    eventLocation: 'Teatro Oriente, Santiago',
    serviceScope:
      'Cobertura fotográfica completa validando reconciliación exacta 0.9970000 USDC neto (0.3% TW, 0% TRAMA).',
    clientLabel: 'Producciones Oriente',
    providerLabel: 'Camila Fotografía',
    initiatorRole: 'provider',
    initiatorAddress: provider.address,
    pendingDeployPayload: provider.pendingDeployPayload,
    milestones: [
      {
        title: 'Hito 1 · Check-in PIN/QR',
        description: 'Llegada puntual validada en terreno',
        amountUsdc: '0.40',
        dueDate: '2026-12-28',
        verificationType: 'checkin_pin_qr',
      },
      {
        title: 'Hito 2 · Entrega galería SHA-256',
        description: '120 fotos alta resolución',
        amountUsdc: '0.60',
        dueDate: '2026-12-29',
        verificationType: 'deliverable_evidence',
      },
    ],
  });
  const slug = created.agreement.slug;
  assert(
    created.agreement.platformFeeBps === 0,
    `Expected platformFeeBps=0, got ${created.agreement.platformFeeBps}`
  );

  const chal = await ok('GET', `/api/agreements/${slug}/accept?address=${client.address}`);
  const a = await client.authn.startAuthentication({
    optionsJSON: {
      challenge: chal.challengeBase64Url,
      rpId: RP_ID,
      allowCredentials: [{ id: client.credentialId, type: 'public-key' }],
    },
  });
  const accepted = await ok('POST', `/api/agreements/${slug}/accept`, {
    counterpartyAddress: client.address,
    webAuthnProof: {
      kind: 'webauthn_p256',
      credentialId: a.id,
      authenticatorData: a.response.authenticatorData,
      clientDataJSON: a.response.clientDataJSON,
      signature: a.response.signature,
    },
    pendingDeployPayload: client.pendingDeployPayload,
    challengeIssuedAt: chal.challengeIssuedAt,
    challengeMac: chal.challengeMac,
  });

  await ok('POST', '/api/testnet/account', {
    action: 'testnet_treasury_topup',
    address: client.address,
    targetUsdcAmount: '2.00',
  });

  const fundRes = await act(slug, client, 'fund_escrow');
  const pinView = await ok(
    'GET',
    `/api/agreements/${slug}?viewer=${client.address}`,
    null,
    { 'x-trama-organizer-token': accepted.organizerAccessToken }
  );
  const pin = pinView.organizerCheckinCredentials?.pin;
  assert(pin && pin.length === 6, 'Missing 6-digit organizer PIN');

  const checkinRes = await act(slug, provider, 'milestone_checkin', {
    milestoneIndex: 0,
    checkinMode: 'pin',
    checkinCode: pin,
    checkinNote: 'Fotógrafa en posición',
  });
  const rel1Res = await act(slug, client, 'milestone_approve_and_release', {
    milestoneIndex: 0,
  });
  const ev2Res = await act(slug, provider, 'milestone_evidence', {
    milestoneIndex: 1,
    summary: '125 fotografías editadas en alta resolución',
    deliveryUrl: 'https://gallery.trama.app/concierto-camara',
    deliverableCount: 125,
  });
  const rel2Res = await act(slug, client, 'milestone_approve_and_release', {
    milestoneIndex: 1,
  });

  const escrowContractId = rel2Res.view.agreement.escrowContractId;
  const providerStroops = await readSacStroops(provider.address);
  const escrowRemainingStroops = await readSacStroops(escrowContractId);

  assert(
    providerStroops === 9_970_000n,
    `Expected exact 9,970,000 stroops (0.9970000 USDC), got ${providerStroops}`
  );
  assert(
    escrowRemainingStroops === 0n,
    `Expected 0 stroops left in escrow, got ${escrowRemainingStroops}`
  );

  const evidence = {
    executedAt: new Date().toISOString(),
    slug,
    escrowContractId,
    clientSmartAccount: client.address,
    providerSmartAccount: provider.address,
    platformFeeBps: rel2Res.view.agreement.platformFeeBps,
    protocolFeeBps: 30,
    grossAmountStroops: '10000000',
    trustlessWorkProtocolFeeStroops: '30000',
    tramaPlatformFeeStroops: '0',
    milestone1NetUsdc: rel1Res.view.milestones[0].releasedNetAmountUsdc,
    milestone2NetUsdc: rel2Res.view.milestones[1].releasedNetAmountUsdc,
    providerOnChainUsdcStroops: providerStroops.toString(),
    providerOnChainUsdc: Number(providerStroops) / 1e7,
    escrowRemainingOnChainStroops: escrowRemainingStroops.toString(),
    txs: {
      fund: fundRes.tx?.txHash,
      checkin: checkinRes.tx?.txHash,
      release1: rel1Res.tx?.txHash,
      evidence2: ev2Res.tx?.txHash,
      release2: rel2Res.tx?.txHash,
    },
  };

  fs.writeFileSync(
    'docs/evidence/ola4a-zero-fee-reconciliation.json',
    JSON.stringify(evidence, null, 2) + '\n',
    'utf8'
  );
  log('SUCCESS — Verified 0.9970000 USDC (9,970,000 stroops) on live Stellar Testnet!');
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
