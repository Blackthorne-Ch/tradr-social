'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Arrow, Bars, Crosshair, TapeIcon } from './icons';
import { api } from '@/lib/client';

const links = [{ href: '/arena', label: 'Arena', icon: Crosshair }, { href: '/tape', label: 'Tape', icon: TapeIcon }, { href: '/classement', label: 'Classement', icon: Bars }];
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  async function logout() {
    setLogoutBusy(true); setLogoutError('');
    try { await api('/api/auth/sign-out', {method:'POST',body:'{}'}); setUser(null); router.push('/'); router.refresh(); }
    catch { setLogoutError('La déconnexion a échoué. Réessaie.'); }
    finally { setLogoutBusy(false); }
  }
  const [user, setUser] = useState<{ name: string } | null>(null);
  useEffect(() => { void api<{ user?: { name: string } } | null>('/api/auth/get-session').then(r => setUser(r?.user || null)).catch(() => {}); }, [path]);
  return <>
    <a className="skip-link" href="#contenu">Aller au contenu</a>
    <div className="safety-strip"><span className="safety-dot" /> Gratuit <span>·</span> Trades simulés <span>·</span> Aucun dépôt</div>
    <header className="masthead">
      <Link href="/" className="brand" aria-label="TRADR SOL, accueil"><span className="brand-word">TRADR<span className="brand-mark"><Arrow className="diagonal-arrow" /></span></span><span className="brand-product">SOL <i>/</i> TAPE</span></Link>
      <nav className="desktop-nav" aria-label="Navigation principale">{links.map(({ href, label }) => <Link key={href} href={href} className={path.startsWith(href) ? 'nav-active' : ''}>{label}</Link>)}</nav>
      <div className="header-actions"><Link className="demo-link" href="/demo">Démo <span>↗</span></Link>{user ? <><Link className="account-link" href={`/profil/${encodeURIComponent(user.name)}`}>@{user.name}</Link><button className="signout-link" type="button" title="Déconnexion" aria-label="Déconnexion" disabled={logoutBusy} onClick={() => void logout()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 5H4v14h5m5-11 4 4-4 4m-5-4h10" stroke="currentColor" strokeWidth="1.7" /></svg></button></> : <Link className="account-link" href="/connexion">Connexion <Arrow /></Link>}</div>
    </header>
    {logoutError && <p role="alert" className="notice error">{logoutError}</p>}
    <main id="contenu" className={path === '/' ? 'home-main' : 'app-main'}>{children}</main>
    <footer className="site-footer"><span className="footer-brand">TRADR SOL <b>/</b> TAPE</span><p>Même marché. Même risque. À toi de call.</p><Link href="/protocole">Règles & protocole <span>↗</span></Link></footer>
    <nav className="mobile-nav" aria-label="Navigation mobile">{links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}><Icon /><span>{label}</span></Link>)}</nav>
  </>;
}
