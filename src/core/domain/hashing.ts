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
  /**
   * Compact on-chain & off-chain commitment format (`s256:<43-char-base64url>`, 48 bytes total,
   * saving 23 bytes per commitment vs legacy 71-byte `sha256:<64-hex>` while preserving full
   * 256-bit collision resistance and backward verification compatibility).
   */
  commitment: string;
  legacyHexCommitment: string;
}

function bytesToBase64UrlCompact(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlCompactToBytes(b64u: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(b64u)) return null;
  const std = b64u.replace(/-/g, '+').replace(/_/g, '/') + '=';
  const decoded = Buffer.from(std, 'base64');
  return decoded.length === 32 ? decoded : null;
}

/**
 * Normalizes either a compact `s256:<43-char-base64url>` commitment or a legacy
 * `sha256:<64-hex>` commitment to its canonical 32-byte Buffer (`null` if invalid).
 */
export function decodeCommitmentDigestBytes(commitment: string): Buffer | null {
  const clean = (commitment || '').trim();
  if (clean.startsWith('s256:')) {
    return base64UrlCompactToBytes(clean.slice(5));
  }
  if (clean.startsWith('sha256:')) {
    const hex = clean.slice(7);
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
    return Buffer.from(hex.toLowerCase(), 'hex');
  }
  return null;
}

export function createSaltedCommitment(
  payload: Record<string, unknown>,
  providedSalt?: string,
  options?: { encoding?: 'base64url' | 'hex' }
): SaltedCommitment {
  const salt = providedSalt ?? crypto.randomBytes(32).toString('hex');
  const canonicalPayload = canonicalizeJson(payload);
  const digestBytes = crypto
    .createHash('sha256')
    .update(`${canonicalPayload}||${salt}`, 'utf8')
    .digest();
  const legacyHexCommitment = `sha256:${digestBytes.toString('hex')}`;
  const compactCommitment = `s256:${bytesToBase64UrlCompact(digestBytes)}`;
  return {
    canonicalPayload,
    salt,
    commitment:
      options?.encoding === 'hex' ? legacyHexCommitment : compactCommitment,
    legacyHexCommitment,
  };
}

export function verifySaltedCommitment(
  canonicalPayload: string,
  salt: string,
  expectedCommitment: string
): boolean {
  const expectedBytes = decodeCommitmentDigestBytes(expectedCommitment);
  if (!expectedBytes) return false;
  const actualBytes = crypto
    .createHash('sha256')
    .update(`${canonicalPayload}||${salt}`, 'utf8')
    .digest();
  if (actualBytes.length !== expectedBytes.length) return false;
  return crypto.timingSafeEqual(actualBytes, expectedBytes);
}

/**
 * Compacts human-readable strings stored in Soroban `Escrow` persistent storage
 * while keeping them clean, readable, and valid UTF-8 in Trustless Work Viewer.
 * Full rich descriptions always remain stored off-chain in PostgreSQL.
 */
export function compactOnChainLabel(input: string, maxUtf8Bytes = 40): string {
  const normalized = (input || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return 'TRAMA';
  const buf = Buffer.from(normalized, 'utf8');
  if (buf.length <= maxUtf8Bytes) return normalized;
  // Ellipsis `…` is 3 bytes in UTF-8 (0xE2 0x80 0xA6)
  const ellipsisBytes = Buffer.byteLength('…', 'utf8');
  const maxPrefixBytes = Math.max(1, maxUtf8Bytes - ellipsisBytes);
  let out = normalized;
  while (Buffer.from(out, 'utf8').length > maxPrefixBytes && out.length > 1) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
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
  | 'accept-challenge-hmac'
  | 'extension-challenge-hmac'
  | 'deliverable-challenge-hmac'
  | 'cancel-challenge-hmac'
  | 'participant-view-token-hmac'
  | 'pending-deploy-payload';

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
    if (storedValue.startsWith('enc:')) {
      throw new Error('Cross-purpose ciphertext cannot be decrypted as Check-in PIN.');
    }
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

export function encryptPendingDeployAtRest(plainJson: string): string {
  const key = derivePurposeKey('pending-deploy-payload');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainJson, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `enc:deploy:v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPendingDeployAtRest(cipherText: string): string {
  const prefix = 'enc:deploy:v1:';
  if (!cipherText.startsWith(prefix)) {
    throw new Error('Invalid encrypted pending deploy payload prefix.');
  }
  const parts = cipherText.slice(prefix.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted pending deploy payload.');
  }
  const [ivHex, tagHex, encHex] = parts;
  const key = derivePurposeKey('pending-deploy-payload');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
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
  domain:
    | 'organizer-reveal'
    | 'accept-agreement'
    | 'extension-mutation'
    | 'deliverable-reveal'
    | 'cancel-unfunded' = 'organizer-reveal'
): string {
  const key = derivePurposeKey(
    domain === 'accept-agreement'
      ? 'accept-challenge-hmac'
      : domain === 'extension-mutation'
        ? 'extension-challenge-hmac'
        : domain === 'deliverable-reveal'
          ? 'deliverable-challenge-hmac'
          : domain === 'cancel-unfunded'
            ? 'cancel-challenge-hmac'
            : 'challenge-hmac'
  );
  return crypto
    .createHmac('sha256', key)
    .update(`TRAMA-CHALLENGE:${domain}:${slug}:${actorAddress}:${issuedAtEpochSec}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

export interface ParticipantViewTokenClaims {
  slug: string;
  actorAddress: string;
  expEpochSec: number;
}

export function createParticipantViewToken(
  params: { slug: string; actorAddress: string },
  ttlSeconds = 7 * 86_400
): string {
  const payload: ParticipantViewTokenClaims = {
    slug: params.slug,
    actorAddress: params.actorAddress.trim(),
    expEpochSec: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encodedPayload = Buffer.from(canonicalizeJson(payload), 'utf8').toString(
    'base64url'
  );
  const key = derivePurposeKey('participant-view-token-hmac');
  const mac = crypto
    .createHmac('sha256', key)
    .update(`TRAMA-PARTICIPANT-VIEW-V1.${encodedPayload}`, 'utf8')
    .digest('base64url');
  return `${encodedPayload}.${mac}`;
}

export function verifyParticipantViewToken(
  token: string | null | undefined,
  expectedSlug: string
): string | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, providedMac] = token.trim().split('.');
  if (!encodedPayload || !providedMac) return null;

  const key = derivePurposeKey('participant-view-token-hmac');
  const expectedMac = crypto
    .createHmac('sha256', key)
    .update(`TRAMA-PARTICIPANT-VIEW-V1.${encodedPayload}`, 'utf8')
    .digest('base64url');

  if (
    providedMac.length !== expectedMac.length ||
    !crypto.timingSafeEqual(
      Buffer.from(providedMac, 'utf8'),
      Buffer.from(expectedMac, 'utf8')
    )
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as ParticipantViewTokenClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !parsed ||
      parsed.slug !== expectedSlug ||
      !parsed.actorAddress ||
      !parsed.expEpochSec ||
      nowSec > parsed.expEpochSec
    ) {
      return null;
    }
    return parsed.actorAddress;
  } catch {
    return null;
  }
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
