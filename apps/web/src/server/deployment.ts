// No environment values are included in errors: database URLs and session secrets are private.
export function assertProductionEnvironment(env: Readonly<Record<string, string | undefined>>): void {
  const errors: string[] = [];
  if (env.NODE_ENV !== 'production') errors.push('NODE_ENV doit être production');
  if (env.TRADR_DEPLOYMENT !== 'production') errors.push('TRADR_DEPLOYMENT doit être production');
  try {
    const url = new URL(env.DATABASE_URL ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw new Error();
    if (/replace|placeholder|example|change/i.test(url.password)) throw new Error();
  } catch { errors.push('DATABASE_URL doit désigner une DB PostgreSQL avec une configuration renseignée'); }
  const secret = env.BETTER_AUTH_SECRET ?? '';
  if (secret.length < 32 || /change|example|fixture|local-only|build-only|ci-|password|replace/i.test(secret)) errors.push('BETTER_AUTH_SECRET doit être une nouvelle valeur privée de 32 caractères minimum');
  try {
    const url = new URL(env.BETTER_AUTH_URL ?? '');
    if (url.protocol !== 'https:' || url.origin !== env.BETTER_AUTH_URL || url.username || url.password || url.hostname.includes('*') || /(^localhost$|\.localhost$|\.invalid$)/.test(url.hostname)) throw new Error();
  } catch { errors.push('BETTER_AUTH_URL doit être une origine HTTPS exacte sans chemin'); }
  for (const origin of (env.TRADR_TRUSTED_ORIGINS ?? '').split(',').map(s=>s.trim()).filter(Boolean)) {
    try { const url=new URL(origin); if(url.protocol!=='https:' || url.origin!==origin || url.hostname.includes('*')) throw new Error(); }
    catch { errors.push('TRADR_TRUSTED_ORIGINS doit contenir seulement des origines HTTPS exactes'); }
  }
  if (env.TRADR_TRUST_PROXY !== '1') errors.push('TRADR_TRUST_PROXY=1 exige un reverse proxy qui écrase les en-têtes IP');
  if (errors.length) throw new Error(errors.join('\n'));
}
