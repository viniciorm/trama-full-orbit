import { describe, expect, it } from 'vitest';
import {
  canonicalizeJson,
  createCheckinQrToken,
  createSaltedCommitment,
  decryptCheckinPinAtRest,
  encryptCheckinPinAtRest,
  generateCheckinPin,
  generateOrganizerAccessToken,
  verifyCheckinPin,
  verifyCheckinQrToken,
  verifyOrganizerAccessToken,
  verifySaltedCommitment,
} from '@/core/domain/hashing';

describe('SHA-256 commitments and Check-in PIN/QR verification', () => {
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

  it('creates verifiable salted SHA-256 commitments and detects tampering', () => {
    const sealed = createSaltedCommitment({
      agreementSlug: 'evento-cultural-1',
      milestoneIndex: 1,
      deliverableCount: 120,
    });

    expect(sealed.commitment).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(
      verifySaltedCommitment(
        sealed.canonicalPayload,
        sealed.salt,
        sealed.commitment
      )
    ).toBe(true);

    const tamperedPayload = sealed.canonicalPayload.replace('120', '119');
    expect(
      verifySaltedCommitment(tamperedPayload, sealed.salt, sealed.commitment)
    ).toBe(false);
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

  it('encrypts Check-in PINs at rest with AES-256-GCM and verifies organizer access tokens', () => {
    const { pin } = generateCheckinPin();
    const cipher = encryptCheckinPinAtRest(pin);
    expect(cipher.startsWith('enc:v1:')).toBe(true);
    expect(cipher).not.toContain(pin);
    expect(decryptCheckinPinAtRest(cipher)).toBe(pin);

    // Tampered GCM ciphertext must fail decryption authentication
    const tampered = cipher.slice(0, -2) + (cipher.endsWith('00') ? 'ff' : '00');
    expect(() => decryptCheckinPinAtRest(tampered)).toThrow();

    const { token, tokenHash } = generateOrganizerAccessToken();
    expect(verifyOrganizerAccessToken(token, tokenHash)).toBe(true);
    expect(verifyOrganizerAccessToken('forged-token', tokenHash)).toBe(false);
  });
});
