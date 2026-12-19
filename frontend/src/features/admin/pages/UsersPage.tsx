import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import {useState, useEffect} from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {ShieldOff, ShieldCheck} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DeleteRecordButton } from '@/components/shared/DeleteRecordButton';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type {User} from "@/types/user.types.ts";
import {useInfiniteScroll} from "@/hooks/useInfiniteScroll.ts";
import type {EUStatus, SearchUsers} from "@/api/types.ts";
import {useSearchDataUsers} from "@/features/admin/hooks/useSearchDataUsers.ts";
import {useChangeUserStatus} from "@/features/admin/hooks/useChangeUserStatus.ts";
import {useAuthStore} from '@/features/auth/store';
import { competitionApi } from '@/features/tournaments/competition.api';
import { userApi } from '@/api/endpoints/user.api';
import { useUpdateApexPlayer } from '@/features/tournaments/hooks';
import PlayerProfileDialog from '@/features/tournaments/components/PlayerProfileDialog';
import ApexGuestsPanel from '@/features/tournaments/pages/ApexPlayersPage';
import { HandicapEditor, RequestState } from '@/features/tournaments/components/RegistrationTools';

function ScorekeeperPromotion({ id, disabled, onPromoted }: { id: string; disabled: boolean; onPromoted: () => void }) {
  const { t } = useTranslation('app');
  const [confirming, setConfirming] = useState(false);
  const client = useQueryClient();
  const promotion = useMutation({
    mutationFn: () => competitionApi.promoteScorekeeper(id),
    onSuccess: async () => {
      toast.success(t('users.scorekeeper.success'));
      onPromoted();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['searchUsers'] }),
        client.invalidateQueries({ queryKey: ['scorekeeper-accounts'] }),
      ]);
    },
  });
  if (!confirming) return <Button type="button" variant="outline" disabled={disabled} onClick={() => {
    setConfirming(true);
  }}>{t('users.scorekeeper.action')}</Button>;

  return <section className="space-y-3 rounded-lg border border-border bg-muted p-3" aria-label={t('users.scorekeeper.action')} aria-busy={promotion.isPending}>
    <p className="text-sm">{t('users.scorekeeper.description')}</p>
    <RequestState error={promotion.error} />
    <div className="flex flex-wrap gap-2">
      <Button autoFocus type="button" variant="outline" disabled={promotion.isPending} onClick={() => {
        promotion.reset();
        setConfirming(false);
      }}>{t('users.scorekeeper.back')}</Button>
      <Button type="button" disabled={promotion.isPending || disabled} onClick={() => promotion.mutate()}>
        {t(promotion.isPending ? 'users.scorekeeper.pending' : 'users.scorekeeper.confirm')}
      </Button>
    </div>
  </section>;
}

const roleColors: Record<string, string> = {
  "": 'border-muted bg-muted text-muted-foreground',
  PLAYER: 'border-primary bg-primary/15 text-primary',
  MANAGER: 'border-secondary bg-secondary/15 text-brand-green',
  SCOREKEEPER: 'border-secondary bg-secondary/15 text-brand-green',
  ADMIN: 'border-border bg-muted/15 text-foreground',
};

const statusColors: Record<string, string> = {
  ACTIVE: 'border-secondary bg-secondary/15 text-brand-green',
  SUSPENDED: 'border-destructive/50 bg-destructive/10 text-foreground',
};

const tableLabels = ['name', 'email', 'role', 'status', 'created', 'actions'] as const;
const roleFilters = { all: '', players: 'ROLE_PLAYER', scorekeepers: 'SCOREKEEPER', admins: 'ADMIN' } as const;
type RoleFilter = keyof typeof roleFilters;

function creationDate(date: string | null, language: string) {
  const timestamp = date ? Date.parse(date) : NaN;
  return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(language, {
    dateStyle: 'medium', timeZone: 'Africa/Casablanca',
  }).format(timestamp) : '—';
}

function UserHistory({ id }: { id: string }) {
  const { t, i18n } = useTranslation(['app', 'tournaments']);
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ['user-registration-history', id, page],
    queryFn: ({ signal }) => userApi.registrationHistory(id, page, signal),
  });
  return <section className="space-y-3">
    <h3 className="font-semibold text-brand-green">{t('users.management.history')}</h3>
    <RequestState loading={history.isPending} error={history.error} retry={history.refetch} />
    {history.data?.data.length === 0 && <p className="text-sm text-muted-foreground">{t('users.management.emptyHistory')}</p>}
    <ul className="space-y-2">
      {history.data?.data.map(entry => <li key={`${entry.source}:${entry.id}`} className="space-y-1 rounded-lg border border-border p-3 text-sm">
        <p className="wrap-anywhere font-medium">{entry.name}</p>
        <p className="text-muted-foreground">
          {creationDate(entry.created_at, i18n.language)} · {t(`history.status.${entry.status}`, { ns: 'tournaments', defaultValue: entry.status })}
        </p>
        {entry.payment_status && <p>{t(`payments.status.${entry.payment_status}`, { ns: 'tournaments', defaultValue: entry.payment_status })}</p>}
      </li>)}
    </ul>
    {history.data && history.data.last_page > 1 && <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>{t('registration.previous', { ns: 'tournaments' })}</Button>
      <Button variant="outline" disabled={page === history.data.last_page} onClick={() => setPage(page + 1)}>{t('registration.next', { ns: 'tournaments' })}</Button>
    </div>}
  </section>;
}

export default function UsersPage() {
  const { t } = useTranslation('app');
  const [params, setParams] = useSearchParams();
  const guests = params.get('tab') === 'guests';
  const changeSection = (nextGuests: boolean) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (nextGuests) next.set('tab', 'guests');
    else next.delete('tab');
    return next;
  });

  return <div className="min-w-0 space-y-6">
    <WorkspacePageHeader title={t('users.title')}
      actions={<div className="flex flex-wrap gap-2" role="group" aria-label={t('users.title')}>
        <Button variant={guests ? 'outline' : 'default'} className={guests ? 'border-white/25 bg-white/10 text-on-forest hover:bg-white/20 hover:text-white' : undefined} aria-pressed={!guests} onClick={() => changeSection(false)}>{t('users.management.accounts')}</Button>
        <Button variant={guests ? 'default' : 'outline'} className={!guests ? 'border-white/25 bg-white/10 text-on-forest hover:bg-white/20 hover:text-white' : undefined} aria-pressed={guests} onClick={() => changeSection(true)}>{t('users.management.guests')}</Button>
      </div>} />
    {guests ? <ApexGuestsPanel /> : <UserAccounts />}
  </div>;
}

function UserAccounts() {
  const { t, i18n } = useTranslation('app');
  const [params, setParams] = useSearchParams();
  const requestedRole = params.get('role');
  const role = requestedRole && Object.hasOwn(roleFilters, requestedRole) ? requestedRole as RoleFilter : 'all';
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<User>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [search, setSearch] = useState<Omit<SearchUsers, 'role'>>({
    firstName: '', lastName: '', email: '', phoneNumber: '', gender: '', status: '', page: 0, size: 10,
  });
  const [debounced, setDebounced] = useState(search);
  const desktop = useMediaQuery('(min-width: 768px)');
  const tableLayout = useMediaQuery('(min-width: 1024px)');
  const client = useQueryClient();
  const currentUserId = useAuthStore(state => state.user?.id);
  const query = useSearchDataUsers({ ...debounced, role: roleFilters[role] });
  const status = useChangeUserStatus();
  const update = useUpdateApexPlayer();
  const more = useInfiniteScroll(() => query.fetchNextPage(), query.hasNextPage);
  const users = query.data?.pages.flat() ?? [];
  const selected = users.find(user => user.id === selectedId);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 200);
    return () => clearTimeout(timer);
  }, [search]);

  function name(user: User) {
    return `${user.firstName} ${user.lastName}`.trim() || user.email;
  }

  function accountValues(user: User) {
    return [
      <span className="font-semibold text-foreground">{name(user)}</span>,
      user.email,
      <Badge className={roleColors[user.role]}>{t(`users.role.${user.role}`)}</Badge>,
      <Badge className={statusColors[user.status]}>{t(`users.status.${user.status}`)}</Badge>,
      creationDate(user.registerAt, i18n.language),
      <Button variant="outline" size="sm" aria-label={t('users.management.openNamed', { name: name(user) })}
        onClick={() => { setHistoryOpen(false); setSelectedId(user.id); }}>{t('users.management.open')}</Button>,
    ];
  }

  const details = selected && <div className="space-y-4 px-1">
    <p className="wrap-anywhere font-semibold">{name(selected)}</p>
    <p className="wrap-anywhere text-sm text-muted-foreground">{selected.email} · {selected.phoneNumber || '—'}</p>
    {selected.clubName && <p className="wrap-anywhere text-sm">{t('users.details.club')} · {selected.clubName}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Badge className={roleColors[selected.role]}>{t(`users.role.${selected.role}`)}</Badge>
      <Badge className={statusColors[selected.status]}>{t(`users.status.${selected.status}`)}</Badge>
      <span className="text-sm">{creationDate(selected.registerAt, i18n.language)}</span>
    </div>
    <Separator />
    {selected.role === 'PLAYER' && <>
      <p className="text-sm">{t('users.management.license')} · {selected.frmglLicenseNumber || '—'}</p>
      <HandicapEditor key={`${selected.id}:${selected.currentHandicap}`}
        value={selected.currentHandicap == null || selected.currentHandicap === '' ? null : Number(selected.currentHandicap)}
        label={t('users.management.handicap')} pending={update.isPending}
        onSave={async currentHandicap => {
          await update.mutateAsync({ id: selected.id, currentHandicap });
          await client.invalidateQueries({ queryKey: ['searchUsers'] });
        }} />
      <Button variant="outline" onClick={() => { update.reset(); setEditing(selected); setSelectedId(undefined); }}>{t('users.management.edit')}</Button>
      {selected.status === 'ACTIVE' && <ScorekeeperPromotion key={selected.id} id={selected.id}
        disabled={status.isPending} onPromoted={() => setSelectedId(undefined)} />}
    </>}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>{t('users.management.history')}</Button>
      <Button variant="outline" aria-busy={status.isPending} disabled={status.isPending || selected.id === currentUserId}
        onClick={() => status.mutate({ userId: selected.id, status: selected.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' })}>
        {selected.status === 'ACTIVE' ? <ShieldOff aria-hidden /> : <ShieldCheck aria-hidden />}
        {t(status.isPending ? 'users.management.saving' : selected.status === 'ACTIVE' ? 'users.management.suspend' : 'users.management.activate')}
      </Button>
    </div>
    {(selected.role === 'PLAYER' || selected.role === 'MANAGER') && <DeleteRecordButton name={name(selected)}
      participantPreview={selected.role === 'PLAYER'}
      endpoint={selected.role === 'PLAYER' ? `/admin/players/${selected.id}` : `/users/${selected.id}`}
      refresh={[['searchUsers'], ['apex'], ['getAllManagers']]} disabled={status.isPending}
      onSuspend={selected.role === 'PLAYER' && selected.status === 'ACTIVE' ? () => status.mutateAsync({ userId: selected.id, status: 'SUSPENDED' }) : undefined}
      onDeleted={() => setSelectedId(undefined)} />}
    {historyOpen && <UserHistory key={selected.id} id={selected.id} />}
  </div>;

  return <div className="space-y-4">
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('users.table.role')}>
        {(['all', 'players', 'scorekeepers', 'admins'] as const).map(filter =>
          <Button key={filter} size="sm" variant={role === filter ? 'default' : 'outline'} aria-pressed={role === filter}
            onClick={() => setParams(previous => {
              const next = new URLSearchParams(previous);
              if (filter === 'all') next.delete('role');
              else next.set('role', filter);
              return next;
            })}>{t(`users.management.${filter}`)}</Button>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {(['firstName', 'lastName', 'email', 'phoneNumber'] as const).map(field => <div key={field} className="space-y-1">
          <Label htmlFor={`users-${field}`}>{t(`users.${field === 'phoneNumber' ? 'phone' : field}Placeholder`)}</Label>
          <Input id={`users-${field}`} value={search[field]} type={field === 'phoneNumber' ? 'tel' : 'text'}
            onChange={event => setSearch(previous => ({ ...previous, [field]: event.target.value }))} />
        </div>)}
        <div className="space-y-1"><Label htmlFor="users-status">{t('users.table.status')}</Label>
          <NativeSelect id="users-status" value={search.status} onChange={event => setSearch(previous => ({ ...previous, status: event.target.value as EUStatus }))}>
            {(['', 'ACTIVE', 'SUSPENDED'] as const).map(value => <option key={value} value={value}>{t(`users.status.${value || 'all'}`)}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1"><Label htmlFor="users-gender">{t('users.management.gender')}</Label>
          <NativeSelect id="users-gender" value={search.gender} onChange={event => setSearch(previous => ({ ...previous, gender: event.target.value as SearchUsers['gender'] }))}>
            {(['', 'MALE', 'FEMALE'] as const).map(value => <option key={value} value={value}>{t(`users.gender.${value.toLowerCase() || 'all'}`)}</option>)}
          </NativeSelect>
        </div>
      </div>
    </Card>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} />
    {query.isSuccess && !users.length && <p role="status" className="rounded-lg border border-border bg-card p-4">{t('users.empty')}</p>}
    {users.length > 0 && (tableLayout ? <Card className="page-panel overflow-hidden py-0">
      <table className="data-table w-full table-fixed text-left text-sm" aria-label={t('users.title')}>
        <thead>
          <tr>{tableLabels.map(label => <th key={label} scope="col" className={`p-3 wrap-anywhere lg:px-4 ${label === 'email' ? 'w-1/4' : ''}`}>{t(`users.table.${label}`)}</th>)}</tr>
        </thead>
        <tbody>{users.map(user => <tr key={user.id} className="border-t border-border hover:bg-muted/35">
          {accountValues(user).map((value, index) => index === 0
            ? <th scope="row" key={tableLabels[index]} className="p-3 align-top wrap-anywhere lg:px-4">{value}</th>
            : <td key={tableLabels[index]} className="p-3 align-top wrap-anywhere lg:px-4">{value}</td>)}
        </tr>)}</tbody>
      </table>
    </Card> : <ul className="space-y-3">
      {users.map(user => <li key={user.id}><Card className="golf-card p-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">{accountValues(user).map((value, index) =>
          <div key={tableLabels[index]} className={`min-w-0 wrap-anywhere ${index < 2 ? 'col-span-2' : ''}`}>
            <dt className="text-xs text-muted-foreground">{t(`users.table.${tableLabels[index]}`)}</dt><dd>{value}</dd>
          </div>)}</dl>
      </Card></li>)}
    </ul>)}
    {query.hasNextPage && <div ref={more}>
      <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
        {t(query.isFetchingNextPage ? 'users.management.loading' : 'users.management.more')}
      </Button>
    </div>}
    {desktop ? <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelectedId(undefined); }}>
      <DialogContent className="max-h-[85dvh] overflow-auto sm:max-w-xl"><DialogHeader><DialogTitle>{t('users.details.title')}</DialogTitle></DialogHeader>{details}</DialogContent>
    </Dialog> : <Drawer open={!!selected} onOpenChange={open => { if (!open) setSelectedId(undefined); }}>
      <DrawerContent className="max-h-[90dvh]"><DrawerHeader><DrawerTitle>{t('users.details.title')}</DrawerTitle></DrawerHeader>
        <div className="min-h-0 overflow-y-auto p-4">{details}</div></DrawerContent>
    </Drawer>}
    {editing && <PlayerProfileDialog player={editing} pending={update.isPending} error={update.error}
      onClose={() => { setSelectedId(editing.id); setEditing(undefined); }}
      onSave={async data => {
        await update.mutateAsync({ id: editing.id, ...data });
        await client.invalidateQueries({ queryKey: ['searchUsers'] });
        setEditing(undefined);
        setSelectedId(editing.id);
      }} />}
  </div>;
}

