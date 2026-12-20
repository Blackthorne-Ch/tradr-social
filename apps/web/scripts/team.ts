import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { pool } from '../src/server/db';
import { auth } from '../src/server/auth';
import { settleRound } from '../src/server/service';
import { validateWindow, type Candle } from '../src/engine';

type Asset = 'BTC/USD' | 'ETH/USD' | 'SOL/USD';
const ASSETS: Asset[] = ['BTC/USD', 'ETH/USD', 'SOL/USD'];
const args = process.argv.slice(2);
const command = args.shift();
const flag = (key: string) => {
  const i = args.indexOf(`--${key}`);
  return i < 0 ? undefined : args[i + 1];
};
const has = (key: string) => args.includes(`--${key}`);
const stamp = (value: string | undefined) => {
  if (!value || !Number.isFinite(Date.parse(value)) || !/(Z|[+-]\d\d:\d\d)$/.test(value)) throw new Error('Horodatage ISO avec fuseau UTC ou décalage explicite requis.');
  return new Date(value);
};
const dbNow = async () => (await pool.query<{ now: Date }>('SELECT tradr_now() AS now')).rows[0]!.now;

async function migrate() {
  const sql = await readFile(fileURLToPath(new URL('../db/001_init.sql', import.meta.url)), 'utf8');
  await pool.query(sql);
  console.log('Migration 001 appliquée (idempotente).');
}

async function importWindow(file: string, authorized: boolean) {
  const absolute = resolve(file);
  if (absolute.split(sep).includes('public')) throw new Error('Données futures interdites sous public/. Utiliser un dossier privé hors dépôt ou ignoré.');
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
  if (!raw || typeof raw !== 'object') throw new Error('Objet JSON requis.');
  const input = raw as Record<string, unknown>;
  if (!ASSETS.includes(input.asset as Asset)) throw new Error('Actif non admissible.');
  if (!authorized || input.authorized !== true) throw new Error('Importer uniquement des données autorisées : authorized:true et --authorized requis.');
  if (typeof input.sourceLabel !== 'string' || input.sourceLabel.length < 3) throw new Error('sourceLabel privé requis (licence / origine).');
  if (!Array.isArray(input.candles)) throw new Error('candles doit contenir 50 bougies.');
  validateWindow(input.candles as Candle[]);
  const data = input.candles as Candle[];
  const minStop = String(input.minStop ?? '0.01');
  if (!/^\d+(\.\d+)?$/.test(minStop) || Number(minStop) <= 0) throw new Error('minStop positif requis.');
  const hash = createHash('sha256').update(JSON.stringify({ asset: input.asset, data })).digest('hex');
  const id = randomUUID();
  const interval = Date.parse(data[1]!.ts_utc) - Date.parse(data[0]!.ts_utc);
  if (command === 'validate') return console.log(JSON.stringify({ valid: true, asset: input.asset, candles: data.length, hash }));
  await pool.query(`INSERT INTO dataset(id,asset,data,source_label,authorized,min_stop,content_hash,source_start,source_end,interval_ms)
    VALUES($1,$2,$3,$4,true,$5,$6,$7,$8,$9) ON CONFLICT(content_hash) DO NOTHING`,
  [id, input.asset, JSON.stringify(data), input.sourceLabel, minStop, hash, data[0]!.ts_utc, data.at(-1)!.ts_utc, interval]);
  console.log(JSON.stringify({ imported: id, asset: input.asset, hash }));
}

type WindowRow = { id: string; asset: Asset; source_start: Date; source_end: Date; source_label: string };
async function schedule(start: Date, seedOnly = false) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('tradr-schedule'))");
    const now = (await client.query<{ now: Date }>('SELECT tradr_now() AS now')).rows[0]!.now;
    if (!seedOnly && start < now) throw new Error('Programmer un challenge futur uniquement.');
    const conflicts = await client.query(`SELECT id FROM challenge WHERE start_at < $1::timestamptz+interval '1 hour' AND end_at > $1`, [start]);
    if (conflicts.rowCount) throw new Error('Un challenge chevauche déjà cet horaire.');
    // Previously published sources must not reveal a future window via overlapping data.
    const eligible = (await client.query<WindowRow>(`SELECT d.id,d.asset,d.source_start,d.source_end,d.source_label FROM dataset d
      WHERE d.authorized AND NOT EXISTS(SELECT 1 FROM round r JOIN dataset used ON used.id=r.dataset_id
        WHERE used.asset=d.asset AND used.source_start<=d.source_end AND used.source_end>=d.source_start)
      ORDER BY d.asset,d.source_start,d.id`)).rows;
    const triples = new Map<Asset, WindowRow[][]>();
    for (const asset of ASSETS) {
      const windows = eligible.filter(x => x.asset === asset);
      if (windows.length > 200) throw new Error('Catalogue trop grand pour cette CLI V1 : limiter à 200 fenêtres admissibles par actif.');
      const combinations: WindowRow[][] = [];
      for (let a = 0; a < windows.length; a++) for (let b = a + 1; b < windows.length; b++) {
        if (windows[a]!.source_end >= windows[b]!.source_start) continue;
        for (let c = b + 1; c < windows.length; c++) {
          if (windows[b]!.source_end < windows[c]!.source_start) combinations.push([windows[a]!, windows[b]!, windows[c]!]);
        }
      }
      if (combinations.length) triples.set(asset, combinations);
    }
    const previous = (await client.query<{ asset: Asset }>('SELECT asset FROM challenge WHERE start_at<$1 ORDER BY start_at DESC LIMIT 1', [start])).rows[0]?.asset;
    let candidates = [...triples.keys()];
    if (candidates.length > 1 && previous) candidates = candidates.filter(x => x !== previous);
    const log: Record<string, unknown> = {
      algorithm: 'asset-uniform-then-window-triple-uniform-v1', candidates,
      eligibleTriples: Object.fromEntries([...triples].map(([asset, choices]) => [asset, choices.length])), previousAsset: previous ?? null,
      decidedAt: now.toISOString(), requestedStart: start.toISOString(),
    };
    if (!candidates.length) {
      log.status = 'DEFERRED'; log.reason = 'Aucun actif ne possède trois fenêtres autorisées non chevauchantes inutilisées.';
      await client.query('INSERT INTO schedule_log(id,payload) VALUES($1,$2)', [randomUUID(), JSON.stringify(log)]);
      await client.query('COMMIT');
      console.log(JSON.stringify(log, null, 2));
      return null;
    }
    const assetIndex = randomInt(candidates.length);
    const asset = candidates[assetIndex]!;
    const choices = triples.get(asset)!;
    const windowIndex = randomInt(choices.length);
    const chosen = choices[windowIndex]!;
    Object.assign(log, { status: 'SCHEDULED', assetIndex, asset, windowIndex, datasetIds: chosen.map(x => x.id), uniqueAsset: candidates.length === 1 });
    const id = randomUUID();
    const dataLabel = chosen.every(x => x.source_label.startsWith('SYNTHETIC')) ? 'Données fictives · fixture publiable' : 'Fenêtres privées autorisées';
    await client.query(`INSERT INTO challenge(id,asset,label,start_at,end_at,data_label,draw_log)
      VALUES($1,$2,$3,$4,$4::timestamptz+interval '1 hour',$5,$6)`,
    [id, asset, seedOnly ? 'Édition témoin · fictive' : 'TRADR TAPE · Édition locale', start, dataLabel, JSON.stringify(log)]);
    for (let i = 0; i < 3; i++) {
      const open = new Date(start.getTime() + i * 20 * 60_000);
      await client.query(`INSERT INTO round(id,challenge_id,number,dataset_id,open_at,lock_at,replay_end_at,end_at)
        VALUES($1,$2,$3,$4,$5,$5::timestamptz+interval '4 minutes',$5::timestamptz+interval '16 minutes',$5::timestamptz+interval '20 minutes')`,
      [randomUUID(), id, i + 1, chosen[i]!.id, open]);
    }
    await client.query('INSERT INTO schedule_log(id,payload) VALUES($1,$2)', [randomUUID(), JSON.stringify(log)]);
    await client.query('COMMIT');
    console.log(JSON.stringify({ challengeId: id, ...log }, null, 2));
    return id;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

function synthetic(asset: Asset, batch: number): Candle[] {
  const base = asset === 'BTC/USD' ? 10000000 : asset === 'ETH/USD' ? 320000 : 15000;
  let price = base;
  const source = Date.UTC(2020, 0, 1 + batch * 2);
  return Array.from({ length: 50 }, (_, seq) => {
    const open = price;
    const movement = randomInt(-50, 51) * Math.max(1, Math.floor(base / 20000));
    const close = Math.max(1, open + movement);
    const high = Math.max(open, close) + randomInt(1, 21) * Math.max(1, Math.floor(base / 20000));
    const low = Math.max(1, Math.min(open, close) - randomInt(1, 21) * Math.max(1, Math.floor(base / 20000)));
    price = close;
    return { seq, ts_utc: new Date(source + seq * 60_000).toISOString(), open: (open / 100).toFixed(2), high: (high / 100).toFixed(2), low: (low / 100).toFixed(2), close: (close / 100).toFixed(2) };
  });
}

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed fictif interdit en production.');
  if ((await pool.query('SELECT id FROM challenge LIMIT 1')).rowCount) throw new Error('Seed réservé à une DB locale vide de challenges.');
  const users: { id: string; name: string }[] = [];
  for (const name of ['alice', 'bob']) {
    const existing = (await pool.query<{ id: string }>('SELECT id FROM "user" WHERE email=$1', [`${name}@example.test`])).rows[0];
    if (existing) users.push({ id: existing.id, name });
    else {
      const response = await auth.api.signUpEmail({ body: { email: `${name}@example.test`, password: 'Tradr-demo-2026!', name } });
      users.push({ id: response.user.id, name });
    }
  }
  for (const asset of ASSETS) for (let i = 0; i < 9; i++) {
    const candles = synthetic(asset, i);
    validateWindow(candles);
    await pool.query(`INSERT INTO dataset(id,asset,data,source_label,authorized,min_stop,content_hash,source_start,source_end,interval_ms)
      VALUES($1,$2,$3,$4,true,0.01,$5,$6,$7,60000)`, [randomUUID(), asset, JSON.stringify(candles), 'SYNTHETIC · générées localement; aucune source historique', createHash('sha256').update(JSON.stringify({ asset, candles })).digest('hex'), candles[0]!.ts_utc, candles[49]!.ts_utc]);
  }
  const now = await dbNow();
  const historyId = await schedule(new Date(now.getTime() - 2 * 3600_000), true);
  if (historyId) {
    const rounds = (await pool.query<{ id: string; open_at: Date; data: Candle[] }>(`SELECT r.id,r.open_at,d.data FROM round r JOIN dataset d ON d.id=r.dataset_id WHERE r.challenge_id=$1 ORDER BY number`, [historyId])).rows;
    for (const round of rounds) {
      const reference = Number(round.data[29]!.close);
      for (const user of users) {
        const side = user.name === 'alice' ? 'LONG' : 'SHORT';
        const stop = reference * (side === 'LONG' ? .99 : 1.01);
        const target = reference * (side === 'LONG' ? 1.02 : .98);
        await pool.query(`INSERT INTO plan(id,user_id,round_id,side,stop,target,thesis,submitted_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [randomUUID(), user.id, round.id, side, stop.toFixed(2), target.toFixed(2), 'Plan témoin fictif pour découvrir le Tape.', new Date(round.open_at.getTime() + 1000)]);
      }
      await settleRound(round.id);
    }
  }
  await schedule(new Date((await dbNow()).getTime() + 60_000));
  console.log('Seed terminé. alice@example.test / bob@example.test — mot de passe local : Tradr-demo-2026!');
}

async function settle() {
  const id = args[0];
  const ids = id ? [id] : (await pool.query<{ id: string }>('SELECT id FROM round WHERE settled_at IS NULL AND replay_end_at<=tradr_now() ORDER BY open_at')).rows.map(x => x.id);
  for (const roundId of ids) { await settleRound(roundId); console.log(`Réglé : ${roundId}`); }
}
async function inspect() {
  const challenges = (await pool.query(`SELECT c.id,c.asset,c.label,c.start_at,c.end_at,c.data_label,
    jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'lockAt',r.lock_at,'replayEndAt',r.replay_end_at,'settledAt',r.settled_at) ORDER BY r.number) rounds
    FROM challenge c JOIN round r ON r.challenge_id=c.id GROUP BY c.id ORDER BY c.start_at`)).rows;
  console.log(JSON.stringify({ now: await dbNow(), clock: (await pool.query('SELECT * FROM clock')).rows[0], challenges }, null, 2));
}
async function clock() {
  if (process.env.NODE_ENV === 'production') throw new Error('Horloge de test interdite en production.');
  const speed = Number(flag('speed') ?? 1);
  if (!Number.isFinite(speed) || speed <= 0 || speed > 10000) throw new Error('Vitesse comprise entre 0 et 10000 (excluant zéro).');
  const at = flag('at') ? stamp(flag('at')) : await dbNow();
  await pool.query('UPDATE clock SET virtual_epoch=$1,real_epoch=clock_timestamp(),speed=$2 WHERE id=1', [at, speed]);
  console.log(JSON.stringify({ now: await dbNow(), speed, scope: 'DB locale entière; ne change pas les règles du moteur' }));
}
async function main() {
  switch (command) {
    case 'migrate': return migrate();
    case 'seed': return seed();
    case 'validate': case 'import': {
      const file = args[0]; if (!file || file.startsWith('--')) throw new Error('Fichier JSON local requis.');
      return importWindow(file, has('authorized'));
    }
    case 'schedule': return schedule(flag('start') ? stamp(flag('start')) : new Date((await dbNow()).getTime() + 120000));
    case 'inspect': return inspect();
    case 'settle': return settle();
    case 'metrics': return console.log(JSON.stringify((await pool.query('SELECT name,value FROM metric ORDER BY name')).rows, null, 2));
    case 'clock': return clock();
    case 'worker': {
      console.log('Worker : règlement toutes les 1 s. Arrêt gracieux sur SIGTERM.');
      const controller=new AbortController();
      const stop=()=>controller.abort();
      process.once('SIGINT',stop);process.once('SIGTERM',stop);
      const heartbeat=process.env.TRADR_WORKER_HEARTBEAT ?? '.runtime/worker-heartbeat';
      try {
        await mkdir(resolve(heartbeat,'..'),{recursive:true});
        while(!controller.signal.aborted) {
          await settle();
          await writeFile(heartbeat,'ok',{mode:0o600});
          await delay(1000,undefined,{signal:controller.signal}).catch(error=>{if(!controller.signal.aborted) throw error;});
        }
      } finally { process.off('SIGINT',stop);process.off('SIGTERM',stop); }
      return;
    }
    default: console.log('team migrate | seed | validate FILE --authorized | import FILE --authorized | schedule [--start ISO] | inspect | settle [ROUND_ID] | worker | metrics | clock --speed N [--at ISO]');
  }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Échec CLI'); process.exitCode = 1; }).finally(async () => { await pool.end(); });
