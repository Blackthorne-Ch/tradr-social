import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import DecimalBase from 'decimal.js';
const Decimal = DecimalBase.clone({precision:100});
import { pool } from './db';
import { simulate, validatePlan, type Candle, type Plan } from '../engine';
import type { ArenaDTO, PublicCandle, PublicPlan, PublicResult, PublicRound, PublicUser, TapeDTO, LeaderboardDTO, ProfileDTO, LeaderRow } from './dto';

export class ServiceError extends Error { constructor(public status: number, message: string) { super(message); } }
// Database rows remain private. All outward objects are constructed field by field.
type RoundRow = { id: string; challenge_id: string; number: number; open_at: Date; lock_at: Date; replay_end_at: Date; end_at: Date; settled_at: Date | null; data: Candle[]; min_stop: string; asset: string; fee_rate: string; engine_version: string; quantity_step: string; reference_risk: string; reference_capital: string };
type PlanRow = { id: string; user_id: string; round_id: string; side: 'LONG'|'SHORT'|'PASS'; stop: string|null; target: string|null; thesis: string; submitted_at: Date };
export const iso = (value: Date | string) => new Date(value).toISOString();
const candlesDTO = (candles: Candle[]): PublicCandle[] => candles.map((c,index) => ({ seq: index, open: c.open, high: c.high, low: c.low, close: c.close }));
const planDTO = (p: PlanRow): PublicPlan => ({ id: p.id, side: p.side, stop: p.stop, target: p.target, thesis: p.thesis, submittedAt: iso(p.submitted_at) });
const resultDTO = (r: PublicResult): PublicResult => ({ status: r.status, entry: r.entry, exit: r.exit, quantity: r.quantity, fees: r.fees, gross: r.gross, net: r.net, r: r.r, reason: r.reason, exitSeq: r.exitSeq });
export async function now(client: PoolClient | typeof pool = pool): Promise<Date> { return (await client.query<{ now: Date }>('SELECT tradr_now() AS now')).rows[0].now; }
export function state(row: RoundRow, time: Date): PublicRound['state'] {
  if (time < row.open_at) return 'UPCOMING';
  if (time < row.lock_at) return 'OPEN';
  if (time < row.replay_end_at) return 'REPLAY';
  return row.settled_at ? 'SETTLED' : 'SETTLING';
}
export function revealCount(row: RoundRow, time: Date): number { return Math.min(20, Math.max(0, Math.floor((+time - +row.lock_at) / 36000))); }
export async function metric(name: string, client: PoolClient | typeof pool = pool) { await client.query('INSERT INTO metric(name,value) VALUES($1,1) ON CONFLICT(name) DO UPDATE SET value=metric.value+1',[name]); }
export async function getUser(id: string): Promise<PublicUser | null> { return (await pool.query<PublicUser>('SELECT user_id AS id,handle FROM profile WHERE user_id=$1',[id])).rows[0] ?? null; }

async function currentChallenge() {
  return (await pool.query<{ id: string; asset: string; label: string; start_at: Date; end_at: Date; data_label: string }>(`SELECT id,asset,label,start_at,end_at,data_label FROM challenge ORDER BY CASE WHEN end_at>=tradr_now() THEN 0 ELSE 1 END,CASE WHEN end_at>=tradr_now() THEN start_at END ASC,start_at DESC LIMIT 1`)).rows[0];
}
export async function arena(user: PublicUser | null): Promise<ArenaDTO> {
  const time = await now(); const speed = Number((await pool.query('SELECT speed FROM clock WHERE id=1')).rows[0].speed);
  const challenge = await currentChallenge();
  if (!challenge) return { serverNow: iso(time), clockSpeed: speed, challenge: null, rounds: [], currentRoundId: null, user };
  const rows = (await pool.query<RoundRow>(`SELECT r.*,d.data,d.min_stop,c.asset,c.fee_rate,c.engine_version,c.quantity_step,c.reference_risk,c.reference_capital FROM round r JOIN dataset d ON d.id=r.dataset_id JOIN challenge c ON c.id=r.challenge_id WHERE challenge_id=$1 ORDER BY number`,[challenge.id])).rows;
  const plans = user ? (await pool.query<PlanRow>('SELECT p.* FROM plan p JOIN round r ON r.id=p.round_id WHERE p.user_id=$1 AND r.challenge_id=$2',[user.id,challenge.id])).rows : [];
  const rounds = rows.map(row => {
    const context = row.data.slice(0,30), reference = context[29].close, revealed = revealCount(row,time);
    const contextVisible = row.number===1 || time>=row.open_at;
    // Descriptions are derived strictly from the already-visible context.
    const momentumValue = new Decimal(reference).div(context[0].open).minus(1);
    const ranges = context.reduce((sum,c) => sum.plus(new Decimal(c.high).minus(c.low).div(c.open)),new Decimal(0)).div(30).mul(100);
    const mine = plans.find(p=>p.round_id===row.id);
    return { id: row.id, number: row.number, openAt: iso(row.open_at), lockAt: iso(row.lock_at), replayEndAt: iso(row.replay_end_at), endAt: iso(row.end_at), state: state(row,time), reference: contextVisible ? reference : '0', minStop: row.min_stop, candles: contextVisible ? candlesDTO(row.data.slice(0,30+revealed)) : [], momentum: !contextVisible ? 'À venir' : momentumValue.gt('0.001') ? 'Haussier' : momentumValue.lt('-0.001') ? 'Baissier' : 'Latéral', volatility: contextVisible ? ranges.toFixed(2)+' %' : '—', myPlan: mine ? planDTO(mine) : null, revealed };
  });
  const active = rounds.find(r => +new Date(r.endAt)>+time) ?? rounds.at(-1);
  return { serverNow: iso(time), clockSpeed: speed, user, challenge: { id: challenge.id, asset: challenge.asset, label: challenge.label, startAt: iso(challenge.start_at), endAt: iso(challenge.end_at), dataLabel: challenge.data_label }, rounds, currentRoundId: active?.id ?? null };
}
export async function submitPlan(roundId: string,userId: string,input: Plan): Promise<PublicPlan> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row=(await client.query<RoundRow>(`SELECT r.*,d.data,d.min_stop,c.asset,c.fee_rate,c.engine_version,c.quantity_step,c.reference_risk,c.reference_capital FROM round r JOIN dataset d ON d.id=r.dataset_id JOIN challenge c ON c.id=r.challenge_id WHERE r.id=$1 FOR UPDATE OF r`,[roundId])).rows[0];
    if (!row) throw new ServiceError(404,'Manche introuvable.');
    const plan: Plan = { side: input.side, stop: input.side==='PASS' ? null : input.stop, target: input.side==='PASS' ? null : input.target, thesis: input.thesis.trim() };
    try { validatePlan(plan,row.data[29].close,row.min_stop); } catch { throw new ServiceError(400,'Stop, objectif ou thèse invalide.'); }
    const existing = (await client.query<PlanRow>('SELECT * FROM plan WHERE round_id=$1 AND user_id=$2',[roundId,userId])).rows[0];
    if (existing) {
      const same = existing.side===plan.side && existing.thesis===plan.thesis && (plan.side==='PASS' || new Decimal(existing.stop!).eq(plan.stop!) && new Decimal(existing.target!).eq(plan.target!));
      if (!same) throw new ServiceError(409,'Ce plan est déjà verrouillé.');
      await client.query('COMMIT'); return planDTO(existing);
    }
    // The cutoff is checked in the insertion itself against the current DB clock,
    // after acquiring the round lock. Browser clocks never authorize writes.
    const inserted = (await client.query<PlanRow>(`WITH cutoff AS MATERIALIZED(SELECT tradr_now() AS t)
      INSERT INTO plan(id,user_id,round_id,side,stop,target,thesis,submitted_at)
      SELECT $1,$2,r.id,$4,$5,$6,$7,cutoff.t FROM round r CROSS JOIN cutoff
      WHERE r.id=$3 AND cutoff.t>=r.open_at AND cutoff.t<r.lock_at AND r.settled_at IS NULL
      ON CONFLICT(user_id,round_id) DO NOTHING RETURNING *`,[randomUUID(),userId,roundId,plan.side,plan.stop??null,plan.target??null,plan.thesis])).rows[0];
    if (!inserted) throw new ServiceError(409,'Soumissions fermées : échéance serveur atteinte.');
    await metric('plans_locked',client);
    if (row.number>1 && (await client.query('SELECT 1 FROM plan p JOIN round r ON r.id=p.round_id WHERE p.user_id=$1 AND r.challenge_id=$2 AND r.number=$3',[userId,row.challenge_id,row.number-1])).rowCount) await metric('returned_next_round',client);
    await client.query('COMMIT'); return planDTO(inserted);
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}
export async function settleRound(roundId: string): Promise<{ settled: boolean; count: number }> {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const row=(await client.query<RoundRow>(`SELECT r.*,d.data,d.min_stop,c.asset,c.fee_rate,c.engine_version,c.quantity_step,c.reference_risk,c.reference_capital FROM round r JOIN dataset d ON d.id=r.dataset_id JOIN challenge c ON c.id=r.challenge_id WHERE r.id=$1 FOR UPDATE OF r`,[roundId])).rows[0];
    if (!row) throw new ServiceError(404,'Manche introuvable.');
    if (await now(client)<row.replay_end_at) throw new ServiceError(409,'Règlement prématuré.');
    if (row.settled_at) { await client.query('COMMIT'); return { settled: false,count: 0 }; }
    const plans=(await client.query<PlanRow>('SELECT * FROM plan WHERE round_id=$1 ORDER BY id',[roundId])).rows;
    for (const plan of plans) {
      if (row.engine_version !== 'tradr-tape-v1') throw new ServiceError(409,'Version de moteur non prise en charge.');
      const output=simulate(plan,row.data.slice(30).map((c,index)=>({...c,seq:30+index})),{feeRate:row.fee_rate,quantityStep:row.quantity_step,risk:row.reference_risk,capital:row.reference_capital});
      await client.query('INSERT INTO result(id,plan_id,payload) VALUES($1,$2,$3) ON CONFLICT(plan_id) DO NOTHING',[randomUUID(),plan.id,JSON.stringify(output)]);
    }
    await client.query('UPDATE round SET settled_at=tradr_now() WHERE id=$1',[roundId]);
    await client.query('COMMIT'); return { settled:true,count:plans.length };
  } catch(e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
}

type TapeRow = PlanRow & { result_id: string; payload: PublicResult; handle: string; number: number; asset: string; data_label: string; data: Candle[]; settled_at: Date; challenge_id: string };
export async function tapes(userId?: string, following=false, id?: string, profileId?: string): Promise<TapeDTO[]> {
  const rows = (await pool.query<TapeRow>(`SELECT p.*,x.id AS result_id,x.payload,u.handle,r.number,c.asset,c.data_label,d.data,r.settled_at,r.challenge_id FROM result x JOIN plan p ON p.id=x.plan_id JOIN profile u ON u.user_id=p.user_id JOIN round r ON r.id=p.round_id JOIN challenge c ON c.id=r.challenge_id JOIN dataset d ON d.id=r.dataset_id WHERE r.settled_at IS NOT NULL AND r.replay_end_at<=tradr_now() AND ($1::text IS NULL OR x.id=$1) AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM follow f WHERE f.follower_id=$3 AND f.followed_id=p.user_id)) AND ($4::text IS NULL OR p.user_id=$4) ORDER BY r.open_at DESC,u.handle,x.id ${profileId ? '' : 'LIMIT 200'}`,[id??null,following,userId??null,profileId??null])).rows;
  return rows.map(row=>({ id:row.result_id,user:{id:row.user_id,handle:row.handle},roundNumber:row.number,asset:row.asset,dataLabel:row.data_label,plan:planDTO(row),result:resultDTO(row.payload),candles:candlesDTO(row.data),settledAt:iso(row.settled_at),challengeId:row.challenge_id }));
}
export async function leaderboard(userId?: string): Promise<LeaderboardDTO> {
  const challenge=await currentChallenge();
  if (!challenge) return {status:'PROVISIONAL',challengeId:null,label:'Aucun challenge programmé',rows:[],me:null};
  const count=Number((await pool.query('SELECT count(*) FROM round WHERE challenge_id=$1 AND settled_at IS NOT NULL AND replay_end_at<=tradr_now()',[challenge.id])).rows[0].count);
  const final=count===3 && await now()>=challenge.end_at;
  const users=(await pool.query<{ id:string;handle:string;plans:string;results:PublicResult[] }>(`SELECT u.user_id AS id,u.handle,count(p.id)::text AS plans,coalesce(jsonb_agg(x.payload) FILTER(WHERE r.settled_at IS NOT NULL AND r.replay_end_at<=tradr_now() AND x.id IS NOT NULL),'[]'::jsonb) AS results FROM profile u JOIN plan p ON p.user_id=u.user_id JOIN round r ON r.id=p.round_id LEFT JOIN result x ON x.plan_id=p.id WHERE r.challenge_id=$1 AND r.settled_at IS NOT NULL AND r.replay_end_at<=tradr_now() GROUP BY u.user_id,u.handle`,[challenge.id])).rows;
  const rows:LeaderRow[]=users.map(u=>({rank:null,user:{id:u.id,handle:u.handle},r:u.results.reduce((s,r)=>s.plus(r.r),new Decimal(0)).toString(),worst:u.results.reduce((s,r)=>Decimal.min(s,r.r),new Decimal(u.results[0]?.r??0)).toString(),participation:Number(u.plans),eligible:Number(u.plans)>=(final?3:Math.max(count,1)) && u.results.some(r=>r.status==='EXECUTED')}));
  rows.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||new Decimal(b.r).cmp(a.r)||new Decimal(b.worst).cmp(a.worst)||a.user.handle.localeCompare(b.user.handle)||a.user.id.localeCompare(b.user.id));
  let previous:LeaderRow|undefined; let rank=0;
  for(let i=0;i<rows.length;i++) if(rows[i].eligible) { if(!previous||rows[i].r!==previous.r||rows[i].worst!==previous.worst) rank=i+1; rows[i].rank=rank; previous=rows[i]; }
  return {status:final?'FINAL':'PROVISIONAL',challengeId:challenge.id,label:challenge.label,rows:rows.slice(0,10),me:rows.find(r=>r.user.id===userId)??null};
}
export async function profile(handle:string,userId?:string):Promise<ProfileDTO> {
  const user=(await pool.query<PublicUser>('SELECT user_id AS id,handle FROM profile WHERE handle=$1',[handle])).rows[0];
  if(!user) throw new ServiceError(404,'Profil introuvable.');
  const history=await tapes(undefined,false,undefined,user.id);
  const absences=(await pool.query<{roundId:string;roundNumber:number;asset:string}>(`SELECT r.id AS "roundId",r.number AS "roundNumber",c.asset FROM round r JOIN challenge c ON c.id=r.challenge_id WHERE r.settled_at IS NOT NULL AND r.replay_end_at<=tradr_now() AND NOT EXISTS(SELECT 1 FROM plan p WHERE p.round_id=r.id AND p.user_id=$1) ORDER BY r.open_at DESC`,[user.id])).rows;
  const followers=Number((await pool.query('SELECT count(*) FROM follow WHERE followed_id=$1',[user.id])).rows[0].count);
  const following=!!(userId && (await pool.query('SELECT 1 FROM follow WHERE follower_id=$1 AND followed_id=$2',[userId,user.id])).rowCount);
  return {user,followers,following,history:[...history.filter(t=>t.user.id===user.id),...absences.map(a=>({...a,status:'ABSENT' as const}))]};
}
export async function follow(handle:string,userId:string,enabled:boolean) {
  const target=(await pool.query<{id:string}>('SELECT user_id AS id FROM profile WHERE handle=$1',[handle])).rows[0];
  if(!target) throw new ServiceError(404,'Profil introuvable.');
  if(target.id===userId) throw new ServiceError(400,'Tu ne peux pas te suivre.');
  if(enabled) await pool.query('INSERT INTO follow(follower_id,followed_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[userId,target.id]);
  else await pool.query('DELETE FROM follow WHERE follower_id=$1 AND followed_id=$2',[userId,target.id]);
  return {following:enabled};
}
