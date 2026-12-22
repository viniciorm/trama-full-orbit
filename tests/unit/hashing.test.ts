import { describe, expect, it } from 'vitest';
import {
  canonicalizeJson,
  compactOnChainLabel,
  createCheckinQrToken,
  createSaltedCommitment,
  decryptCheckinPinAtRest,
  decryptPendingDeployAtRest,
  encryptCheckinPinAtRest,
  encryptPendingDeployAtRest,
  generateCheckinPin,
  generateOrganizerAccessToken,
  verifyCheckinPin,
  verifyCheckinQrToken,
  verifyOrganizerAccessToken,
  verifySaltedCommitment,
} from '@/core/domain/hashing';

describe('SHA-256 commitments (compact base64url + legacy hex), PIN/QR and AES-256-GCM', () => {
  it('produces identical canonical JSON regardless of object key order', () => {
    const a = canonicalizeJson({
      b: 2,
      a: 'evento',
      nested: { z: true, x: [3, 1] },
    });
    const b = canonicalizeJson({
      nested: { x: [3, 1], z: true },
      a: 'evento',
      b: 2,
    });
    expect(a).toBe(b);
  });

  it('creates compact s256:<43-base64url> commitments (48B) while preserving legacy sha256:<64-hex> verification', () => {
    const sealed = createSaltedCommitment({
      agreementSlug: 'evento-cultural-1',
      milestoneIndex: 1,
      deliverableCount: 120,
    });

    // Ola 2.5 compact base64url commitment: 5 + 43 = 48 bytes (vs 71 bytes hex)
    expect(sealed.commitment).toMatch(/^s256:[A-Za-z0-9_-]{43}$/);
    expect(Buffer.byteLength(sealed.commitment, 'utf8')).toBe(48);
    expect(sealed.legacyHexCommitment).toMatch(/^sha256:[0-9a-f]{64}$/);

    // Verifies compact base64url commitment
    expect(
      verifySaltedCommitment(
        sealed.canonicalPayload,
        sealed.salt,
        sealed.commitment
      )
    ).toBe(true);

    // Verifies legacy sha256:<64-hex> commitment (100% backward compatibility)
    expect(
      verifySaltedCommitment(
        sealed.canonicalPayload,
        sealed.salt,
        sealed.legacyHexCommitment
      )
    ).toBe(true);

    // Explicit hex option also works
    const explicitHex = createSaltedCommitment(
      { milestoneIndex: 0 },
      undefined,
      { encoding: 'hex' }
    );
    expect(explicitHex.commitment).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(
      verifySaltedCommitment(
        explicitHex.canonicalPayload,
        explicitHex.salt,
        explicitHex.commitment
      )
    ).toBe(true);

    const tamperedPayload = sealed.canonicalPayload.replace('120', '119');
    expect(
      verifySaltedCommitment(tamperedPayload, sealed.salt, sealed.commitment)
    ).toBe(false);
    expect(
      verifySaltedCommitment(
        tamperedPayload,
        sealed.salt,
        sealed.legacyHexCommitment
      )
    ).toBe(false);
  });

  it('compacts on-chain ASCII labels cleanly within UTF-8 byte limits', () => {
    const label = compactOnChainLabel(
      'Cobertura   Fotográfica   Integral — Encuentro Escénico Matucana 2026',
      42
    );
    expect(Buffer.byteLength(label, 'utf8')).toBeLessThanOrEqual(42);
    expect(label.length).toBeGreaterThan(10);
  });

  it('generates and verifies 6-digit Check-in PINs and QR tokens', () => {
    const { pin, salt, pinHash } = generateCheckinPin();
    expect(pin).toMatch(/^\d{6}$/);
    expect(verifyCheckinPin(pin, salt, pinHash)).toBe(true);
    expect(verifyCheckinPin('000000', salt, pinHash)).toBe(pin === '000000');

    const qrToken = createCheckinQrToken('festival-fauna', pin, salt);
    expect(verifyCheckinQrToken(qrToken, 'festival-fauna', pin, salt)).toBe(true);
    expect(verifyCheckinQrToken(qrToken, 'otro-evento', pin, salt)).toBe(false);
  });

  it('encrypts Check-in PINs and pending lazy-deploy payloads with domain-separated AES-256-GCM', () => {
    const { pin } = generateCheckinPin();
    const cipher = encryptCheckinPinAtRest(pin);
    expect(cipher.startsWith('enc:v2:')).toBe(true);
    expect(cipher).not.toContain(pin);
    expect(decryptCheckinPinAtRest(cipher)).toBe(pin);

    const tampered = cipher.slice(0, -2) + (cipher.endsWith('00') ? 'ff' : '00');
    expect(() => decryptCheckinPinAtRest(tampered)).toThrow();

    const deployPayload = JSON.stringify({ func: 'AAAA', auth: ['BBBB'] });
    const encDeploy = encryptPendingDeployAtRest(deployPayload);
    expect(encDeploy.startsWith('enc:deploy:v1:')).toBe(true);
    expect(decryptPendingDeployAtRest(encDeploy)).toBe(deployPayload);
    // Domain separation: checkin decryptor strictly rejects pending-deploy ciphertexts
    expect(() => decryptCheckinPinAtRest(encDeploy)).toThrow();

    const { token, tokenHash } = generateOrganizerAccessToken();
    expect(verifyOrganizerAccessToken(token, tokenHash)).toBe(true);
    expect(verifyOrganizerAccessToken('forged-token', tokenHash)).toBe(false);
  });
});
