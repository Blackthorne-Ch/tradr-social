// Exact, operator-configured origins only; never infer trust from Host or Forwarded.
export const trustedOrigins = (process.env.TRADR_TRUSTED_ORIGINS ?? '').split(',').map(s=>s.trim()).filter(Boolean).map(value=>{
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.origin!==value || url.hostname.includes('*')) throw new Error('TRADR_TRUSTED_ORIGINS must contain exact HTTP origins without paths.');
  return value;
});
