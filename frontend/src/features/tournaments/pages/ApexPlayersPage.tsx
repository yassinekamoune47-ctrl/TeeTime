import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Search, Sparkles, UserPlus, UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DeleteRecordButton } from '@/components/shared/DeleteRecordButton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useChangeUserStatus } from '@/features/admin/hooks/useChangeUserStatus';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ApexPagination, HandicapEditor, RequestState } from '@/features/tournaments/components/RegistrationTools';
import GuestForm from '@/features/tournaments/components/GuestForm';
import PlayerProfileDialog from '@/features/tournaments/components/PlayerProfileDialog';
import { useApexGuests, useApexPlayers, useArchiveApexGuest, useCreateApexGuest, useDebouncedSearch, useUpdateApexGuest, useUpdateApexPlayer } from '@/features/tournaments/hooks';
import type { ApexGuest, ApexPlayer } from '@/features/tournaments/types';

const participantLists = [['apex'], ['tournaments'], ['competition-admin'], ['competition-admin-detail'], ['competition-mine'], ['searchUsers'], ['test-data']];

function PlayerCard({ player }: { player: ApexPlayer }) {
  const { t } = useTranslation('tournaments');
  const { t: appLabel } = useTranslation('app');
  const mutation = useUpdateApexPlayer();
  const [editing, setEditing] = useState(false);
  const statusChange = useChangeUserStatus();
  const active = player.status === 'ACTIVE';
  return <Card className="space-y-4 rounded-2xl border-white/70 bg-white/95 dark:border-border dark:bg-card p-5 shadow-md shadow-secondary/5 transition hover:-translate-y-0.5 hover:shadow-lg">
    <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-sm font-bold text-white">{player.firstName?.[0]}{player.lastName?.[0]}</div><h2 className="font-semibold text-brand-green">{player.firstName} {player.lastName}</h2></div>
    <p className="break-all text-sm text-muted-foreground">{player.email} · {player.phoneNumber || '—'}</p>
    <p className="text-sm">FRMG : {player.frmglLicenseNumber || '—'}</p>
    <Badge variant="outline">{appLabel(`users.status.${player.status}`)}</Badge>
    <HandicapEditor key={player.currentHandicap} value={player.currentHandicap} label={t('registration.currentHandicap')} pending={mutation.isPending} onSave={currentHandicap => mutation.mutateAsync({ id: player.id, currentHandicap })} />
    {!editing && <RequestState error={mutation.error} />}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { mutation.reset(); setEditing(true); }}>
        Modifier le profil
      </Button>
      <Button size="sm" variant="outline" disabled={statusChange.isPending} aria-busy={statusChange.isPending}
        onClick={() => statusChange.mutate({ userId: player.id, status: active ? 'SUSPENDED' : 'ACTIVE' })}>
        {statusChange.isPending ? 'Modification en cours…' : active ? 'Suspendre le compte' : 'Réactiver le compte'}
      </Button>
      <DeleteRecordButton participantPreview name={`${player.firstName} ${player.lastName}`} endpoint={`/admin/players/${player.id}`} refresh={participantLists} />
    </div>
    {editing && <PlayerProfileDialog player={player} pending={mutation.isPending} error={mutation.error}
      onClose={() => { mutation.reset(); setEditing(false); }}
      onSave={async data => { await mutation.mutateAsync({ id: player.id, ...data }); setEditing(false); }} />}
  </Card>;
}

export default function ApexPlayersPage() {
  const { t } = useTranslation('tournaments');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'guests' ? 'guests' : 'players';
  const setTab = (value: 'players' | 'guests') => setParams(previous => {
    previous.set('tab', value);
    return previous;
  });
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ApexGuest | null>(null);
  const [page, setPage] = useState(0);
  const q = useDebouncedSearch(search);
  const players = useApexPlayers(q, tab === 'players', page);
  const guests = useApexGuests(q, tab === 'guests', page);
  const query = tab === 'players' ? players : guests;
  const create = useCreateApexGuest();
  const update = useUpdateApexGuest();
  const archive = useArchiveApexGuest();
  return <div className="space-y-6">
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-secondary via-secondary to-secondary/85 p-6 text-white shadow-xl shadow-secondary/10 sm:p-8">
      <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/20 blur-3xl" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div className="space-y-2"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-primary"><Sparkles size={15} /> APEX NETWORK</div><h1 className="font-serif text-3xl font-bold sm:text-4xl">{t('registration.playersGuests')}</h1><p className="text-sm text-white/70">{t('registration.handicapHint')}</p></div><Button onClick={() => { create.reset(); setCreating(true); }} className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90"><UserPlus size={17} />{t('registration.createGuest')}</Button></div>
    </section>
    <Link className="inline-flex items-center gap-2 text-sm font-medium text-brand-green hover:text-primary" to="/manage-tournaments"><ArrowLeft size={16} />{t('registration.back')} · {t('registration.participants')}</Link>
    <Card className="space-y-4 rounded-2xl border-white/70 bg-white/90 dark:border-border dark:bg-card p-4 shadow-lg shadow-secondary/5 sm:p-5">
      <div className="flex flex-wrap gap-2">{(['players', 'guests'] as const).map(value => <Button key={value} variant={tab === value ? 'default' : 'outline'} aria-pressed={tab === value} onClick={() => { setTab(value); setSearch(''); setPage(0); }}>{t(`registration.${value}`)}</Button>)}</div>
      <Label htmlFor="apex-people-search">{t('registration.search')}</Label>
      <div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="pl-10" id="apex-people-search" value={search} onChange={event => { setPage(0); setSearch(event.target.value); }} /></div>
    </Card>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={!query.data?.length} />
    {!query.isError && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tab === 'players' ? players.data?.map(player => <PlayerCard key={player.id} player={player} />) : guests.data?.map(guest => <Card key={guest.id} className={`space-y-3 rounded-2xl border-white/70 bg-white/95 dark:border-border dark:bg-card p-5 shadow-md shadow-secondary/5 transition hover:shadow-lg ${guest.active ? '' : 'opacity-70'}`}>
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary"><UsersRound size={20} /></div><h2 className="font-semibold text-brand-green">{guest.firstName} {guest.lastName}</h2></div>
        <p className="text-xs font-medium">{t(`registration.${guest.active ? 'active' : 'archived'}`)}</p>
        <p className="text-sm">{t('registration.currentHandicap')} : {guest.currentHandicap}</p><p className="text-sm">{t(`registration.${guest.gender}`)}</p>
        <p className="break-all text-sm text-muted-foreground">{guest.email || '—'} · {guest.phoneNumber || '—'}</p>
        <DeleteRecordButton participantPreview name={`${guest.firstName} ${guest.lastName}`} endpoint={`/admin/guests/${guest.id}`} refresh={participantLists} />
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { update.reset(); setEditing(guest); }}>{t('registration.editGuest')}</Button><Button size="sm" variant="outline" disabled={archive.isPending} onClick={() => archive.mutate({ id: guest.id, archived: guest.active })}>{t(`registration.${guest.active ? 'archiveGuest' : 'restoreGuest'}`)}</Button></div>
      </Card>)}
    </div>}
    <ApexPagination page={page} onChange={setPage} count={query.data?.length ?? 0} busy={query.isFetching || q !== search.trim()} />
    <Dialog open={creating} onOpenChange={value => !create.isPending && setCreating(value)}><DialogContent className="max-h-[85vh] overflow-y-auto bg-surface sm:max-w-xl"><DialogHeader><DialogTitle>{t('registration.createGuest')}</DialogTitle></DialogHeader><RequestState error={create.error} />{creating && <GuestForm pending={create.isPending} onSave={async data => { await create.mutateAsync(data); setCreating(false); setTab('guests'); setSearch(''); setPage(0); }} />}</DialogContent></Dialog>
    <Dialog open={!!editing} onOpenChange={value => !value && !update.isPending && setEditing(null)}><DialogContent className="max-h-[85vh] overflow-y-auto bg-surface sm:max-w-xl"><DialogHeader><DialogTitle>{t('registration.editGuest')}</DialogTitle></DialogHeader><RequestState error={update.error} />{editing && <GuestForm pending={update.isPending} initial={editing} onSave={async data => { await update.mutateAsync({ id: editing.id, data }); setEditing(null); }} />}</DialogContent></Dialog>
  </div>;
}
