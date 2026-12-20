import type { NextRequest } from 'next/server';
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

export function extractClientIp(request: NextRequest): string {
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
