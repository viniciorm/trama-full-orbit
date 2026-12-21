import crypto from 'node:crypto';

/**
 * Serializes any JSON-compatible value with deterministic lexicographical keys.
 * Ensures reproducible SHA-256 commitments across independent verifiers.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalizeJson(record[key])}`
  );
  return `{${entries.join(',')}}`;
}

export interface SaltedCommitment {
  canonicalPayload: string;
  salt: string;
  commitment: string; // format: "sha256:<64-hex>"
}

export function createSaltedCommitment(
  payload: Record<string, unknown>,
  providedSalt?: string
): SaltedCommitment {
  const salt = providedSalt ?? crypto.randomBytes(32).toString('hex');
  const canonicalPayload = canonicalizeJson(payload);
  const digest = crypto
    .createHash('sha256')
    .update(`${canonicalPayload}||${salt}`, 'utf8')
    .digest('hex');
  return {
    canonicalPayload,
    salt,
    commitment: `sha256:${digest}`,
  };
}

export function verifySaltedCommitment(
  canonicalPayload: string,
  salt: string,
  expectedCommitment: string
): boolean {
  const digest = crypto
    .createHash('sha256')
    .update(`${canonicalPayload}||${salt}`, 'utf8')
    .digest('hex');
  const actual = `sha256:${digest}`;
  if (actual.length !== expectedCommitment.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(actual, 'utf8'),
    Buffer.from(expectedCommitment, 'utf8')
  );
}

export function generateCheckinPin(): {
  pin: string;
  salt: string;
  pinHash: string;
} {
  const pin = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const pinHash = hashCheckinPin(pin, salt);
  return { pin, salt, pinHash };
}

export function hashCheckinPin(pin: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`TRAMA-PIN:${pin.trim()}:${salt}`, 'utf8')
    .digest('hex');
}

export function verifyCheckinPin(
  candidatePin: string,
  salt: string,
  expectedPinHash: string
): boolean {
  const candidateHash = hashCheckinPin(candidatePin, salt);
  if (candidateHash.length !== expectedPinHash.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(expectedPinHash, 'hex')
  );
}

export function createCheckinQrToken(slug: string, pin: string, salt: string): string {
  const mac = crypto
    .createHmac('sha256', salt)
    .update(`TRAMA-QR:${slug}:${pin}`, 'utf8')
    .digest('hex')
    .slice(0, 24);
  return `TRAMA-CHECKIN:${slug}:${mac}`;
}

export function verifyCheckinQrToken(
  token: string,
  slug: string,
  pin: string,
  salt: string
): boolean {
  const expected = createCheckinQrToken(slug, pin, salt);
  if (token.trim().length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(token.trim(), 'utf8'),
    Buffer.from(expected, 'utf8')
  );
}

const PIN_CIPHER_PREFIX = 'enc:v1:';

function deriveServerPinKey(): Buffer {
  const rawSecret =
    process.env.TRAMA_PIN_ENCRYPTION_SECRET?.trim() ||
    process.env.TRAMA_INFRA_SIGNER_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'trama-testnet-local-pin-key-fallback';
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(rawSecret, 'utf8'),
      Buffer.from('trama-checkin-pin-aes256gcm-v1', 'utf8'),
      Buffer.from('checkin-pin', 'utf8'),
      32
    )
  );
}

/**
 * Encrypts the 6-digit organizer check-in PIN at rest using AES-256-GCM.
 */
export function encryptCheckinPinAtRest(plainPin: string): string {
  if (plainPin.startsWith(PIN_CIPHER_PREFIX)) {
    return plainPin;
  }
  const key = deriveServerPinKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainPin.trim(), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${PIN_CIPHER_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted PIN at rest (with backward compatibility
 * for pre-migration 6-digit records).
 */
export function decryptCheckinPinAtRest(storedValue: string): string {
  if (!storedValue.startsWith(PIN_CIPHER_PREFIX)) {
    return storedValue;
  }
  const parts = storedValue.slice(PIN_CIPHER_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted PIN format at rest.');
  }
  const [ivHex, tagHex, cipherHex] = parts;
  const key = deriveServerPinKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function generateOrganizerAccessToken(): {
  token: string;
  tokenHash: string;
} {
  const token = crypto.randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: hashOrganizerAccessToken(token),
  };
}

export function hashOrganizerAccessToken(token: string): string {
  return crypto
    .createHash('sha256')
    .update(`TRAMA-ORG-TOKEN:${token.trim()}`, 'utf8')
    .digest('hex');
}

export function verifyOrganizerAccessToken(
  candidateToken: string | null | undefined,
  expectedHash: string | null | undefined
): boolean {
  if (!candidateToken?.trim() || !expectedHash?.trim()) return false;
  const candidateHash = hashOrganizerAccessToken(candidateToken);
  if (candidateHash.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(expectedHash, 'hex')
  );
}

export function createChallengeMac(
  slug: string,
  clientAddress: string,
  issuedAtEpochSec: number
): string {
  const key = deriveServerPinKey();
  return crypto
    .createHmac('sha256', key)
    .update(`TRAMA-CHALLENGE:${slug}:${clientAddress}:${issuedAtEpochSec}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}
