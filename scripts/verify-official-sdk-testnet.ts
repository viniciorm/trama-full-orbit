import 'dotenv/config';
import * as StellarSdk from '@stellar/stellar-sdk';
import { count } from 'drizzle-orm';
import { agreementService } from '../src/core/services/agreement-service';
import { escrowPortAdapter } from '../src/adapters/escrow/hybrid-trustless-work-adapter';
import { reflectorFxAdapter } from '../src/adapters/fx/reflector-sep40-adapter';
import {
  buildEnableUsdcTrustlineXdr,
  buildTestnetDexUsdcSwapXdr,
  fundTestnetAccountWithFriendbot,
  inspectTestnetAccount,
  submitClassicHorizonTx,
} from '../src/adapters/stellar/testnet-account-helper';
import { db, pool } from '../src/db';
import { agreements, escrowTransactions } from '../src/db/schema';

const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  StellarSdk.Networks.TESTNET;

function signXdrWithWallet(
  unsignedXdr: string,
  kp: StellarSdk.Keypair
): string {
  const tx = StellarSdk.TransactionBuilder.fromXDR(
    unsignedXdr,
    NETWORK_PASSPHRASE
  );
  tx.sign(kp);
  return tx.toXDR();
}

async function waitForBackofficeMineIndexing(contractId: string) {
  let latest = await escrowPortAdapter.getOnChainEscrowState(contractId);
  for (let attempt = 0; attempt < 8; attempt++) {
    if (latest.officialIndexer?.indexedInBackofficeMine) {
      return latest;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
    latest = await escrowPortAdapter.getOnChainEscrowState(contractId);
  }
  return latest;
}

async function main() {
  console.log(
    '=== TRAMA · Verificación Oficial Híbrida (@trustless-work/escrow-js + Soroban RPC) ==='
  );

  if (!escrowPortAdapter.isOfficialSdkConfigured()) {
    throw new Error(
      'TRUSTLESS_WORK_API_KEY no está configurada en .env. Guárdala en .env (sin exponerla en logs ni código) antes de ejecutar verify:sdk-testnet.'
    );
  }

  const [beforeAgreements] = await db.select({ value: count() }).from(agreements);
  const [beforeTxs] = await db
    .select({ value: count() })
    .from(escrowTransactions);
  console.log(
    `0. Registros históricos preservados antes de la prueba -> acuerdos=${beforeAgreements.value} | recibos=${beforeTxs.value}`
  );

  // 1. Live read-only FX reference from Reflector SEP-40
  const fx = await reflectorFxAdapter.getUsdToClpReference();
  console.log(
    '1. Reflector SEP-40 FX Pulse (USD/CLP):',
    fx ? `1 USDC ≈ $${fx.clpPerUsd} CLP` : 'No disponible'
  );

  // 2. Provision two independent non-custodial Stellar Testnet wallets (Session A & Session B) + Intruder wallet
  const clientWallet = StellarSdk.Keypair.random();
  const photographerWallet = StellarSdk.Keypair.random();
  const intruderWallet = StellarSdk.Keypair.random();

  console.log('2. Sesiones independientes en Stellar Testnet:');
  console.log('   Contratante (Sesión A):', clientWallet.publicKey());
  console.log('   Fotógrafo   (Sesión B):', photographerWallet.publicKey());

  await Promise.all([
    fundTestnetAccountWithFriendbot(clientWallet.publicKey()),
    fundTestnetAccountWithFriendbot(photographerWallet.publicKey()),
  ]);

  const [clientSwapXdr, photoTrustXdr] = await Promise.all([
    buildTestnetDexUsdcSwapXdr(clientWallet.publicKey(), '3.00'),
    buildEnableUsdcTrustlineXdr(photographerWallet.publicKey()),
  ]);

  await Promise.all([
    submitClassicHorizonTx(signXdrWithWallet(clientSwapXdr, clientWallet)),
    submitClassicHorizonTx(signXdrWithWallet(photoTrustXdr, photographerWallet)),
  ]);

  const clientBefore = await inspectTestnetAccount(clientWallet.publicKey());
  const photoBefore = await inspectTestnetAccount(photographerWallet.publicKey());
  console.log(
    `   Saldos iniciales -> Contratante: ${clientBefore.usdcBalance} USDC | Fotógrafo: ${photoBefore.usdcBalance} USDC`
  );

  // 3. Session A creates Agreement #1 (Full lifecycle via @trustless-work/escrow-js)
  const created = await agreementService.createAgreement({
    title: 'Cobertura Fotográfica Escénica — Encuentro GAM',
    eventName: 'Encuentro Escénico GAM',
    eventDate: '2026-12-27 · 18:30 a 22:30 hrs',
    eventLocation: 'Centro Gabriela Mistral, Santiago',
    serviceScope:
      'Cobertura fotográfica oficial de estreno escénico, registro de ensayo técnico y entrega de 130 fotografías editadas en alta resolución.',
    clientLabel: 'Producción Escénica GAM',
    providerLabel: 'Martín Vera · Fotógrafo Escénico',
    clientAddress: clientWallet.publicKey(),
    milestone1Title: 'Hito 1 · Check-in presencial con QR/PIN en sala',
    milestone1Description:
      'Validación presencial en sala antes del inicio de función.',
    milestone1AmountUsdc: '0.40',
    milestone2Title: 'Hito 2 · Entrega de 130 fotos editadas (Sello SHA-256)',
    milestone2Description:
      'Registro verificable de galería final con compromiso criptográfico SHA-256.',
    milestone2AmountUsdc: '0.60',
    referenceClpRate: fx ? String(fx.clpPerUsd) : undefined,
  });

  const slug = created.agreement.slug;
  console.log(
    `3. Acuerdo creado -> slug=${slug} | engagementId=${created.agreement.engagementId} | modo=${created.agreement.escrowIntegrationMode}`
  );

  // 4. Session B accepts agreement
  await agreementService.acceptAgreement(slug, photographerWallet.publicKey());
  console.log('4. Prestador aceptó condiciones desde Sesión B.');

  // 5A. Step 1/2: Deploy via @trustless-work/escrow-js Factory (`X-TW-Platform: trama`) signed by Session A
  console.log(
    '5A. Desplegando contrato mediante @trustless-work/escrow-js (Factory V2 + X-TW-Platform: trama)...'
  );
  const prepDeploy = await agreementService.prepareFundingTransaction(
    slug,
    clientWallet.publicKey()
  );
  if (prepDeploy.operationType !== 'deploy_escrow') {
    throw new Error(
      `Se esperaba operationType=deploy_escrow por ruta SDK oficial, se obtuvo ${prepDeploy.operationType}`
    );
  }
  const afterDeploy = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepDeploy.unsignedXdr, clientWallet),
    operationType: 'deploy_escrow',
    predictedContractId: prepDeploy.contractId,
    invocationTargetContractId: prepDeploy.invocationTargetContractId,
    adminAddress: prepDeploy.adminAddress,
    resolverAddress: prepDeploy.resolverAddress,
  });
  console.log(
    `   ✓ Contrato desplegado vía SDK oficial: ${afterDeploy.agreement.escrowContractId}`
  );
  console.log(
    `   ✓ Trustless Work Viewer URL: ${afterDeploy.agreement.trustlessWorkViewerUrl}`
  );

  // 5B. Step 2/2: Fund 1.00 USDC via @trustless-work/escrow-js signed by Session A
  console.log('5B. Depositando 1.00 USDC vía @trustless-work/escrow-js...');
  const prepFund = await agreementService.prepareFundingTransaction(
    slug,
    clientWallet.publicKey()
  );
  const funded = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepFund.unsignedXdr, clientWallet),
    operationType: 'fund_escrow',
  });
  console.log(
    `   ✓ Escrow fondeado! enCustodia=${funded.guidance.inCustodyUsdc} USDC`
  );

  // 6. Session B checks in on Milestone 0 via QR token (`changeMilestoneStatus` via SDK)
  const qrToken = funded.organizerCheckinCredentials!.qrToken;
  console.log('6. Fotógrafo realiza Check-in presencial (Hito 1) vía SDK...');
  const prepCheckin = await agreementService.prepareCheckinTransaction({
    slug,
    actorAddress: photographerWallet.publicKey(),
    mode: 'qr',
    codeValue: qrToken,
    checkinNote: 'Check-in confirmado en acceso técnico Sala A1.',
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepCheckin.unsignedXdr, photographerWallet),
    operationType: 'milestone_checkin',
    milestoneIndex: 0,
    pendingEvidence: prepCheckin.pendingEvidence,
  });

  // 7-8. Combined 1-Signature Action: Session A approves & releases Milestone 0 (`approveAndReleaseMilestones` via SDK)
  console.log(
    '7-8. Contratante ejecuta acción combinada Aprobar y Liberar Hito 1 (0.40 USDC en 1 firma)...'
  );
  const prepCombined0 =
    await agreementService.prepareApproveAndReleaseTransaction({
      slug,
      actorAddress: clientWallet.publicKey(),
      milestoneIndex: 0,
    });
  console.log(
    '   ✓ Destinatario oficial de comisión Trustless Work extraído del XDR:',
    prepCombined0.extractedProtocolFeeAddress
  );
  const afterM0 = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepCombined0.unsignedXdr, clientWallet),
    operationType: 'milestone_approve_and_release',
    milestoneIndex: 0,
  });
  console.log(
    `   ✓ Hito 1 aprobado y liberado en 1 tx! liberado=${afterM0.guidance.releasedUsdc} USDC | netoPrestador=${afterM0.milestones[0].releasedNetAmountUsdc} USDC | enCustodia=${afterM0.guidance.inCustodyUsdc} USDC`
  );

  // Verify security guards: duplicate release blocked & unauthorized intruder blocked
  let duplicateBlocked = false;
  try {
    await agreementService.prepareReleaseTransaction({
      slug,
      actorAddress: clientWallet.publicKey(),
      milestoneIndex: 0,
    });
  } catch {
    duplicateBlocked = true;
  }
  if (!duplicateBlocked) {
    throw new Error('Fallo de seguridad: no se bloqueó liberación duplicada.');
  }

  let intruderBlocked = false;
  try {
    await agreementService.prepareDeliverableEvidenceTransaction({
      slug,
      actorAddress: intruderWallet.publicKey(),
      summary: 'Intento no autorizado',
      deliveryUrl: 'https://intruso.cl',
      deliverableCount: 10,
    });
  } catch {
    intruderBlocked = true;
  }
  if (!intruderBlocked) {
    throw new Error('Fallo de seguridad: no se bloqueó actor no autorizado.');
  }
  console.log('   ✓ Guardias anti-duplicado y anti-intruso verificadas.');

  // 9. Session B submits Milestone 1 deliverable evidence (`SHA-256` commitment via SDK)
  console.log('9. Fotógrafo sella evidencia SHA-256 del Hito 2 vía SDK...');
  const prepEv1 = await agreementService.prepareDeliverableEvidenceTransaction({
    slug,
    actorAddress: photographerWallet.publicKey(),
    summary:
      'Entrega de 134 fotografías editadas en alta resolución (función principal y backstage).',
    deliveryUrl: 'https://galeria.trama.cl/encuentro-gam-134-fotos',
    deliverableCount: 134,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepEv1.unsignedXdr, photographerWallet),
    operationType: 'milestone_evidence',
    milestoneIndex: 1,
    pendingEvidence: prepEv1.pendingEvidence,
  });

  // 10. Session A approves & releases Milestone 1 via classic 2-step SDK flow to validate both paths on Testnet
  console.log(
    '10. Contratante aprueba y libera Hito 2 (0.60 USDC) vía SDK...'
  );
  const prepApp1 = await agreementService.prepareApproveTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 1,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepApp1.unsignedXdr, clientWallet),
    operationType: 'milestone_approve',
    milestoneIndex: 1,
  });

  const prepRel1 = await agreementService.prepareReleaseTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 1,
  });
  const completedView = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepRel1.unsignedXdr, clientWallet),
    operationType: 'milestone_release',
    milestoneIndex: 1,
  });

  // 11. Verify both independent Soroban RPC state AND BackOffice association (`scope: "mine"`)
  const completedChainAndBackoffice = await waitForBackofficeMineIndexing(
    completedView.agreement.escrowContractId!
  );
  const photoAfter = await inspectTestnetAccount(photographerWallet.publicKey());

  console.log('\n=== ACUERDO #1 COMPLETADO VÍA @trustless-work/escrow-js ===');
  console.log('Slug:                       ', completedView.agreement.slug);
  console.log('Engagement ID:              ', completedView.agreement.engagementId);
  console.log('Escrow Contract ID:         ', completedView.agreement.escrowContractId);
  console.log('Trustless Work Viewer URL:  ', completedView.agreement.trustlessWorkViewerUrl);
  console.log('Destinatario oficial fee TW:', completedView.agreement.escrowProtocolFeeAddress);
  console.log('Saldo contrato Soroban RPC: ', completedChainAndBackoffice.balanceUsdc, 'USDC');
  console.log('Saldo neto Fotógrafo:       ', photoAfter.usdcBalance, 'USDC');
  console.log(
    'Asociado en BackOffice mine:',
    completedChainAndBackoffice.officialIndexer?.indexedInBackofficeMine
  );
  console.log(
    'Eventos en indexador TW:    ',
    completedChainAndBackoffice.officialIndexer?.eventsCount
  );
  for (const tx of completedView.transactions) {
    console.log(
      `  - [${tx.operationType}] via=${tx.routeUsed} ledger=${tx.ledger} txHash=${tx.txHash}`
    );
  }

  // 12. Create Agreement #2 via @trustless-work/escrow-js left in active partial custody
  // (Milestone 0 paid in 1 signature, Milestone 1 evidence submitted & awaiting client action)
  console.log(
    '\n=== Creando Acuerdo #2 en custodia parcial activa vía @trustless-work/escrow-js ==='
  );
  const activeCreated = await agreementService.createAgreement({
    title: 'Cobertura Fotográfica Editorial — Feria Diseño Barrio Italia',
    eventName: 'Feria Diseño Barrio Italia',
    eventDate: '2026-12-29 · 11:00 a 19:00 hrs',
    eventLocation: 'Av. Italia 1337, Providencia',
    serviceScope:
      'Registro fotográfico de stands de expositores, charlas y retratos editoriales (110 fotografías editadas).',
    clientLabel: 'Colectivo Barrio Italia',
    providerLabel: 'Martín Vera · Fotógrafo Escénico',
    clientAddress: clientWallet.publicKey(),
    milestone1Title: 'Hito 1 · Check-in presencial con PIN en apertura',
    milestone1Description: 'Validación presencial con PIN de 6 dígitos.',
    milestone1AmountUsdc: '0.35',
    milestone2Title: 'Hito 2 · Entrega de 110 fotos editadas selladas SHA-256',
    milestone2Description: 'Galería digital entregada con huella SHA-256.',
    milestone2AmountUsdc: '0.65',
    referenceClpRate: fx ? String(fx.clpPerUsd) : undefined,
  });
  const activeSlug = activeCreated.agreement.slug;
  await agreementService.acceptAgreement(
    activeSlug,
    photographerWallet.publicKey()
  );

  const activeDeploy = await agreementService.prepareFundingTransaction(
    activeSlug,
    clientWallet.publicKey()
  );
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activeDeploy.unsignedXdr, clientWallet),
    operationType: 'deploy_escrow',
    predictedContractId: activeDeploy.contractId,
    invocationTargetContractId: activeDeploy.invocationTargetContractId,
    adminAddress: activeDeploy.adminAddress,
    resolverAddress: activeDeploy.resolverAddress,
  });

  const activeFund = await agreementService.prepareFundingTransaction(
    activeSlug,
    clientWallet.publicKey()
  );
  const activeFunded = await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activeFund.unsignedXdr, clientWallet),
    operationType: 'fund_escrow',
  });

  const activeCheckin = await agreementService.prepareCheckinTransaction({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    mode: 'pin',
    codeValue: activeFunded.organizerCheckinCredentials!.pin,
    checkinNote: 'Check-in apertura feria confirmado con PIN.',
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(activeCheckin.unsignedXdr, photographerWallet),
    operationType: 'milestone_checkin',
    milestoneIndex: 0,
    pendingEvidence: activeCheckin.pendingEvidence,
  });

  const activeCombined0 =
    await agreementService.prepareApproveAndReleaseTransaction({
      slug: activeSlug,
      actorAddress: clientWallet.publicKey(),
      milestoneIndex: 0,
    });
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activeCombined0.unsignedXdr, clientWallet),
    operationType: 'milestone_approve_and_release',
    milestoneIndex: 0,
  });

  const activeEv1 =
    await agreementService.prepareDeliverableEvidenceTransaction({
      slug: activeSlug,
      actorAddress: photographerWallet.publicKey(),
      summary:
        '112 fotografías editoriales editadas listas para revisión final del colectivo.',
      deliveryUrl: 'https://galeria.trama.cl/barrio-italia-112-fotos',
      deliverableCount: 112,
    });
  const activeView = await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(activeEv1.unsignedXdr, photographerWallet),
    operationType: 'milestone_evidence',
    milestoneIndex: 1,
    pendingEvidence: activeEv1.pendingEvidence,
  });

  const activeBackoffice = await waitForBackofficeMineIndexing(
    activeView.agreement.escrowContractId!
  );

  console.log('\n=== ACUERDO #2 EN CUSTODIA ACTIVA VÍA @trustless-work/escrow-js ===');
  console.log('Slug:                       ', activeView.agreement.slug);
  console.log('Engagement ID:              ', activeView.agreement.engagementId);
  console.log('Escrow Contract ID:         ', activeView.agreement.escrowContractId);
  console.log('Trustless Work Viewer URL:  ', activeView.agreement.trustlessWorkViewerUrl);
  console.log('Saldo en custodia Soroban:  ', activeBackoffice.balanceUsdc, 'USDC');
  console.log(
    'Asociado en BackOffice mine:',
    activeBackoffice.officialIndexer?.indexedInBackofficeMine
  );

  const [afterAgreements] = await db.select({ value: count() }).from(agreements);
  const [afterTxs] = await db
    .select({ value: count() })
    .from(escrowTransactions);
  console.log(
    `\n✓ Registros totales en PostgreSQL (anteriores conservados + nuevos SDK) -> acuerdos=${afterAgreements.value} | recibos=${afterTxs.value}`
  );

  await pool.end();
}

main().catch(async (err) => {
  console.error(
    'Error en verify:sdk-testnet:',
    err instanceof Error ? err.message : String(err)
  );
  await pool.end();
  process.exit(1);
});
