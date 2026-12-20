'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Chart from './chart';
import { api, price, score, sideLabel, reasonLabel } from '@/lib/client';
import type { Tape } from '@/lib/client';
import { LocalTime } from './shared';

export function FollowButton({ handle, initial = false, onChange }: { handle: string; initial?: boolean; onChange?: (following: boolean) => void }) {
  const [following, setFollowing] = useState(initial); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function toggle() {
    setBusy(true); setError('');
    try { await api(`/api/profiles/${encodeURIComponent(handle)}/follow`, { method: following ? 'DELETE' : 'POST' }); setFollowing(!following); onChange?.(!following); }
    catch (e) { setError(e instanceof Error ? e.message : 'Connecte-toi pour suivre ce profil.'); }
    finally { setBusy(false); }
  }
  return <div className="follow-control"><button type="button" className={`button follow-button ${following ? 'is-following' : ''}`} onClick={() => void toggle()} disabled={busy}>{busy ? '…' : following ? 'Ne plus suivre' : 'Suivre'} <span>{following ? '✓' : '+'}</span></button>{error && <p className="form-error small" role="alert">{error} <Link href="/connexion">Connexion ↗</Link></p>}</div>;
}
export function TapeCard({ tape, expanded = false }: { tape: Tape; expanded?: boolean }) {
  const [open, setOpen] = useState(expanded); const [copied, setCopied] = useState(false); const [copyError, setCopyError] = useState('');
  async function share() { try { await navigator.clipboard.writeText(`${window.location.origin}/tape?id=${encodeURIComponent(tape.id)}`); setCopied(true); setCopyError(''); } catch { setCopyError('La copie automatique est indisponible. Utilise le lien du Tape.'); } }
  const positive = Number(tape.result.r) > 0;
  const [visible, setVisible] = useState(50);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing || !open) return;
    if (visible >= 50) { setPlaying(false); return; }
    const timer = setTimeout(() => setVisible(value => Math.min(50, value + 1)), 350);
    return () => clearTimeout(timer);
  }, [playing, open, visible]);
  return <article className="tape-card" id={`tape-${tape.id}`}><header className="tape-card-header"><div className="player-meta"><Link href={`/profil/${encodeURIComponent(tape.user.handle)}`} className="avatar" aria-label={`Profil de ${tape.user.handle}`}>{tape.user.handle.slice(0, 2).toUpperCase()}</Link><div><Link href={`/profil/${encodeURIComponent(tape.user.handle)}`} className="player-name">@{tape.user.handle}</Link><p className="mono">{tape.asset} <span> / </span> MANCHE 0{tape.roundNumber}</p></div></div><div className={`result-score ${positive ? 'positive' : ''}`}><span>{score(tape.result.r)}</span><small>NET · RÉGLÉ</small></div></header>
    <p className="tape-data-label mono small">{tape.dataLabel}</p><div className="tape-plan"><span className="direction-tag">{sideLabel(tape.plan.side)} {tape.plan.side === 'LONG' ? '↗' : tape.plan.side === 'SHORT' ? '↘' : '—'}</span><blockquote>{tape.plan.thesis || 'Aucune thèse renseignée.'}</blockquote></div>
    <div className="tape-stats"><div><span>Entrée simulée</span><strong>{price(tape.result.entry)}</strong></div><div><span>Sortie simulée</span><strong>{price(tape.result.exit)}</strong></div><div><span>Frais simulés</span><strong>{price(tape.result.fees)}</strong></div><div><span>Motif de sortie</span><strong>{reasonLabel(tape.result.reason)}</strong></div></div>
    {open && <div className="tape-expanded"><div className="replay-controls"><button type="button" className="button" onClick={() => { if (!playing && visible === 50) setVisible(30); setPlaying(!playing); }}>{playing ? 'Pause' : 'Rejouer'}</button><label>Lecture du Tape<input aria-label="Bougies du replay" type="range" min={30} max={50} step={1} value={visible} onChange={event => { setPlaying(false); setVisible(Number(event.target.value)); }} /></label><output className="mono">{visible - 30}/20</output></div><Chart candles={tape.candles.slice(0, visible)} entry={visible > 30 ? tape.result.entry : null} exit={tape.result.exitSeq !== null && tape.result.exitSeq < visible ? tape.result.exit : null} label={`Replay réglé de ${tape.user.handle}, manche ${tape.roundNumber}`} /><dl className="receipt-details"><div><dt>Stop original</dt><dd>{price(tape.plan.stop)}</dd></div><div><dt>Objectif original</dt><dd>{price(tape.plan.target)}</dd></div><div><dt>Quantité exécutée</dt><dd>{tape.result.quantity}</dd></div><div><dt>Résultat net simulé</dt><dd>{price(tape.result.net)} unités</dd></div><div><dt>Plan verrouillé</dt><dd><LocalTime value={tape.plan.submittedAt} date /></dd></div><div><dt>Règlement</dt><dd><LocalTime value={tape.settledAt} date /></dd></div></dl></div>}
    <footer className="tape-card-footer"><button onClick={() => setOpen(!open)} aria-expanded={open} className="text-link">{open ? 'Réduire le replay' : 'Ouvrir le replay'} <span>{open ? '−' : '↗'}</span></button><div className="tape-share"><Link href={`/tape?id=${encodeURIComponent(tape.id)}`} aria-label={`Lien du Tape de ${tape.user.handle}`}>Lien du Tape ↗</Link><button type="button" onClick={() => void share()}>{copied ? 'Lien copié ✓' : 'Partager'}</button></div></footer>{copyError && <p className="form-error small" role="status">{copyError}</p>}
  </article>;
}
