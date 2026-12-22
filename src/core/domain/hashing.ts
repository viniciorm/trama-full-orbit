import crypto from 'node:crypto';
import { DomainRuleError } from '@/core/domain/state-machine';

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
const PIN_CIPHER_V2_PREFIX = 'enc:v2:';

type ServerSecretPurpose =
  | 'checkin-pin'
  | 'challenge-hmac'
  | 'prepare-token-hmac'
  | 'accept-challenge-hmac';

function resolveMasterServerSecret(): string {
  const explicit = process.env.TRAMA_PIN_ENCRYPTION_SECRET?.trim() || '';
  const isStrictRuntime =
    process.env.VERCEL === '1' ||
    (process.env.NODE_ENV === 'production' &&
      process.env.TRAMA_ALLOW_DEV_SECRET_FALLBACK !== 'true');

  if (isStrictRuntime) {
    if (!explicit || explicit.length < 32) {
      throw new DomainRuleError(
        'SERVER_SECRET_MISCONFIGURED',
        'Configuración de seguridad incompleta: TRAMA_PIN_ENCRYPTION_SECRET (>= 32 caracteres) es obligatorio en despliegues de servidor.',
        503
      );
    }
    return explicit;
  }

  return (
    explicit ||
    process.env.TRAMA_INFRA_SIGNER_SECRET?.trim() ||
    'trama-testnet-local-dev-only-pin-secret-32b'
  );
}

function derivePurposeKey(purpose: ServerSecretPurpose, rawSecretOverride?: string): Buffer {
  const rawSecret = rawSecretOverride ?? resolveMasterServerSecret();
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(rawSecret, 'utf8'),
      Buffer.from('trama-server-crypto-hkdf-v2', 'utf8'),
      Buffer.from(purpose, 'utf8'),
      32
    )
  );
}

function deriveLegacyV1PinKey(): Buffer {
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
 * Encrypts the 6-digit organizer check-in PIN at rest using AES-256-GCM
 * with a purpose-isolated HKDF-SHA256 subkey (`SEC-05`).
 */
export function encryptCheckinPinAtRest(plainPin: string): string {
  if (
    plainPin.startsWith(PIN_CIPHER_V2_PREFIX) ||
    plainPin.startsWith(PIN_CIPHER_PREFIX)
  ) {
    return plainPin;
  }
  const key = derivePurposeKey('checkin-pin');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainPin.trim(), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${PIN_CIPHER_V2_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted PIN at rest (`enc:v2:` with purpose-isolated
 * HKDF key, plus backward-compatible `enc:v1:` support for dev/showcase fixtures).
 */
export function decryptCheckinPinAtRest(storedValue: string): string {
  const isV2 = storedValue.startsWith(PIN_CIPHER_V2_PREFIX);
  const isV1 = storedValue.startsWith(PIN_CIPHER_PREFIX);
  if (!isV2 && !isV1) {
    return storedValue;
  }
  const prefix = isV2 ? PIN_CIPHER_V2_PREFIX : PIN_CIPHER_PREFIX;
  const parts = storedValue.slice(prefix.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted PIN format at rest.');
  }
  const [ivHex, tagHex, cipherHex] = parts;
  const key = isV2 ? derivePurposeKey('checkin-pin') : deriveLegacyV1PinKey();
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
  actorAddress: string,
  issuedAtEpochSec: number,
  domain: 'organizer-reveal' | 'accept-agreement' = 'organizer-reveal'
): string {
  const key = derivePurposeKey(
    domain === 'accept-agreement' ? 'accept-challenge-hmac' : 'challenge-hmac'
  );
  return crypto
    .createHmac('sha256', key)
    .update(`TRAMA-CHALLENGE:${domain}:${slug}:${actorAddress}:${issuedAtEpochSec}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

export interface PrepareOperationTokenClaims {
  slug: string;
  operationType: string;
  actorAddress: string;
  contractId: string;
  invocationTargetContractId: string;
  milestoneIndex: number | null;
  evidenceCommitment: string | null;
  expEpochSec?: number;
}

/**
 * Issues a short-lived HMAC-SHA256 token (`SEC-02`) binding `/tx/prepare`
 * authorization (including 6-digit PIN/QR verification, exact target contract,
 * operationType, milestoneIndex, and evidence commitment) to `/tx/submit`.
 */
export function createPrepareOperationToken(
  claims: Omit<PrepareOperationTokenClaims, 'expEpochSec'>,
  ttlSeconds = 300
): string {
  const expEpochSec = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload: PrepareOperationTokenClaims = {
    ...claims,
    expEpochSec,
  };
  const encodedPayload = Buffer.from(canonicalizeJson(payload), 'utf8').toString(
    'base64url'
  );
  const key = derivePurposeKey('prepare-token-hmac');
  const mac = crypto
    .createHmac('sha256', key)
    .update(`TRAMA-PREPARE-V1.${encodedPayload}`, 'utf8')
    .digest('base64url');
  return `${encodedPayload}.${mac}`;
}

export function verifyPrepareOperationToken(
  token: string | null | undefined,
  expected: Omit<PrepareOperationTokenClaims, 'expEpochSec'>
): PrepareOperationTokenClaims {
  if (!token || !token.includes('.')) {
    throw new DomainRuleError(
      'MISSING_PREPARE_TOKEN',
      'La operación debe prepararse primero mediante el flujo autorizado (/tx/prepare).',
      403
    );
  }
  const [encodedPayload, providedMac] = token.trim().split('.');
  if (!encodedPayload || !providedMac) {
    throw new DomainRuleError(
      'INVALID_PREPARE_TOKEN',
      'Token criptográfico de preparación malformado.',
      403
    );
  }

  const key = derivePurposeKey('prepare-token-hmac');
  const expectedMac = crypto
    .createHmac('sha256', key)
    .update(`TRAMA-PREPARE-V1.${encodedPayload}`, 'utf8')
    .digest('base64url');

  if (
    providedMac.length !== expectedMac.length ||
    !crypto.timingSafeEqual(
      Buffer.from(providedMac, 'utf8'),
      Buffer.from(expectedMac, 'utf8')
    )
  ) {
    throw new DomainRuleError(
      'INVALID_PREPARE_TOKEN_SIGNATURE',
      'La firma del token de preparación no es válida o fue alterada.',
      403
    );
  }

  let parsed: PrepareOperationTokenClaims;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as PrepareOperationTokenClaims;
  } catch {
    throw new DomainRuleError(
      'INVALID_PREPARE_TOKEN_PAYLOAD',
      'Contenido de token de preparación inválido.',
      403
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!parsed.expEpochSec || nowSec > parsed.expEpochSec) {
    throw new DomainRuleError(
      'PREPARE_TOKEN_EXPIRED',
      'La ventana de firma de 5 minutos expiró. Vuelve a iniciar la confirmación.',
      403
    );
  }

  if (
    parsed.slug !== expected.slug ||
    parsed.operationType !== expected.operationType ||
    parsed.actorAddress !== expected.actorAddress ||
    parsed.contractId !== expected.contractId ||
    parsed.invocationTargetContractId !== expected.invocationTargetContractId ||
    parsed.milestoneIndex !== expected.milestoneIndex ||
    parsed.evidenceCommitment !== expected.evidenceCommitment
  ) {
    throw new DomainRuleError(
      'PREPARE_TOKEN_MISMATCH',
      'Los parámetros enviados a /tx/submit no coinciden con la operación autorizada en /tx/prepare.',
      403
    );
  }

  return parsed;
}
