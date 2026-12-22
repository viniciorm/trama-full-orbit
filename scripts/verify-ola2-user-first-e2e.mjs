/**
 * TRAMA Full Orbit — Ola 2 integrated E2E verification against the REAL app HTTP API.
 *
 * What this verifies (product code paths, not the isolated PoC):
 *  - /api/relayer firewall + sponsorship (Smart Account deploy, escrow ops, USDC transfer, self-admin rules)
 *  - /api/smart-accounts/indexer + /register (RPC-verified birth registry, Mercury fallback)
 *  - SEC-01 acceptance with WebAuthn P-256 proof (C...) and SEP-10 (G...)
 *  - /tx/prepare + /tx/submit with prepareToken, Passkey auth entries and classic XDR
 *  - Official Trustless Work Multi-Release V2 contract via Soroban RPC direct route
 *  - Disputes, dispute resolution, withdraw_remaining_funds, multi-device recovery, revocation
 *
 * HONEST LIMITATION: WebAuthn assertions are produced by a W3C-conformant virtual P-256 authenticator
 * (origin http://localhost:3100, rpId localhost, flags UP|UV|BE|BS). This is NOT a biometric prompt on a
 * physical device; real-device validation must be performed by a human on the deployed domain.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  SmartAccountKit,
  MemoryStorage,
  createDefaultContext,
  createWebAuthnSigner,
} from 'smart-account-kit';

const APP = process.env.TRAMA_E2E_APP_URL || 'http://localhost:3100';
const RP_ID = 'localhost';
const NETWORK = StellarSdk.Networks.TESTNET;
const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const OZ_WASM = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const VERIFIER = 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
const NATIVE_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

const infra = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const resolverKp = StellarSdk.Keypair.fromSecret(infra.resolverSecret);
const rpc = new StellarSdk.rpc.Server(RPC_URL);
const evidence = { startedAt: new Date().toISOString(), app: APP, scenarios: {}, negative: {}, recovery: {} };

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

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const fromB64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4), 'base64');
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

function virtualAuthenticator(origin = APP) {
  const creds = new Map();
  return {
    creds,
    async startRegistration({ optionsJSON }) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const jwk = publicKey.export({ format: 'jwk' });
      const rawPub = Buffer.concat([Buffer.from([4]), fromB64url(jwk.x), fromB64url(jwk.y)]);
      const id = b64url(crypto.randomBytes(32));
      creds.set(id, { privateKey, rawPub });
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: optionsJSON.challenge, origin, crossOrigin: false }));
      return {
        id, rawId: id, type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {},
        response: { clientDataJSON: b64url(clientDataJSON), attestationObject: b64url(Buffer.alloc(32)), publicKey: b64url(rawPub), publicKeyAlgorithm: -7, transports: ['internal', 'hybrid'] },
      };
    },
    async startAuthentication({ optionsJSON }) {
      const id = optionsJSON.allowCredentials?.[0]?.id || [...creds.keys()][0];
      const entry = creds.get(id);
      if (!entry) throw Object.assign(new Error('NotAllowedError'), { name: 'NotAllowedError' });
      const rpHash = crypto.createHash('sha256').update(optionsJSON.rpId || RP_ID).digest();
      const authData = Buffer.concat([rpHash, Buffer.from([0x1d]), Buffer.from([0, 0, 0, 1])]);
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: optionsJSON.challenge, origin, crossOrigin: false }));
      const sig = crypto.sign('sha256', Buffer.concat([authData, crypto.createHash('sha256').update(clientDataJSON).digest()]), { key: entry.privateKey, dsaEncoding: 'der' });
      return { id, rawId: id, type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {}, response: { authenticatorData: b64url(authData), clientDataJSON: b64url(clientDataJSON), signature: b64url(sig) } };
    },
  };
}

const makeKit = (webAuthn, storage = new MemoryStorage()) =>
  new SmartAccountKit({
    rpcUrl: RPC_URL, horizonUrl: HORIZON_URL, networkPassphrase: NETWORK,
    accountWasmHash: OZ_WASM, acceptedWasmHashes: [OZ_WASM], acceptedBirthWasmHashes: [OZ_WASM],
    webauthnVerifierAddress: VERIFIER,
    relayerUrl: `${APP}/api/relayer`, indexerUrl: `${APP}/api/smart-accounts/indexer`,
    rpId: RP_ID, rpName: 'TRAMA', allowedOrigins: [APP], storage, webAuthn,
  });

async function api(method, path, body, headers = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(`${APP}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: APP, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 5) {
      const wait = Number(res.headers.get('retry-after') || '20');
      log(`rate-limited on ${path}, waiting ${wait}s`);
      await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
      continue;
    }
    return { status: res.status, json };
  }
}

async function ok(method, path, body, headers) {
  const r = await api(method, path, body, headers);
  if (r.status >= 400) throw new Error(`${method} ${path} -> ${r.status}: ${JSON.stringify(r.json)}`);
  return r.json;
}

async function newPasskeyUser(label) {
  const authn = virtualAuthenticator();
  const kit = makeKit(authn);
  const created = await kit.createWallet('TRAMA', label, { autoSubmit: true });
  if (!created.submitResult?.success) throw new Error(`createWallet failed: ${JSON.stringify(created.submitResult)}`);
  await ok('POST', '/api/smart-accounts/register', { creationTxHash: created.submitResult.hash, contractId: created.contractId });
  return { kind: 'C', address: created.contractId, kit, authn, credentialId: created.credentialId, ruleId: 0, creationTx: created.submitResult.hash };
}

async function newClassicUser(withUsdc) {
  const kp = StellarSdk.Keypair.random();
  await ok('POST', '/api/testnet/account', { action: 'friendbot', address: kp.publicKey() });
  const trust = await ok('POST', '/api/testnet/account', { action: 'prepare_trustline', address: kp.publicKey() });
  const tx = StellarSdk.TransactionBuilder.fromXDR(trust.unsignedXdr, NETWORK);
  tx.sign(kp);
  await ok('POST', '/api/testnet/account', { action: 'submit_classic_tx', address: kp.publicKey(), signedXdr: tx.toXDR() });
  if (withUsdc) await ok('POST', '/api/testnet/account', { action: 'testnet_treasury_topup', address: kp.publicKey(), targetUsdcAmount: withUsdc });
  return { kind: 'G', address: kp.publicKey(), kp };
}

function countInvocations(inv) {
  let n = 1;
  for (const s of inv.subInvocations ?? []) n += countInvocations(s);
  return n;
}

async function signAndSubmit(slug, user, prep, extra = {}) {
  let sig;
  if (prep.signingMode === 'soroban_auth_entry') {
    const signed = [];
    for (const b64 of prep.authEntriesXdr || []) {
      const entry = StellarSdk.xdr.SorobanAuthorizationEntry.fromXDR(b64, 'base64');
      const c = entry.credentials;
      const ac = c.type === 'sorobanCredentialsAddress' ? c.address : c.type === 'sorobanCredentialsAddressV2' ? c.addressV2 : null;
      if (ac && StellarSdk.Address.fromScAddress(ac.address).toString() === user.address) {
        signed.push(await user.kit.signAuthEntry(b64, { contextRuleIds: Array(countInvocations(entry.rootInvocation)).fill(user.ruleId), expiration: prep.expirationLedger }));
      } else signed.push(b64);
    }
    sig = { funcXdr: prep.funcXdr, signedAuthEntriesXdr: signed };
  } else {
    const tx = StellarSdk.TransactionBuilder.fromXDR(prep.unsignedXdr, NETWORK);
    tx.sign(user.kp);
    sig = { signedXdr: tx.toXDR() };
  }
  return ok('POST', `/api/agreements/${slug}/tx/submit`, {
    actorAddress: user.address, ...sig, operationType: prep.operationType, prepareToken: prep.prepareToken,
    predictedContractId: prep.contractId, invocationTargetContractId: prep.invocationTargetContractId,
    adminAddress: prep.adminAddress, resolverAddress: prep.resolverAddress, pendingEvidence: prep.pendingEvidence, ...extra,
  });
}

async function act(slug, user, action, extra = {}) {
  const prep = await ok('POST', `/api/agreements/${slug}/tx/prepare`, { action, actorAddress: user.address, ...extra });
  const view = await signAndSubmit(slug, user, prep, { milestoneIndex: extra.milestoneIndex });
  const last = view.transactions[view.transactions.length - 1];
  log(`  ${action}${extra.milestoneIndex !== undefined ? `#${extra.milestoneIndex}` : ''} by ${user.kind} -> ${last?.txHash} (sponsored=${last?.feeSponsored})`);
  return { view, tx: last };
}

async function webAuthnProof(user, challengeBase64Url) {
  const a = await user.authn.startAuthentication({ optionsJSON: { challenge: challengeBase64Url, rpId: RP_ID, allowCredentials: [{ id: user.credentialId, type: 'public-key' }] } });
  return { kind: 'webauthn_p256', credentialId: a.id, authenticatorData: a.response.authenticatorData, clientDataJSON: a.response.clientDataJSON, signature: a.response.signature };
}

async function accept(slug, user) {
  const chal = await ok('GET', `/api/agreements/${slug}/accept?address=${user.address}`);
  let body;
  if (chal.challengeType === 'webauthn_p256') {
    body = { counterpartyAddress: user.address, webAuthnProof: await webAuthnProof(user, chal.challengeBase64Url), challengeIssuedAt: chal.challengeIssuedAt, challengeMac: chal.challengeMac };
  } else {
    const tx = StellarSdk.TransactionBuilder.fromXDR(chal.challengeXdr, NETWORK);
    tx.sign(user.kp);
    body = { counterpartyAddress: user.address, signedChallengeXdr: tx.toXDR() };
  }
  return ok('POST', `/api/agreements/${slug}/accept`, body);
}

async function createAgreement(initiator, role, title) {
  return ok('POST', '/api/agreements', {
    title, eventName: title.slice(0, 40), eventDate: '2026-12-27 18:30', eventLocation: 'Santiago, Chile',
    serviceScope: 'Cobertura fotográfica de evento y entrega de galería editada (Full Orbit E2E).',
    clientLabel: 'Productora E2E', providerLabel: 'Fotógrafa E2E', initiatorRole: role, initiatorAddress: initiator.address,
    clientAddress: role === 'client' ? initiator.address : undefined,
    milestone1Title: 'Check-in presencial', milestone1Description: 'Validación PIN/QR en recinto', milestone1AmountUsdc: '0.40',
    milestone2Title: 'Entrega galería final', milestone2Description: 'Sello SHA-256 de entrega', milestone2AmountUsdc: '0.60',
  });
}

async function readSac(sac, holder) {
  const tx = new StellarSdk.TransactionBuilder(new StellarSdk.Account('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', '0'), { fee: '100', networkPassphrase: NETWORK })
    .addOperation(new StellarSdk.Contract(sac).call('balance', new StellarSdk.Address(holder).toScVal())).setTimeout(30).build();
  const sim = await rpc.simulateTransaction(tx);
  return StellarSdk.rpc.Api.isSimulationSuccess(sim) && sim.result ? Number(StellarSdk.scValToNative(sim.result.retval)) / 1e7 : 0;
}

async function photographerFlow(name, client, provider, { providerInitiated, finalMode }) {
  log(`=== Scenario ${name}: client=${client.kind} provider=${provider.kind} ===`);
  const rec = { client: client.address, provider: provider.address, txs: {} };
  const created = providerInitiated
    ? await createAgreement(provider, 'provider', `FO E2E ${name} propuesta fotografa`)
    : await createAgreement(client, 'client', `FO E2E ${name} contratacion fotografia`);
  const slug = created.agreement.slug;
  rec.slug = slug;
  const accepted = await accept(slug, providerInitiated ? client : provider);
  const orgToken = providerInitiated ? accepted.organizerAccessToken : created.organizerAccessToken;
  if (!orgToken) throw new Error('organizer token missing');

  const fund = await act(slug, client, 'fund_escrow');
  rec.escrowContractId = fund.view.agreement.escrowContractId;
  rec.txs.deploy = fund.view.transactions.find((t) => t.operationType === 'deploy_escrow')?.txHash;
  rec.txs.init = fund.view.transactions.find((t) => t.operationType === 'initialize_escrow')?.txHash;
  rec.txs.fund = fund.tx.txHash;
  rec.onChainBalanceAfterFund = fund.view.guidance.inCustodyUsdc;

  // Organizer PIN reveal: via token (all) + WebAuthn challenge path for Passkey clients
  let pin;
  if (client.kind === 'C') {
    const chal = await ok('GET', `/api/agreements/${slug}/checkin-credentials?address=${client.address}`);
    const revealed = await ok('POST', `/api/agreements/${slug}/checkin-credentials`, {
      actorAddress: client.address, webAuthnProof: await webAuthnProof(client, chal.challengeBase64Url), challengeIssuedAt: chal.challengeIssuedAt, challengeMac: chal.challengeMac,
    });
    pin = revealed.organizerCheckinCredentials.pin;
    rec.passkeyPinReveal = 'OK (WebAuthn P-256 verified against live on-chain signer)';
  } else {
    const view = await ok('GET', `/api/agreements/${slug}?viewer=${client.address}`, undefined, { 'x-trama-organizer-token': orgToken });
    pin = view.organizerCheckinCredentials.pin;
  }

  rec.txs.checkin = (await act(slug, provider, 'milestone_checkin', { milestoneIndex: 0, checkinMode: 'pin', checkinCode: pin })).tx.txHash;
  rec.txs.releaseM0 = (await act(slug, client, 'milestone_approve_and_release', { milestoneIndex: 0 })).tx.txHash;
  rec.txs.evidenceM1 = (await act(slug, provider, 'milestone_evidence', { milestoneIndex: 1, summary: 'Entrega de 120 fotos editadas', deliveryUrl: 'https://galeria.example/e2e', deliverableCount: 120 })).tx.txHash;

  if (finalMode === 'two_step') {
    rec.txs.approveM1 = (await act(slug, client, 'milestone_approve', { milestoneIndex: 1 })).tx.txHash;
    const fin = await act(slug, client, 'milestone_release', { milestoneIndex: 1 });
    rec.txs.releaseM1 = fin.tx.txHash;
    rec.finalStatus = fin.view.agreement.status;
  } else if (finalMode === 'combined') {
    const fin = await act(slug, client, 'milestone_approve_and_release', { milestoneIndex: 1 });
    rec.txs.releaseM1 = fin.tx.txHash;
    rec.finalStatus = fin.view.agreement.status;
  } else if (finalMode === 'dispute') {
    rec.txs.disputeM1 = (await act(slug, client, 'milestone_dispute', { milestoneIndex: 1, disputeReason: 'Entrega incompleta E2E' })).tx.txHash;
    const resolver = { kind: 'G', address: resolverKp.publicKey(), kp: resolverKp };
    const resolved = await act(slug, resolver, 'dispute_resolve', {
      milestoneIndex: 1,
      distributions: [{ recipientAddress: client.address, amountUsdc: '0.30' }, { recipientAddress: provider.address, amountUsdc: '0.30' }],
    });
    rec.txs.resolveDisputeM1 = resolved.tx.txHash;
    rec.finalStatus = resolved.view.agreement.status;
  }
  rec.escrowBalanceFinal = await readSac(USDC_SAC, rec.escrowContractId);
  for (const u of [client, provider]) if (u.kind === 'C') rec[`xlm_${u.address.slice(0, 6)}`] = await readSac(NATIVE_SAC, u.address);
  evidence.scenarios[name] = rec;
  log(`Scenario ${name} final status=${rec.finalStatus} escrowBalance=${rec.escrowBalanceFinal}`);
  return rec;
}

async function expectStatus(label, promise, expected) {
  const r = await promise;
  const okStatus = Array.isArray(expected) ? expected.includes(r.status) : r.status === expected;
  evidence.negative[label] = { status: r.status, code: r.json?.error?.code || r.json?.code, passed: okStatus };
  log(`  [neg] ${label}: ${r.status} ${r.json?.error?.code || r.json?.code || ''} ${okStatus ? 'PASS' : 'FAIL'}`);
}

try {
  log('Creating Passkey Smart Accounts via app /api/relayer (0 XLM)...');
  const cClient = await newPasskeyUser('cliente-e2e');
  const cProvider = await newPasskeyUser('fotografa-e2e');
  log(`C_client=${cClient.address} C_provider=${cProvider.address}`);
  for (const u of [cClient]) await ok('POST', '/api/testnet/account', { action: 'testnet_treasury_topup', address: u.address, targetUsdcAmount: '3' });
  const gClient = await newClassicUser('3');
  const gProvider = await newClassicUser(null);
  evidence.accounts = { cClient: cClient.address, cProvider: cProvider.address, gClient: gClient.address, gProvider: gProvider.address, cClientCreationTx: cClient.creationTx, cProviderCreationTx: cProvider.creationTx };

  // --- Negative / security checks on the live API ---
  const negAg = await createAgreement(gClient, 'client', 'FO E2E negativos seguridad');
  await expectStatus('SEC-01 unsigned acceptance rejected', api('POST', `/api/agreements/${negAg.agreement.slug}/accept`, { counterpartyAddress: cProvider.address }), [401, 403]);
  const chalNeg = await ok('GET', `/api/agreements/${negAg.agreement.slug}/accept?address=${cProvider.address}`);
  const foreignProof = await webAuthnProof(cClient, chalNeg.challengeBase64Url); // valid P-256 sig, but key NOT a signer of cProvider
  await expectStatus('SEC-01 foreign Passkey proof rejected (not on-chain signer)', api('POST', `/api/agreements/${negAg.agreement.slug}/accept`, { counterpartyAddress: cProvider.address, webAuthnProof: foreignProof, challengeIssuedAt: chalNeg.challengeIssuedAt, challengeMac: chalNeg.challengeMac }), 403);
  await expectStatus('Relayer rejects payload without func', api('POST', '/api/relayer', { auth: [] }), 400);
  await expectStatus('Relayer rejects unsigned/unauthorized invoke', api('POST', '/api/relayer', {
    func: StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(new StellarSdk.xdr.InvokeContractArgs({ contractAddress: StellarSdk.Address.fromString(USDC_SAC).toScAddress(), functionName: 'transfer', args: [] })).toXDR('base64'), auth: [],
  }), 403);
  await expectStatus('Registry rejects non-onchain secondary credential association', api('POST', '/api/smart-accounts/register', { creationTxHash: cProvider.creationTx, contractId: cProvider.address, secondaryCredentialId: b64url(crypto.randomBytes(32)), secondaryContextRuleId: 1 }), 403);

  // --- Four interoperability scenarios (photographer flow) ---
  await photographerFlow('1_passkey_to_passkey', cClient, cProvider, { providerInitiated: true, finalMode: 'two_step' });

  const intruderCheck = evidence.scenarios['1_passkey_to_passkey'];
  await expectStatus('Intruder cannot prepare release on completed agreement', api('POST', `/api/agreements/${intruderCheck.slug}/tx/prepare`, { action: 'milestone_release', actorAddress: gProvider.address, milestoneIndex: 1 }), [403, 409]);

  await photographerFlow('2_wallet_to_passkey', gClient, cProvider, { providerInitiated: false, finalMode: 'combined' });
  await photographerFlow('3_passkey_to_wallet', cClient, gProvider, { providerInitiated: true, finalMode: 'dispute' });
  await photographerFlow('4_wallet_to_wallet', gClient, gProvider, { providerInitiated: false, finalMode: 'two_step' });

  // --- Tampered prepareToken (SEC-02) on a fresh agreement ---
  const tAg = await createAgreement(gClient, 'client', 'FO E2E token adulterado');
  await accept(tAg.agreement.slug, gProvider);
  const prep = await ok('POST', `/api/agreements/${tAg.agreement.slug}/tx/prepare`, { action: 'fund_escrow', actorAddress: gClient.address });
  const tx = StellarSdk.TransactionBuilder.fromXDR(prep.unsignedXdr, NETWORK);
  tx.sign(gClient.kp);
  await expectStatus('SEC-02 tampered prepareToken rejected', api('POST', `/api/agreements/${tAg.agreement.slug}/tx/submit`, { actorAddress: gClient.address, signedXdr: tx.toXDR(), operationType: 'fund_escrow', prepareToken: prep.prepareToken.slice(0, -4) + 'AAAA' }), 403);

  // --- Remaining funds withdrawal by non-custodial resolver (refund unreleased) ---
  const resolver = { kind: 'G', address: resolverKp.publicKey(), kp: resolverKp };
  try {
    const fundRes = await act(tAg.agreement.slug, gClient, 'fund_escrow');
    const w = await act(tAg.agreement.slug, resolver, 'withdraw_remaining_funds', { distributions: [{ recipientAddress: gClient.address, amountUsdc: '1.00' }] });
    evidence.withdrawRemaining = { slug: tAg.agreement.slug, escrow: fundRes.view.agreement.escrowContractId, fundTx: fundRes.tx.txHash, withdrawTx: w.tx.txHash, status: w.view.agreement.status, escrowBalanceFinal: await readSac(USDC_SAC, fundRes.view.agreement.escrowContractId) };
  } catch (e) {
    evidence.withdrawRemaining = { slug: tAg.agreement.slug, error: String(e.message).slice(0, 600) };
    log('withdraw_remaining_funds result:', evidence.withdrawRemaining.error);
  }

  // --- Multi-device recovery through the app (registry + relayer self-admin) ---
  log('=== Recovery: device 2 with EMPTY storage (synced passkey) ===');
  const dev2 = makeKit(cProvider.authn, new MemoryStorage());
  const c2 = await dev2.connectWallet({ credentialId: cProvider.credentialId, contractId: cProvider.address });
  evidence.recovery.syncedPasskeyEmptyStorage = c2.contractId === cProvider.address ? 'OK' : 'MISMATCH';

  log('=== Recovery: backup passkey Rule via relayer self-admin ===');
  const backupAuthn = virtualAuthenticator();
  const reg = await backupAuthn.startRegistration({ optionsJSON: { challenge: b64url(crypto.randomBytes(32)), rp: { id: RP_ID, name: 'TRAMA' } } });
  const backupSigner = createWebAuthnSigner(VERIFIER, new Uint8Array(fromB64url(reg.response.publicKey)), fromB64url(reg.id));
  const addTx = await cProvider.kit.rules.add(createDefaultContext(), 'Backup E2E', [backupSigner], new Map());
  const addRes = await cProvider.kit.signAndSubmitAdmin(addTx);
  if (!addRes.success) throw new Error(`add rule failed ${JSON.stringify(addRes)}`);
  evidence.recovery.addBackupRuleTx = addRes.hash;
  const signers = await ok('GET', `/api/smart-accounts/register?contractId=${cProvider.address}`);
  const backupRule = signers.signers.find((s) => s.credentialId === reg.id);
  evidence.recovery.backupRuleId = backupRule?.contextRuleId;
  await ok('POST', '/api/smart-accounts/register', { creationTxHash: cProvider.creationTx, contractId: cProvider.address, secondaryCredentialId: reg.id, secondaryContextRuleId: backupRule.contextRuleId });
  const lookup = await ok('GET', `/api/smart-accounts/indexer/api/lookup/${fromB64url(reg.id).toString('hex')}`);
  evidence.recovery.registryLookupBackup = { count: lookup.count, contract: lookup.contracts[0]?.contract_id, derived_address: lookup.contracts[0]?.derived_address };

  const [primaryStored] = await cProvider.kit.credentials.getForWallet();
  const dev3Storage = new MemoryStorage();
  await dev3Storage.save({
    credentialId: reg.id, publicKey: new Uint8Array(fromB64url(reg.response.publicKey)), contractId: cProvider.address, nickname: 'Backup E2E', createdAt: Date.now(),
    isPrimary: false, associationVerified: true, contextRuleId: backupRule.contextRuleId, deploymentStatus: 'deployed',
    birthWasmHash: primaryStored.birthWasmHash, creationTransactionHash: primaryStored.creationTransactionHash, creationLedger: primaryStored.creationLedger, birthConstructorArgsHash: primaryStored.birthConstructorArgsHash,
  });
  const dev3 = makeKit(backupAuthn, dev3Storage);
  await dev3.connectWallet({ credentialId: reg.id, contractId: cProvider.address, fresh: true });
  const backupTransfer = await dev3.transfer(USDC_SAC, gProvider.address, 0.05);
  if (!backupTransfer.success) throw new Error(`backup transfer failed ${JSON.stringify(backupTransfer)}`);
  evidence.recovery.backupDeviceGaslessWithdrawTx = backupTransfer.hash;

  log('=== Revocation: backup device revokes lost primary? (we revoke the backup rule from primary instead) ===');
  const removeTx = await cProvider.kit.rules.remove(backupRule.contextRuleId);
  const remRes = await cProvider.kit.signAndSubmitAdmin(removeTx);
  if (!remRes.success) throw new Error(`remove rule failed ${JSON.stringify(remRes)}`);
  evidence.recovery.revokeBackupRuleTx = remRes.hash;
  const lookupAfter = await ok('GET', `/api/smart-accounts/indexer/api/lookup/${fromB64url(reg.id).toString('hex')}`);
  evidence.recovery.registryLookupAfterRevocation = { count: lookupAfter.count };
  let revokedBlocked = false;
  try {
    const r = await dev3.transfer(USDC_SAC, gProvider.address, 0.01);
    revokedBlocked = !r.success;
  } catch {
    revokedBlocked = true;
  }
  evidence.recovery.revokedCredentialCannotSign = revokedBlocked;

  evidence.finalBalances = {
    cClientXlm: await readSac(NATIVE_SAC, cClient.address), cProviderXlm: await readSac(NATIVE_SAC, cProvider.address),
    cClientUsdc: await readSac(USDC_SAC, cClient.address), cProviderUsdc: await readSac(USDC_SAC, cProvider.address),
  };
  evidence.finishedAt = new Date().toISOString();
  evidence.exitCodeZero = true;
} catch (err) {
  evidence.fatal = String(err?.stack || err).slice(0, 3000);
  console.error(err);
  process.exitCode = 1;
} finally {
  const outPath = process.argv[3];
  if (outPath) fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
}
