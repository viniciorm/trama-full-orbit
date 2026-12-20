import * as StellarSdk from '@stellar/stellar-sdk';

const PUBLIC_BASE_URL = (
  process.env.TRAMA_PUBLIC_VERIFY_URL || 'https://trama-stellar.vercel.app'
).replace(/\/+$/, '');

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`[PUBLIC E2E ASSERTION FAILED] ${message}`);
  }
}

async function apiJson<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<{ status: number; headers: Headers; body: T }> {
  const res = await fetch(`${PUBLIC_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let body: unknown = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = { rawText: text.slice(0, 400) };
  }
  return { status: res.status, headers: res.headers, body: body as T };
}

function signTestnetXdr(unsignedXdr: string, kp: StellarSdk.Keypair): string {
  const parsed = StellarSdk.TransactionBuilder.fromXDR(
    unsignedXdr,
    StellarSdk.Networks.TESTNET
  );
  parsed.sign(kp);
  return parsed.toXDR();
}

async function main() {
  console.log(`\n=== TRAMA Public Deployment E2E Audit: ${PUBLIC_BASE_URL} ===\n`);

  // 1. Security Headers & Zero-Secret Leak Check on Public HTML
  const homeRes = await fetch(`${PUBLIC_BASE_URL}/`, { cache: 'no-store' });
  assert(homeRes.status === 200, `Landing HTTP status expected 200, got ${homeRes.status}`);
  assert(
    homeRes.headers.get('x-content-type-options') === 'nosniff',
    'Missing X-Content-Type-Options: nosniff header'
  );
  assert(
    homeRes.headers.get('x-frame-options') === 'DENY',
    'Missing X-Frame-Options: DENY header'
  );
  const homeHtml = await homeRes.text();
  for (const forbidden of [
    'TRUSTLESS_WORK_API_KEY',
    'TRAMA_PIN_ENCRYPTION_SECRET',
    'TRAMA_TESTNET_ADMIN_SECRET',
    'POSTGRES_PASSWORD',
    'npg_',
  ]) {
    assert(
      !homeHtml.includes(forbidden),
      `Public HTML leaked sensitive token marker: ${forbidden}`
    );
  }
  console.log('[1/9] Public HTML security headers & zero-secret check PASSED');

  // 2. Reflector SEP-40 Live FX Check
  const fxRes = await apiJson<{
    fxReference?: { clpPerUsd: number; pair: string; source: string };
  }>('/api/fx');
  assert(fxRes.status === 200 && fxRes.body.fxReference, 'FX endpoint failed');
  assert(
    fxRes.body.fxReference.clpPerUsd > 500,
    `Unexpected CLP rate: ${fxRes.body.fxReference.clpPerUsd}`
  );
  console.log(
    `[2/9] Reflector SEP-40 live quote PASSED: 1 USDC = ${fxRes.body.fxReference.clpPerUsd} CLP`
  );

  // 3. Read-Only Public Demo Immutability & Privacy Check
  const demoView = await apiJson<{
    agreement: { isDemo: boolean; clientAddress: string };
    organizerCheckinCredentials: unknown;
  }>(
    '/api/agreements/feria-diseno-barrio-italia-1a0314?viewer=GBZCLBLOHODYRGPEEHKRZ2IZENB4CJURCW7GBVLGQ7IYGWPDI36J4XJL'
  );
  assert(demoView.status === 200, 'Failed to read showcase demo agreement');
  assert(demoView.body.agreement.isDemo === true, 'Demo agreement must have isDemo=true');
  assert(
    demoView.body.organizerCheckinCredentials === null,
    'Demo agreement leaked organizerCheckinCredentials!'
  );

  const demoMutate1 = await apiJson(
    '/api/agreements/feria-diseno-barrio-italia-1a0314/tx/prepare',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'milestone_approve_and_release',
        actorAddress: 'GBZCLBLOHODYRGPEEHKRZ2IZENB4CJURCW7GBVLGQ7IYGWPDI36J4XJL',
        milestoneIndex: 1,
      }),
    }
  );
  assert(
    demoMutate1.status === 403,
    `Expected 403 blocking mutation on demo agreement, got ${demoMutate1.status}`
  );

  const demoMutate2 = await apiJson(
    '/api/agreements/gala-anual-teatro-municipal-6bfe60/accept',
    {
      method: 'POST',
      body: JSON.stringify({
        providerAddress: StellarSdk.Keypair.random().publicKey(),
      }),
    }
  );
  assert(
    demoMutate2.status === 403,
    `Expected 403 blocking accept on demo agreement, got ${demoMutate2.status}`
  );
  console.log('[3/9] Demo showcase immutability & PIN privacy PASSED');

  // 4. Prepare Two Independent Client-Side Wallets via Public Testnet Helper (+ Abuse Cap Check)
  const sessionAClient = StellarSdk.Keypair.random();
  const sessionBProvider = StellarSdk.Keypair.random();
  const intruder = StellarSdk.Keypair.random();

  console.log(
    `[4/9] Preparing 2 independent Testnet sessions via public API:\n      Session A (Client):   ${sessionAClient.publicKey()}\n      Session B (Provider): ${sessionBProvider.publicKey()}`
  );

  const excessiveSwap = await apiJson('/api/testnet/account', {
    method: 'POST',
    body: JSON.stringify({
      action: 'prepare_usdc_swap',
      address: sessionAClient.publicKey(),
      targetUsdcAmount: '500',
    }),
  });
  assert(
    excessiveSwap.status === 400,
    `Expected 400 blocking 500 USDC faucet request, got ${excessiveSwap.status}`
  );

  const prepClientSwap = await apiJson<{ unsignedXdr: string }>(
    '/api/testnet/account',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'prepare_usdc_swap',
        address: sessionAClient.publicKey(),
        targetUsdcAmount: '3',
      }),
    }
  );
  assert(
    prepClientSwap.status === 200 && prepClientSwap.body.unsignedXdr,
    `Failed preparing client Testnet USDC: ${JSON.stringify(prepClientSwap.body)}`
  );
  const subClientSwap = await apiJson('/api/testnet/account', {
    method: 'POST',
    body: JSON.stringify({
      action: 'submit_classic_tx',
      address: sessionAClient.publicKey(),
      signedXdr: signTestnetXdr(prepClientSwap.body.unsignedXdr, sessionAClient),
    }),
  });
  assert(subClientSwap.status === 200, 'Failed submitting client Testnet USDC swap');

  const prepProviderTrust = await apiJson<{ unsignedXdr: string }>(
    '/api/testnet/account',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'prepare_trustline',
        address: sessionBProvider.publicKey(),
      }),
    }
  );
  assert(
    prepProviderTrust.status === 200 && prepProviderTrust.body.unsignedXdr,
    'Failed preparing provider trustline'
  );
  const subProviderTrust = await apiJson('/api/testnet/account', {
    method: 'POST',
    body: JSON.stringify({
      action: 'submit_classic_tx',
      address: sessionBProvider.publicKey(),
      signedXdr: signTestnetXdr(
        prepProviderTrust.body.unsignedXdr,
        sessionBProvider
      ),
    }),
  });
  assert(subProviderTrust.status === 200, 'Failed submitting provider trustline');

  // 5. Session A Creates Interactive Agreement in Cloud Neon PostgreSQL
  const createRes = await apiJson<{
    agreement: { slug: string; engagementId: string; isDemo: boolean };
    organizerAccessToken: string;
  }>('/api/agreements', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Cobertura Fotográfica Concierto Sinfónico — Validación Pública',
      eventName: 'Concierto Sinfónico Teatro Oriente',
      eventDate: '2026-12-30 · 20:00 hrs',
      eventLocation: 'Av. Pedro de Valdivia 099, Providencia',
      serviceScope:
        'Cobertura fotográfica completa de ensayo acústico y concierto principal, con entrega de 125 fotografías editadas en alta resolución dentro de 48 horas.',
      clientLabel: 'Producción Teatro Oriente',
      providerLabel: 'Estudio Visual Andino',
      clientAddress: sessionAClient.publicKey(),
      milestone1Title: 'Hito 1 · Check-in presencial con PIN al inicio de sala',
      milestone1Description:
        'Validación de presencia en recinto mediante código PIN de 6 dígitos.',
      milestone1AmountUsdc: '0.40',
      milestone2Title: 'Hito 2 · Entrega de 125 fotos editadas selladas SHA-256',
      milestone2Description:
        'Registro de entrega digital verificable con huella criptográfica SHA-256.',
      milestone2AmountUsdc: '0.60',
      referenceClpRate: String(fxRes.body.fxReference.clpPerUsd),
    }),
  });
  assert(
    createRes.status === 201 && createRes.body.agreement?.slug,
    `Failed creating agreement on public URL: ${JSON.stringify(createRes.body)}`
  );
  const slug = createRes.body.agreement.slug;
  const orgToken = createRes.body.organizerAccessToken;
  assert(createRes.body.agreement.isDemo === false, 'Interactive agreement must have isDemo=false');
  console.log(
    `[5/9] Session A created interactive agreement in cloud Postgres: ${slug} (${createRes.body.agreement.engagementId})`
  );

  // Self-accept blocked; Session B accepts
  const selfAccept = await apiJson(`/api/agreements/${slug}/accept`, {
    method: 'POST',
    body: JSON.stringify({ providerAddress: sessionAClient.publicKey() }),
  });
  assert(selfAccept.status === 403, 'Self-acceptance must be blocked with 403');

  const acceptRes = await apiJson<{ agreement: { status: string } }>(
    `/api/agreements/${slug}/accept`,
    {
      method: 'POST',
      body: JSON.stringify({ providerAddress: sessionBProvider.publicKey() }),
    }
  );
  assert(
    acceptRes.status === 200 &&
      acceptRes.body.agreement.status === 'accepted_awaiting_funding',
    'Session B acceptance failed'
  );

  // 6. Session A Deploys & Funds Official Trustless Work V2 Escrow via Public URL
  const prepDeploy = await apiJson<{
    unsignedXdr: string;
    operationType: string;
    contractId: string;
    invocationTargetContractId: string;
    adminAddress?: string;
    resolverAddress?: string;
    routeUsed: string;
  }>(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'fund_escrow',
      actorAddress: sessionAClient.publicKey(),
    }),
  });
  assert(
    prepDeploy.status === 200 &&
      prepDeploy.body.operationType === 'deploy_escrow' &&
      prepDeploy.body.routeUsed === 'trustless-work-sdk-v2',
    `Expected official SDK deploy_escrow, got: ${JSON.stringify(prepDeploy.body)}`
  );

  const subDeploy = await apiJson<{
    agreement: { escrowContractId: string };
  }>(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionAClient.publicKey(),
      signedXdr: signTestnetXdr(prepDeploy.body.unsignedXdr, sessionAClient),
      operationType: 'deploy_escrow',
      predictedContractId: prepDeploy.body.contractId,
      invocationTargetContractId: prepDeploy.body.invocationTargetContractId,
      adminAddress: prepDeploy.body.adminAddress,
      resolverAddress: prepDeploy.body.resolverAddress,
    }),
  });
  assert(
    subDeploy.status === 200 && subDeploy.body.agreement.escrowContractId,
    `Deploy submit failed: ${JSON.stringify(subDeploy.body)}`
  );
  const contractId = subDeploy.body.agreement.escrowContractId;

  const prepFund = await apiJson<{
    unsignedXdr: string;
    operationType: string;
  }>(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'fund_escrow',
      actorAddress: sessionAClient.publicKey(),
    }),
  });
  assert(
    prepFund.status === 200 && prepFund.body.operationType === 'fund_escrow',
    'Expected fund_escrow XDR'
  );

  const subFund = await apiJson<{
    agreement: { status: string };
  }>(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionAClient.publicKey(),
      signedXdr: signTestnetXdr(prepFund.body.unsignedXdr, sessionAClient),
      operationType: 'fund_escrow',
    }),
  });
  assert(
    subFund.status === 200 && subFund.body.agreement.status === 'funded_active',
    `Fund submit failed: ${JSON.stringify(subFund.body)}`
  );
  console.log(
    `[6/9] Official Trustless Work V2 contract deployed & funded with 1.00 USDC: ${contractId}`
  );

  // 7. PIN Privacy Check (spoofed ?viewer= blocked, authenticated token & signed challenge succeed)
  const spoofCheck = await apiJson<{ organizerCheckinCredentials: unknown }>(
    `/api/agreements/${slug}?viewer=${sessionAClient.publicKey()}`
  );
  assert(
    spoofCheck.body.organizerCheckinCredentials === null,
    'Unauthenticated ?viewer= spoof must NOT return PIN!'
  );

  const authOrganizerView = await apiJson<{
    organizerCheckinCredentials: { pin: string; qrToken: string } | null;
  }>(`/api/agreements/${slug}`, {
    headers: { 'x-trama-organizer-token': orgToken },
  });
  assert(
    authOrganizerView.body.organizerCheckinCredentials?.pin,
    'Organizer token failed to unlock encrypted PIN'
  );
  const checkinPin = authOrganizerView.body.organizerCheckinCredentials.pin;

  // Wrong PIN rejected; Session B checks in with valid PIN -> Session A 1-signature approve+release M0
  const wrongPinRes = await apiJson(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'milestone_checkin',
      actorAddress: sessionBProvider.publicKey(),
      checkinMode: 'pin',
      checkinCode: checkinPin === '999999' ? '111111' : '999999',
    }),
  });
  assert(wrongPinRes.status === 403, 'Wrong PIN must return 403');

  const prepCheckin = await apiJson<{
    unsignedXdr: string;
    operationType: string;
    pendingEvidence: unknown;
  }>(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'milestone_checkin',
      actorAddress: sessionBProvider.publicKey(),
      checkinMode: 'pin',
      checkinCode: checkinPin,
      checkinNote: 'Equipo en posición frente a escenario principal.',
    }),
  });
  assert(prepCheckin.status === 200, 'Valid PIN check-in prepare failed');

  const subCheckin = await apiJson(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionBProvider.publicKey(),
      signedXdr: signTestnetXdr(
        prepCheckin.body.unsignedXdr,
        sessionBProvider
      ),
      operationType: 'milestone_checkin',
      milestoneIndex: 0,
      pendingEvidence: prepCheckin.body.pendingEvidence,
    }),
  });
  assert(subCheckin.status === 200, 'Check-in submit failed');

  const intruderApprove = await apiJson(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'milestone_approve_and_release',
      actorAddress: intruder.publicKey(),
      milestoneIndex: 0,
    }),
  });
  assert(intruderApprove.status === 403, 'Intruder approve_and_release must return 403');

  const prepM0Release = await apiJson<{
    unsignedXdr: string;
    operationType: string;
  }>(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'milestone_approve_and_release',
      actorAddress: sessionAClient.publicKey(),
      milestoneIndex: 0,
    }),
  });
  assert(prepM0Release.status === 200, 'M0 1-signature approve+release prepare failed');

  const subM0Release = await apiJson<{
    agreement: { status: string; escrowProtocolFeeAddress: string | null };
    guidance: { inCustodyUsdc: string; releasedUsdc: string };
  }>(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionAClient.publicKey(),
      signedXdr: signTestnetXdr(prepM0Release.body.unsignedXdr, sessionAClient),
      operationType: 'milestone_approve_and_release',
      milestoneIndex: 0,
    }),
  });
  assert(
    subM0Release.status === 200 &&
      subM0Release.body.agreement.status === 'milestone_1_released' &&
      subM0Release.body.guidance.inCustodyUsdc === '0.60',
    'M0 1-signature approve+release submit failed'
  );
  console.log(
    `[7/9] Milestone 1 PIN Check-in & 1-signature 0.40 USDC release PASSED (TW fee wallet: ${subM0Release.body.agreement.escrowProtocolFeeAddress})`
  );

  // 8. Session B Milestone 2 SHA-256 Evidence -> Session A Final 1-Signature Approve + Release
  const prepM1Ev = await apiJson<{
    unsignedXdr: string;
    operationType: string;
    pendingEvidence: unknown;
  }>(`/api/agreements/${slug}/tx/prepare`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'milestone_evidence',
      actorAddress: sessionBProvider.publicKey(),
      summary:
        'Entrega final de 125 fotografías editadas en alta resolución del concierto sinfónico.',
      deliveryUrl: 'https://galeria.ejemplo.cl/teatro-oriente-sinfonico-125',
      deliverableCount: 125,
    }),
  });
  assert(prepM1Ev.status === 200, 'M1 evidence prepare failed');

  const subM1Ev = await apiJson(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionBProvider.publicKey(),
      signedXdr: signTestnetXdr(prepM1Ev.body.unsignedXdr, sessionBProvider),
      operationType: 'milestone_evidence',
      milestoneIndex: 1,
      pendingEvidence: prepM1Ev.body.pendingEvidence,
    }),
  });
  assert(subM1Ev.status === 200, 'M1 evidence submit failed');

  const prepM1Release = await apiJson<{ unsignedXdr: string }>(
    `/api/agreements/${slug}/tx/prepare`,
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'milestone_approve_and_release',
        actorAddress: sessionAClient.publicKey(),
        milestoneIndex: 1,
      }),
    }
  );
  assert(prepM1Release.status === 200, 'M1 1-signature approve+release prepare failed');

  const subM1Release = await apiJson<{
    agreement: { status: string; trustlessWorkViewerUrl: string };
    guidance: { inCustodyUsdc: string; releasedUsdc: string };
    transactions: Array<{ txHash: string; operationType: string; ledger: number }>;
  }>(`/api/agreements/${slug}/tx/submit`, {
    method: 'POST',
    body: JSON.stringify({
      actorAddress: sessionAClient.publicKey(),
      signedXdr: signTestnetXdr(prepM1Release.body.unsignedXdr, sessionAClient),
      operationType: 'milestone_approve_and_release',
      milestoneIndex: 1,
    }),
  });
  assert(
    subM1Release.status === 200 &&
      subM1Release.body.agreement.status === 'completed' &&
      subM1Release.body.guidance.inCustodyUsdc === '0.00' &&
      subM1Release.body.guidance.releasedUsdc === '1.00',
    'M1 final settlement failed'
  );
  console.log(
    `[8/9] Milestone 2 SHA-256 evidence & final 1-signature 0.60 USDC settlement PASSED (${subM1Release.body.transactions.length} receipts)`
  );

  // 9. Cross-verify Soroban RPC + Trustless Work BackOffice (scope: mine) + Rate Limit HTTP 429
  let backofficeConfirmed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const chainCheck = await apiJson<{
      onChainState: {
        balanceUsdc: string;
        officialIndexer?: {
          available: boolean;
          indexedInBackofficeMine: boolean;
          eventsCount: number;
        };
      };
    }>(`/api/agreements/${slug}/onchain`);
    assert(chainCheck.status === 200, 'Live onchain endpoint failed');
    assert(
      chainCheck.body.onChainState.balanceUsdc === '0.00',
      `Expected 0.00 USDC final Soroban balance, got ${chainCheck.body.onChainState.balanceUsdc}`
    );
    if (chainCheck.body.onChainState.officialIndexer?.indexedInBackofficeMine) {
      backofficeConfirmed = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  assert(
    backofficeConfirmed,
    'Expected deployed public agreement to appear in Trustless Work BackOffice (scope: mine)'
  );

  // Trigger HTTP 429 rate-limit check on /api/testnet/account
  let saw429 = false;
  let retryAfterHeader: string | null = null;
  for (let i = 0; i < 12; i++) {
    const burst = await apiJson('/api/testnet/account', {
      method: 'POST',
      body: JSON.stringify({ action: 'unknown_noop' }),
    });
    if (burst.status === 429) {
      saw429 = true;
      retryAfterHeader = burst.headers.get('retry-after');
      break;
    }
  }
  assert(saw429, 'Expected burst requests to trigger HTTP 429 RATE_LIMITED');
  console.log(
    `[9/9] BackOffice scope=mine attribution & HTTP 429 rate-limit (Retry-After=${retryAfterHeader}s) PASSED!\n`
  );

  console.log(
    JSON.stringify(
      {
        publicUrl: `${PUBLIC_BASE_URL}/acuerdos/${slug}`,
        slug,
        contractId,
        viewerUrl: subM1Release.body.agreement.trustlessWorkViewerUrl,
        clientAddress: sessionAClient.publicKey(),
        providerAddress: sessionBProvider.publicKey(),
        transactions: subM1Release.body.transactions,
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
