'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Arrow } from './icons';

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) { return <div className="error-state" role="alert"><span className="eyebrow">CONNEXION INTERROMPUE</span><h2>Le stand ne répond pas.</h2><p>{message}</p>{retry && <button className="button" onClick={retry}>Réessayer <Arrow /></button>}</div>; }
export function Loading({ label = 'Lecture du serveur…' }: { label?: string }) { return <div className="loading-state" role="status"><span className="loading-line" /><p className="mono">{label}</p></div>; }
export function EmptyState({ title, children, href, action }: { title: string; children: React.ReactNode; href?: string; action?: string }) { return <div className="empty-state"><span className="empty-symbol" aria-hidden="true">↗</span><h2>{title}</h2><p>{children}</p>{href && <Link className="button" href={href}>{action || 'Retour dans l’Arena'} <Arrow /></Link>}</div>; }
export function LocalTime({ value, date = false }: { value: string; date?: boolean }) {
  const [text, setText] = useState('…');
  useEffect(() => { const time = new Date(value); setText(new Intl.DateTimeFormat('fr-FR', { ...(date ? { day: 'numeric', month: 'long' } as const : {}), hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }).format(time)); }, [value, date]);
  return <time dateTime={value} title={new Date(value).toUTCString()}>{text}</time>;
}
export function PageIntro({ label, title, children, right }: { label: string; title: string; children?: React.ReactNode; right?: React.ReactNode }) { return <div className="page-intro"><div><p className="eyebrow">{label}</p><h1 className="page-title">{title}<span className="title-dot">.</span></h1>{children && <p className="page-description">{children}</p>}</div>{right}</div>; }
