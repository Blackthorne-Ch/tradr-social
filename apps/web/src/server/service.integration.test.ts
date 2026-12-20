import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool } from './db';
import { arena,leaderboard,profile,settleRound,submitPlan,tapes } from './service';
import type { PublicUser } from './dto';

// Explicit opt-in: these checks use the local PostgreSQL database and virtual clock.
const suite=process.env.RUN_DB_TESTS==='1'?describe:describe.skip;
suite('PostgreSQL boundaries, privacy and settlement',()=>{
  const user:PublicUser={id:randomUUID(),handle:'test_'+randomUUID().slice(0,8)};
  let round:{id:string;open_at:Date;lock_at:Date;replay_end_at:Date;settled_at:Date|null};
  let savedClock:Record<string,unknown>;
  let receiptId:string;
  async function clock(time:Date) {
    await pool.query('UPDATE clock SET virtual_epoch=$1,real_epoch=clock_timestamp(),speed=0.000000000001 WHERE id=1',[time]);
  }
  beforeAll(async()=>{
    savedClock=(await pool.query('SELECT * FROM clock WHERE id=1')).rows[0];
    round=(await pool.query('SELECT r.* FROM round r JOIN challenge c ON c.id=r.challenge_id WHERE r.settled_at IS NULL AND NOT EXISTS(SELECT 1 FROM plan p WHERE p.round_id=r.id) ORDER BY c.start_at,r.number LIMIT 1')).rows[0];
    if(!round) throw new Error('Seed a local challenge before running DB checks');
    await pool.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[user.id,user.handle,user.handle+'@example.test']);
    await pool.query('INSERT INTO profile(user_id,handle) VALUES($1,$2)',[user.id,user.handle]);
    await clock(new Date(+round.open_at+1000));
  });
  afterAll(async()=>{
    if(round) await pool.query('UPDATE round SET settled_at=$2 WHERE id=$1',[round.id,round.settled_at]);
    await pool.query('DELETE FROM result WHERE plan_id IN(SELECT id FROM plan WHERE user_id=$1)',[user.id]);
    await pool.query('DELETE FROM plan WHERE user_id=$1',[user.id]);
    await pool.query('DELETE FROM profile WHERE user_id=$1',[user.id]);
    await pool.query('DELETE FROM "user" WHERE id=$1',[user.id]);
    if(savedClock) await pool.query('UPDATE clock SET real_epoch=$1,virtual_epoch=$2,speed=$3 WHERE id=1',[savedClock.real_epoch,savedClock.virtual_epoch,savedClock.speed]);
    await pool.end();
  });
  it('accepts concurrent identical requests once and preserves the immutable receipt',async()=>{
    const [a,b]=await Promise.all([submitPlan(round.id,user.id,{side:'PASS',thesis:'Original immutable thesis'}),submitPlan(round.id,user.id,{side:'PASS',thesis:'Original immutable thesis'})]);
    expect(a.id).toBe(b.id); receiptId=a.id;
    expect(Number((await pool.query('SELECT count(*) FROM plan WHERE user_id=$1 AND round_id=$2',[user.id,round.id])).rows[0].count)).toBe(1);
    await expect(submitPlan(round.id,user.id,{side:'PASS',thesis:'Changed'})).rejects.toMatchObject({status:409});
    const refreshed=await arena(user);expect(refreshed.rounds.find(r=>r.id===round.id)?.myPlan?.id).toBe(receiptId);
  });
  it('serves no other plan, private date, result or future candle before lock',async()=>{
    const own=await arena(user),other=await arena(null);
    expect(own.rounds.find(r=>r.id===round.id)?.myPlan?.thesis).toBe('Original immutable thesis');
    const visible=other.rounds.find(r=>r.id===round.id)!;
    expect(visible.myPlan).toBeNull();expect(visible.candles).toHaveLength(30);
    expect(visible.candles.map(c=>c.seq)).toEqual(Array.from({length:30},(_,i)=>i));
    expect(other.rounds.filter(r=>r.number>visible.number).every(r=>r.candles.length===0&&r.reference==='0')).toBe(true);
    const raw=JSON.stringify(other);expect(raw).not.toContain('Original immutable thesis');expect(raw).not.toContain('ts_utc');expect(raw).not.toContain('source_start');
    expect((await leaderboard()).rows.some(r=>r.user.id===user.id)).toBe(false);
    expect((await tapes()).some(t=>t.plan.id===receiptId)).toBe(false);
    expect((await profile(user.handle)).history.some(t=>'plan'in t&&t.plan.id===receiptId)).toBe(false);
  });
  it('rejects new plans at exact lockAt; existing receipts stay locked after refresh',async()=>{
    await clock(round.lock_at);
    const lateUser=await pool.query('SELECT user_id AS id FROM profile WHERE user_id<>$1 LIMIT 1',[user.id]);
    await expect(submitPlan(round.id,lateUser.rows[0].id,{side:'PASS',thesis:'late'})).rejects.toMatchObject({status:409});
    const dto=await arena(user),r=dto.rounds.find(r=>r.id===round.id)!;
    expect(r.state).toBe('REPLAY');expect(r.revealed).toBe(0);expect(r.myPlan?.id).toBe(receiptId);
    await expect(settleRound(round.id)).rejects.toMatchObject({status:409});
  });
  it('reveals exactly one candle after36s and exposes no result before settlement',async()=>{
    await clock(new Date(+round.lock_at+36000));
    const r=(await arena(null)).rounds.find(r=>r.id===round.id)!;
    expect(r.revealed).toBe(1);expect(r.candles).toHaveLength(31);
    await clock(round.replay_end_at);
    const end=(await arena(null)).rounds.find(r=>r.id===round.id)!;
    expect(end.state).toBe('SETTLING');expect(end.candles).toHaveLength(50);
    expect((await tapes()).some(t=>t.plan.id===receiptId)).toBe(false);
  });
  it('settles concurrent workers once and publishes finalized tapes only',async()=>{
    const outputs=await Promise.all([settleRound(round.id),settleRound(round.id)]);
    expect(outputs.filter(o=>o.settled)).toHaveLength(1);
    expect(Number((await pool.query('SELECT count(*) FROM result WHERE plan_id=$1',[receiptId])).rows[0].count)).toBe(1);
    const tape=(await tapes()).find(t=>t.plan.id===receiptId)!;
    expect(tape.result.status).toBe('PASS');expect(tape.result.fees).toBe('0');
    expect(JSON.stringify(tape)).not.toContain('@example.test');
    expect(JSON.stringify(tape)).not.toContain('ts_utc');
    expect((await settleRound(round.id)).settled).toBe(false);
  });
  it('accumulates published R without rounding after the twentieth significant digit',async()=>{
    const next=(await pool.query(`SELECT * FROM round WHERE challenge_id=(SELECT challenge_id FROM round WHERE id=$1) AND number=2`,[round.id])).rows[0];
    const precise='0.12345678901234567890123456789';
    // Isolate ranking arithmetic from replay: temporary published result fixtures.
    const payload={status:'EXECUTED',entry:'100',exit:'101',quantity:'1',fees:'0',gross:'1',net:'1',r:precise,reason:'END',exitSeq:49};
    try {
      await pool.query('UPDATE result SET payload=$2 WHERE plan_id=$1',[receiptId,JSON.stringify(payload)]);
      const planId=randomUUID();
      await pool.query(`INSERT INTO plan(id,user_id,round_id,side,thesis,submitted_at) VALUES($1,$2,$3,'PASS','Ranking precision fixture',$4)`,[planId,user.id,next.id,next.open_at]);
      await pool.query('INSERT INTO result(id,plan_id,payload) VALUES($1,$2,$3)',[randomUUID(),planId,JSON.stringify(payload)]);
      await pool.query('UPDATE round SET settled_at=replay_end_at WHERE id=$1',[next.id]);
      await clock(new Date(+next.replay_end_at+1000));
      const row=(await leaderboard(user.id)).me;
      expect(row?.r).toBe('0.24691357802469135780246913578');
      expect(row?.worst).toBe(precise);
    } finally { await pool.query('UPDATE round SET settled_at=$2 WHERE id=$1',[next.id,next.settled_at]); }
  });

});
