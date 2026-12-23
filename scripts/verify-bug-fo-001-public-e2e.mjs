/**
 * TRAMA Full Orbit — BUG-FO-001 Live Stellar Testnet & Public URL Verification Suite
 *
 * Verifies against the live public deployment (`https://trama-full-orbit.vercel.app` by default):
 *  - Session 1 (`software_development`, 3 milestones):
 *      • Isolated per-session `arbitratorAddress` (`roles.dispute_resolvers` on-chain)
 *      • M1 normal evidence + 1-sig approve & release
 *      • M2 Provider-initiated dispute -> security checks (Client 403, invalid split 400, 3rd-party recipient 403)
 *      • M2 Arbitrator resolution with Option C Partial Split (`60% Client / 40% Provider`) + off-chain rationale
 *      • Post-resolution 3-milestone continuity (`status === 'milestone_1_released'`, Pool C preserved)
 *      • M3 Provider SHA-256 evidence + Client 1-sig approve & release -> `completed`, `0.00 USDC` in escrow!
 *  - Session 2 (`technical_services`, 3 milestones):
 *      • M1 Client-initiated dispute -> Arbitrator Option A (`100% Full Refund to Client`)
 *      • M2 evidence + Client-initiated dispute -> Arbitrator Option B (`100% Full Payout to Provider`)
 *      • Cross-session security check: Session 1 token/arbitrator rejected `403` on Session 2!
 *      • M3 normal completion -> `0.00 USDC` remaining on-chain!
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
    if ((res.status === 429 || res.status === 502 || res.status === 503) && attempt < 4) {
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

async function main() {
  const evidence = {
    executedAt: new Date().toISOString(),
    targetUrl: APP,
  };

  log('=== SESSION 1: Software Development (3 Milestones) · Provider Dispute + Option C Partial Split (60/40) + M3 Continuity ===');
  const s1 = await ok('POST', '/api/demo/sandbox', {
    action: 'start',
    initialRole: 'client',
    templateId: 'software_development',
    locale: 'en',
  });
  assert(
    s1.arbitratorAddress &&
      s1.arbitratorAddress !== s1.clientAddress &&
      s1.arbitratorAddress !== s1.providerAddress,
    'Expected distinct session-isolated arbitratorAddress'
  );
  assert(
    !/\"S[A-Z2-7]{55}\"/.test(JSON.stringify(s1)),
    'Zero secret keys allowed in sandbox payload'
  );

  await acceptAsProvider(s1);
  const s1Fund = await actSandbox(s1, 'client', 'fund_escrow');
  const s1Contract = s1Fund.view.agreement.escrowContractId;
  const s1M0Usdc = s1Fund.view.milestones[0].amountUsdc;
  const s1M1Usdc = s1Fund.view.milestones[1].amountUsdc;
  const s1M2Usdc = s1Fund.view.milestones[2].amountUsdc;

  // M1 (index 0): normal delivery + 1-sig release
  const s1Ev0 = await actSandbox(s1, 'provider', 'milestone_evidence', {
    milestoneIndex: 0,
    summary: 'Interactive Figma + Next.js prototype approved',
    deliveryUrl: 'https://staging.trama.app/proto-v1',
    deliverableCount: 1,
  });
  const s1Rel0 = await actSandbox(
    s1,
    'client',
    'milestone_approve_and_release',
    { milestoneIndex: 0 }
  );

  // M2 (index 1): Provider submits evidence then Provider initiates dispute!
  const s1Ev1 = await actSandbox(s1, 'provider', 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Staging build delivered with partial third-party webhook integration',
    deliveryUrl: 'https://staging.trama.app/build-rc1',
    deliverableCount: 1,
  });
  const s1Disp1 = await actSandbox(s1, 'provider', 'milestone_dispute', {
    milestoneIndex: 1,
    disputeReason: 'Provider requests mediation on partial staging scope delivery',
  });
  assert(
    s1Disp1.view.agreement.status === 'disputed' &&
      s1Disp1.view.milestones[1].status === 'disputed',
    'Expected M2 in disputed state'
  );

  // Security Checks on Session 1:
  // A) Client attempting to prepare `dispute_resolve` -> 403
  const unauthClientResolve = await api(
    'POST',
    `/api/agreements/${s1.agreementSlug}/tx/prepare`,
    {
      action: 'dispute_resolve',
      actorAddress: s1.clientAddress,
      milestoneIndex: 1,
      distributions: [
        { recipientAddress: s1.clientAddress, amountUsdc: s1M1Usdc },
      ],
    }
  );
  assert(
    unauthClientResolve.status === 403,
    `Expected 403 on unauthorized client resolve, got ${unauthClientResolve.status}`
  );

  // B) Arbitrator attempting to divert funds to an external 3rd-party wallet -> 403
  const attackerAddr = StellarSdk.Keypair.random().publicKey();
  const divertAttempt = await api(
    'POST',
    `/api/agreements/${s1.agreementSlug}/tx/prepare`,
    {
      action: 'dispute_resolve',
      actorAddress: s1.arbitratorAddress,
      milestoneIndex: 1,
      distributions: [{ recipientAddress: attackerAddr, amountUsdc: s1M1Usdc }],
    }
  );
  assert(
    divertAttempt.status === 403,
    `Expected 403 on 3rd-party diversion, got ${divertAttempt.status}`
  );

  // C) Arbitrator attempting invalid sum (under-allocation) -> 400
  const invalidSumAttempt = await api(
    'POST',
    `/api/agreements/${s1.agreementSlug}/tx/prepare`,
    {
      action: 'dispute_resolve',
      actorAddress: s1.arbitratorAddress,
      milestoneIndex: 1,
      distributions: [
        { recipientAddress: s1.clientAddress, amountUsdc: '0.10' },
      ],
    }
  );
  assert(
    invalidSumAttempt.status === 400,
    `Expected 400 on invalid sum, got ${invalidSumAttempt.status}`
  );

  // Compute exact 60% Client / 40% Provider stroop split for M2 (`s1M1Usdc`)
  const m1TotalStroops = BigInt(Math.round(Number(s1M1Usdc) * 1e7));
  const m1ClientStroops = (m1TotalStroops * 60n) / 100n;
  const m1ProviderStroops = m1TotalStroops - m1ClientStroops;
  const fmtExact = (st) => {
    const w = st / 10_000_000n;
    const f = (st % 10_000_000n).toString().padStart(7, '0').replace(/0+$/, '');
    return f.length <= 2 ? `${w}.${f.padEnd(2, '0')}` : `${w}.${f}`;
  };

  const clientPreResolveStroops = await readSacStroops(s1.clientAddress);
  const providerPreResolveStroops = await readSacStroops(s1.providerAddress);

  // Arbitrator resolves M2 with Option C 60% / 40% Split!
  const s1Res1 = await actSandbox(s1, 'arbitrator', 'dispute_resolve', {
    milestoneIndex: 1,
    distributions: [
      { recipientAddress: s1.clientAddress, amountUsdc: fmtExact(m1ClientStroops) },
      {
        recipientAddress: s1.providerAddress,
        amountUsdc: fmtExact(m1ProviderStroops),
      },
    ],
    resolutionReasonOffChain:
      '60% refunded to client for pending webhook scope; 40% paid to provider for completed staging UI (off-chain rationale).',
  });

  const clientPostResolveStroops = await readSacStroops(s1.clientAddress);
  const providerPostResolveStroops = await readSacStroops(s1.providerAddress);
  const expectedClientDelta = m1ClientStroops - (m1ClientStroops * 30n) / 10_000n;
  const expectedProviderDelta =
    m1ProviderStroops - (m1ProviderStroops * 30n) / 10_000n;

  assert(
    clientPostResolveStroops - clientPreResolveStroops === expectedClientDelta,
    `Client net delta mismatch: got ${
      clientPostResolveStroops - clientPreResolveStroops
    }, expected ${expectedClientDelta}`
  );
  assert(
    providerPostResolveStroops - providerPreResolveStroops ===
      expectedProviderDelta,
    `Provider net delta mismatch: got ${
      providerPostResolveStroops - providerPreResolveStroops
    }, expected ${expectedProviderDelta}`
  );

  // Continuity check: Agreement MUST return to `'milestone_1_released'` so Milestone 3 proceeds!
  assert(
    s1Res1.view.agreement.status === 'milestone_1_released',
    `Expected status='milestone_1_released' after intermediate M2 resolution, got ${s1Res1.view.agreement.status}`
  );
  assert(
    s1Res1.view.guidance.inCustodyUsdc === s1M2Usdc,
    `Expected inCustodyUsdc=${s1M2Usdc}, got ${s1Res1.view.guidance.inCustodyUsdc}`
  );

  // M3 (index 2): Provider delivers & Client approves+releases -> agreement reaches `completed`!
  const s1Ev2 = await actSandbox(s1, 'provider', 'milestone_evidence', {
    milestoneIndex: 2,
    summary: 'Final production repository, tests, and deployment handover complete',
    deliveryUrl: 'https://github.com/example/booking-portal-final',
    deliverableCount: 1,
  });
  const s1Rel2 = await actSandbox(
    s1,
    'client',
    'milestone_approve_and_release',
    { milestoneIndex: 2 }
  );
  const s1EscrowEndStroops = await readSacStroops(s1Contract);
  assert(
    s1Rel2.view.agreement.status === 'completed' && s1EscrowEndStroops === 0n,
    `Expected completed & 0 stroops left in escrow, got ${s1Rel2.view.agreement.status} / ${s1EscrowEndStroops}`
  );

  evidence.session1SoftwareDevPartialSplitAndContinuity = {
    slug: s1.agreementSlug,
    escrowContractId: s1Contract,
    clientAddress: s1.clientAddress,
    providerAddress: s1.providerAddress,
    isolatedArbitratorAddress: s1.arbitratorAddress,
    milestone2GrossUsdc: s1M1Usdc,
    optionCPartialSplit: {
      clientGrossUsdc: fmtExact(m1ClientStroops),
      clientNetStroopsReceivedOnChain: expectedClientDelta.toString(),
      providerGrossUsdc: fmtExact(m1ProviderStroops),
      providerNetStroopsReceivedOnChain: expectedProviderDelta.toString(),
    },
    securityChecks: {
      unauthorizedClientResolveStatus: unauthClientResolve.status,
      thirdPartyDiversionStatus: divertAttempt.status,
      invalidSumStatus: invalidSumAttempt.status,
    },
    finalStatusAfterMilestone3: s1Rel2.view.agreement.status,
    finalOnChainEscrowStroops: s1EscrowEndStroops.toString(),
    txs: {
      fund: s1Fund.tx?.txHash,
      evidence1: s1Ev0.tx?.txHash,
      release1: s1Rel0.tx?.txHash,
      evidence2: s1Ev1.tx?.txHash,
      providerDispute2: s1Disp1.tx?.txHash,
      arbitratorPartialResolve2: s1Res1.tx?.txHash,
      evidence3: s1Ev2.tx?.txHash,
      release3: s1Rel2.tx?.txHash,
    },
  };

  log('=== SESSION 2: Technical Services (3 Milestones) · Option A (100% Client Refund) + Option B (100% Provider Payout) + Cross-Session Isolation ===');
  const s2 = await ok('POST', '/api/demo/sandbox', {
    action: 'start',
    initialRole: 'client',
    templateId: 'technical_services',
    locale: 'es',
  });
  assert(
    s2.arbitratorAddress !== s1.arbitratorAddress,
    'Session 2 must have a distinct isolated arbitratorAddress from Session 1'
  );

  await acceptAsProvider(s2);
  const s2Fund = await actSandbox(s2, 'client', 'fund_escrow');
  const s2Contract = s2Fund.view.agreement.escrowContractId;
  const s2M0Usdc = s2Fund.view.milestones[0].amountUsdc;
  const s2M1Usdc = s2Fund.view.milestones[1].amountUsdc;

  // M1 (index 0): Client initiates dispute -> Arbitrator executes Option A (100% Full Refund to Client)!
  const s2Disp0 = await actSandbox(s2, 'client', 'milestone_dispute', {
    milestoneIndex: 0,
    disputeReason: 'Visita tecnica no realizada en la fecha programada',
  });

  // Cross-session attack check: Session 1 Arbitrator trying to prepare/sign on Session 2 -> MUST fail 403!
  const crossSessionPrep = await api(
    'POST',
    `/api/agreements/${s2.agreementSlug}/tx/prepare`,
    {
      action: 'dispute_resolve',
      actorAddress: s1.arbitratorAddress,
      milestoneIndex: 0,
      distributions: [
        { recipientAddress: s2.clientAddress, amountUsdc: s2M0Usdc },
      ],
    }
  );
  assert(
    crossSessionPrep.status === 403,
    `Expected 403 on cross-session arbitrator attempt, got ${crossSessionPrep.status}`
  );

  const s2ClientBeforeOptA = await readSacStroops(s2.clientAddress);
  const s2Res0OptA = await actSandbox(s2, 'arbitrator', 'dispute_resolve', {
    milestoneIndex: 0,
    distributions: [
      { recipientAddress: s2.clientAddress, amountUsdc: s2M0Usdc },
    ],
    resolutionReasonOffChain:
      'Opción A: Devolución del 100% del Hito 1 al contratante por inasistencia a visita inicial.',
  });
  const s2ClientAfterOptA = await readSacStroops(s2.clientAddress);
  const s2M0Stroops = BigInt(Math.round(Number(s2M0Usdc) * 1e7));
  const expectedOptARefund = s2M0Stroops - (s2M0Stroops * 30n) / 10_000n;
  assert(
    s2ClientAfterOptA - s2ClientBeforeOptA === expectedOptARefund,
    `Option A refund delta mismatch: got ${
      s2ClientAfterOptA - s2ClientBeforeOptA
    }, expected ${expectedOptARefund}`
  );

  // M2 (index 1): Provider submits evidence -> Client disputes -> Arbitrator executes Option B (100% Full Payout to Provider)!
  const s2Ev1 = await actSandbox(s2, 'provider', 'milestone_evidence', {
    milestoneIndex: 1,
    summary: 'Instalación eléctrica ejecutada conforme a norma técnica SEC',
    deliveryUrl: 'https://entrega.trama.app/acta-instalacion-sec',
    deliverableCount: 1,
  });
  const s2Disp1 = await actSandbox(s2, 'client', 'milestone_dispute', {
    milestoneIndex: 1,
    disputeReason: 'Revision arbitral de alcance de instalacion ejecutada',
  });

  const s2ProviderBeforeOptB = await readSacStroops(s2.providerAddress);
  const s2Res1OptB = await actSandbox(s2, 'arbitrator', 'dispute_resolve', {
    milestoneIndex: 1,
    distributions: [
      { recipientAddress: s2.providerAddress, amountUsdc: s2M1Usdc },
    ],
    resolutionReasonOffChain:
      'Opción B: Pago del 100% del Hito 2 al prestador tras verificar evidencia de ejecución completa.',
  });
  const s2ProviderAfterOptB = await readSacStroops(s2.providerAddress);
  const s2M1Stroops = BigInt(Math.round(Number(s2M1Usdc) * 1e7));
  const expectedOptBPayout = s2M1Stroops - (s2M1Stroops * 30n) / 10_000n;
  assert(
    s2ProviderAfterOptB - s2ProviderBeforeOptB === expectedOptBPayout,
    `Option B payout delta mismatch: got ${
      s2ProviderAfterOptB - s2ProviderBeforeOptB
    }, expected ${expectedOptBPayout}`
  );

  // M3 (index 2): Normal completion!
  const s2Ev2 = await actSandbox(s2, 'provider', 'milestone_evidence', {
    milestoneIndex: 2,
    summary: 'Acta final de recepción conforme firmada en terreno',
    deliveryUrl: 'https://entrega.trama.app/recepcion-final',
    deliverableCount: 1,
  });
  const s2Rel2 = await actSandbox(
    s2,
    'client',
    'milestone_approve_and_release',
    { milestoneIndex: 2 }
  );
  const s2EscrowEndStroops = await readSacStroops(s2Contract);
  assert(
    s2Rel2.view.agreement.status === 'completed' && s2EscrowEndStroops === 0n,
    `Expected Session 2 completed & 0 stroops left, got ${s2Rel2.view.agreement.status} / ${s2EscrowEndStroops}`
  );

  evidence.session2TechnicalServicesFullRefundAndFullPayout = {
    slug: s2.agreementSlug,
    escrowContractId: s2Contract,
    clientAddress: s2.clientAddress,
    providerAddress: s2.providerAddress,
    isolatedArbitratorAddress: s2.arbitratorAddress,
    crossSessionAttackBlockedStatus: crossSessionPrep.status,
    optionAFullClientRefund: {
      milestone1GrossUsdc: s2M0Usdc,
      clientNetStroopsRefundedOnChain: expectedOptARefund.toString(),
      disputeTxHash: s2Disp0.tx?.txHash,
      resolveTxHash: s2Res0OptA.tx?.txHash,
    },
    optionBFullProviderPayout: {
      milestone2GrossUsdc: s2M1Usdc,
      providerNetStroopsPaidOnChain: expectedOptBPayout.toString(),
      evidenceTxHash: s2Ev1.tx?.txHash,
      disputeTxHash: s2Disp1.tx?.txHash,
      resolveTxHash: s2Res1OptB.tx?.txHash,
    },
    milestone3Completion: {
      evidenceTxHash: s2Ev2.tx?.txHash,
      releaseTxHash: s2Rel2.tx?.txHash,
      finalStatus: s2Rel2.view.agreement.status,
      finalOnChainEscrowStroops: s2EscrowEndStroops.toString(),
    },
  };

  fs.writeFileSync(
    'docs/evidence/bug-fo-001-dispute-resolution-testnet.json',
    JSON.stringify(evidence, null, 2) + '\n',
    'utf8'
  );
  log('SUCCESS — BUG-FO-001 Option A, Option B, Option C, 3-Milestone Continuity & Security Isolation verified on live Stellar Testnet!');
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
