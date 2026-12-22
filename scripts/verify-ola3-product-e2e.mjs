/**
 * TRAMA Full Orbit — Ola 3 Product, Templates, Guided Demo, Reflector FX & Extensions E2E on Live Stellar Testnet.
 *
 * Validates on live Stellar Testnet against the isolated local Full Orbit server (`http://localhost:3100`):
 *  1. Live Reflector SEP-40 8-currency verification (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`).
 *  2. Economic diagnostics auth guard (`401` unauthenticated, `200` with `TRAMA_DIAGNOSTICS_TOKEN`).
 *  3. Guided Evaluator Demo (`TestnetSandboxWalletAdapter` / `/api/demo/sandbox`):
 *     - Zero private keys in API responses, strict contract/signer firewall (`403` on foreign op),
 *     - Full Client <-> Provider role-switch lifecycle on live Stellar Testnet + safe `reset`.
 *  4. P0 14-Step Photographer Origination (`Passkey C... -> Passkey C...` with Safe Lazy Deploy).
 *  5. P1 3-Milestone `software_development` template (`G... -> C...`) + P2 Off-Chain Bilateral Deadline Extension.
 *  6. P1 3-Milestone `technical_services` template (`PIN/QR + 2x SHA-256`) + P2 Official Non-Custodial Refund (`dispute_milestone` + `resolve_dispute`).
 *  7. P2 Safe Pre-Funding Cancellation (`cancel_unfunded` allowed at 0 USDC, blocked `409` once funded).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  SmartAccountKit,
  MemoryStorage,
} from 'smart-account-kit';

const APP = process.env.TRAMA_E2E_APP_URL || 'http://localhost:3100';
const DIAG_TOKEN =
  process.env.TRAMA_DIAGNOSTICS_TOKEN || 'trama-ola3-local-diagnostics-token-2026';
const RP_ID = 'localhost';
const NETWORK = StellarSdk.Networks.TESTNET;
const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const OZ_WASM = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const VERIFIER = 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const infra = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resolverKp = StellarSdk.Keypair.fromSecret(infra.resolverSecret);
const rpc = new StellarSdk.rpc.Server(RPC_URL);

const origFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  for (let i = 0; i < 5; i++) {
    try {
      return await origFetch(input, init);
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
};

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
      if (!entry)
        throw Object.assign(new Error('NotAllowedError'), {
          name: 'NotAllowedError',
        });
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

async function api(method, path, body, headers = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(`${APP}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: APP, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (
      res.status === 429 &&
      json?.error?.code === 'RATE_LIMITED' &&
      attempt < 5
    ) {
      const wait = Number(res.headers.get('retry-after') || '15');
      log(`rate-limited on ${path}, waiting ${wait}s`);
      await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
      continue;
    }
    return { status: res.status, json };
  }
}

async function ok(method, path, body, headers) {
  const r = await api(method, path, body, headers);
  if (r.status >= 400)
    throw new Error(
      `${method} ${path} -> ${r.status}: ${JSON.stringify(r.json)}`
    );
  return r.json;
}

function extractDeployPayloadFromSignedTx(signedTx) {
  const tx =
    typeof signedTx === 'string'
      ? StellarSdk.TransactionBuilder.fromXDR(signedTx, NETWORK)
      : signedTx;
  const env = tx.toEnvelope();
  const opBody = env.v1.tx.operations[0].body;
  const invoke = opBody.invokeHostFunctionOp;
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
  assert(pendingDeployPayload, 'Expected relayerPayload from lazy createWallet');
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

async function newClassicUser(withUsdc) {
  const kp = StellarSdk.Keypair.random();
  await ok('POST', '/api/testnet/account', {
    action: 'friendbot',
    address: kp.publicKey(),
  });
  const trust = await ok('POST', '/api/testnet/account', {
    action: 'prepare_trustline',
    address: kp.publicKey(),
  });
  const tx = StellarSdk.TransactionBuilder.fromXDR(trust.unsignedXdr, NETWORK);
  tx.sign(kp);
  await ok('POST', '/api/testnet/account', {
    action: 'submit_classic_tx',
    address: kp.publicKey(),
    signedXdr: tx.toXDR(),
  });
  if (withUsdc) {
    await ok('POST', '/api/testnet/account', {
      action: 'testnet_treasury_topup',
      address: kp.publicKey(),
      targetUsdcAmount: withUsdc,
    });
  }
  return { kind: 'G', address: kp.publicKey(), kp };
}

function countInvocations(inv) {
  let n = 1;
  for (const s of inv.subInvocations ?? []) n += countInvocations(s);
  return n;
}

async function signWithUser(user, unsignedXdr) {
  if (user.kind === 'SANDBOX') {
    const r = await ok('POST', '/api/demo/sandbox', {
      action: 'sign_testnet_tx',
      sandboxSessionId: user.sandboxSessionId,
      sandboxToken: user.sandboxToken,
      role: user.role,
      unsignedXdr,
    });
    return r.signedXdr;
  }
  const tx = StellarSdk.TransactionBuilder.fromXDR(unsignedXdr, NETWORK);
  tx.sign(user.kp);
  return tx.toXDR();
}

async function signAndSubmit(slug, user, prep, extra = {}) {
  let sig;
  if (prep.signingMode === 'soroban_auth_entry') {
    if (!user.kit.isConnected || user.kit.contractId !== user.address) {
      await user.kit.connectWallet({
        credentialId: user.credentialId,
        contractId: user.address,
      });
    }
    const signed = [];
    for (const b64 of prep.authEntriesXdr || []) {
      const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(
        b64,
        'base64'
      );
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
    sig = { funcXdr: prep.funcXdr, signedAuthEntriesXdr: signed };
  } else {
    sig = { signedXdr: await signWithUser(user, prep.unsignedXdr) };
  }

  return ok('POST', `/api/agreements/${slug}/tx/submit`, {
    actorAddress: user.address,
    ...sig,
    operationType: prep.operationType,
    prepareToken: prep.prepareToken,
    predictedContractId: prep.contractId,
    invocationTargetContractId: prep.invocationTargetContractId,
    adminAddress: prep.adminAddress,
    resolverAddress: prep.resolverAddress,
    pendingEvidence: prep.pendingEvidence,
    ...extra,
  });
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

  // Handle 2-step official SDK deploy -> fund seamlessly just like AgreementWorkspace UI
  if (action === 'fund_escrow' && prep.operationType === 'deploy_escrow') {
    await signAndSubmit(slug, user, prep);
    const prepFund = await ok('POST', `/api/agreements/${slug}/tx/prepare`, {
      action: 'fund_escrow',
      actorAddress: user.address,
    });
    const view = await signAndSubmit(slug, user, prepFund);
    const last = view.transactions[view.transactions.length - 1];
    log(`  deploy+fund_escrow by ${user.kind} -> ${last?.txHash}`);
    return { view, tx: last };
  }

  const view = await signAndSubmit(slug, user, prep, {
    milestoneIndex: extra.milestoneIndex,
  });
  const last = view.transactions[view.transactions.length - 1];
  log(
    `  ${action}${extra.milestoneIndex !== undefined ? `#${extra.milestoneIndex}` : ''} by ${user.kind} -> ${last?.txHash}`
  );
  return { view, tx: last };
}

async function webAuthnProof(user, challengeBase64Url) {
  const a = await user.authn.startAuthentication({
    optionsJSON: {
      challenge: challengeBase64Url,
      rpId: RP_ID,
      allowCredentials: [{ id: user.credentialId, type: 'public-key' }],
    },
  });
  return {
    kind: 'webauthn_p256',
    credentialId: a.id,
    authenticatorData: a.response.authenticatorData,
    clientDataJSON: a.response.clientDataJSON,
    signature: a.response.signature,
  };
}

async function accept(slug, user) {
  const chal = await ok(
    'GET',
    `/api/agreements/${slug}/accept?address=${user.address}`
  );
  let body;
  if (chal.challengeType === 'webauthn_p256') {
    body = {
      counterpartyAddress: user.address,
      webAuthnProof: await webAuthnProof(user, chal.challengeBase64Url),
      pendingDeployPayload: user.pendingDeployPayload,
      challengeIssuedAt: chal.challengeIssuedAt,
      challengeMac: chal.challengeMac,
    };
  } else {
    body = {
      counterpartyAddress: user.address,
      signedChallengeXdr: await signWithUser(user, chal.challengeXdr),
    };
  }
  return ok('POST', `/api/agreements/${slug}/accept`, body);
}

async function offChainExtensionMutation(slug, user, payload) {
  const chal = await ok('POST', `/api/agreements/${slug}/extensions`, {
    action: 'challenge',
    actorAddress: user.address,
  });
  let authFields;
  if (chal.challengeType === 'webauthn_p256') {
    authFields = {
      webAuthnProof: await webAuthnProof(user, chal.challengeBase64Url),
      pendingDeployPayload: user.pendingDeployPayload,
      challengeIssuedAt: chal.challengeIssuedAt,
      challengeMac: chal.challengeMac,
    };
  } else {
    authFields = {
      signedChallengeXdr: await signWithUser(user, chal.challengeXdr),
    };
  }
  return ok('POST', `/api/agreements/${slug}/extensions`, {
    ...payload,
    actorAddress: user.address,
    ...authFields,
  });
}

async function readSac(sac, holder) {
  const tx = new StellarSdk.TransactionBuilder(
    new StellarSdk.Account(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      '0'
    ),
    { fee: '100', networkPassphrase: NETWORK }
  )
    .addOperation(
      new StellarSdk.Contract(sac).call(
        'balance',
        new StellarSdk.Address(holder).toScVal()
      )
    )
    .setTimeout(30)
    .build();
  const sim = await rpc.simulateTransaction(tx);
  return StellarSdk.rpc.Api.isSimulationSuccess(sim) && sim.result
    ? Number(StellarSdk.scValToNative(sim.result.retval)) / 1e7
    : 0;
}

const report = {
  executedAt: new Date().toISOString(),
  reflectorCurrencies: {},
  diagnosticsProtection: {},
  guidedEvaluatorDemo: {},
  photographerPasskeyToPasskey: {},
  softwareTemplate3MilestonesAndExtension: {},
  technicalServices3MilestonesAndDisputeRefund: {},
  unfundedCancellationGuard: {},
};

async function main() {
  log('1. Verifying live Reflector SEP-40 8 currencies via GET /api/fx...');
  const fxRes = await ok('GET', '/api/fx');
  const expectedCurrencies = [
    'CLP',
    'USD',
    'EUR',
    'ARS',
    'BRL',
    'MXN',
    'COP',
    'PEN',
  ];
  for (const code of expectedCurrencies) {
    const q = fxRes.fxSnapshot?.quotes?.[code];
    assert(q && q.unitsPerUsd > 0, `Missing valid Reflector quote for ${code}`);
    report.reflectorCurrencies[code] = {
      unitsPerUsd: q.unitsPerUsd,
      oracleTimestamp: q.oracleTimestamp,
      koyweCorridorSupported: q.koyweCorridorSupported,
    };
  }
  log('  Verified all 8 Reflector currencies:', Object.keys(report.reflectorCurrencies).join(', '));

  log('2. Verifying /api/diagnostics/economics auth protection (Section 12)...');
  const unauthDiag = await api('GET', '/api/diagnostics/economics');
  assert(
    unauthDiag.status === 401,
    `Expected 401 on public diagnostics, got ${unauthDiag.status}`
  );
  const authDiag = await api('GET', '/api/diagnostics/economics', null, {
    Authorization: `Bearer ${DIAG_TOKEN}`,
  });
  assert(
    authDiag.status === 200,
    `Expected 200 on authorized diagnostics, got ${authDiag.status}`
  );
  report.diagnosticsProtection = {
    unauthenticatedStatus: unauthDiag.status,
    authorizedStatus: authDiag.status,
    circuitBreakerLevel: authDiag.json.circuitBreaker?.level,
  };
  log('  Diagnostics auth guard confirmed (401 unauthenticated / 200 authorized).');

  log('3. Executing Guided Evaluator Demo E2E on Stellar Testnet (Client <-> Provider + Reset)...');
  const demoStart = await ok('POST', '/api/demo/sandbox', {
    action: 'start',
    initialRole: 'client',
    templateId: 'event_photography',
    locale: 'en',
  });
  const demoJsonStr = JSON.stringify(demoStart);
  assert(
    !/\"S[A-Z2-7]{55}\"/.test(demoJsonStr),
    'Secret key S... leaked in /api/demo/sandbox response!'
  );

  const demoClient = {
    kind: 'SANDBOX',
    role: 'client',
    address: demoStart.clientAddress,
    sandboxSessionId: demoStart.sandboxSessionId,
    sandboxToken: demoStart.sandboxToken,
  };
  const demoProvider = {
    kind: 'SANDBOX',
    role: 'provider',
    address: demoStart.providerAddress,
    sandboxSessionId: demoStart.sandboxSessionId,
    sandboxToken: demoStart.sandboxToken,
  };

  // Security isolation check: attempt to sign a classic XLM payment with sandbox signer -> MUST fail 403!
  const fakeAcc = new StellarSdk.Account(demoClient.address, '100');
  const forbiddenPaymentTx = new StellarSdk.TransactionBuilder(fakeAcc, {
    fee: '100',
    networkPassphrase: NETWORK,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination: demoProvider.address,
        asset: StellarSdk.Asset.native(),
        amount: '10.0000000',
      })
    )
    .setTimeout(60)
    .build();
  const forbiddenSignAttempt = await api('POST', '/api/demo/sandbox', {
    action: 'sign_testnet_tx',
    sandboxSessionId: demoStart.sandboxSessionId,
    sandboxToken: demoStart.sandboxToken,
    role: 'client',
    unsignedXdr: forbiddenPaymentTx.toXDR(),
  });
  assert(
    forbiddenSignAttempt.status >= 400,
    'Sandbox signer must block non-escrow classic payment XDR!'
  );

  const demoSlug = demoStart.agreementSlug;
  await accept(demoSlug, demoProvider);
  const demoFund = await act(demoSlug, demoClient, 'fund_escrow');
  const demoViewWithPin = await ok(
    'GET',
    `/api/agreements/${demoSlug}?viewer=${demoClient.address}`,
    null,
    { 'x-trama-organizer-token': demoStart.organizerAccessToken }
  );
  const demoPin = demoViewWithPin.organizerCheckinCredentials?.pin;
  assert(demoPin && demoPin.length === 6, 'Expected 6-digit PIN for Guided Demo');

  const demoCheckin = await act(demoSlug, demoProvider, 'milestone_checkin', {
    milestoneIndex: 0,
    checkinMode: 'pin',
    checkinCode: demoPin,
    checkinNote: 'Guided Demo photographer on-site arrival',
  });
  const demoRel1 = await act(
    demoSlug,
    demoClient,
    'milestone_approve_and_release',
    { milestoneIndex: 0 }
  );
  const demoEv2 = await act(demoSlug, demoProvider, 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Guided Demo final high-res gallery delivered (140 photos)',
    deliveryUrl: 'https://gallery.trama.app/guided-demo-set',
    deliverableCount: 140,
  });
  const demoRel2 = await act(
    demoSlug,
    demoClient,
    'milestone_approve_and_release',
    { milestoneIndex: 1 }
  );
  assert(
    demoRel2.view.agreement.status === 'completed',
    'Guided Demo agreement must reach completed status'
  );

  const demoReset = await ok('POST', '/api/demo/sandbox', {
    action: 'reset',
    initialRole: 'provider',
    templateId: 'software_development',
    locale: 'en',
  });
  assert(
    demoReset.sandboxSessionId !== demoStart.sandboxSessionId &&
      demoReset.clientAddress !== demoStart.clientAddress,
    'Reset must provision isolated new Testnet accounts'
  );
  report.guidedEvaluatorDemo = {
    slug: demoSlug,
    clientAddress: demoClient.address,
    providerAddress: demoProvider.address,
    escrowContractId: demoRel2.view.agreement.escrowContractId,
    forbiddenXdrBlockedStatus: forbiddenSignAttempt.status,
    txs: {
      fund: demoFund.tx?.txHash,
      checkin: demoCheckin.tx?.txHash,
      release1: demoRel1.tx?.txHash,
      evidence2: demoEv2.tx?.txHash,
      release2: demoRel2.tx?.txHash,
    },
    resetIsolatedSlug: demoReset.agreementSlug,
  };

  log('4. Executing Full 14-Step Photographer Origination (Passkey C... -> Passkey C...)...');
  const photoProvider = await newLazyPasskeyUser('Photographer Danilo Passkey');
  const photoClient = await newLazyPasskeyUser('Producer Client Passkey');
  const photoCreated = await ok('POST', '/api/agreements', {
    category: 'event_photography',
    title: 'Ola 3 Full Photographer Flow — Passkey to Passkey',
    eventName: 'Festival Escénico Full Orbit',
    eventDate: '2026-12-28',
    eventLocation: 'Centro Cultural GAM, Santiago',
    serviceScope:
      'Cobertura fotográfica integral de 5 horas con entrega de 120 fotografías editadas en alta resolución.',
    clientLabel: 'Productora Escénica Sur',
    providerLabel: 'Estudio Danilo Fotografía',
    initiatorRole: 'provider',
    initiatorAddress: photoProvider.address,
    pendingDeployPayload: photoProvider.pendingDeployPayload,
    milestones: [
      {
        title: 'Hito 1 · Check-in presencial PIN/QR',
        description: 'Llegada puntual validada con PIN del productor',
        amountUsdc: '0.40',
        dueDate: '2026-12-28',
        verificationType: 'checkin_pin_qr',
      },
      {
        title: 'Hito 2 · Galería final editada SHA-256',
        description: '120+ fotos en alta resolución',
        amountUsdc: '0.60',
        dueDate: '2026-12-30',
        verificationType: 'deliverable_evidence',
      },
    ],
  });
  const photoSlug = photoCreated.agreement.slug;
  const photoAccepted = await accept(photoSlug, photoClient);
  await ok('POST', '/api/testnet/account', {
    action: 'testnet_treasury_topup',
    address: photoClient.address,
    targetUsdcAmount: '2.00',
  });
  const photoFund = await act(photoSlug, photoClient, 'fund_escrow');
  const photoPinView = await ok(
    'GET',
    `/api/agreements/${photoSlug}?viewer=${photoClient.address}`,
    null,
    { 'x-trama-organizer-token': photoAccepted.organizerAccessToken }
  );
  const photoPin = photoPinView.organizerCheckinCredentials?.pin;
  assert(photoPin, 'Expected organizer PIN after provider-initiated acceptance');

  const photoCheckin = await act(photoSlug, photoProvider, 'milestone_checkin', {
    milestoneIndex: 0,
    checkinMode: 'pin',
    checkinCode: photoPin,
    checkinNote: 'Equipo fotográfico listo en sala principal',
  });
  const photoRel1 = await act(
    photoSlug,
    photoClient,
    'milestone_approve_and_release',
    { milestoneIndex: 0 }
  );
  const photoEv2 = await act(photoSlug, photoProvider, 'milestone_evidence', {
    milestoneIndex: 1,
    summary: '132 fotografías alta resolución entregadas',
    deliveryUrl: 'https://galeria.trama.app/festival-full-orbit',
    deliverableCount: 132,
  });
  const photoRel2 = await act(
    photoSlug,
    photoClient,
    'milestone_approve_and_release',
    { milestoneIndex: 1 }
  );
  const photoLiveRpc = await ok('GET', `/api/agreements/${photoSlug}/onchain`);
  const photoProviderUsdc = await readSac(USDC_SAC, photoProvider.address);
  assert(
    photoRel2.view.agreement.status === 'completed' && photoProviderUsdc >= 0.98,
    `Expected completed & >=0.98 USDC net, got ${photoProviderUsdc}`
  );
  report.photographerPasskeyToPasskey = {
    slug: photoSlug,
    clientSmartAccount: photoClient.address,
    providerSmartAccount: photoProvider.address,
    escrowContractId: photoRel2.view.agreement.escrowContractId,
    providerNetUsdcBalance: photoProviderUsdc,
    onChainEscrowBalanceAfterSettlement: photoLiveRpc.onChainState?.balanceUsdc,
    txs: {
      fund: photoFund.tx?.txHash,
      checkin: photoCheckin.tx?.txHash,
      release1: photoRel1.tx?.txHash,
      evidence2: photoEv2.tx?.txHash,
      release2: photoRel2.tx?.txHash,
    },
  };

  log('5. Executing 3-Milestone Software Development Template + Bilateral Deadline Extension...');
  const swClient = await newClassicUser('2.50');
  const swProvider = await newLazyPasskeyUser('Software Studio Passkey');
  const swCreated = await ok('POST', '/api/agreements', {
    category: 'software_development',
    title: 'Booking Web Portal & Admin Dashboard v1.0',
    eventName: 'Booking Portal MVP',
    eventDate: '2026-12-26',
    eventLocation: 'Remote / Cloud Staging',
    serviceScope:
      'Responsive booking portal with prototype, staging release, and final repository handover across 3 verifiable milestones.',
    clientLabel: 'Alameda Clinic',
    providerLabel: 'Andes Software Studio',
    initiatorRole: 'client',
    initiatorAddress: swClient.address,
    milestones: [
      {
        title: 'Milestone 1 · Interactive Prototype',
        description: 'Figma & data schema sealed with SHA-256',
        amountUsdc: '0.30',
        dueDate: '2026-12-29',
        verificationType: 'deliverable_evidence',
      },
      {
        title: 'Milestone 2 · Staging Deployment',
        description: 'Core booking flow deployed on staging URL',
        amountUsdc: '0.40',
        dueDate: '2027-01-05',
        verificationType: 'deliverable_evidence',
      },
      {
        title: 'Milestone 3 · Final Repo & Production',
        description: 'Git handover, QA suite & production release',
        amountUsdc: '0.30',
        dueDate: '2027-01-12',
        verificationType: 'deliverable_evidence',
      },
    ],
  });
  const swSlug = swCreated.agreement.slug;
  await accept(swSlug, swProvider);
  const swFund = await act(swSlug, swClient, 'fund_escrow');

  // Bilateral deadline extension on Milestone 2 (`index: 1`)
  const extRequested = await offChainExtensionMutation(swSlug, swProvider, {
    action: 'request_extension',
    milestoneIndex: 1,
    proposedDueDate: '2027-01-09',
    reason: 'Additional calendar API integration requested by client',
  });
  const pendingExt = extRequested.extensionRequests.find(
    (e) => e.milestoneIndex === 1 && e.status === 'pending'
  );
  assert(pendingExt, 'Expected pending extension request on Milestone 2');

  const extAccepted = await offChainExtensionMutation(swSlug, swClient, {
    action: 'respond_extension',
    requestId: pendingExt.id,
    decision: 'accepted',
  });
  assert(
    extAccepted.milestones[1].dueDate === '2027-01-09',
    'Expected Milestone 2 dueDate updated to 2027-01-09 after bilateral approval'
  );

  const swTxs = { fund: swFund.tx?.txHash };
  for (const idx of [0, 1, 2]) {
    const ev = await act(swSlug, swProvider, 'milestone_evidence', {
      milestoneIndex: idx,
      summary: `Software deliverable for Milestone ${idx + 1} completed and verified`,
      deliveryUrl: `https://staging.trama.app/portal/m${idx + 1}`,
      deliverableCount: 1,
    });
    const rel = await act(swSlug, swClient, 'milestone_approve_and_release', {
      milestoneIndex: idx,
    });
    swTxs[`evidence_${idx}`] = ev.tx?.txHash;
    swTxs[`release_${idx}`] = rel.tx?.txHash;
    if (idx === 2) {
      assert(
        rel.view.agreement.status === 'completed',
        '3-milestone software agreement must reach completed status'
      );
    }
  }
  report.softwareTemplate3MilestonesAndExtension = {
    slug: swSlug,
    escrowContractId: swFund.view.agreement.escrowContractId,
    updatedMilestone2DueDate: '2027-01-09',
    txs: swTxs,
  };

  log('6. Executing 3-Milestone Technical Services Template + Official Dispute Refund on M3...');
  const techClient = await newClassicUser('2.50');
  const techProvider = await newClassicUser();
  const techCreated = await ok('POST', '/api/agreements', {
    category: 'technical_services',
    title: 'HVAC Installation & Commissioning — Office 402',
    eventName: 'Office 402 HVAC',
    eventDate: '2026-12-27',
    eventLocation: 'Providencia 1650, Santiago',
    serviceScope:
      'On-site technical diagnostic visit, dual inverter mounting, and final commissioning.',
    clientLabel: 'South Architecture SpA',
    providerLabel: 'Certified ClimaTech',
    initiatorRole: 'client',
    initiatorAddress: techClient.address,
    arbiterAddress: resolverKp.publicKey(),
    milestones: [
      {
        title: 'Milestone 1 · On-site Technical Visit (PIN)',
        description: 'Arrival and materials inspection via PIN',
        amountUsdc: '0.25',
        dueDate: '2026-12-27',
        verificationType: 'checkin_pin_qr',
      },
      {
        title: 'Milestone 2 · Equipment Installation',
        description: 'Physical mounting & vacuum pressure report',
        amountUsdc: '0.50',
        dueDate: '2026-12-29',
        verificationType: 'deliverable_evidence',
      },
      {
        title: 'Milestone 3 · Commissioning & Sign-off',
        description: 'Final commissioning certificate',
        amountUsdc: '0.25',
        dueDate: '2026-12-30',
        verificationType: 'deliverable_evidence',
      },
    ],
  });
  const techSlug = techCreated.agreement.slug;
  await accept(techSlug, techProvider);
  const techFund = await act(techSlug, techClient, 'fund_escrow');

  // Verify funded agreement CANNOT be cancelled via cancel_unfunded (Section 10 P2)
  const chalBlock = await ok('POST', `/api/agreements/${techSlug}/extensions`, {
    action: 'challenge',
    actorAddress: techClient.address,
  });
  const blockedCancel = await api(
    'POST',
    `/api/agreements/${techSlug}/extensions`,
    {
      action: 'cancel_unfunded',
      actorAddress: techClient.address,
      signedChallengeXdr: await signWithUser(techClient, chalBlock.challengeXdr),
    }
  );
  assert(
    blockedCancel.status === 409,
    `Funded agreement must reject cancel_unfunded with 409, got ${blockedCancel.status}`
  );

  const techPinView = await ok(
    'GET',
    `/api/agreements/${techSlug}?viewer=${techClient.address}`,
    null,
    { 'x-trama-organizer-token': techCreated.organizerAccessToken }
  );
  const techPin = techPinView.organizerCheckinCredentials?.pin;
  await act(techSlug, techProvider, 'milestone_checkin', {
    milestoneIndex: 0,
    checkinMode: 'pin',
    checkinCode: techPin,
  });
  await act(techSlug, techClient, 'milestone_approve_and_release', {
    milestoneIndex: 0,
  });
  await act(techSlug, techProvider, 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Both inverter units installed and pressure-tested',
    deliveryUrl: 'https://reports.trama.app/hvac-402-m2',
    deliverableCount: 4,
  });
  await act(techSlug, techClient, 'milestone_approve_and_release', {
    milestoneIndex: 1,
  });

  // Official refund of unreleased Milestone 3 (`0.25 USDC`) via `dispute_milestone` + `resolve_dispute`
  const techDispute = await act(techSlug, techClient, 'milestone_dispute', {
    milestoneIndex: 2,
    disputeReason: 'Mutual scope reduction: refunding unreleased Milestone 3',
  });
  const arbiterUser = {
    kind: 'G',
    address: resolverKp.publicKey(),
    kp: resolverKp,
  };
  const techResolve = await act(techSlug, arbiterUser, 'dispute_resolve', {
    milestoneIndex: 2,
    distributions: [{ recipientAddress: techClient.address, amountUsdc: '0.25' }],
  });
  assert(
    techResolve.view.agreement.status === 'dispute_resolved',
    'Expected dispute_resolved after official Milestone 3 refund'
  );
  report.technicalServices3MilestonesAndDisputeRefund = {
    slug: techSlug,
    escrowContractId: techFund.view.agreement.escrowContractId,
    blockedFundedCancelStatus: blockedCancel.status,
    disputeTx: techDispute.tx?.txHash,
    refundResolveTx: techResolve.tx?.txHash,
  };

  log('7. Verifying Pre-Funding Cancellation on unfunded proposal (0 USDC locked)...');
  const draftCreated = await ok('POST', '/api/agreements', {
    category: 'custom_agreement',
    title: 'Unfunded Proposal Pre-Cancel Test',
    eventName: 'Draft Consulting Scope',
    eventDate: '2026-12-31',
    eventLocation: 'Remote',
    serviceScope: 'Pre-funding cancellation validation with zero locked funds.',
    clientLabel: 'Client Org',
    providerLabel: 'Consultant',
    initiatorRole: 'client',
    initiatorAddress: techClient.address,
    milestones: [
      {
        title: 'Phase 1',
        description: 'Initial report',
        amountUsdc: '0.50',
        verificationType: 'deliverable_evidence',
      },
      {
        title: 'Phase 2',
        description: 'Final report',
        amountUsdc: '0.50',
        verificationType: 'deliverable_evidence',
      },
    ],
  });
  const cancelledDraft = await offChainExtensionMutation(
    draftCreated.agreement.slug,
    techClient,
    { action: 'cancel_unfunded', reason: 'Scope superseded before funding' }
  );
  assert(
    cancelledDraft.agreement.status === 'cancelled',
    'Expected cancelled status on unfunded draft'
  );
  report.unfundedCancellationGuard = {
    slug: draftCreated.agreement.slug,
    finalStatus: cancelledDraft.agreement.status,
  };

  const outPath = 'docs/evidence/ola3-product-testnet-e2e.json';
  fs.mkdirSync('docs/evidence', { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  log(`ALL OLA 3 LIVE TESTNET E2E VERIFICATIONS PASSED! Saved -> ${outPath}`);
}

main().catch((err) => {
  console.error('OLA 3 E2E FAILED:', err);
  process.exit(1);
});
