import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { databaseUrl, firstRound, moveClock, password, pool, register } from './helpers';

// This suite intentionally advances the local DB clock. Use a disposable seeded DB.
test.describe('competition security and complete mobile journey',()=>{
  test.skip(!databaseUrl || process.env.E2E_ALLOW_DB_CLOCK !== '1','Disposable seeded DATABASE_URL and E2E_ALLOW_DB_CLOCK=1 are required for tests that advance the DB clock.');
  test.afterAll(async()=>{await pool.end();});
  test('390px: login, immutable receipt, protected replay, settlement, Tape, follow, final leaderboard',async({page,browser,request})=>{
    test.setTimeout(180000);
    const round=await firstRound();
    const stamp=Date.now().toString(36);
    const handle=`qa_${stamp}`;
    const otherHandle=`qb_${stamp}`;
    await moveClock(new Date(+round.open_at+1000).toISOString());
    await page.goto('/demo');
    await page.getByRole('button',{name:'Verrouiller mon plan',exact:true}).click();
    await page.getByRole('button',{name:'Confirmer mon plan',exact:true}).click();
    await page.getByRole('button',{name:'Lancer le replay accéléré',exact:true}).click();
    await expect(page.getByText('LE TAPE · RÉSULTAT FICTIF',{exact:true})).toBeVisible();
    await page.getByRole('link',{name:'Entrer dans l’Arena',exact:true}).click();
    await expect(page).toHaveURL(/\/arena$/);
    const signed=await register(page.request,handle);
    const other=await browser.newContext({baseURL:process.env.E2E_BASE_URL??'http://localhost:3000'});
    const otherSigned=await register(other.request,otherHandle);
    await page.context().clearCookies();
    await page.reload();
    await page.getByRole('link',{name:'Se connecter',exact:true}).click();
    await page.getByLabel('E-mail privé').fill(`${handle}@example.test`);
    await page.getByLabel('Mot de passe').fill(password);
    await page.locator('form').getByRole('button',{name:'Se connecter',exact:true}).click();
    await expect(page).toHaveURL(/\/arena$/);
    const before=await page.request.get('/api/arena');
    expect(before.ok()).toBe(true);
    const arena=await before.json();
    const selected=arena.rounds.find((r:{id:string})=>r.id===round.id);
    const reference=Number(selected.reference);
    const stop=(reference*.99).toFixed(2),target=(reference*1.02).toFixed(2);
    await page.getByRole('button',{name:/Long/}).click();
    await page.getByLabel('Stop',{exact:true}).fill(stop);
    await page.getByLabel('Objectif',{exact:true}).fill(target);
    await page.locator('textarea[name=thesis]').fill('Un plan avant la suite.');
    await page.getByRole('button',{name:'Vérifier mon plan',exact:true}).click();
    await page.getByRole('button',{name:/^Verrouiller mon plan/}).click();
    await expect(page.getByRole('heading',{name:'Plan verrouillé',exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading',{name:'Plan verrouillé',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Vérifier mon plan',exact:true})).toHaveCount(0);
    const ownPlan=(await (await page.request.get('/api/arena')).json()).rounds.find((r:{id:string})=>r.id===round.id).myPlan;
    const secretThesis=`Sous le pivot, je joue le retour dans le range. ${stamp}`;
    const otherPlan={side:'SHORT',stop:(reference*1.01).toFixed(2),target:(reference*.98).toFixed(2),thesis:secretThesis};
    const anonymous=await request.post(`/api/rounds/${round.id}/plan`,{data:{side:'PASS',thesis:''},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
    expect(anonymous.status()).toBe(401);
    const concurrent=await Promise.all([
      other.request.post(`/api/rounds/${round.id}/plan`,{data:otherPlan,headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}}),
      other.request.post(`/api/rounds/${round.id}/plan`,{data:otherPlan,headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}}),
    ]);
    expect(concurrent.every(r=>r.ok())).toBe(true);
    expect((await concurrent[0].json()).id).toBe((await concurrent[1].json()).id);
    expect(Number((await pool.query('SELECT count(*) FROM plan WHERE round_id=$1 AND user_id=$2',[round.id,otherSigned.user.id])).rows[0].count)).toBe(1);
    const immutable=await page.request.post(`/api/rounds/${round.id}/plan`,{data:{side:'PASS',thesis:'Modifier'},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
    expect(immutable.status()).toBe(409);
    const csrf=await page.request.post(`/api/rounds/${round.id}/plan`,{data:{side:'PASS',thesis:''},headers:{Origin:'https://evil.example'}});
    expect(csrf.status()).toBe(403);
    const invalid=await page.request.post(`/api/rounds/${round.id}/plan`,{data:{side:'BUY',thesis:''},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
    expect(invalid.status()).toBe(400);
    const quotaKey=createHash('sha256').update('plan:'+signed.user.id).digest('hex');
    await pool.query("INSERT INTO quota(key,hits,expires_at) VALUES($1,31,clock_timestamp()+interval '1 minute') ON CONFLICT(key) DO UPDATE SET hits=31,expires_at=clock_timestamp()+interval '1 minute'",[quotaKey]);
    const limited=await page.request.post(`/api/rounds/${round.id}/plan`,{data:{side:'PASS',thesis:''},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
    expect(limited.status()).toBe(429);
    await pool.query('DELETE FROM quota WHERE key=$1',[quotaKey]);
    for (const actor of [page.request,other.request,request]) {
      const response=await actor.get('/api/arena');
      expect(response.headers()['cache-control']).toContain('no-store');
      const raw=await response.text();
      const responseArena=JSON.parse(raw);
      const active=responseArena.rounds.find((r:{id:string})=>r.id===round.id);
      expect(active.candles).toEqual(round.data.slice(0,30).map(c=>({seq:c.seq,open:c.open,high:c.high,low:c.low,close:c.close})));
      expect(active).not.toHaveProperty('result');
      expect(active).not.toHaveProperty('results');
      expect(raw).not.toContain('ts_utc');
      expect(raw).not.toContain('source_start');
      expect(raw).not.toContain(round.data[30].ts_utc);
      if(actor!==other.request)expect(raw).not.toContain(secretThesis);
      const closed=await actor.get(`/api/tapes?id=${ownPlan.id}`);
      expect(await closed.text()).not.toContain('Un plan avant la suite.');
    }
    const hiddenLeaderboard=await request.get('/api/leaderboard');
    expect(hiddenLeaderboard.ok()).toBe(true);
    const hiddenBoardRaw=await hiddenLeaderboard.text();
    expect(hiddenBoardRaw).not.toContain(handle);
    expect(hiddenBoardRaw).not.toContain(otherHandle);
    for(const route of ['/arena','/tape','/classement']) {
      const html=await request.get(route);
      const preload=await request.get(`${route}?_rsc=qa`,{headers:{RSC:'1','Next-Router-Prefetch':'1'}});
      for(const response of [html,preload]){
        expect(response.ok()).toBe(true);
        const raw=await response.text();
        expect(raw).not.toContain(secretThesis);
        expect(raw).not.toContain(round.data[30].ts_utc);
      }
    }
    await moveClock(round.lock_at.toISOString());
    const locked=await request.get('/api/arena');
    expect((await locked.json()).rounds.find((r:{id:string})=>r.id===round.id).revealed).toBe(0);
    const lateHandle=`late_${stamp}`;
    const late=await browser.newContext({baseURL:process.env.E2E_BASE_URL??'http://localhost:3000'});
    await register(late.request,lateHandle);
    const lateSubmit=await late.request.post(`/api/rounds/${round.id}/plan`,{data:{side:'PASS',thesis:''},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
    expect(lateSubmit.status()).toBe(409);
    await late.close();
    await moveClock(new Date(+round.lock_at+36000).toISOString());
    const tick=await request.get('/api/arena');
    expect((await tick.json()).rounds.find((r:{id:string})=>r.id===round.id).revealed).toBe(1);
    await moveClock(new Date(+round.lock_at+360000).toISOString());
    await page.reload();
    await expect(page.getByRole('heading',{name:'Plan verrouillé',exact:true})).toBeVisible();
    await page.screenshot({path:'../../docs/screenshots/arena-390.png',fullPage:true});
    let earlyRejected=false;
    try {execFileSync(process.execPath,['--import','tsx','scripts/team.ts','settle',round.id],{cwd:process.cwd(),stdio:'pipe'});} catch {earlyRejected=true;}
    expect(earlyRejected).toBe(true);
    await moveClock(new Date(+round.replay_end_at+1000).toISOString());
    const settling=await page.request.get('/api/arena');
    expect((await settling.json()).rounds.find((r:{id:string})=>r.id===round.id).state).toBe('SETTLING');
    const settle=()=>execFileSync(process.execPath,['--import','tsx','scripts/team.ts','settle',round.id],{cwd:process.cwd(),stdio:'pipe'});
    settle();settle();
    expect(Number((await pool.query('SELECT count(*) FROM result x JOIN plan p ON p.id=x.plan_id WHERE p.round_id=$1 AND p.user_id=$2',[round.id,signed.user.id])).rows[0].count)).toBe(1);
    const allTapes=(await (await page.request.get('/api/tapes')).json()).tapes;
    const otherTape=allTapes.find((t:{user:{handle:string}})=>t.user.handle===otherHandle);
    expect(otherTape).toBeTruthy();
    await page.goto(`/tape?id=${otherTape.id}`);
    await expect(page.getByText(secretThesis,{exact:true})).toBeVisible();
    await expect(page.locator('article.tape-card')).toHaveCount(1);
    const replaySlider=page.getByRole('slider',{name:'Bougies du replay'});
    if (!await replaySlider.isVisible()) await page.getByRole('button',{name:/Ouvrir le replay/}).click();
    await replaySlider.focus();
    await replaySlider.press('Home');
    await expect(page.getByRole('img',{name:/Replay réglé/})).toHaveAccessibleName(/30 bougies visibles/);
    await replaySlider.press('End');
    await expect(page.getByRole('img',{name:/Replay réglé/})).toHaveAccessibleName(/50 bougies visibles/);
    await page.screenshot({path:'../../docs/screenshots/tape-390.png',fullPage:true});
    await page.goto(`/profil/${otherHandle}`);
    await page.getByRole('button',{name:/^Suivre/}).click();
    await expect(page.getByRole('button',{name:/^Ne plus suivre/})).toBeVisible();
    await page.goto('/tape');
    await page.getByRole('button',{name:'Suivis',exact:true}).click();
    const following=(await (await page.request.get('/api/tapes?following=1')).json()).tapes;
    expect(following.length).toBeGreaterThan(0);
    expect(following.every((t:{user:{handle:string}})=>t.user.handle===otherHandle)).toBe(true);
    const remaining=(await pool.query('SELECT r.*,d.data FROM round r JOIN dataset d ON d.id=r.dataset_id WHERE r.challenge_id=(SELECT challenge_id FROM round WHERE id=$1) AND r.number>1 ORDER BY r.number',[round.id])).rows;
    for(const next of remaining){
      await moveClock(new Date(+next.open_at+1000).toISOString());
      for(const actor of [page.request,other.request]){
        const response=await actor.post(`/api/rounds/${next.id}/plan`,{data:{side:'PASS',thesis:'Pass assumé.'},headers:{Origin:process.env.E2E_BASE_URL??'http://localhost:3000'}});
        expect(response.ok()).toBe(true);
      }
      await moveClock(new Date(+next.replay_end_at+1000).toISOString());
      execFileSync(process.execPath,['--import','tsx','scripts/team.ts','settle',next.id],{cwd:process.cwd(),stdio:'pipe'});
    }
    await moveClock(new Date(+remaining[1].end_at+1000).toISOString());
    await page.goto('/classement');
    const board=(await (await page.request.get('/api/leaderboard')).json());
    expect(board.status).toBe('FINAL');
    expect(board.me.user.handle).toBe(handle);
    expect(board.me.participation).toBe(3);
    expect(board.me.eligible).toBe(true);
    await page.screenshot({path:'../../docs/screenshots/classement-390.png',fullPage:true});
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:'../../docs/screenshots/classement-desktop.png',fullPage:true});
    await other.close();
  });
});
