import { DomainRuleError } from '@/core/domain/state-machine';

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const DECODE_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  // Also accept standard RFC 4648 §4 '+' (62) and '/' (63) for interoperability
  table['+'.charCodeAt(0)] = 62;
  table['/'.charCodeAt(0)] = 63;
  return table;
})();

/**
 * Pure RFC 4648 §5 Base64URL encoder (unpadded, URL-safe `-` and `_`).
 * Does not rely on `window.btoa` or Node `Buffer`, working identically in browser and server runtimes.
 */
export function encodeBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const len = arr.length;
  let out = '';
  let i = 0;

  while (i + 2 < len) {
    const n = (arr[i] << 16) | (arr[i + 1] << 8) | arr[i + 2];
    out +=
      BASE64URL_ALPHABET[(n >> 18) & 63] +
      BASE64URL_ALPHABET[(n >> 12) & 63] +
      BASE64URL_ALPHABET[(n >> 6) & 63] +
      BASE64URL_ALPHABET[n & 63];
    i += 3;
  }

  const rem = len - i;
  if (rem === 1) {
    const n = arr[i];
    out +=
      BASE64URL_ALPHABET[(n >> 2) & 63] + BASE64URL_ALPHABET[(n & 0x03) << 4];
  } else if (rem === 2) {
    const n = (arr[i] << 8) | arr[i + 1];
    out +=
      BASE64URL_ALPHABET[(n >> 10) & 63] +
      BASE64URL_ALPHABET[(n >> 4) & 63] +
      BASE64URL_ALPHABET[(n & 0x0f) << 2];
  }

  return out;
}

/**
 * Strict RFC 4648 §4/§5 Base64 / Base64URL decoder returning a `Uint8Array`.
 * - Eliminates `window.atob()` and silent Node `Buffer.from(..., 'base64')` truncation.
 * - Normalizes URL-safe `-` (62) and `_` (63) as well as `+` (62) and `/` (63).
 * - Tolerates ASCII whitespace and optional `=` / `==` padding.
 * - Rejects empty strings, impossible `% 4 === 1` lengths, invalid characters, `===`, and mid-string `=`.
 */
export function decodeBase64UrlToUint8Array(input: string): Uint8Array {
  if (typeof input !== 'string') {
    throw new DomainRuleError(
      'INVALID_BASE64URL_ENCODING',
      'Se esperaba una cadena codificada en Base64URL.',
      400
    );
  }

  const compact = input.replace(/[\t\n\r ]+/g, '');
  if (compact.length === 0) {
    throw new DomainRuleError(
      'INVALID_BASE64URL_ENCODING',
      'La cadena Base64URL está vacía.',
      400
    );
  }

  let padCount = 0;
  let end = compact.length;
  while (end > 0 && compact.charCodeAt(end - 1) === 61 /* '=' */) {
    padCount++;
    end--;
  }

  if (padCount > 2 || end === 0) {
    throw new DomainRuleError(
      'INVALID_BASE64URL_ENCODING',
      'El relleno (=) de la cadena Base64URL no es válido.',
      400
    );
  }

  if (padCount > 0 && (end + padCount) % 4 !== 0) {
    throw new DomainRuleError(
      'INVALID_BASE64URL_ENCODING',
      'La longitud con relleno (=) de la cadena Base64URL no es múltiplo de 4.',
      400
    );
  }

  const rem = end % 4;
  if (rem === 1) {
    throw new DomainRuleError(
      'INVALID_BASE64URL_ENCODING',
      'Longitud Base64URL inválida (residuo mod 4 igual a 1).',
      400
    );
  }

  const fullGroups = Math.floor(end / 4);
  const extraBytes = rem === 2 ? 1 : rem === 3 ? 2 : 0;
  const out = new Uint8Array(fullGroups * 3 + extraBytes);

  const readSextet = (idx: number): number => {
    const code = compact.charCodeAt(idx);
    const val = code < 128 ? DECODE_LOOKUP[code] : -1;
    if (val === -1) {
      throw new DomainRuleError(
        'INVALID_BASE64URL_ENCODING',
        'La cadena Base64URL contiene caracteres fuera del alfabeto permitido.',
        400
      );
    }
    return val;
  };

  let inPos = 0;
  let outPos = 0;

  for (let g = 0; g < fullGroups; g++) {
    const c0 = readSextet(inPos++);
    const c1 = readSextet(inPos++);
    const c2 = readSextet(inPos++);
    const c3 = readSextet(inPos++);
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[outPos++] = (triple >> 16) & 0xff;
    out[outPos++] = (triple >> 8) & 0xff;
    out[outPos++] = triple & 0xff;
  }

  if (rem === 2) {
    const c0 = readSextet(inPos++);
    const c1 = readSextet(inPos++);
    out[outPos++] = ((c0 << 2) | (c1 >> 4)) & 0xff;
  } else if (rem === 3) {
    const c0 = readSextet(inPos++);
    const c1 = readSextet(inPos++);
    const c2 = readSextet(inPos++);
    const pair = (c0 << 12) | (c1 << 6) | c2;
    out[outPos++] = (pair >> 10) & 0xff;
    out[outPos++] = (pair >> 2) & 0xff;
  }

  return out;
}
