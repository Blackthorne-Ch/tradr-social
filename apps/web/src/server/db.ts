import { Pool } from 'pg';

// A server-only connection pool. No database URL is exposed to client components.
const globalPg = globalThis as unknown as { tradrPool?: Pool };
export const pool = globalPg.tradrPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
if (process.env.NODE_ENV !== 'production') globalPg.tradrPool = pool;
