import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const DEFAULT_DB_URL =
  'postgresql://trama:trama_local_dev_password@127.0.0.1:5434/trama_stellar';

declare global {
  // eslint-disable-next-line no-var
  var __tramaPgPool: Pool | undefined;
}

const pool =
  globalThis.__tramaPgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL ?? DEFAULT_DB_URL,
    max: 10,
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__tramaPgPool = pool;
}

export const db = drizzle(pool, { schema });
export { pool };
