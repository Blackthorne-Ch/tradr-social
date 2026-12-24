import Decimal from 'decimal.js';

// Amounts cross the engine boundary as decimal strings. Quantity is floored to
// the instrument step before any fee or P&L multiplication. The high precision
// covers every product of the bounded input decimals without binary floats.
const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_EVEN });
export const ENGINE_VERSION = 'tradr-tape-v1';
export const RISK = '100';
export const CAPITAL = '10000';
export const FEE_RATE = '0.003';
export type Asset = 'BTC/USD' | 'ETH/USD' | 'SOL/USD';
export const ASSETS: readonly Asset[] = ['BTC/USD', 'ETH/USD', 'SOL/USD'];
export interface Candle {
  seq: number;
  ts_utc: string;
  open: string;
  high: string;
  low: string;
  close: string;
}
export interface Plan {
  side: 'LONG' | 'SHORT' | 'PASS';
  stop?: string | null;
  target?: string | null;
  thesis: string;
}
export interface SimulationOptions {
  risk?: string;
  capital?: string;
  quantityStep?: string;
  feeRate?: string;
}
export interface SimulationResult {
  status: 'EXECUTED' | 'PASS' | 'NO_FILL';
  entry: string | null;
  exit: string | null;
  quantity: string;
  fees: string;
  gross: string;
  net: string;
  r: string;
  reason: 'PASS' | 'INVALID_BRACKET' | 'ZERO_QUANTITY' | 'STOP' | 'TARGET' | 'END';
  exitSeq: number | null;
}

function amount(value: unknown, label: string, allowZero = false): Decimal {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,14})(?:\.\d{1,18})?$/.test(value)) {
    throw new Error(`${label}: expected a positive plain decimal string`);
  }
  const parsed = new D(value);
  if (allowZero ? parsed.lt(0) : parsed.lte(0)) throw new Error(`${label}: out of range`);
  return parsed;
}
function signedAmount(value: string): Decimal {
  if (!/^-?(?:0|[1-9]\d{0,99})(?:\.\d{1,100})?$/.test(value)) throw new Error('Invalid score');
  return new D(value);
}
function bracket(side: Plan['side'], stop: Decimal, target: Decimal, entry: Decimal): boolean {
  return side === 'LONG' ? stop.lt(entry) && entry.lt(target) : target.lt(entry) && entry.lt(stop);
}
export function validatePlan(plan: Plan, reference: string, minStop = '0.01'): void {
  const price = amount(reference, 'reference');
  const minimum = amount(minStop, 'minimum stop');
  if (!plan || !['LONG', 'SHORT', 'PASS'].includes(plan.side)) throw new Error('Invalid side');
  if (typeof plan.thesis !== 'string' || [...plan.thesis].length > 140) throw new Error('Thesis exceeds 140 characters');
  if (plan.side === 'PASS') {
    if (plan.stop != null || plan.target != null) throw new Error('Pass must not contain a bracket');
    return;
  }
  const stop = amount(plan.stop, 'stop');
  const target = amount(plan.target, 'target');
  if (!bracket(plan.side, stop, target, price)) throw new Error('Invalid bracket at reference');
  if (price.minus(stop).abs().lt(minimum)) throw new Error('Stop distance below minimum');
}
function empty(status: 'PASS' | 'NO_FILL', reason: SimulationResult['reason']): SimulationResult {
  return { status, entry: null, exit: null, quantity: '0', fees: '0', gross: '0', net: '0', r: '0', reason, exitSeq: null };
}
export function simulate(plan: Plan, candles: readonly Candle[], options: SimulationOptions = {}): SimulationResult {
  const risk = amount(options.risk ?? RISK, 'risk');
  const capital = amount(options.capital ?? CAPITAL, 'capital');
  const step = amount(options.quantityStep ?? '0.000001', 'quantity step');
  const feeRate = amount(options.feeRate ?? FEE_RATE, 'fee rate', true);
  if (feeRate.gt(1)) throw new Error('Fee rate exceeds one');
  if (!plan || !['LONG', 'SHORT', 'PASS'].includes(plan.side)) throw new Error('Invalid side');
  if (plan.side === 'PASS') return empty('PASS', 'PASS');
  if (candles.length === 0) throw new Error('Replay requires candles');
  validateCandles(candles);
  const entry = amount(candles[0]!.open, 'entry');
  const stop = amount(plan.stop, 'stop');
  const target = amount(plan.target, 'target');
  if (!bracket(plan.side, stop, target, entry)) return empty('NO_FILL', 'INVALID_BRACKET');
  const quantity = D.min(risk.div(entry.minus(stop).abs()), capital.div(entry)).div(step).floor().times(step);
  if (quantity.isZero()) return empty('NO_FILL', 'ZERO_QUANTITY');
  const fees = entry.times(quantity).times(feeRate);
  let exit = amount(candles[candles.length - 1]!.close, 'exit');
  let exitSeq = candles[candles.length - 1]!.seq;
  let reason: SimulationResult['reason'] = 'END';
  for (const candle of candles) {
    const open = amount(candle.open, 'open');
    const high = amount(candle.high, 'high');
    const low = amount(candle.low, 'low');
    const long = plan.side === 'LONG';
    // Open is known before the intrabar range. No optimistic target improvement.
    if (long ? open.lte(stop) : open.gte(stop)) {
      exit = open; reason = 'STOP';
    } else if (long ? open.gte(target) : open.lte(target)) {
      exit = target; reason = 'TARGET';
    } else if (long ? low.lte(stop) : high.gte(stop)) {
      exit = stop; reason = 'STOP';
    } else if (long ? high.gte(target) : low.lte(target)) {
      exit = target; reason = 'TARGET';
    } else continue;
    exitSeq = candle.seq;
    break;
  }
  const gross = exit.minus(entry).times(quantity).times(plan.side === 'LONG' ? 1 : -1);
  const net = gross.minus(fees);
  return {
    status: 'EXECUTED', entry: entry.toFixed(), exit: exit.toFixed(), quantity: quantity.toFixed(),
    fees: fees.toFixed(), gross: gross.toFixed(), net: net.toFixed(), r: net.div(risk).toFixed(), reason, exitSeq,
  };
}

function utc(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) throw new Error('Timestamp must be UTC ISO');
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().replace('.000Z', 'Z') !== value.replace('.000Z', 'Z')) throw new Error('Invalid UTC timestamp');
  return parsed;
}
export function validateCandles(candles: readonly Candle[], expectedIntervalMs?: number): void {
  if (candles.length < 1) throw new Error('Empty window');
  if (expectedIntervalMs !== undefined && (!Number.isSafeInteger(expectedIntervalMs) || expectedIntervalMs <= 0)) throw new Error('Invalid interval');
  let prior: Candle | undefined;
  let priorTime = 0;
  let interval = expectedIntervalMs;
  for (const candle of candles) {
    if (!Number.isSafeInteger(candle.seq) || candle.seq < 0) throw new Error('Invalid sequence');
    const time = utc(candle.ts_utc);
    const open = amount(candle.open, 'open');
    const high = amount(candle.high, 'high');
    const low = amount(candle.low, 'low');
    const close = amount(candle.close, 'close');
    if (low.gt(high) || low.gt(open) || low.gt(close) || high.lt(open) || high.lt(close)) throw new Error('Inconsistent OHLC');
    if (prior) {
      if (candle.seq !== prior.seq + 1 || time <= priorTime) throw new Error('Window must be strictly ordered and contiguous');
      interval ??= time - priorTime;
      if (time - priorTime !== interval) throw new Error('Missing candle or inconsistent interval');
    }
    prior = candle; priorTime = time;
  }
}
export function validateWindow(candles: readonly Candle[], expectedIntervalMs?: number): { context: Candle[]; future: Candle[] } {
  if (candles.length !== 50) throw new Error('Window requires 30 context and 20 future candles');
  validateCandles(candles, expectedIntervalMs);
  return { context: candles.slice(0, 30).map(c => ({ ...c })), future: candles.slice(30).map(c => ({ ...c })) };
}
export function visibleContextMetrics(context: readonly Candle[]): { volatility: string; momentum: 'UP' | 'DOWN' | 'FLAT'; changePercent: string } {
  validateCandles(context);
  const closes = context.map(c => amount(c.close, 'close'));
  const change = closes[closes.length - 1]!.div(closes[0]!).minus(1).times(100);
  const returns = closes.slice(1).map((price, i) => price.div(closes[i]!).minus(1));
  const mean = returns.reduce((sum, n) => sum.plus(n), new D(0)).div(returns.length || 1);
  const variance = returns.reduce((sum, n) => sum.plus(n.minus(mean).pow(2)), new D(0)).div(returns.length || 1);
  return { volatility: variance.sqrt().times(100).toFixed(4), momentum: change.gt('0.1') ? 'UP' : change.lt('-0.1') ? 'DOWN' : 'FLAT', changePercent: change.toFixed(4) };
}

export interface RoundClock { opensAt: string; lockAt: string; replayEndAt: string; endsAt: string; settledAt?: string | null }
export type RoundPhase = 'UPCOMING' | 'OPEN' | 'REPLAY' | 'SETTLING' | 'SETTLED';
function nowMs(now: string | number | Date): number {
  const value = typeof now === 'number' ? now : now instanceof Date ? now.getTime() : utc(now);
  if (!Number.isFinite(value)) throw new Error('Invalid clock');
  return value;
}
function clockTimes(clock: RoundClock): [number, number, number, number] {
  const values: [number, number, number, number] = [utc(clock.opensAt), utc(clock.lockAt), utc(clock.replayEndAt), utc(clock.endsAt)];
  if (!(values[0] < values[1] && values[1] < values[2] && values[2] < values[3])) throw new Error('Invalid round schedule');
  return values;
}
export function phaseAt(clock: RoundClock, now: string | number | Date): RoundPhase {
  const [open, lock, replayEnd] = clockTimes(clock);
  const time = nowMs(now);
  if (time < open) return 'UPCOMING';
  if (time < lock) return 'OPEN';
  if (time < replayEnd) return 'REPLAY';
  if (clock.settledAt && utc(clock.settledAt) <= time) return 'SETTLED';
  return 'SETTLING';
}
export function visibleFutureCount(clock: RoundClock, now: string | number | Date): number {
  const [, lock, replayEnd] = clockTimes(clock);
  return Math.max(0, Math.min(20, Math.floor((nowMs(now) - lock) * 20 / (replayEnd - lock))));
}
export function scheduleRounds(startISO: string, scale = 1): RoundClock[] {
  const start = utc(startISO);
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isSafeInteger(240000 * scale)) throw new Error('Invalid time scale');
  return [0, 1, 2].map(index => {
    const open = start + index * 1200000 * scale;
    const iso = (ms: number) => new Date(ms).toISOString();
    return { opensAt: iso(open), lockAt: iso(open + 240000 * scale), replayEndAt: iso(open + 960000 * scale), endsAt: iso(open + 1200000 * scale) };
  });
}

export interface RankedRound { submitted: boolean; status: 'EXECUTED' | 'PASS' | 'NO_FILL' | 'ABSENT'; r: string }
export interface RankingPlayer { userId: string; pseudonym: string; rounds: RankedRound[] }
export interface RankingEntry extends RankingPlayer { rank: number | null; totalR: string; worstR: string; bestR: string; eligible: boolean }
export function rankLeaderboard(players: readonly RankingPlayer[], options: { final?: boolean; roundCount?: number } = {}): RankingEntry[] {
  const final = options.final ?? false;
  const roundCount = options.roundCount ?? 3;
  const entries = players.map(player => {
    const scores = player.rounds.map(round => signedAmount(round.r));
    const total = scores.reduce((sum, score) => sum.plus(score), new D(0));
    const eligible = player.rounds.length > 0 && (!final || player.rounds.length === roundCount) && player.rounds.every(round => round.submitted && round.status !== 'ABSENT') && player.rounds.some(round => round.status === 'EXECUTED');
    return { ...player, rank: null, totalR: total.toFixed(), worstR: (scores.length ? D.min(...scores) : new D(0)).toFixed(), bestR: (scores.length ? D.max(...scores) : new D(0)).toFixed(), eligible } as RankingEntry;
  });
  entries.sort((a, b) => Number(b.eligible) - Number(a.eligible) || signedAmount(b.totalR).cmp(a.totalR) || signedAmount(b.worstR).cmp(a.worstR) || (a.pseudonym < b.pseudonym ? -1 : a.pseudonym > b.pseudonym ? 1 : a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  let prior: RankingEntry | undefined;
  let count = 0;
  for (const entry of entries) {
    if (!entry.eligible) continue;
    count++;
    entry.rank = prior && signedAmount(entry.totalR).eq(prior.totalR) && signedAmount(entry.worstR).eq(prior.worstR) ? prior.rank : count;
    prior = entry;
  }
  return entries;
}

export interface AdmissibleWindow { id: string; asset: Asset; startsAt: string; endsAt: string; eligible: boolean }
export type DrawResult = { status: 'SELECTED'; asset: Asset; windowIds: [string, string, string]; log: DrawLog } | { status: 'DEFERRED'; reason: string; log: DrawLog };
export interface DrawLog { previousAsset: string | null; eligibleAssets: Asset[]; excludedPreviousAsset: boolean; candidateTriples: Record<string, number>; selectedAsset?: Asset; selectedWindowIds?: string[] }
export function drawChallenge(windows: readonly AdmissibleWindow[], previousAsset: Asset | null = null, random: () => number = Math.random): DrawResult {
  const triples = new Map<Asset, [string, string, string][]>();
  const seen = new Set<string>();
  for (const window of windows) {
    if (!ASSETS.includes(window.asset) || !window.id || seen.has(window.id)) throw new Error('Invalid or duplicate catalogue window');
    seen.add(window.id);
    if (utc(window.startsAt) >= utc(window.endsAt)) throw new Error('Invalid catalogue interval');
  }
  for (const asset of ASSETS) {
    const ordered = windows.filter(w => w.asset === asset && w.eligible).sort((a, b) => utc(a.startsAt) - utc(b.startsAt));
    const options: [string, string, string][] = [];
    for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length; j++) for (let k = j + 1; k < ordered.length; k++) {
      const a = ordered[i]!, b = ordered[j]!, c = ordered[k]!;
      if (utc(a.endsAt) <= utc(b.startsAt) && utc(b.endsAt) <= utc(c.startsAt)) options.push([a.id, b.id, c.id]);
    }
    if (options.length) triples.set(asset, options);
  }
  const eligibleAssets = [...triples.keys()];
  const excludedPreviousAsset = eligibleAssets.length > 1 && previousAsset !== null && eligibleAssets.includes(previousAsset);
  const choices = excludedPreviousAsset ? eligibleAssets.filter(asset => asset !== previousAsset) : eligibleAssets;
  const log: DrawLog = { previousAsset, eligibleAssets, excludedPreviousAsset, candidateTriples: Object.fromEntries([...triples].map(([asset, candidates]) => [asset, candidates.length])) };
  if (!choices.length) return { status: 'DEFERRED', reason: 'Aucun actif ne dispose de trois fenêtres admissibles non chevauchantes.', log };
  function pick<T>(items: readonly T[]): T {
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('Random source must be in [0,1)');
    return items[Math.floor(value * items.length)]!;
  }
  const asset = pick(choices);
  const windowIds = pick(triples.get(asset)!);
  return { status: 'SELECTED', asset, windowIds, log: { ...log, selectedAsset: asset, selectedWindowIds: [...windowIds] } };
}
