'use client';

import { useCallback, useEffect, useState } from 'react';

export type { PublicCandle as Candle, PublicUser as User, PublicPlan as Plan, PublicResult as Result, PublicRound as Round, ArenaDTO as ArenaData, TapeDTO as Tape, LeaderRow, LeaderboardDTO as Leaderboard } from '@/server/dto';

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const value = body as { error?: string | { message?: string }; message?: string } | null;
    throw new Error(typeof value?.error === 'string' ? value.error : value?.error?.message || value?.message || 'La demande a échoué. Réessaie.');
  }
  return body as T;
}

export function useApi<T>(url: string, interval = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { setData(await api<T>(url)); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Connexion indisponible.'); }
  }, [url]);
  useEffect(() => {
    let active = true;
    async function read() {
      try { const next = await api<T>(url); if (active) { setData(next); setError(''); } }
      catch (e) { if (active) setError(e instanceof Error ? e.message : 'Connexion indisponible.'); }
    }
    void read();
    const timer = interval ? setInterval(() => { void read(); }, interval) : null;
    return () => { active = false; if (timer) clearInterval(timer); };
  }, [url, interval]);
  return { data, error, refresh };
}

export function price(value: string | number | null | undefined) {
  if (value == null) return '—';
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(Number(value));
}
export function score(value: string | number | null | undefined) {
  if (value == null) return '—';
  const n = Number(value);
  return `${n > 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')} R`;
}
export function sideLabel(side: string) { return side === 'LONG' ? 'Long' : side === 'SHORT' ? 'Short' : side === 'PASS' ? 'Pass' : 'Absence'; }
export function reasonLabel(reason: string) {
  const labels: Record<string, string> = { STOP: 'Stop touché', TARGET: 'Objectif atteint', END: 'Fin de replay', TIME: 'Fin de replay', LAST_CLOSE: 'Dernier close', PASS: 'Pas de trade', NO_FILL: 'Non exécuté (NO_FILL)', INVALID_BRACKET: 'Non exécuté (NO_FILL) · bracket invalidé', ZERO_QUANTITY: 'Non exécuté (NO_FILL) · quantité nulle', STOP_GAP: 'Gap au stop', GAP_STOP: 'Gap au stop', GAP_TARGET: 'Objectif atteint', ABSENT: 'Absence' };
  return labels[reason] || reason;
}
