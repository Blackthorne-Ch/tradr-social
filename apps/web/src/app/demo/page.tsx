'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import Chart from '@/components/chart';
import { simulate, validatePlan, type Candle, type Plan } from '@/engine';

// Public, deliberately fictitious demonstration only. Official windows never enter this module.
const DEMO_CANDLES: Candle[] = Array.from({ length: 50 }, (_, index) => {
  const contextClose = (i: number) => 94 + i * 0.18 + Math.sin(i * 0.72) * 1.1;
  const closeAt = (i: number) => i < 29 ? contextClose(i) : i === 29 ? 100 : 100 + (i - 29) * 0.55 + Math.sin((i - 29) * 0.9) * 0.65;
  const open = index === 0 ? 93.8 : closeAt(index - 1);
  const close = closeAt(index);
  return {
    seq: index,
    ts_utc: new Date(Date.UTC(2020, 0, 1, 0, index)).toISOString(),
    open: open.toFixed(2),
    high: (Math.max(open, close) + 0.7).toFixed(2),
    low: (Math.min(open, close) - 0.65).toFixed(2),
    close: close.toFixed(2),
  };
});

const reasonLabel: Record<string, string> = {
  STOP: 'Stop touché', TARGET: 'Objectif touché', END: 'Fin du replay', END_OF_REPLAY: 'Fin du replay',
  LAST_CLOSE: 'Dernier close', PASS: 'Pas de trade', NO_FILL: 'Non exécuté', INVALID_BRACKET: 'Bracket invalide à l’ouverture',
};

export default function DemoPage() {
  const [side, setSide] = useState<Plan['side']>('LONG');
  const [stop, setStop] = useState('95');
  const [target, setTarget] = useState('110');
  const [thesis, setThesis] = useState('Le contexte tient : je joue la continuation.');
  const [confirmation, setConfirmation] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [receivedAt, setReceivedAt] = useState('');
  const [revealed, setRevealed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const done = revealed === 20;
  const result = useMemo(() => plan && done ? simulate(plan, DEMO_CANDLES.slice(30)) : null, [plan, done]);
  const estimatedFee = useMemo(() => {
    try {
      const draft = { side, stop: side === 'PASS' ? null : stop, target: side === 'PASS' ? null : target, thesis };
      validatePlan(draft, '100');
      // A flat reference candle estimates sizing without reading the replay.
      return simulate(draft, [{ seq: 0, ts_utc: '2020-01-01T00:00:00.000Z', open: '100', high: '100', low: '100', close: '100' }]).fees;
    } catch { return null; }
  }, [side, stop, target, thesis]);

  useEffect(() => {
    if (!playing || done) return;
    const timer = window.setInterval(() => setRevealed((value) => Math.min(20, value + 1)), 350);
    return () => window.clearInterval(timer);
  }, [playing, done]);

  const changeSide = (value: Plan['side']) => {
    setSide(value);
    setConfirmation(false);
    setError('');
    if (value === 'LONG') { setStop('95'); setTarget('110'); }
    if (value === 'SHORT') { setStop('105'); setTarget('90'); }
  };
  const prepare = () => {
    try {
      validatePlan({ side, stop: side === 'PASS' ? null : stop, target: side === 'PASS' ? null : target, thesis }, '100');
      setError('');
      setConfirmation(true);
    } catch { setError('Vérifie ton plan : pour un Long, stop < 100 < objectif. Pour un Short, objectif < 100 < stop.'); }
  };
  const lock = () => {
    const nextPlan = { side, stop: side === 'PASS' ? null : stop, target: side === 'PASS' ? null : target, thesis };
    setPlan(nextPlan);
    setReceivedAt(new Date().toISOString());
    setConfirmation(false);
  };

  return <>
    <div className="page-intro">
      <div><p className="eyebrow">LE TOUR DE CHAUFFE</p><h1 className="page-title">Le marché n’attend pas.<br />Essaie de le devancer.</h1></div>
      <span className="badge">DÉMO · HORS CLASSEMENT</span>
    </div>
    <p className="notice">Données fictives, replay accéléré. Aucun compte requis. Aucun résultat de cette démo ne compte dans un challenge.</p>
    <div className="arena-grid">
      <section className="panel" aria-labelledby="demo-chart-title">
        <div className="section-heading"><div><p className="eyebrow">MARCHÉ FICTIF / USD</p><h2 id="demo-chart-title">Un plan. Puis la suite.</h2></div><span className="mono">{revealed.toString().padStart(2, '0')} / 20</span></div>
        <div className="stat-grid"><div className="metric"><span>Référence</span><strong>100,00 <small>USD</small></strong></div><div className="metric"><span>Risque de référence</span><strong>100 <small>UNITÉS</small></strong></div><div className="metric"><span>État</span><strong style={{ fontSize: '1.2rem' }}>{done ? 'Débrief' : playing ? 'Replay' : plan ? 'Plan verrouillé' : 'À toi de call'}</strong></div></div>
        <Chart candles={DEMO_CANDLES.slice(0, 30 + revealed)} reference="100" entry={result?.entry} exit={result?.exit} label="Démo fictive, prix en unités USD" />
        <p className="mono" style={{ padding: '0 1.25rem 1rem', fontSize: '.7rem', color: '#63636b' }}>30 BOUGIES DE CONTEXTE · 20 BOUGIES À DÉCOUVRIR</p>
        {plan && !done && <div style={{ padding: '0 1.25rem 1.25rem' }}>
          {!playing ? <button className="button button-primary" onClick={() => setPlaying(true)}>Lancer le replay accéléré <span aria-hidden="true">↗</span></button> : <p role="status" className="mono">Révélation en cours · démo accélérée</p>}
        </div>}
      </section>
      <section className="panel" aria-labelledby="demo-plan-title">
        <div className="section-heading"><div><p className="eyebrow">TON PREMIER CALL</p><h2 id="demo-plan-title">{plan ? 'Décision engagée.' : 'Écris le scénario.'}</h2></div><span className="mono">01</span></div>
        {!plan ? <div className="call-form">
          <fieldset className="choices"><legend className="sr-only">Direction du plan</legend>{(['LONG', 'SHORT', 'PASS'] as const).map((value) => <label key={value} data-selected={side === value}><input type="radio" name="demo-side" value={value} checked={side === value} onChange={() => changeSide(value)} /><span>{value === 'LONG' ? '↗ Long' : value === 'SHORT' ? '↘ Short' : '― Pass'}</span></label>)}</fieldset>
          {side !== 'PASS' && <div className="form-grid"><label className="field">Stop<input inputMode="decimal" value={stop} onChange={(event) => { setStop(event.target.value); setConfirmation(false); }} /></label><label className="field">Objectif<input inputMode="decimal" value={target} onChange={(event) => { setTarget(event.target.value); setConfirmation(false); }} /></label></div>}
          <label className="field">Ta thèse <span className="mono">{thesis.length}/140</span><textarea maxLength={140} rows={3} value={thesis} onChange={(event) => { setThesis(event.target.value); setConfirmation(false); }} /></label>
          <p className="notice">Entrée au premier open du replay. Frais simulés : 0,30 % du nominal à l’ouverture, une seule fois. Pass : aucun frais.{estimatedFee !== null && <><br /><strong>Estimation au prix de référence : {Number(estimatedFee).toLocaleString('fr-FR', { maximumFractionDigits: 4 })} unités.</strong></>}</p>
          {error && <p role="alert" className="notice error">{error}</p>}
          {confirmation ? <div role="group" aria-label="Confirmation du plan"><p>Confirmer ce plan {side === 'PASS' ? 'Pass' : side === 'LONG' ? 'Long' : 'Short'} ? Il restera verrouillé pendant cette démo.</p><div className="actions"><button className="button button-primary" onClick={lock}>Confirmer mon plan</button><button className="button" onClick={() => setConfirmation(false)}>Revoir</button></div></div> : <button className="button button-primary" onClick={prepare}>Verrouiller mon plan <span aria-hidden="true">↗</span></button>}
        </div> : <div className="call-form">
          <div className="notice"><strong>✓ Plan verrouillé · Démo</strong><p className="mono" style={{ overflowWrap: 'anywhere' }}>Reçu le {new Date(receivedAt).toLocaleString('fr-FR')} ({Intl.DateTimeFormat().resolvedOptions().timeZone})</p></div>
          <dl className="detail-list"><div><dt>Décision</dt><dd>{plan.side}</dd></div>{plan.side !== 'PASS' && <><div><dt>Stop</dt><dd>{plan.stop}</dd></div><div><dt>Objectif</dt><dd>{plan.target}</dd></div></>}<div><dt>Thèse originale</dt><dd>{plan.thesis || 'Sans thèse'}</dd></div></dl>
          {!done && <p>Ton call est engagé. Lance le replay pour découvrir la suite.</p>}
          {result && <div aria-live="polite"><p className="eyebrow">LE TAPE · RÉSULTAT FICTIF</p><h3 className="demo-score" style={{ fontSize: '3.2rem', margin: '.2rem 0', color: Number(result.r) >= 0 ? '#006466' : '#36363C' }}>{Number(result.r) > 0 ? '+' : ''}{Number(result.r).toLocaleString('fr-FR', { maximumFractionDigits: 4 })} R</h3><dl className="detail-list"><div><dt>Motif de sortie</dt><dd>{reasonLabel[result.reason] ?? result.reason}</dd></div><div><dt>Entrée / sortie</dt><dd>{result.entry ?? '—'} / {result.exit ?? '—'}</dd></div><div><dt>Frais simulés débités</dt><dd>{Number(result.fees).toLocaleString('fr-FR', { maximumFractionDigits: 4 })} unités</dd></div></dl><p>Aucun point ajouté au classement. Prêt à engager un vrai call simulé ?</p><Link className="button button-primary" href="/arena">Entrer dans l’Arena <span aria-hidden="true">↗</span></Link></div>}
        </div>}
      </section>
    </div>
  </>;
}
