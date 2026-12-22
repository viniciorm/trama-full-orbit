import type { NextRequest } from 'next/server';
import { sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '@/db';
import { rateLimitWindows } from '@/db/schema';
import { DomainRuleError } from '@/core/domain/state-machine';

interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();
const MAX_TRACKED_KEYS = 5_000;

export class RateLimitError extends DomainRuleError {
  constructor(
    code: string,
    message: string,
    public readonly retryAfterSeconds: number
  ) {
    super(code, message, 429);
  }
}

/**
 * Extracts client IP prioritizing Vercel's edge-verified header (`x-vercel-forwarded-for`)
 * so user-supplied `x-forwarded-for` values cannot spoof IP buckets on Vercel (`SEC-04`).
 */
export function extractClientIp(request: NextRequest): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const first = vercelIp.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return 'local-client';
}

function pruneAndGetEntry(key: string, nowMs: number, windowMs: number): BucketEntry {
  if (buckets.size > MAX_TRACKED_KEYS) {
    for (const [k, v] of buckets) {
      if (v.timestamps.every((t) => nowMs - t >= windowMs)) {
        buckets.delete(k);
      }
      if (buckets.size <= MAX_TRACKED_KEYS / 2) break;
    }
  }
  const existing = buckets.get(key);
  const cutoff = nowMs - windowMs;
  if (!existing) {
    const fresh: BucketEntry = { timestamps: [] };
    buckets.set(key, fresh);
    return fresh;
  }
  existing.timestamps = existing.timestamps.filter((t) => t > cutoff);
  return existing;
}

export function enforceRateLimit(params: {
  bucket: string;
  identifier: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
}): void {
  const nowMs = Date.now();
  const key = `${params.bucket}:${params.identifier}`;
  const entry = pruneAndGetEntry(key, nowMs, params.windowMs);

  if (entry.timestamps.length >= params.maxRequests) {
    const oldest = entry.timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - nowMs) / 1000)
    );
    throw new RateLimitError(
      'RATE_LIMITED',
      params.message ||
        `Demasiadas solicitudes seguidas. Espera ${retryAfterSec}s antes de intentar nuevamente.`,
      retryAfterSec
    );
  }

  entry.timestamps.push(nowMs);
}

/**
 * Serverless-safe rate limit backed by PostgreSQL `rate_limit_windows` (`SEC-04`),
 * falling back cleanly to local in-memory buckets when DB is offline or in unit tests.
 */
export async function enforcePersistentRateLimit(params: {
  bucket: string;
  identifier: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) {
    enforceRateLimit(params);
    return;
  }

  const bucketKey = `${params.bucket}:${params.identifier}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + params.windowMs);

  try {
    const rows = await db
      .insert(rateLimitWindows)
      .values({
        bucketKey,
        hitCount: 1,
        windowStart: now,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: rateLimitWindows.bucketKey,
        set: {
          hitCount: sql`CASE WHEN ${rateLimitWindows.expiresAt} <= ${now} THEN 1 ELSE ${rateLimitWindows.hitCount} + 1 END`,
          windowStart: sql`CASE WHEN ${rateLimitWindows.expiresAt} <= ${now} THEN ${now} ELSE ${rateLimitWindows.windowStart} END`,
          expiresAt: sql`CASE WHEN ${rateLimitWindows.expiresAt} <= ${now} THEN ${expiresAt} ELSE ${rateLimitWindows.expiresAt} END`,
        },
      })
      .returning();

    const row = rows[0];
    if (row && row.hitCount > params.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((row.expiresAt.getTime() - now.getTime()) / 1000)
      );
      throw new RateLimitError(
        'RATE_LIMITED',
        params.message ||
          `Demasiadas solicitudes seguidas. Espera ${retryAfterSec}s antes de intentar nuevamente.`,
        retryAfterSec
      );
    }
  } catch (err) {
    if (err instanceof RateLimitError) {
      throw err;
    }
    enforceRateLimit(params);
  }
}

export function assertNotLockedOut(params: {
  bucket: string;
  identifier: string;
  maxFailures: number;
  windowMs: number;
  message: string;
}): void {
  const nowMs = Date.now();
  const key = `fail:${params.bucket}:${params.identifier}`;
  const entry = pruneAndGetEntry(key, nowMs, params.windowMs);
  if (entry.timestamps.length >= params.maxFailures) {
    const oldest = entry.timestamps[0] ?? nowMs;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + params.windowMs - nowMs) / 1000)
    );
    throw new RateLimitError('BRUTE_FORCE_LOCKED', params.message, retryAfterSec);
  }
}

export function recordSecurityFailure(params: {
  bucket: string;
  identifier: string;
  windowMs: number;
}): void {
  const nowMs = Date.now();
  const key = `fail:${params.bucket}:${params.identifier}`;
  const entry = pruneAndGetEntry(key, nowMs, params.windowMs);
  entry.timestamps.push(nowMs);
}

export function assertMaxPayloadBytes(
  rawText: string,
  maxBytes = 24_576
): void {
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new DomainRuleError(
      'PAYLOAD_TOO_LARGE',
      'El tamaño de la solicitud excede el límite permitido.',
      413
    );
  }
}

export function resetRateLimiterForTests(): void {
  buckets.clear();
}
