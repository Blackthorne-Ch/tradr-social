import { createHash } from 'node:crypto';
import { z } from 'zod';
import { auth } from './auth';
import { pool } from './db';
import { trustedOrigins } from './origins';
import { getUser, ServiceError } from './service';

export const planSchema=z.discriminatedUnion('side',[
  z.object({side:z.literal('PASS'),thesis:z.string().trim().max(140),stop:z.null().optional(),target:z.null().optional()}).strict(),
  z.object({side:z.enum(['LONG','SHORT']),thesis:z.string().trim().max(140),stop:z.string().regex(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,8})?$/),target:z.string().regex(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,8})?$/)}).strict(),
]);
export const noStore={ 'Cache-Control':'private, no-store, max-age=0', 'Vary':'Cookie, Origin', 'X-Content-Type-Options':'nosniff' };
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:noStore});
export async function sessionUser(request:Request) {
  const session=await auth.api.getSession({headers:request.headers});
  return session ? getUser(session.user.id) : null;
}
export async function requireUser(request:Request) {
  const user=await sessionUser(request); if(!user) throw new ServiceError(401,'Connexion requise.'); return user;
}
export function checkOrigin(request:Request) {
  const origin=request.headers.get('origin');
  const expected=new URL(process.env.BETTER_AUTH_URL??request.url).origin;
  if(!origin || ![expected,...trustedOrigins].includes(origin)) throw new ServiceError(403,'Origine de requête refusée.');
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json') throw new ServiceError(415,'JSON requis.');
}
export async function quota(request:Request,userId:string,action:string) {
  const ip=process.env.TRADR_TRUST_PROXY==='1' ? request.headers.get('x-real-ip')??'unknown' : 'unknown';
  for(const scope of [userId,'ip:'+ip]) {
    const key=createHash('sha256').update(action+':'+scope).digest('hex');
    const r=await pool.query<{hits:number}>(`INSERT INTO quota(key,hits,expires_at) VALUES($1,1,clock_timestamp()+interval '1 minute') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN quota.expires_at<clock_timestamp() THEN 1 ELSE quota.hits+1 END,expires_at=CASE WHEN quota.expires_at<clock_timestamp() THEN clock_timestamp()+interval '1 minute' ELSE quota.expires_at END RETURNING hits`,[key]);
    if(r.rows[0].hits>30) throw new ServiceError(429,'Trop de requêtes. Réessaie dans une minute.');
  }
}
export async function body(request:Request) {
  if(Number(request.headers.get('content-length')??0)>4096) throw new ServiceError(413,'Requête trop grande.');
  const reader=request.body?.getReader();
  if(!reader) throw new ServiceError(400,'JSON requis.');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;) {
    const part=await reader.read();if(part.done) break;
    size+=part.value.byteLength;
    if(size>4096) {await reader.cancel();throw new ServiceError(413,'Requête trop grande.');}
    chunks.push(part.value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.byteLength;}
  try {return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;} catch {throw new ServiceError(400,'JSON invalide.');}
}
export async function route(fn:()=>Promise<Response>):Promise<Response> {
  try {return await fn();} catch(e) {
    if(e instanceof ServiceError) return json({error:e.message},e.status);
    if(e instanceof z.ZodError) return json({error:'Saisie invalide.'},400);
    console.error('TRADR request failed', e instanceof Error ? e.message : 'unknown');
    return json({error:'Service temporairement indisponible.'},500);
  }
}
