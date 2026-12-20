'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApi } from '@/lib/client';
import type { TapesDTO } from '@/server/dto';
import { EmptyState, ErrorState, Loading, PageIntro } from '@/components/shared';
import { TapeCard } from '@/components/tape-card';
export default function TapePage() {
  const [following, setFollowing] = useState(false); const [id, setId] = useState('');
  useEffect(() => { setId(new URLSearchParams(window.location.search).get('id') || ''); }, []);
  const url = `/api/tapes?following=${following ? '1' : '0'}${id ? `&id=${encodeURIComponent(id)}` : ''}`;
  const { data, error, refresh } = useApi<TapesDTO>(url, 5000);
  return <><PageIntro label="LE PLAN ORIGINAL. LE RÉSULTAT NET." title="Le Tape" right={<span className="outline-label">PUBLIC APRÈS RÈGLEMENT</span>}>Les décisions restent. Les excuses passent.</PageIntro><div className="tape-toolbar"><div className="filter-tabs" role="group" aria-label="Filtrer les Tapes"><button aria-pressed={!following} onClick={() => setFollowing(false)}>Tous les Tapes</button><button aria-pressed={following} onClick={() => setFollowing(true)}>Suivis</button></div><span className="mono muted small">PLANS IMMUABLES / TRADES SIMULÉS</span></div>{id && <p className="notice">Tape partagé <Link href="/tape" onClick={() => setId('')}>Voir tous les Tapes ↗</Link></p>}{error ? <ErrorState message={error} retry={() => void refresh()} /> : !data ? <Loading /> : !data.tapes.length ? <EmptyState title={following ? 'Ton cercle se construit.' : 'Le prochain call laissera sa trace.'} href={following ? '/classement' : '/arena'} action={following ? 'Découvrir les profils' : 'Entrer dans l’Arena'}>{following ? 'Suis des profils pour retrouver leurs Tapes réglés ici.' : 'Les plans et résultats apparaîtront ici après le règlement de chaque manche.'}</EmptyState> : <div className="tape-layout"><div className="tape-feed">{data.tapes.map(tape => <TapeCard key={tape.id} tape={tape} expanded={!!id} />)}</div><aside className="tape-sidebar"><span className="eyebrow">CE QUI RESTE SUR LA BANDE</span><h2>Un call.<br />Toute la preuve.</h2><p>Le plan verrouillé avant le replay. L’entrée, la sortie, les frais et le résultat après.</p><div className="sidebar-rule"><span>01</span><p>Aucun résultat avant règlement.</p></div><div className="sidebar-rule"><span>02</span><p>Les pertes restent dans l’historique.</p></div><div className="sidebar-rule"><span>03</span><p>Suivre un profil, c’est lire ses plans.</p></div><Link href="/arena" className="button full">À toi de call ↗</Link></aside></div>}</>;
}
