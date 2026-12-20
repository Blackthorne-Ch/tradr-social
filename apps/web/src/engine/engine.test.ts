import { describe, expect, it } from 'vitest';
import { ASSETS, drawChallenge, phaseAt, rankLeaderboard, scheduleRounds, simulate, validateCandles, validatePlan, validateWindow, visibleContextMetrics, visibleFutureCount, type AdmissibleWindow, type Candle, type Plan, type RankingPlayer } from './index';

const long: Plan = { side: 'LONG', stop: '95', target: '110', thesis: 'Contexte fictif uniquement' };
const short: Plan = { side: 'SHORT', stop: '105', target: '90', thesis: '' };
function candles(prices: [string, string, string, string][]): Candle[] {
  return prices.map(([open, high, low, close], seq) => ({ seq, ts_utc: new Date(Date.UTC(2024, 0, 1, 0, seq)).toISOString(), open, high, low, close }));
}
const quiet: [string, string, string, string] = ['100', '104', '96', '101'];
const window50 = () => candles(Array.from({ length: 50 }, () => quiet));

describe('exact simulation and entry-only fees', () => {
  it('isolates the required target arithmetic: 20 units, fee 6, +1.94R', () => {
    expect(simulate(long, candles([['100', '111', '99', '110']]))).toEqual({ status: 'EXECUTED', entry: '100', exit: '110', quantity: '20', fees: '6', gross: '200', net: '194', r: '1.94', reason: 'TARGET', exitSeq: 0 });
  });
  it('conservatively chooses stop when both bracket levels occur: -1.06R', () => {
    expect(simulate(long, candles([['100', '111', '94', '103']]))).toMatchObject({ exit: '95', fees: '6', r: '-1.06', reason: 'STOP' });
  });
  it('fills an adverse subsequent gap at open: -1.66R', () => {
    expect(simulate(long, candles([quiet, ['92', '96', '90', '95']]))).toMatchObject({ exit: '92', fees: '6', r: '-1.66', reason: 'STOP', exitSeq: 1 });
  });
  it('gives favorable target gaps no improvement', () => {
    expect(simulate(long, candles([quiet, ['115', '117', '113', '116']]))).toMatchObject({ exit: '110', fees: '6', r: '1.94', reason: 'TARGET' });
  });
  it('handles short target, both touches, and adverse open symmetrically', () => {
    expect(simulate(short, candles([['100', '104', '89', '91']]))).toMatchObject({ exit: '90', quantity: '20', fees: '6', r: '1.94', reason: 'TARGET' });
    expect(simulate(short, candles([['100', '106', '89', '91']]))).toMatchObject({ exit: '105', r: '-1.06', reason: 'STOP' });
    expect(simulate(short, candles([quiet, ['108', '109', '106', '108']]))).toMatchObject({ exit: '108', r: '-1.66', reason: 'STOP' });
    expect(simulate(short, candles([quiet, ['88', '89', '86', '87']]))).toMatchObject({ exit: '90', r: '1.94', reason: 'TARGET' });
  });
  it('sizes at the actual first replay open when an opening gap remains valid', () => {
    const result = simulate(long, candles([['102', '104', '100', '103']]), { quantityStep: '0.1' });
    expect(result).toMatchObject({ entry: '102', quantity: '14.2', fees: '4.3452', gross: '14.2', net: '9.8548', r: '0.098548' });
  });
  it('honors a known favorable open before later intrabar stop touches', () => {
    expect(simulate(long, candles([quiet, ['112', '115', '94', '95']]))).toMatchObject({ exit: '110', reason: 'TARGET', r: '1.94' });
    expect(simulate(short, candles([quiet, ['88', '106', '85', '102']]))).toMatchObject({ exit: '90', reason: 'TARGET', r: '1.94' });
  });
  it('uses the final close when no bracket level was hit', () => {
    expect(simulate(long, candles([quiet]))).toMatchObject({ exit: '101', fees: '6', r: '0.14', reason: 'END' });
    expect(simulate(short, candles([quiet]))).toMatchObject({ exit: '101', fees: '6', r: '-0.26', reason: 'END' });
  });
  it('creates no position and no fee for Pass', () => {
    expect(simulate({ side: 'PASS', thesis: '' }, [])).toEqual({ status: 'PASS', entry: null, exit: null, quantity: '0', fees: '0', gross: '0', net: '0', r: '0', reason: 'PASS', exitSeq: null });
  });
  it.each(['94', '95', '110', '112'])('opening %s invalidates the bracket with NO_FILL, no fees', open => {
    expect(simulate(long, candles([[open, '115', '90', '100']]))).toMatchObject({ status: 'NO_FILL', quantity: '0', fees: '0', r: '0', reason: 'INVALID_BRACKET' });
  });
  it('caps long and short nominal at the reference capital without composition', () => {
    expect(simulate({ ...long, stop: '99.9' }, candles([quiet]))).toMatchObject({ quantity: '100', fees: '30', r: '-0.4' });
    expect(simulate({ ...short, stop: '100.1' }, candles([quiet]))).toMatchObject({ quantity: '100', fees: '30', r: '-0.4' });
  });
  it('floors quantity to the quantity step before P&L and entry fee', () => {
    expect(simulate({ ...long, stop: '97' }, candles([['100', '111', '98', '110']]), { quantityStep: '0.1' })).toMatchObject({ quantity: '33.3', fees: '9.99', net: '323.01', r: '3.2301' });
  });
  it('rejects zero-sized positions without fees', () => {
    expect(simulate(long, candles([quiet]), { quantityStep: '1000' })).toMatchObject({ status: 'NO_FILL', fees: '0', reason: 'ZERO_QUANTITY' });
  });
  it('does not mutate inputs and has deterministic replay results', () => {
    const data = candles([quiet]);
    const original = JSON.stringify({ long, data });
    expect(simulate(long, data)).toEqual(simulate(long, data));
    expect(JSON.stringify({ long, data })).toBe(original);
  });
  it('preserves finite decimal fee products exactly', () => {
    const result = simulate({ side: 'LONG', stop: '0.09', target: '0.12', thesis: '' }, candles([['0.1', '0.11', '0.095', '0.101']]), { risk: '0.3', capital: '10', quantityStep: '0.001' });
    expect(result).toMatchObject({ quantity: '30', fees: '0.009', gross: '0.03', net: '0.021', r: '0.07' });
  });
  it('rejects malformed or unsafe decimal notation', () => {
    expect(() => simulate(long, candles([['1e2', '111', '99', '110']]))).toThrow();
    expect(() => simulate(long, candles([quiet]), { risk: '0' })).toThrow();
    expect(() => simulate(long, candles([quiet]), { feeRate: '1.1' })).toThrow();
  });
});

describe('plan and window integrity', () => {
  it('accepts a valid bracket against visible reference only', () => {
    expect(() => validatePlan(long, '100')).not.toThrow();
    expect(() => validatePlan(short, '100')).not.toThrow();
    expect(() => validatePlan({ side: 'PASS', thesis: '' }, '100')).not.toThrow();
  });
  it('rejects reversed, equal, too narrow or absent bracket values', () => {
    for (const plan of [{ ...long, stop: '100' }, { ...long, target: '99' }, { ...long, stop: '99.999' }, { ...long, stop: null }, { ...short, target: '101' }]) expect(() => validatePlan(plan, '100')).toThrow();
  });
  it('checks thesis by Unicode code points and forbids bracket on Pass', () => {
    expect(() => validatePlan({ ...long, thesis: '😀'.repeat(140) }, '100')).not.toThrow();
    expect(() => validatePlan({ ...long, thesis: '😀'.repeat(141) }, '100')).toThrow();
    expect(() => validatePlan({ ...long, side: 'PASS' }, '100')).toThrow();
  });
  it('splits exactly 30 context and 20 future candles and returns copies', () => {
    const data = window50();
    const validated = validateWindow(data, 60000);
    expect(validated.context).toHaveLength(30);
    expect(validated.future).toHaveLength(20);
    validated.context[0]!.close = '999';
    expect(data[0]!.close).toBe('101');
  });
  it('rejects incomplete or reordered data, duplicate times, source non-UTC and invalid OHLC', () => {
    expect(() => validateWindow(window50().slice(1))).toThrow();
    for (const modify of [
      (data: Candle[]) => { data[3]!.seq = 4; },
      (data: Candle[]) => { data[3]!.ts_utc = data[2]!.ts_utc; },
      (data: Candle[]) => { data[3]!.ts_utc = '2024-01-01T00:03:00+00:00'; },
      (data: Candle[]) => { data[3]!.ts_utc = '2024-02-31T00:03:00Z'; },
      (data: Candle[]) => { data[3]!.high = '99'; },
      (data: Candle[]) => { data[3]!.low = '102'; },
      (data: Candle[]) => { data[3]!.open = '-1'; },
    ]) {
      const data = window50(); modify(data); expect(() => validateWindow(data)).toThrow();
    }
  });
  it('requires continuous sequence/time but allows actual opening gaps', () => {
    expect(() => validateCandles(candles([quiet, ['92', '96', '90', '95']]))).not.toThrow();
    const data = window50(); data[4]!.ts_utc = '2024-01-01T00:04:01Z';
    expect(() => validateWindow(data)).toThrow();
  });
  it('context-only descriptors do not change when a hidden future changes', () => {
    const data = window50();
    const before = visibleContextMetrics(data.slice(0, 30));
    data[49]!.close = '103';
    expect(visibleContextMetrics(data.slice(0, 30))).toEqual(before);
    expect(before).toMatchObject({ volatility: '0.0000', momentum: 'FLAT', changePercent: '0.0000' });
  });
});

describe('UTC clock and reveal boundaries', () => {
  const rounds = scheduleRounds('2025-01-01T00:00:00Z');
  const round = rounds[0]!;
  it('schedules one immutable hour of three 4/12/4 minute rounds', () => {
    expect(rounds).toHaveLength(3);
    expect(round.lockAt).toBe('2025-01-01T00:04:00.000Z');
    expect(round.replayEndAt).toBe('2025-01-01T00:16:00.000Z');
    expect(rounds[2]!.endsAt).toBe('2025-01-01T01:00:00.000Z');
    expect(round.endsAt).toBe(rounds[1]!.opensAt);
  });
  it('refuses open phase exactly at lockAt and never resets on refresh', () => {
    expect(phaseAt(round, Date.parse(round.opensAt) - 1)).toBe('UPCOMING');
    expect(phaseAt(round, round.opensAt)).toBe('OPEN');
    expect(phaseAt(round, Date.parse(round.lockAt) - 1)).toBe('OPEN');
    expect(phaseAt(round, round.lockAt)).toBe('REPLAY');
    expect(phaseAt(round, round.lockAt)).toBe('REPLAY');
  });
  it('reveals first candle 36 seconds after lock and twentieth exactly at replay end', () => {
    const lock = Date.parse(round.lockAt);
    for (let count = 0; count <= 20; count++) {
      expect(visibleFutureCount(round, lock + count * 36000)).toBe(count);
      if (count > 0) expect(visibleFutureCount(round, lock + count * 36000 - 1)).toBe(count - 1);
    }
    expect(visibleFutureCount(round, lock - 1)).toBe(0);
    expect(visibleFutureCount(round, Date.parse(round.endsAt) + 999999)).toBe(20);
  });
  it('shows settling while a worker is late, settled only after recorded settlement', () => {
    expect(phaseAt(round, round.replayEndAt)).toBe('SETTLING');
    expect(phaseAt(round, round.endsAt)).toBe('SETTLING');
    expect(phaseAt({ ...round, settledAt: round.replayEndAt }, round.replayEndAt)).toBe('SETTLED');
  });
  it('accelerates the scheduler without changing engine state rules', () => {
    const fast = scheduleRounds('2025-01-01T00:00:00Z', 0.01)[0]!;
    expect(Date.parse(fast.lockAt) - Date.parse(fast.opensAt)).toBe(2400);
    expect(visibleFutureCount(fast, Date.parse(fast.lockAt) + 360)).toBe(1);
    expect(phaseAt(fast, fast.lockAt)).toBe('REPLAY');
  });
});

describe('score ordering and eligibility', () => {
  const player = (id: string, values: string[], statuses: ('EXECUTED'|'PASS'|'NO_FILL'|'ABSENT')[] = ['EXECUTED', 'EXECUTED', 'EXECUTED']): RankingPlayer => ({ userId: id, pseudonym: id, rounds: values.map((r, i) => ({ submitted: statuses[i] !== 'ABSENT', status: statuses[i]!, r })) });
  it('breaks sum ties by best worst round, then shares persistent ties', () => {
    const ranked = rankLeaderboard([player('c', ['2', '0', '0']), player('b', ['1', '1', '0']), player('a', ['3', '-1', '0']), player('d', ['0', '0', '0'])], { final: true });
    expect(ranked.map(p => [p.userId, p.rank, p.totalR])).toEqual([['b', 1, '2'], ['c', 1, '2'], ['a', 3, '2'], ['d', 4, '0']]);
  });
  it('distinguishes absence, Pass, NO_FILL and eligibility', () => {
    const ranked = rankLeaderboard([player('absent', ['1', '0', '0'], ['EXECUTED', 'ABSENT', 'PASS']), player('pass', ['0', '0', '0'], ['PASS', 'PASS', 'PASS']), player('no-fill', ['0', '0', '0'], ['NO_FILL', 'NO_FILL', 'NO_FILL']), player('valid', ['-1.06', '0', '0'], ['EXECUTED', 'PASS', 'NO_FILL'])], { final: true });
    expect(ranked[0]).toMatchObject({ userId: 'valid', rank: 1, eligible: true });
    expect(ranked.slice(1).every(row => !row.eligible && row.rank === null)).toBe(true);
    expect(ranked.find(row => row.userId === 'pass')!.rounds[0]!.status).toBe('PASS');
  });
  it('requires all three plans for final rank while permitting settled provisional scores', () => {
    const partial = { ...player('early', ['1']), rounds: [player('early', ['1']).rounds[0]!] };
    expect(rankLeaderboard([partial], { final: false })[0]!.rank).toBe(1);
    expect(rankLeaderboard([partial], { final: true })[0]!.rank).toBe(null);
  });
  it('orders decimal sums without binary float tie differences', () => {
    const ranked = rankLeaderboard([player('a', ['0.1', '0.2', '0']), player('b', ['0.3', '0', '0'])], { final: true });
    expect(ranked.map(row => row.rank)).toEqual([1, 1]);
    expect(ranked.map(row => row.totalR)).toEqual(['0.3', '0.3']);
  });
});

describe('admissible catalogue draw', () => {
  const catalog = (): AdmissibleWindow[] => ASSETS.flatMap(asset => [0,1,2,3].map(index => ({ id: `${asset}-${index}`, asset, startsAt: new Date(Date.UTC(2024, 0, 1, index)).toISOString(), endsAt: new Date(Date.UTC(2024, 0, 1, index, 50)).toISOString(), eligible: true })));
  it('draws uniformly by asset first, then admissible triple and keeps server log', () => {
    const first = drawChallenge(catalog(), null, () => 0);
    expect(first).toMatchObject({ status: 'SELECTED', asset: 'BTC/USD', windowIds: ['BTC/USD-0', 'BTC/USD-1', 'BTC/USD-2'], log: { eligibleAssets: ASSETS, candidateTriples: { 'BTC/USD': 4, 'ETH/USD': 4, 'SOL/USD': 4 } } });
    expect(drawChallenge(catalog(), null, () => 0.999)).toMatchObject({ asset: 'SOL/USD', windowIds: ['SOL/USD-1', 'SOL/USD-2', 'SOL/USD-3'] });
  });
  it('avoids the immediately prior asset when another is admissible', () => {
    expect(drawChallenge(catalog(), 'BTC/USD', () => 0)).toMatchObject({ asset: 'ETH/USD', log: { excludedPreviousAsset: true } });
  });
  it('allows the only admissible asset even when repeated', () => {
    expect(drawChallenge(catalog().filter(window => window.asset === 'BTC/USD'), 'BTC/USD', () => 0)).toMatchObject({ status: 'SELECTED', asset: 'BTC/USD', log: { excludedPreviousAsset: false } });
  });
  it('defers with a reason if no three nonoverlapping admissible windows exist', () => {
    const windows = catalog().slice(0, 3).map(window => ({ ...window, endsAt: '2024-01-02T00:00:00Z' }));
    expect(drawChallenge(windows)).toMatchObject({ status: 'DEFERRED', reason: expect.any(String) });
    expect(drawChallenge(catalog().map(window => ({ ...window, eligible: false })))).toMatchObject({ status: 'DEFERRED' });
  });
  it('excludes overlapping triples while retaining an admissible alternative', () => {
    const windows = catalog().slice(0, 4);
    windows[0]!.endsAt = '2024-01-01T01:10:00Z';
    expect(drawChallenge(windows, null, () => 0)).toMatchObject({ windowIds: ['BTC/USD-0', 'BTC/USD-2', 'BTC/USD-3'], log: { candidateTriples: { 'BTC/USD': 2 } } });
  });
  it('rejects invalid random sources and duplicate catalogue IDs', () => {
    expect(() => drawChallenge(catalog(), null, () => 1)).toThrow();
    expect(() => drawChallenge([...catalog(), catalog()[0]!])).toThrow();
  });
});
