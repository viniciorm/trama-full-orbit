import { beforeEach, describe, expect, it } from 'vitest';
import {
  RateLimitError,
  assertMaxPayloadBytes,
  assertNotLockedOut,
  enforceRateLimit,
  recordSecurityFailure,
  resetRateLimiterForTests,
} from '@/lib/rate-limit';

describe('API rate limiting, PIN brute-force lockout, and payload caps', () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it('blocks requests exceeding sliding-window quota with HTTP 429 and Retry-After', () => {
    for (let i = 0; i < 3; i++) {
      enforceRateLimit({
        bucket: 'test:faucet',
        identifier: '203.0.113.10',
        maxRequests: 3,
        windowMs: 60_000,
      });
    }

    let caught: unknown = null;
    try {
      enforceRateLimit({
        bucket: 'test:faucet',
        identifier: '203.0.113.10',
        maxRequests: 3,
        windowMs: 60_000,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RateLimitError);
    expect((caught as RateLimitError).httpStatus).toBe(429);
    expect((caught as RateLimitError).retryAfterSeconds).toBeGreaterThan(0);

    // Other client IPs remain unaffected
    expect(() =>
      enforceRateLimit({
        bucket: 'test:faucet',
        identifier: '198.51.100.22',
        maxRequests: 3,
        windowMs: 60_000,
      })
    ).not.toThrow();
  });

  it('locks out 6-digit PIN/QR brute-force attempts after 5 failures on an agreement', () => {
    const key = 'acuerdo-demo:203.0.113.55';
    for (let i = 0; i < 5; i++) {
      assertNotLockedOut({
        bucket: 'checkin-pin',
        identifier: key,
        maxFailures: 5,
        windowMs: 600_000,
        message: 'Bloqueado por intentos fallidos',
      });
      recordSecurityFailure({
        bucket: 'checkin-pin',
        identifier: key,
        windowMs: 600_000,
      });
    }

    expect(() =>
      assertNotLockedOut({
        bucket: 'checkin-pin',
        identifier: key,
        maxFailures: 5,
        windowMs: 600_000,
        message: 'Bloqueado por intentos fallidos',
      })
    ).toThrow(/Bloqueado por intentos fallidos/);
  });

  it('rejects oversized JSON payloads with HTTP 413', () => {
    const huge = 'x'.repeat(25_000);
    expect(() => assertMaxPayloadBytes(huge, 24_576)).toThrow(/excede el límite/);
  });
});
