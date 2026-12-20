import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { pool } from './db';
import { trustedOrigins } from './origins';

export const auth = betterAuth({
  database: pool,
  trustedOrigins,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
  emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
  session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
  rateLimit: { enabled: true, storage: 'database', window: 60, max: 30 },
  advanced: { ipAddress: { ipAddressHeaders: ['x-real-ip'] }, database: { generateId: () => crypto.randomUUID() } },
  databaseHooks: {
    user: { create: {
      before: async (user) => {
        const handle = user.name.toLowerCase();
        if (!/^[a-z0-9_]{3,24}$/.test(handle)) throw new APIError('BAD_REQUEST', { message: 'Pseudo : 3 à 24 lettres, chiffres ou _.' });
        const existing = await pool.query('SELECT 1 FROM profile WHERE handle=$1', [handle]);
        if (existing.rowCount) throw new APIError('BAD_REQUEST', { message: 'Ce pseudo existe déjà.' });
        return { data: { ...user, name: handle } };
      },
      after: async (user) => { await pool.query('INSERT INTO profile(user_id,handle) VALUES($1,$2)', [user.id, user.name.toLowerCase()]); },
    } },
  },
});
