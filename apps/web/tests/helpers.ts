import { Pool } from 'pg';
import type { APIRequestContext } from '@playwright/test';

export const databaseUrl = process.env.DATABASE_URL;
export const pool = new Pool({ connectionString: databaseUrl });
export const password = 'Tape-Test-Password-2026!';
export async function register(api: APIRequestContext, handle: string) {
  const response = await api.post('/api/auth/sign-up/email', {
    data: { name: handle, email: `${handle}@example.test`, password },
    headers: { Origin: process.env.E2E_BASE_URL ?? 'http://localhost:3000' },
  });
  if (!response.ok()) throw new Error(`Signup: ${response.status()} ${await response.text()}`);
  return response.json() as Promise<{user:{id:string}}>;
}
export async function moveClock(instant: string) {
  await pool.query('UPDATE clock SET virtual_epoch=$1,real_epoch=clock_timestamp(),speed=1 WHERE id=1', [instant]);
}
export async function firstRound() {
  const { rows } = await pool.query('SELECT r.*,d.data FROM round r JOIN challenge c ON c.id=r.challenge_id JOIN dataset d ON d.id=r.dataset_id ORDER BY c.start_at DESC,r.number ASC LIMIT 1');
  if (!rows[0]) throw new Error('No seed: npm run cli -- seed');
  return rows[0] as {id:string;open_at:Date;lock_at:Date;replay_end_at:Date;end_at:Date;data:{seq:number;ts_utc:string;open:string;high:string;low:string;close:string}[]};
}
