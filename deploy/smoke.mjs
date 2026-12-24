// Destructive operations are confined to a new, uniquely named local test project.
// This never reads deploy/.env, contacts a hosting provider, or publishes an image.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const root=fileURLToPath(new URL('../',import.meta.url));
const project=`tradr-preflight-${process.pid}`;
const directory=resolve(root,'.local',project);
await mkdir(directory,{recursive:true,mode:0o700});
const envfile=resolve(directory,'.env');
const password=randomBytes(24).toString('hex');
const port=process.env.TRADR_SMOKE_PORT ?? '3137';
await writeFile(envfile,[`TRADR_IMAGE=${process.env.TRADR_IMAGE ?? 'tradr-sol:prepare'}`,'POSTGRES_USER=tradr','POSTGRES_DB=tradr',`POSTGRES_PASSWORD=${password}`,`DATABASE_URL=postgresql://tradr:${password}@db:5432/tradr`,'BETTER_AUTH_URL=https://tradr.example.com',`BETTER_AUTH_SECRET=${randomBytes(48).toString('hex')}`,'TRADR_TRUST_PROXY=1',`WEB_PORT=${port}`].join('\n')+'\n',{mode:0o600});
const dockerEnv={...process.env};
for(const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) delete dockerEnv[key];
const docker=(...args)=>{try{return execFileSync('docker',['--host=unix:///var/run/docker.sock',...args],{cwd:root,env:dockerEnv,encoding:'utf8',timeout:180000,stdio:['ignore','pipe','pipe']});}catch(error){throw new Error('Docker '+args[0]+' failed: '+String(error.stderr ?? error.message).slice(-1800));}};
const compose=(...args)=>docker('compose','--project-name',project,'--env-file',envfile,'-f',resolve(root,'deploy/compose.yaml'),...args);
const ops=(...args)=>compose('run','--rm','--no-deps','ops',...args);
const base=`http://127.0.0.1:${port}`;
async function until(check){for(let i=0;i<60;i++){if(await check()) return;await delay(500);}throw new Error('Local preflight timed out');}
try {
  console.log('Validating Compose and starting an isolated local stack…');
  compose('config','--quiet');
  compose('up','--no-build','-d','--wait','--wait-timeout','120','web','worker');
  assert.equal((await fetch(base+'/api/health/live')).status,200);
  assert.equal((await fetch(base+'/api/health/ready')).status,200);
  const arena=await fetch(base+'/api/arena');assert.equal(arena.status,200);assert.equal((await arena.json()).challenge,null);
  compose('exec','-T','web','node','--input-type=module','-e',`import {existsSync} from 'node:fs'; if(process.getuid()===0 || ['.env','.env.local','.local','private-data','tests','node_modules/embedded-postgres'].some(existsSync)) process.exit(1);`);
  console.log('Health, fresh database, non-root runtime and excluded private/dev files: OK');
  ops('node','ops/team.mjs','migrate');
  for(const command of ['seed','clock']) {
    assert.throws(()=>ops('node','ops/team.mjs',command),undefined,`${command} must be blocked in production`);
  }
  console.log('Migration replay and production seed/clock protection: OK');
  // Exercise the real worker with one private, randomly generated past window.
  const result=ops('node','--input-type=module','-e',`
    import {Pool} from 'pg';import {randomUUID,randomInt,createHash} from 'node:crypto';
    const db=new Pool({connectionString:process.env.DATABASE_URL});const c=await db.connect();
    try {await c.query('BEGIN');const user=randomUUID(),challenge=randomUUID(),round=randomUUID(),dataset=randomUUID(),plan=randomUUID();
      const start=(await c.query("SELECT clock_timestamp()-interval '2 hours' AS t")).rows[0].t;
      const data=Array.from({length:50},(_,seq)=>{const price=100+randomInt(0,100)/100;return {seq,ts_utc:new Date(Date.UTC(2020,0,1,0,seq)).toISOString(),open:String(price),close:String(price),high:String(price+1),low:String(price-1)};});
      await c.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[user,'smoke_'+user.slice(0,8),user+'@example.test']);
      await c.query('INSERT INTO profile(user_id,handle) VALUES($1,$2)',[user,'smoke_'+user.slice(0,8)]);
      await c.query("INSERT INTO dataset(id,asset,data,source_label,authorized,content_hash,source_start,source_end,interval_ms) VALUES($1,'SOL/USD',$2,'SYNTHETIC smoke',true,$3,$4,$5,60000)",[dataset,JSON.stringify(data),createHash('sha256').update(JSON.stringify(data)).digest('hex'),data[0].ts_utc,data[49].ts_utc]);
      await c.query("INSERT INTO challenge(id,asset,label,start_at,end_at,data_label,draw_log) VALUES($1,'SOL/USD','Fixture conteneur',$2,$2::timestamptz+interval '1 hour','Données fictives','{}')",[challenge,start]);
      await c.query("INSERT INTO round(id,challenge_id,number,dataset_id,open_at,lock_at,replay_end_at,end_at) VALUES($1,$2,1,$3,$4,$4::timestamptz+interval '4 minutes',$4::timestamptz+interval '16 minutes',$4::timestamptz+interval '20 minutes')",[round,challenge,dataset,start]);
      await c.query("INSERT INTO plan(id,user_id,round_id,side,thesis,submitted_at) VALUES($1,$2,$3,'PASS','Fixture conteneur',$4)",[plan,user,round,start]);await c.query('COMMIT');console.log(JSON.stringify({round,plan}));
    } finally {c.release();await db.end();}
  `);
  const ids=JSON.parse(result.trim().split('\n').at(-1));
  await until(async()=>{
    const payload=await (await fetch(base+'/api/tapes')).json();return payload.tapes.some(t=>t.plan.id===ids.plan && t.result.status==='PASS' && t.result.fees==='0');
  });
  ops('node','ops/team.mjs','settle',ids.round);
  ops('node','ops/team.mjs','settle',ids.round);
  compose('stop','worker');
  const container=compose('ps','-a','-q','worker').trim();assert.equal(docker('inspect','--format','{{.State.ExitCode}}',container).trim(),'0');
  compose('start','worker');
  console.log('Worker settlement, repeated settlement and graceful SIGTERM: OK');
  compose('stop','db');
  assert.equal((await fetch(base+'/api/health/live')).status,200);
  const unavailable=await fetch(base+'/api/health/ready');assert.equal(unavailable.status,503);assert.deepEqual(await unavailable.json(),{status:'unavailable'});
  compose('start','db');
  await until(async()=> (await fetch(base+'/api/health/ready')).ok);
  await until(async()=>{try{compose('exec','-T','worker','node','scripts/check-worker.mjs');return true;}catch{return false;}});
  console.log('Database outage, safe readiness response and worker recovery: OK');
  console.log('Deployment container preflight: PASS. No publication performed.');
} finally {compose('down','--volumes','--remove-orphans');}
