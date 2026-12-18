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
