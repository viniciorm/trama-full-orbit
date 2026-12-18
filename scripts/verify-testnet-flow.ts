import 'dotenv/config';
import * as StellarSdk from '@stellar/stellar-sdk';
import { agreementService } from '../src/core/services/agreement-service';
import { escrowPortAdapter } from '../src/adapters/escrow/trustless-work-v2-adapter';
import { reflectorFxAdapter } from '../src/adapters/fx/reflector-sep40-adapter';
import {
  buildEnableUsdcTrustlineXdr,
  buildTestnetDexUsdcSwapXdr,
  fundTestnetAccountWithFriendbot,
  inspectTestnetAccount,
  submitClassicHorizonTx,
} from '../src/adapters/stellar/testnet-account-helper';
import { db, pool } from '../src/db';
import { agreements } from '../src/db/schema';

const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ||
  StellarSdk.Networks.TESTNET;

function signXdrWithWallet(unsignedXdr: string, kp: StellarSdk.Keypair): string {
  const tx = StellarSdk.TransactionBuilder.fromXDR(
    unsignedXdr,
    NETWORK_PASSPHRASE
  );
  tx.sign(kp);
  return tx.toXDR();
}

async function main() {
  console.log('=== TRAMA · Verificación Real End-to-End en Stellar Testnet + PostgreSQL ===');
  await db.delete(agreements);

  // 1. Live read-only FX reference from Reflector SEP-40
  const fx = await reflectorFxAdapter.getUsdToClpReference();
  console.log(
    '1. Reflector SEP-40 FX Pulse (USD/CLP):',
    fx ? `1 USDC ≈ $${fx.clpPerUsd} CLP` : 'No disponible'
  );

  // 2. Provision two independent non-custodial Stellar Testnet wallets (Session A: Client, Session B: Photographer)
  const clientWallet = StellarSdk.Keypair.random();
  const photographerWallet = StellarSdk.Keypair.random();
  console.log('2. Sesiones independientes creadas:');
  console.log('   Contratante (Sesión A):', clientWallet.publicKey());
  console.log('   Fotógrafo   (Sesión B):', photographerWallet.publicKey());

  await Promise.all([
    fundTestnetAccountWithFriendbot(clientWallet.publicKey()),
    fundTestnetAccountWithFriendbot(photographerWallet.publicKey()),
  ]);

  // Photographer enables USDC trustline; Client enables USDC trustline + acquires 2.50 USDC via Testnet DEX
  const [clientSwapXdr, photoTrustXdr] = await Promise.all([
    buildTestnetDexUsdcSwapXdr(clientWallet.publicKey(), '2.50'),
    buildEnableUsdcTrustlineXdr(photographerWallet.publicKey()),
  ]);

  await Promise.all([
    submitClassicHorizonTx(signXdrWithWallet(clientSwapXdr, clientWallet)),
    submitClassicHorizonTx(signXdrWithWallet(photoTrustXdr, photographerWallet)),
  ]);

  const clientBefore = await inspectTestnetAccount(clientWallet.publicKey());
  const photoBefore = await inspectTestnetAccount(photographerWallet.publicKey());
  console.log(
    `   Saldos iniciales USDC -> Contratante: ${clientBefore.usdcBalance} USDC | Fotógrafo: ${photoBefore.usdcBalance} USDC`
  );

  // 3. Session A (Client) creates Event Photographer Agreement with 2 differentiated USDC milestones (0.40 + 0.60 = 1.00 USDC)
  const created = await agreementService.createAgreement({
    title: 'Cobertura Fotográfica Oficial — Festival Fauna Otoño',
    eventName: 'Festival Fauna Otoño',
    eventDate: '2026-12-26 · 17:00 a 23:30 hrs',
    eventLocation: 'Parque Ciudad Empresarial, Santiago',
    serviceScope:
      'Cobertura fotográfica integral del escenario principal, artistas invitados y audiencia. Entrega de 140 fotografías editadas en alta resolución dentro de 48 horas.',
    clientLabel: 'Fauna Producciones',
    providerLabel: 'Camila Rojas · Fotógrafa Documental',
    clientAddress: clientWallet.publicKey(),
    milestone1Title: 'Hito 1 · Check-in presencial en recinto y cobertura en vivo',
    milestone1Description:
      'Validación de llegada puntual al recinto mediante código PIN/QR del productor.',
    milestone1AmountUsdc: '0.40',
    milestone2Title: 'Hito 2 · Entrega de galería editada (140 fotos alta resolución)',
    milestone2Description:
      'Registro verificable del enlace de galería final con sello criptográfico SHA-256.',
    milestone2AmountUsdc: '0.60',
    referenceClpRate: fx ? String(fx.clpPerUsd) : undefined,
  });

  const slug = created.agreement.slug;
  console.log(`3. Acuerdo creado -> slug=${slug} | total=${created.agreement.totalAmountUsdc} USDC`);

  // 4. Session B (Photographer) opens shareable slug and accepts conditions
  const accepted = await agreementService.acceptAgreement(
    slug,
    photographerWallet.publicKey()
  );
  console.log(`4. Prestador aceptó acuerdo -> status=${accepted.agreement.status}`);

  // 5. Session A (Client) deploys Trustless Work Multi-Release V2 escrow & funds 1.00 USDC
  console.log('5. Desplegando contrato oficial Trustless Work Multi-Release V2 y depositando 1.00 USDC...');
  const prepFund = await agreementService.prepareFundingTransaction(
    slug,
    clientWallet.publicKey()
  );
  const signedFund = signXdrWithWallet(prepFund.unsignedXdr, clientWallet);
  const funded = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signedFund,
    operationType: 'fund_escrow',
  });
  console.log(
    `   ✓ Escrow fondeado! contractId=${funded.agreement.escrowContractId} | enCustodia=${funded.guidance.inCustodyUsdc} USDC`
  );

  // 6. Session B (Photographer) checks in at venue using QR token from Client's screen
  const qrToken = funded.organizerCheckinCredentials!.qrToken;
  console.log(`6. Fotógrafo realiza Check-in presencial con token QR (${qrToken})...`);
  const prepCheckin = await agreementService.prepareCheckinTransaction({
    slug,
    actorAddress: photographerWallet.publicKey(),
    mode: 'qr',
    codeValue: qrToken,
    checkinNote: 'Check-in validado en acceso acreditaciones Escenario Principal.',
  });
  const signedCheckin = signXdrWithWallet(
    prepCheckin.unsignedXdr,
    photographerWallet
  );
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signedCheckin,
    operationType: 'milestone_checkin',
    milestoneIndex: 0,
    pendingEvidence: prepCheckin.pendingEvidence,
  });
  console.log(`   ✓ Check-in Hito 1 registrado on-chain (${prepCheckin.pendingEvidence.sha256Commitment})`);

  // 7 & 8. Session A (Client) approves Milestone 0 and triggers partial release (0.40 USDC)
  console.log('7-8. Contratante aprueba Hito 1 y libera pago parcial (0.40 USDC)...');
  const prepApprove0 = await agreementService.prepareApproveTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 0,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepApprove0.unsignedXdr, clientWallet),
    operationType: 'milestone_approve',
    milestoneIndex: 0,
  });

  const prepRelease0 = await agreementService.prepareReleaseTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 0,
  });
  const afterPartial = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepRelease0.unsignedXdr, clientWallet),
    operationType: 'milestone_release',
    milestoneIndex: 0,
  });
  console.log(
    `   ✓ Pago parcial liberado! liberado=${afterPartial.guidance.releasedUsdc} USDC | restanteEnCustodia=${afterPartial.guidance.inCustodyUsdc} USDC`
  );

  // Also create a second live agreement left right at the active mid-flow stage ("Hito 1 pagado, Hito 2 con evidencia lista para aprobar") so UI reviewers can inspect both an in-progress custody agreement and a 100% completed agreement!
  // First finish this full 11-step agreement to 100% completion:
  console.log('9. Fotógrafo registra evidencia final del Hito 2 (142 fotos, sello SHA-256)...');
  const prepEvidence1 =
    await agreementService.prepareDeliverableEvidenceTransaction({
      slug,
      actorAddress: photographerWallet.publicKey(),
      summary:
        'Galería final con 142 fotografías editadas en alta resolución (escenario principal, backstage y público).',
      deliveryUrl: 'https://galeria.trama.cl/fauna-otono-142-fotos',
      deliverableCount: 142,
    });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepEvidence1.unsignedXdr, photographerWallet),
    operationType: 'milestone_evidence',
    milestoneIndex: 1,
    pendingEvidence: prepEvidence1.pendingEvidence,
  });

  console.log('10. Contratante aprueba Hito 2 y libera pago restante (0.60 USDC)...');
  const prepApprove1 = await agreementService.prepareApproveTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 1,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepApprove1.unsignedXdr, clientWallet),
    operationType: 'milestone_approve',
    milestoneIndex: 1,
  });

  const prepRelease1 = await agreementService.prepareReleaseTransaction({
    slug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 1,
  });
  const finalView = await agreementService.confirmAndPersistSignedOperation({
    slug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(prepRelease1.unsignedXdr, clientWallet),
    operationType: 'milestone_release',
    milestoneIndex: 1,
  });

  // 11. Verify live on-chain Soroban contract state & Photographer wallet USDC balance
  const liveChain = await escrowPortAdapter.getOnChainEscrowState(
    finalView.agreement.escrowContractId!
  );
  const photoAfter = await inspectTestnetAccount(photographerWallet.publicKey());

  console.log('\n=== RESULTADO FINAL VERIFICADO EN STELLAR TESTNET ===');
  console.log('Slug del acuerdo:       ', finalView.agreement.slug);
  console.log('Escrow Contract ID:     ', finalView.agreement.escrowContractId);
  console.log('Estado del acuerdo:     ', finalView.agreement.status);
  console.log('Saldo contrato on-chain:', liveChain.balanceUsdc, 'USDC');
  console.log('Saldo USDC Fotógrafo:   ', photoAfter.usdcBalance, 'USDC');
  console.log('Recibos persistidos DB: ', finalView.transactions.length);
  for (const tx of finalView.transactions) {
    console.log(
      `  - [${tx.operationType}] ledger=${tx.ledger} txHash=${tx.txHash}`
    );
  }

  // Create a second REAL on-chain Stellar Testnet agreement in active mid-execution state
  // (Milestone 1 paid 0.35 USDC, Milestone 2 0.65 USDC held in real Soroban custody with SHA-256 evidence submitted)
  console.log('\n=== Creando segundo acuerdo REAL en custodia activa en Stellar Testnet ===');
  const activeCreated = await agreementService.createAgreement({
    title: 'Cobertura Fotográfica Documental — Ciclo Acústico Matucana',
    eventName: 'Ciclo Acústico Matucana',
    eventDate: '2026-12-28 · 19:30 hrs',
    eventLocation: 'Explanada Matucana 100, Santiago',
    serviceScope:
      'Registro fotográfico documental de prueba de sonido, retratos de artistas y concierto en vivo (120 fotografías editadas en alta resolución).',
    clientLabel: 'Ciclo Acústico M100',
    providerLabel: 'Camila Rojas · Fotógrafa Documental',
    clientAddress: clientWallet.publicKey(),
    milestone1Title: 'Hito 1 · Check-in presencial y cobertura en vivo',
    milestone1Description: 'Validación presencial con PIN de 6 dígitos en recinto.',
    milestone1AmountUsdc: '0.35',
    milestone2Title: 'Hito 2 · Entrega de galería editada (120 fotos)',
    milestone2Description: 'Galería digital entregada con huella SHA-256 verificable.',
    milestone2AmountUsdc: '0.65',
    referenceClpRate: fx ? String(fx.clpPerUsd) : undefined,
  });
  const activeSlug = activeCreated.agreement.slug;
  await agreementService.acceptAgreement(activeSlug, photographerWallet.publicKey());

  const activePrepFund = await agreementService.prepareFundingTransaction(
    activeSlug,
    clientWallet.publicKey()
  );
  const activeFunded = await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activePrepFund.unsignedXdr, clientWallet),
    operationType: 'fund_escrow',
  });

  const activePin = activeFunded.organizerCheckinCredentials!.pin;
  const activePrepCheckin = await agreementService.prepareCheckinTransaction({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    mode: 'pin',
    codeValue: activePin,
    checkinNote: 'Check-in validado con PIN de 6 dígitos junto a producción.',
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(activePrepCheckin.unsignedXdr, photographerWallet),
    operationType: 'milestone_checkin',
    milestoneIndex: 0,
    pendingEvidence: activePrepCheckin.pendingEvidence,
  });

  const activePrepApp0 = await agreementService.prepareApproveTransaction({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 0,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activePrepApp0.unsignedXdr, clientWallet),
    operationType: 'milestone_approve',
    milestoneIndex: 0,
  });

  const activePrepRel0 = await agreementService.prepareReleaseTransaction({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    milestoneIndex: 0,
  });
  await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: clientWallet.publicKey(),
    signedXdr: signXdrWithWallet(activePrepRel0.unsignedXdr, clientWallet),
    operationType: 'milestone_release',
    milestoneIndex: 0,
  });

  const activePrepEv1 =
    await agreementService.prepareDeliverableEvidenceTransaction({
      slug: activeSlug,
      actorAddress: photographerWallet.publicKey(),
      summary: '124 fotografías editadas entregadas en carpeta privada alta resolución.',
      deliveryUrl: 'https://galeria.trama.cl/matucana-acustico-124',
      deliverableCount: 124,
    });
  const activeMidView = await agreementService.confirmAndPersistSignedOperation({
    slug: activeSlug,
    actorAddress: photographerWallet.publicKey(),
    signedXdr: signXdrWithWallet(activePrepEv1.unsignedXdr, photographerWallet),
    operationType: 'milestone_evidence',
    milestoneIndex: 1,
    pendingEvidence: activePrepEv1.pendingEvidence,
  });
  console.log(
    `Acuerdo en custodia activa -> slug=${activeSlug} | contractId=${activeMidView.agreement.escrowContractId} | enCustodia=${activeMidView.guidance.inCustodyUsdc} USDC | liberado=${activeMidView.guidance.releasedUsdc} USDC`
  );

  // Create one shareable agreement awaiting provider acceptance
  const shareable = await agreementService.createAgreement({
    title: 'Cobertura Fotográfica Backstage — Gala Teatro Municipal',
    eventName: 'Gala Anual Teatro Municipal',
    eventDate: '2026-12-30 · 20:00 hrs',
    eventLocation: 'Agustinas 794, Santiago',
    serviceScope:
      'Registro fotográfico de ensayo general, recepción y función principal (90 fotografías editadas).',
    clientLabel: 'Producción Gala Municipal',
    providerLabel: 'Fotógrafo/a Invitado/a',
    clientAddress: clientWallet.publicKey(),
    milestone1Title: 'Hito 1 · Check-in presencial con QR/PIN en ensayo general',
    milestone1Description: 'Validación presencial a las 18:30 hrs con dirección artística.',
    milestone1AmountUsdc: '0.40',
    milestone2Title: 'Hito 2 · Entrega de 90 fotografías editadas selladas SHA-256',
    milestone2Description: 'Galería digital entregada en 48 horas.',
    milestone2AmountUsdc: '0.60',
    referenceClpRate: fx ? String(fx.clpPerUsd) : undefined,
  });
  console.log('Acuerdo compartible pendiente creado -> slug=', shareable.agreement.slug);

  await pool.end();
}

main().catch(async (err) => {
  console.error('Error en verificación Testnet:', err);
  await pool.end();
  process.exit(1);
});
