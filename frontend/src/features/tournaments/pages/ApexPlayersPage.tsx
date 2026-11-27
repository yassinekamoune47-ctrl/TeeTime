import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, UserPlus, UsersRound } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DeleteRecordButton } from '@/components/shared/DeleteRecordButton';
import { Button } from '@/components/ui/button';
import { tournamentApi } from '@/api/endpoints/tournament.api';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ApexPagination, RequestState } from '@/features/tournaments/components/RegistrationTools';
import GuestForm from '@/features/tournaments/components/GuestForm';
import GuestMergeDialog from '@/features/tournaments/components/GuestMergeDialog';
import { useApexGuests, useArchiveApexGuest, useCreateApexGuest, useDebouncedSearch, useUpdateApexGuest } from '@/features/tournaments/hooks';
import type { ApexGuest } from '@/features/tournaments/types';

const participantLists = [['apex'], ['tournaments'], ['competition-admin'], ['competition-admin-detail'], ['competition-mine'], ['searchUsers'], ['test-data']];

export default function ApexGuestsPanel() {
  const { t } = useTranslation('tournaments');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ApexGuest | null>(null);
  const [merging, setMerging] = useState<{ guest: ApexGuest; trigger: HTMLButtonElement } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(0);
  const q = useDebouncedSearch(search);
  const query = useApexGuests(q, true, page);
  const create = useCreateApexGuest();
  const update = useUpdateApexGuest();
  const archive = useArchiveApexGuest();
  return <div className="space-y-6">
    <Card className="space-y-4 rounded-2xl border-border bg-card p-4 shadow-panel sm:p-5">
      <Button onClick={() => { create.reset(); setCreating(true); }} className="gap-2">
        <UserPlus size={17} />{t('registration.createGuest')}
      </Button>
      <Label htmlFor="apex-people-search">{t('registration.search')}</Label>
      <div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input ref={searchInput} className="pl-10" id="apex-people-search" value={search} onChange={event => { setPage(0); setSearch(event.target.value); }} /></div>
    </Card>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={!query.data?.length} />
    {!query.isError && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {query.data?.map(guest => <Card key={guest.id} className={`space-y-3 rounded-2xl border-border bg-card p-5 shadow-panel transition hover:shadow-lg ${guest.active ? '' : 'opacity-70'}`}>
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary"><UsersRound size={20} /></div><h2 className="font-semibold text-brand-green">{guest.firstName} {guest.lastName}</h2></div>
        <p className="text-xs font-medium">{guest.mergedIntoPlayerId
          ? t('guestMerge.mergedGuest', { id: guest.mergedIntoPlayerId })
          : t(`registration.${guest.active ? 'active' : 'archived'}`)}</p>
        <p className="text-sm">{t('registration.currentHandicap')} : {guest.currentHandicap}</p><p className="text-sm">{t(`registration.${guest.gender}`)}</p>
        <p className="break-all text-sm text-muted-foreground">{guest.email || '—'} · {guest.phoneNumber || '—'}</p>
        {!guest.mergedIntoPlayerId && <><DeleteRecordButton participantPreview name={`${guest.firstName} ${guest.lastName}`} endpoint={`/admin/guests/${guest.id}`} refresh={participantLists}
          disabled={archive.isPending} onSuspend={guest.active ? () => tournamentApi.archiveGuest({ id: guest.id, archived: true }) : undefined} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { update.reset(); setEditing(guest); }}>{t('registration.editGuest')}</Button>
          <Button size="sm" variant="outline" disabled={archive.isPending} onClick={() => archive.mutate({ id: guest.id, archived: guest.active })}>{t(`registration.${guest.active ? 'archiveGuest' : 'restoreGuest'}`)}</Button>
          <Button size="sm" variant="outline" disabled={archive.isPending} onClick={event => setMerging({ guest, trigger: event.currentTarget })}>{t('guestMerge.title')}</Button>
        </div></>}
      </Card>)}
    </div>}
    <ApexPagination page={page} onChange={setPage} count={query.data?.length ?? 0} busy={query.isFetching || q !== search.trim()} />
    {merging && <GuestMergeDialog guest={merging.guest} onClose={() => setMerging(null)}
      returnFocus={() => merging.trigger.isConnected ? merging.trigger : searchInput.current} />}
    <Dialog open={creating} onOpenChange={value => !create.isPending && setCreating(value)}><DialogContent className="max-h-[85vh] overflow-y-auto bg-surface sm:max-w-xl"><DialogHeader><DialogTitle>{t('registration.createGuest')}</DialogTitle></DialogHeader><RequestState error={create.error} />{creating && <GuestForm pending={create.isPending} onSave={async data => { await create.mutateAsync(data); setCreating(false); setSearch(''); setPage(0); }} />}</DialogContent></Dialog>
    <Dialog open={!!editing} onOpenChange={value => !value && !update.isPending && setEditing(null)}><DialogContent className="max-h-[85vh] overflow-y-auto bg-surface sm:max-w-xl"><DialogHeader><DialogTitle>{t('registration.editGuest')}</DialogTitle></DialogHeader><RequestState error={update.error} />{editing && <GuestForm pending={update.isPending} initial={editing} onSave={async data => { await update.mutateAsync({ id: editing.id, data }); setEditing(null); }} />}</DialogContent></Dialog>
  </div>;
}
