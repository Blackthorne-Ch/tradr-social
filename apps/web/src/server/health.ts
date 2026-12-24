import { pool } from './db';
export async function readiness(): Promise<boolean> {
  try {
    const row=(await pool.query(`SELECT to_regclass('public.round') IS NOT NULL AND to_regclass('public.session') IS NOT NULL AS migrated, speed, abs(extract(epoch FROM (tradr_now()-clock_timestamp()))) AS drift FROM clock WHERE id=1`)).rows[0];
    return !!row?.migrated && (process.env.TRADR_DEPLOYMENT !== 'production' || Number(row.speed)===1 && Number(row.drift)<5);
  } catch { return false; }
}
