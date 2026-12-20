import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const DEFAULT_LOCAL_DB_URL =
  'postgresql://trama:trama_local_dev_password@127.0.0.1:5434/trama_stellar';

declare global {
  // eslint-disable-next-line no-var
  var __tramaPgPool: Pool | undefined;
}

export function isVercelRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.VERCEL_URL
  );
}

export function isDatabaseConfigured(): boolean {
  const raw = process.env.DATABASE_URL?.trim() || '';
  if (isVercelRuntime()) {
    if (!raw) return false;
    if (raw.includes('127.0.0.1') || raw.includes('localhost')) {
      return false;
    }
    return true;
  }
  return true;
}

const connectionString =
  process.env.DATABASE_URL?.trim() || DEFAULT_LOCAL_DB_URL;

const isLocalConnection =
  connectionString.includes('127.0.0.1') ||
  connectionString.includes('localhost');

const pool =
  globalThis.__tramaPgPool ??
  new Pool({
    connectionString,
    max: isVercelRuntime() ? 3 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ...(isLocalConnection ? {} : { ssl: { rejectUnauthorized: false } }),
  });

globalThis.__tramaPgPool = pool;

export const db = drizzle(pool, { schema });
export { pool };
