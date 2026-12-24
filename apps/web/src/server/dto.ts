// Public DTOs intentionally omit private source dates, datasets and account emails.
export type Side = 'LONG' | 'SHORT' | 'PASS';
export type PublicUser = { id: string; handle: string };
export type PublicCandle = { seq: number; open: string; high: string; low: string; close: string };
export type PublicPlan = { id: string; side: Side; stop: string | null; target: string | null; thesis: string; submittedAt: string };
export type PublicResult = { status: 'EXECUTED' | 'PASS' | 'NO_FILL'; entry: string | null; exit: string | null; quantity: string; fees: string; gross: string; net: string; r: string; reason: string; exitSeq: number | null };
export type RoundState = 'UPCOMING' | 'OPEN' | 'REPLAY' | 'SETTLING' | 'SETTLED';
export type PublicRound = { id: string; number: number; openAt: string; lockAt: string; replayEndAt: string; endAt: string; state: RoundState; reference: string; minStop: string; candles: PublicCandle[]; momentum: string; volatility: string; myPlan: PublicPlan | null; revealed: number };
export type ArenaDTO = { serverNow: string; clockSpeed: number; challenge: { id: string; asset: string; startAt: string; endAt: string; label: string; dataLabel: string } | null; rounds: PublicRound[]; currentRoundId: string | null; user: PublicUser | null };
export type TapeDTO = { id: string; user: PublicUser; roundNumber: number; asset: string; dataLabel: string; plan: PublicPlan; result: PublicResult; candles: PublicCandle[]; settledAt: string; challengeId: string };
export type TapesDTO = { tapes: TapeDTO[]; following: boolean };
export type LeaderRow = { rank: number | null; user: PublicUser; r: string; worst: string; participation: number; eligible: boolean };
export type LeaderboardDTO = { status: 'PROVISIONAL' | 'FINAL'; challengeId: string | null; label: string; rows: LeaderRow[]; me: LeaderRow | null };
export type ProfileDTO = { user: PublicUser; following: boolean; followers: number; history: (TapeDTO | { roundId: string; roundNumber: number; asset: string; status: 'ABSENT' })[] };
