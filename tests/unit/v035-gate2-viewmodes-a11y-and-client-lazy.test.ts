import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { eq } from 'drizzle-orm';
import { MemoryStorage, SmartAccountKit } from 'smart-account-kit';
import { describe, expect, it } from 'vitest';
import {
  OZ_SMART_ACCOUNT_WASM_V080,
  OZ_WEBAUTHN_VERIFIER_TESTNET,
  fromBase64Url,
} from '@/adapters/stellar/smart-account-registry';
import { encodeBase64Url } from '@/core/domain/base64url';
import {
  evaluateAgreementLifecycleActions,
  evaluateMilestoneLifecycleActions,
} from '@/core/domain/state-machine';
import { AgreementService } from '@/core/services/agreement-service';
import { db } from '@/db';
import { agreements } from '@/db/schema';
import { resolveInitialViewMode } from '@/lib/i18n';

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function wcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = hexToRelativeLuminance(fgHex);
  const l2 = hexToRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function createOfflineLazyPasskeyClient() {
  const { publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const rawPublicKey65 = Buffer.concat([
    Buffer.from([0x04]),
    fromBase64Url(jwk.x),
    fromBase64Url(jwk.y),
  ]);
  const credBytes = crypto.randomBytes(32);
  const credentialId = encodeBase64Url(credBytes);

  const kit = new SmartAccountKit({
    rpcUrl: 'https://soroban-testnet.stellar.org',
    horizonUrl: 'https://horizon-testnet.stellar.org',
    networkPassphrase: StellarSdk.Networks.TESTNET,
    accountWasmHash: OZ_SMART_ACCOUNT_WASM_V080,
    acceptedWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    acceptedBirthWasmHashes: [OZ_SMART_ACCOUNT_WASM_V080],
    webauthnVerifierAddress: OZ_WEBAUTHN_VERIFIER_TESTNET,
    rpId: 'trama-full-orbit.vercel.app',
    rpName: 'TRAMA',
    allowedOrigins: ['https://trama-full-orbit.vercel.app'],
    storage: new MemoryStorage(),
    webAuthn: {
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
          }),
          'utf8'
        );
        return {
          id: credentialId,
          rawId: credentialId,
          type: 'public-key' as const,
          authenticatorAttachment: 'platform' as const,
          clientExtensionResults: {},
          response: {
            clientDataJSON: encodeBase64Url(clientDataJSON),
            attestationObject: encodeBase64Url(Buffer.alloc(32)),
            publicKey: encodeBase64Url(rawPublicKey65),
            publicKeyAlgorithm: -7,
            transports: ['internal' as const],
          },
        };
      },
      async startAuthentication() {
        throw new Error('Unused');
      },
    } as never,
  });

  return kit.createWallet('TRAMA', 'Client Device A', { autoSubmit: false });
}

describe('v0.3.5 Gate 2 — Progressive Disclosure View Modes (D2), WCAG 2.1 AA Contrast (D3) & Cross-Device Client Lazy Deploy', () => {
  it('[D2] defaults to Simple Mode and honors ?view=advanced, ?view=audit, ?view=simple, and persisted storage', () => {
    expect(resolveInitialViewMode('', null)).toBe('simple');
    expect(resolveInitialViewMode(null, undefined)).toBe('simple');
    expect(resolveInitialViewMode('', 'advanced')).toBe('advanced');
    expect(resolveInitialViewMode('?view=advanced', 'simple')).toBe('advanced');
    expect(resolveInitialViewMode('?foo=1&view=audit', null)).toBe('advanced');
    expect(resolveInitialViewMode('?view=simple', 'advanced')).toBe('simple');
  });

  it('[D3] enforces >= 4.5:1 WCAG 2.1 AA contrast ratios across all primary, badge, warning, and surface tokens', () => {
    const verifiedPairs: Array<{ name: string; fg: string; bg: string }> = [
      { name: 'Primary Emerald Button (#FFFFFF on #047857)', fg: '#FFFFFF', bg: '#047857' },
      { name: 'Primary Emerald Hover (#FFFFFF on #065F46)', fg: '#FFFFFF', bg: '#065F46' },
      { name: 'Emerald Text on White (#047857 on #FFFFFF)', fg: '#047857', bg: '#FFFFFF' },
      { name: 'Emerald Pill Text (#047857 on #ECFDF5)', fg: '#047857', bg: '#ECFDF5' },
      { name: 'Amber Badge Text (#92400E on #FFFBEB)', fg: '#92400E', bg: '#FFFBEB' },
      { name: 'Amber Text on White (#92400E on #FFFFFF)', fg: '#92400E', bg: '#FFFFFF' },
      { name: 'Solid Guided Demo Pill (#FFFFFF on #B45309)', fg: '#FFFFFF', bg: '#B45309' },
      { name: 'Body Ink on Canvas (#0F172A on #F8FAF9)', fg: '#0F172A', bg: '#F8FAF9' },
      { name: 'Secondary Slate on Canvas (#475569 on #F8FAF9)', fg: '#475569', bg: '#F8FAF9' },
      { name: 'Secondary Slate on Soft Slate (#475569 on #F1F5F9)', fg: '#475569', bg: '#F1F5F9' },
      { name: 'D7 Provider Violet CTA (#FFFFFF on #5835EB)', fg: '#FFFFFF', bg: '#5835EB' },
      { name: 'D7 Brand Violet CTA (#FFFFFF on #6D4AFF)', fg: '#FFFFFF', bg: '#6D4AFF' },
      { name: 'D7 Obsidian Header Mint CTA (#0B1020 on #42E8B4)', fg: '#0B1020', bg: '#42E8B4' },
      { name: 'D7 Obsidian Ink on Warm Ivory (#0B1020 on #FAF8F4)', fg: '#0B1020', bg: '#FAF8F4' },
      { name: 'D7 Editorial Body Slate on Warm Ivory (#3F4756 on #FAF8F4)', fg: '#3F4756', bg: '#FAF8F4' },
      { name: 'D7 Powered-by-Stellar Copy (#CBD5E1 on #0B1020)', fg: '#CBD5E1', bg: '#0B1020' },
      { name: 'D7 Powered-by-Stellar Mint Accent (#42E8B4 on #0B1020)', fg: '#42E8B4', bg: '#0B1020' },
    ];

    for (const pair of verifiedPairs) {
      const ratio = wcagContrastRatio(pair.fg, pair.bg);
      expect(
        ratio,
        `${pair.name} had contrast ${ratio.toFixed(2)}:1 (< 4.5:1)`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('persists encrypted pendingDeployPayload for client-originated Lazy-Deploy Passkey agreements and blocks mismatched payloads', async () => {
    const service = new AgreementService();
    const clientA = await createOfflineLazyPasskeyClient();
    const clientB = await createOfflineLazyPasskeyClient();

    expect(clientA.relayerPayload?.func).toBeTruthy();

    // Mismatched payload from another Smart Account must be rejected at draft creation
    await expect(
      service.createAgreement({
        title: 'Acuerdo con payload cruzado inválido',
        eventName: 'Evento Lazy Mismatch',
        eventDate: '2027-03-10',
        eventLocation: 'Santiago',
        serviceScope: 'Prueba de integridad criptográfica de Lazy Deploy cliente.',
        clientLabel: 'Cliente A',
        providerLabel: 'Estudio B',
        initiatorRole: 'client',
        initiatorAddress: clientA.contractId,
        pendingDeployPayload: clientB.relayerPayload,
        milestones: [
          {
            title: 'Hito 1',
            description: 'Inicio',
            amountUsdc: '0.40',
            verificationType: 'checkin_pin_qr',
          },
          {
            title: 'Hito 2',
            description: 'Entrega',
            amountUsdc: '0.60',
            verificationType: 'deliverable_evidence',
          },
        ],
      })
    ).rejects.toThrow();

    // Authentic client Lazy-Deploy payload must be accepted and encrypted at rest in PostgreSQL
    const created = await service.createAgreement({
      title: 'Cobertura Fotográfica Lazy Client',
      eventName: 'Festival Otoño',
      eventDate: '2027-03-15',
      eventLocation: 'Teatro Municipal',
      serviceScope: 'Cobertura fotográfica completa en dos hitos protegidos.',
      clientLabel: 'Productora Otoño',
      providerLabel: 'Camila Fotografía',
      initiatorRole: 'client',
      initiatorAddress: clientA.contractId,
      pendingDeployPayload: clientA.relayerPayload,
      milestones: [
        {
          title: 'Hito 1 · Llegada',
          description: 'Check-in presencial',
          amountUsdc: '0.40',
          verificationType: 'checkin_pin_qr',
        },
        {
          title: 'Hito 2 · Galería',
          description: 'Entrega digital verificada',
          amountUsdc: '0.60',
          verificationType: 'deliverable_evidence',
        },
      ],
    });

    const [storedRow] = await db
      .select()
      .from(agreements)
      .where(eq(agreements.slug, created.agreement.slug))
      .limit(1);

    expect(storedRow?.pendingInitiatorDeployEncrypted).toBeTruthy();
    expect(storedRow?.pendingInitiatorDeployEncrypted).not.toContain(
      clientA.relayerPayload!.func
    );
  });

  it('maintains strict role permissions across Client, Provider, and Arbitrator lifecycles', () => {
    const baseAgreement = {
      status: 'disputed',
      initiatorRole: 'provider' as const,
      clientAddress: 'CCZ3RMZYI5VKBMKQ3GAVUEA3XAQZY6CMDVQ5ERDWXUWEXP3WGZYZXPWO',
      providerAddress: 'CBUCLYUVMQLYZS2DDOWBVLOYQNMD7BNSYXQWWM4CY4NBNVHG6AOBLRVL',
      totalAmountUsdc: '1.00',
      escrowContractId: 'CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D',
    };
    const milestones = [
      {
        index: 0,
        title: 'Hito 1',
        amountUsdc: '0.40',
        status: 'released' as const,
        verificationType: 'checkin_pin_qr' as const,
      },
      {
        index: 1,
        title: 'Hito 2',
        amountUsdc: '0.60',
        status: 'disputed' as const,
        verificationType: 'deliverable_evidence' as const,
      },
    ];

    // While Milestone 2 is disputed: neither Client nor Provider can release; only Arbitrator can resolve
    const clientM1 = evaluateMilestoneLifecycleActions({
      agreement: baseAgreement,
      milestones,
      milestone: milestones[1],
      viewerRole: 'client',
      isReadOnlyDemo: false,
    });
    const providerM1 = evaluateMilestoneLifecycleActions({
      agreement: baseAgreement,
      milestones,
      milestone: milestones[1],
      viewerRole: 'provider',
      isReadOnlyDemo: false,
    });
    const arbiterM1 = evaluateMilestoneLifecycleActions({
      agreement: baseAgreement,
      milestones,
      milestone: milestones[1],
      viewerRole: 'arbiter',
      isReadOnlyDemo: false,
    });

    expect(clientM1.canClientApprove).toBe(false);
    expect(clientM1.canClientRelease).toBe(false);
    expect(clientM1.canArbiterResolve).toBe(false);
    expect(providerM1.canProviderSubmitDelivery).toBe(false);
    expect(providerM1.canArbiterResolve).toBe(false);
    expect(arbiterM1.canArbiterResolve).toBe(true);

    const settledAgActions = evaluateAgreementLifecycleActions({
      agreement: { ...baseAgreement, status: 'dispute_resolved' },
      milestones: [
        milestones[0],
        { ...milestones[1], status: 'resolved' as const },
      ],
      viewerRole: 'client',
      isReadOnlyDemo: false,
    });
    expect(settledAgActions.canCopyInvitation).toBe(false);
  });
});
