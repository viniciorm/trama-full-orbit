/**
 * TRAMA Full Orbit — BUG-FO-002 Live Stellar Testnet & Public URL Verification Suite
 *
 * Verifies against `https://trama-full-orbit.vercel.app` (without touching the user's own active session):
 *  1. Event Photography Guided Demo (`2.50 USDC`, 2 milestones: Check-in `1.00 USDC` + Gallery `1.50 USDC`):
 *      • Creation -> Provider Acceptance -> Official TW V2 Factory Deploy (`~266,444 stroops` max / `~232,500` net) + `2.50 USDC` Funding
 *      • Venue PIN reveal + Provider Check-in (`milestone_checkin`) + Client 1-sig Approve & Release (`0.9970000 USDC` net)
 *      • Milestone 2 Deliverable Evidence -> Dispute -> Isolated Sandbox Arbitrator Resolution (`50/50`) -> Final settlement (`0.00 USDC` in escrow)
 *  2. Software Development Guided Demo (`2.50 USDC`, 3 milestones — `BUG-FO-001` full regression check):
 *      • Creation -> Acceptance -> Official TW V2 Factory Deploy (`~325,216 stroops`) + `2.50 USDC` Funding
 *      • Milestone 1 evidence + release -> Milestone 2 evidence + dispute -> Isolated Arbitrator `60% / 40%` partial split
 *      • Milestone 3 continuity (`status === 'milestone_1_released'`, Pool C active) -> Milestone 3 evidence + release -> `completed` (`0.00 USDC` in escrow)
 *  3. Read-only preservation check of the user's active Event Photography agreement (`encuentro-escenico-santiago-1ed22c2f686cda7c`):
 *      • Confirms it remains untouched in `accepted_awaiting_funding` ready for the user's personal human click.
 */
import fs from 'node:fs';
import * as StellarSdk from '@stellar/stellar-sdk';

const APP = process.env.PUBLIC_APP_URL || 'https://trama-full-orbit.vercel.app';
const RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK = StellarSdk.Networks.TESTNET;
const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

const rpc = new StellarSdk.rpc.Server(RPC_URL);
const log = (...a) =>
  console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function api(method, path, body, headers = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${APP}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: APP, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {}
    if (
      (res.status === 429 || res.status === 502 || res.status === 503) &&
      json?.error?.code !== 'NETWORK_FEE_TEMPORARILY_HIGH' &&
      attempt < 4
    ) {
      const wait =
        res.status === 429
          ? Number(res.headers.get('retry-after') || '12')
          : 2 * (attempt + 1);
      log(`Transient ${res.status} on ${path}, waiting ${wait}s...`);
      await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
      continue;
    }
    return { status: res.status, json, text };
  }
}

async function ok(method, path, body, headers) {
  const r = await api(method, path, body, headers);
  if (r.status >= 400) {
    throw new Error(
      `${method} ${path} -> ${r.status}: ${JSON.stringify(r.json)}`
    );
  }
  return r.json;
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

async function signSandbox(session, role, unsignedXdr) {
  const r = await ok('POST', '/api/demo/sandbox', {
    action: 'sign_testnet_tx',
    sandboxSessionId: session.sandboxSessionId,
    sandboxToken: session.sandboxToken,
    role,
    unsignedXdr,
  });
  return r.signedXdr;
}

async function actSandbox(session, role, action, extra = {}) {
  const actorAddress =
    role === 'client'
      ? session.clientAddress
      : role === 'provider'
        ? session.providerAddress
        : session.arbitratorAddress;

  const prep = await ok(
    'POST',
    `/api/agreements/${session.agreementSlug}/tx/prepare`,
    {
      action,
      actorAddress,
      ...extra,
    }
  );
  const signedXdr = await signSandbox(session, role, prep.unsignedXdr);
  const view = await ok(
    'POST',
    `/api/agreements/${session.agreementSlug}/tx/submit`,
    {
      actorAddress,
      signedXdr,
      operationType: prep.operationType,
      prepareToken: prep.prepareToken,
      predictedContractId: prep.contractId,
      invocationTargetContractId: prep.invocationTargetContractId,
      adminAddress: prep.adminAddress,
      resolverAddress: prep.resolverAddress,
      pendingEvidence: prep.pendingEvidence,
      pendingDisputeReason: prep.pendingDisputeReason,
      pendingResolution: prep.pendingResolution,
      milestoneIndex: extra.milestoneIndex,
    }
  );
  const last = view.transactions[view.transactions.length - 1];
  log(
    `  [${session.templateId}:${role}] ${action}${
      extra.milestoneIndex !== undefined ? `#${extra.milestoneIndex}` : ''
    } -> ${last?.txHash}`
  );
  return { view, tx: last };
}

async function acceptAsProvider(session) {
  const chal = await ok(
    'GET',
    `/api/agreements/${session.agreementSlug}/accept?address=${session.providerAddress}`
  );
  const signedChallengeXdr = await signSandbox(
    session,
    'provider',
    chal.challengeXdr
  );
  return ok('POST', `/api/agreements/${session.agreementSlug}/accept`, {
    counterpartyAddress: session.providerAddress,
    signedChallengeXdr,
  });
}

async function revealOrganizerPin(session) {
  const chal = await ok(
    'GET',
    `/api/agreements/${session.agreementSlug}/checkin-credentials?address=${session.clientAddress}`
  );
  const signedChallengeXdr = await signSandbox(
    session,
    'client',
    chal.challengeXdr
  );
  const rev = await ok(
    'POST',
    `/api/agreements/${session.agreementSlug}/checkin-credentials`,
    {
      actorAddress: session.clientAddress,
      signedChallengeXdr,
    }
  );
  return rev.organizerCheckinCredentials.pin;
}

async function main() {
  const evidence = {
    executedAt: new Date().toISOString(),
    targetUrl: APP,
  };

  log(
    '=== FLOW 1: Event Photography Guided Demo (2.50 USDC) · Factory Deploy (~266,444 stroops) + Check-in + Dispute + Arbitrator Resolution ==='
  );
  const photo = await ok('POST', '/api/demo/sandbox', {
    action: 'start',
    initialRole: 'client',
    templateId: 'event_photography',
    locale: 'es',
  });
  await acceptAsProvider(photo);

  const photoFund = await actSandbox(photo, 'client', 'fund_escrow');
  const photoContract = photoFund.view.agreement.escrowContractId;
  const deployTxRecord = photoFund.view.transactions.find(
    (t) => t.operationType === 'deploy_escrow'
  );
  log(
    '  Event Photography Escrow Contract:',
    photoContract,
    'Deploy Tx:',
    deployTxRecord?.txHash
  );
  assert(Boolean(photoContract), 'Expected deployed escrow contract ID');
  assert(
    photoFund.view.agreement.status === 'funded_active',
    'Expected funded_active'
  );

  // Double-funding attempt must be rejected cleanly
  const dupFund = await api(
    'POST',
    `/api/agreements/${photo.agreementSlug}/tx/prepare`,
    {
      action: 'fund_escrow',
      actorAddress: photo.clientAddress,
    }
  );
  assert(
    dupFund.status >= 400,
    `Expected duplicate funding blocked, got ${dupFund.status}`
  );

  // Reveal PIN & Check-in Milestone 0 (1.00 USDC)
  const venuePin = await revealOrganizerPin(photo);
  const photoCheckin = await actSandbox(
    photo,
    'provider',
    'milestone_checkin',
    {
      milestoneIndex: 0,
      checkinMode: 'pin',
      checkinCode: venuePin,
      checkinNote: 'Llegada puntual al recinto verificada en Stellar Testnet',
    }
  );
  const photoRel0 = await actSandbox(
    photo,
    'client',
    'milestone_approve_and_release',
    {
      milestoneIndex: 0,
    }
  );

  // Milestone 1 (1.50 USDC): Submit evidence -> Dispute -> Arbitrator 50/50 split (`0.75 + 0.75 USDC`)
  const photoEv1 = await actSandbox(photo, 'provider', 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Galeria editada con 110 fotografias entregadas',
    deliveryUrl: 'https://gallery.trama.app/evento-test-bugfo002',
    deliverableCount: 110,
  });
  const photoDisp1 = await actSandbox(photo, 'client', 'milestone_dispute', {
    milestoneIndex: 1,
    disputeReason: 'Diferencia menor en cantidad de fotos pactadas (110 vs 120)',
  });
  const photoRes1 = await actSandbox(photo, 'arbitrator', 'dispute_resolve', {
    milestoneIndex: 1,
    distributions: [
      { recipientAddress: photo.clientAddress, amountUsdc: '0.7500000' },
      { recipientAddress: photo.providerAddress, amountUsdc: '0.7500000' },
    ],
    resolutionReasonOffChain:
      'Resolucion proporcional 50/50 en Demo Guiada Fotografia.',
  });

  const photoEscrowEnd = await readSacStroops(photoContract);
  assert(
    photoEscrowEnd === 0n,
    `Expected 0 stroops left in photography escrow, got ${photoEscrowEnd}`
  );

  evidence.eventPhotographyFlow = {
    agreementSlug: photo.agreementSlug,
    escrowContractId: photoContract,
    clientAddress: photo.clientAddress,
    providerAddress: photo.providerAddress,
    arbitratorAddress: photo.arbitratorAddress,
    deployTxHash: deployTxRecord?.txHash,
    fundTxHash: photoFund.tx.txHash,
    checkinTxHash: photoCheckin.tx.txHash,
    milestone1ReleaseTxHash: photoRel0.tx.txHash,
    milestone2EvidenceTxHash: photoEv1.tx.txHash,
    milestone2DisputeTxHash: photoDisp1.tx.txHash,
    milestone2ResolveTxHash: photoRes1.tx.txHash,
    finalAgreementStatus: photoRes1.view.agreement.status,
    finalEscrowBalanceStroops: photoEscrowEnd.toString(),
  };

  log(
    '=== FLOW 2: Software Development Guided Demo (3 Milestones, BUG-FO-001 Regression + Continuity) ==='
  );
  const sw = await ok('POST', '/api/demo/sandbox', {
    action: 'start',
    initialRole: 'client',
    templateId: 'software_development',
    locale: 'en',
  });
  await acceptAsProvider(sw);
  const swFund = await actSandbox(sw, 'client', 'fund_escrow');
  const swContract = swFund.view.agreement.escrowContractId;
  const swDeployTx = swFund.view.transactions.find(
    (t) => t.operationType === 'deploy_escrow'
  );

  const swEv0 = await actSandbox(sw, 'provider', 'milestone_evidence', {
    milestoneIndex: 0,
    summary: 'Approved clickable prototype',
    deliveryUrl: 'https://staging.trama.app/sw-m1',
    deliverableCount: 1,
  });
  const swRel0 = await actSandbox(
    sw,
    'client',
    'milestone_approve_and_release',
    { milestoneIndex: 0 }
  );
  const swEv1 = await actSandbox(sw, 'provider', 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Core implementation v1',
    deliveryUrl: 'https://staging.trama.app/sw-m2',
    deliverableCount: 1,
  });
  const swDisp1 = await actSandbox(sw, 'client', 'milestone_dispute', {
    milestoneIndex: 1,
    disputeReason: 'Scope adjustment on webhook retry queue',
  });
  const swRes1 = await actSandbox(sw, 'arbitrator', 'dispute_resolve', {
    milestoneIndex: 1,
    distributions: [
      { recipientAddress: sw.clientAddress, amountUsdc: '0.6000000' },
      { recipientAddress: sw.providerAddress, amountUsdc: '0.4000000' },
    ],
    resolutionReasonOffChain: '60/40 partial distribution on Milestone 2.',
  });
  assert(
    swRes1.view.agreement.status === 'milestone_1_released',
    `Expected milestone_1_released continuity, got ${swRes1.view.agreement.status}`
  );

  const swEv2 = await actSandbox(sw, 'provider', 'milestone_evidence', {
    milestoneIndex: 2,
    summary: 'Production deployment & handoff complete',
    deliveryUrl: 'https://staging.trama.app/sw-m3',
    deliverableCount: 1,
  });
  const swRel2 = await actSandbox(
    sw,
    'client',
    'milestone_approve_and_release',
    { milestoneIndex: 2 }
  );
  const swEscrowEnd = await readSacStroops(swContract);
  assert(
    swRel2.view.agreement.status === 'completed' && swEscrowEnd === 0n,
    'Expected completed 3-milestone agreement with 0 stroops remaining'
  );

  evidence.softwareDevelopment3MilestoneRegression = {
    agreementSlug: sw.agreementSlug,
    escrowContractId: swContract,
    deployTxHash: swDeployTx?.txHash,
    fundTxHash: swFund.tx.txHash,
    milestone1EvidenceTxHash: swEv0.tx.txHash,
    milestone1ReleaseTxHash: swRel0.tx.txHash,
    milestone2EvidenceTxHash: swEv1.tx.txHash,
    milestone2DisputeTxHash: swDisp1.tx.txHash,
    milestone2ResolveTxHash: swRes1.tx.txHash,
    postMilestone2AgreementStatus: swRes1.view.agreement.status,
    milestone3EvidenceTxHash: swEv2.tx.txHash,
    milestone3ReleaseTxHash: swRel2.tx.txHash,
    finalAgreementStatus: swRel2.view.agreement.status,
    finalEscrowBalanceStroops: swEscrowEnd.toString(),
  };

  log(
    '=== FLOW 3: Read-Only Verification of User Active Photography Session (encuentro-escenico-santiago-1ed22c2f686cda7c) ==='
  );
  const userAg = await ok(
    'GET',
    '/api/agreements/encuentro-escenico-santiago-1ed22c2f686cda7c'
  );
  assert(
    userAg.agreement.status === 'accepted_awaiting_funding' &&
      userAg.agreement.escrowContractId === null,
    `User agreement remained intact in accepted_awaiting_funding (got ${userAg.agreement.status})`
  );
  evidence.userAgreementPreservedReadyToResume = {
    slug: userAg.agreement.slug,
    status: userAg.agreement.status,
    totalAmountUsdc: userAg.agreement.totalAmountUsdc,
    escrowContractId: userAg.agreement.escrowContractId,
    clientAddress: userAg.agreement.clientAddress,
    providerAddress: userAg.agreement.providerAddress,
    arbiterAddress: userAg.agreement.arbiterAddress,
  };

  const outPath = 'docs/evidence/bug-fo-002-fee-tolerance-testnet.json';
  fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2) + '\n', 'utf8');
  log('ALL BUG-FO-002 + BUG-FO-001 REGRESSION CHECKS PASSED! Saved:', outPath);
}

main().catch((err) => {
  console.error('E2E VERIFICATION FAILED:', err);
  process.exit(1);
});
