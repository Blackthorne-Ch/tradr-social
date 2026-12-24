'use client';
import { use } from 'react';
import { useApi } from '@/lib/client';
import type { ProfileDTO } from '@/server/dto';
import { EmptyState, ErrorState, Loading, PageIntro } from '@/components/shared';
import { FollowButton, TapeCard } from '@/components/tape-card';
export default function ProfilePage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const { data, error, refresh } = useApi<ProfileDTO>(`/api/profiles/${encodeURIComponent(handle)}`);
  return <>{error ? <ErrorState message={error} retry={() => void refresh()} /> : !data ? <Loading /> : <><PageIntro label="PROFIL PUBLIC / HISTORIQUE COMPLET" title={`@${data.user.handle}`} right={<FollowButton key={`${data.user.id}-${data.following}`} handle={data.user.handle} initial={data.following} />}>Chaque plan laisse une trace. Les absences aussi.</PageIntro><div className="profile-meta"><span className="avatar avatar-large">{data.user.handle.slice(0, 2).toUpperCase()}</span><div><span className="eyebrow">SUR LE TAPE</span><strong>{data.history.length} <small>manches dans l’historique</small></strong></div><div><span className="eyebrow">SUIVI PAR</span><strong>{data.followers} <small>profil{data.followers > 1 ? 's' : ''}</small></strong></div></div><div className="section-heading"><h2>Sur la bande.</h2><span className="mono muted small">TOUTES LES MANCHES RÉGLÉES</span></div>{data.history.length ? <div className="tape-feed profile-feed">{data.history.map(item => 'result' in item ? <TapeCard key={item.id} tape={item} /> : <article className="absence-card" key={item.roundId}><span className="eyebrow">{item.asset} / MANCHE 0{item.roundNumber}</span><h3>Absence</h3><p>Aucun plan enregistré. Une absence n’est pas un Pass.</p><span className="mono">0,00 R · HORS POSITION</span></article>)}</div> : <EmptyState title="L’historique commence au premier call." href="/arena">Aucune manche réglée dans l’historique de ce profil.</EmptyState>}</>}</>;
}
