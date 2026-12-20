import { Pool } from 'pg';
import { assertProductionEnvironment } from './deployment';
if (process.env.TRADR_DEPLOYMENT === 'production') assertProductionEnvironment(process.env);

// A server-only connection pool. No database URL is exposed to client components.
const globalPg = globalThis as unknown as { tradrPool?: Pool };
export const pool = globalPg.tradrPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
if (process.env.NODE_ENV !== 'production') globalPg.tradrPool = pool;

if (pool.listenerCount('error') === 0) {
  pool.on('error',()=>console.error('PostgreSQL idle connection lost; reconnect on the next query.'));
}
