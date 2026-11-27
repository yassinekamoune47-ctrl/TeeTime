import { CourseParSection } from '@/features/tournaments/components/CourseConfiguration';
import { ConvertTournament } from '@/features/tournaments/components/ConvertTournament';
import { DeleteRecordButton } from '@/components/shared/DeleteRecordButton';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useCreateTournament, useSingleSubmit, useTournamentDetail, useTournamentSearch, useUpdateTournament } from '@/features/tournaments/hooks';
import { ConfigurationNotice, Places, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { moroccoInputTimestamp, type CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import { tournamentScheduleDate } from '@/features/tournaments/utils';
import { Search, Plus, Calendar, MapPin, Users, Archive, Pencil, Sparkles, Trophy } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import TournamentFormDialog from '@/features/manager/components/TournamentFormDialog';
import {
  type TournamentFormImage,
  type TournamentFormValues,
} from '@/features/manager/lib/tournamentForm';
import type { TournamentResponse, TournamentStatus } from '@/api/endpoints/tournament.api';
import { TOURNAMENT_STATUSES, TOURNAMENT_STATUS_BADGES, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import { resolveFileUrl } from '@/lib/fileUrl';

type ManagedTournament = TournamentResponse & {
  image: string;
  dateLabel: string;
};

function toManaged(tournament: TournamentResponse, language: string): ManagedTournament {
  return {
    ...tournament,
    image: resolveFileUrl(tournament.imageUrl) || '/section1.png',
    dateLabel: tournamentScheduleDate(tournament.date, language, tournament.localSchedule?.date),
  };
}

function toFormValues(tournament: ManagedTournament): TournamentFormValues {
  return {
    name: tournament.name ?? '',
    description: tournament.description ?? '',
    date: tournament.localSchedule?.date?.slice(0, 16) ?? '',
    clubId: tournament.clubId ?? '',
    courseId: tournament.courseId ?? '',
    registrationOpensAt: tournament.localSchedule?.registrationOpensAt?.slice(0, 16) ?? '',
    registrationClosesAt: tournament.localSchedule?.registrationClosesAt?.slice(0, 16) ?? '',
    location: tournament.location ?? '',
    entryFee: String(tournament.entryFee ?? ''),
    maxParticipants: String(tournament.maxParticipants ?? ''),
  };
}

function buildFormData(
  values: TournamentFormValues,
  image: TournamentFormImage,
  timeZone: CompetitionTimeZone,
  extra: Record<string, string> = {},
): FormData {
  const fd = new FormData();
  fd.append('name', values.name);
  fd.append('description', values.description);
  fd.append('date', new Date(moroccoInputTimestamp(values.date, timeZone)).toISOString());
  fd.append('registrationOpensAt', new Date(moroccoInputTimestamp(values.registrationOpensAt, timeZone)).toISOString());
  fd.append('registrationClosesAt', new Date(moroccoInputTimestamp(values.registrationClosesAt, timeZone)).toISOString());
  fd.append('clubId', values.clubId);
  fd.append('courseId', values.courseId);
  fd.append('location', values.location);
  fd.append('entryFee', values.entryFee);
  fd.append('maxParticipants', values.maxParticipants);
  if (values.testData && !extra.id) fd.append('testData', '1');
  if (image.imageUrl) fd.append('imageUrl', image.imageUrl);
  if (image.imageFile) fd.append('image', image.imageFile);
  Object.entries(extra).forEach(([key, value]) => fd.append(key, value));
  return fd;
}

type PendingConfirmation = { kind: 'archive'; tournament: ManagedTournament };

export default function ManageTournamentsPage() {
  const { t, i18n } = useTranslation('app');
  const { t: tt } = useTranslation('tournaments');
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const createMutation = useCreateTournament();
  const updateMutation = useUpdateTournament();
  const isSaving = createMutation.isPending || updateMutation.isPending;
  const submit = useSingleSubmit();

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [params, setParams] = useSearchParams();
  const statusFilter = TOURNAMENT_STATUSES.find(status => status === params.get('status')) ?? 'all';
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const [locationFilter, setLocationFilter] = useState('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<TournamentStatus | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 500);
    return () => clearTimeout(id);
  }, [search]);

  const listQuery = useTournamentSearch({
    q: debounced || undefined,
    status: statusFilter !== 'all' ? statusFilter : undefined,
    location: locationFilter !== 'all' ? locationFilter : undefined,
    page, size: pageSize,
  });
  const loading = listQuery.isPending;
  const tournaments = useMemo(() => (listQuery.data ?? []).map(tournament => toManaged(tournament, i18n.language)), [listQuery.data, i18n.language]);
  const detailQuery = useTournamentDetail(selectedId ?? undefined, detailsOpen);
  const locations = useMemo(
    () => ['all', ...Array.from(new Set(tournaments.map((tour) => tour.location).filter(Boolean)))],
    [tournaments],
  );

  const selected = detailQuery.data ? toManaged(detailQuery.data, i18n.language) : null;
  const editing = selected?.id === editingId ? selected : tournaments.find((tour) => tour.id === editingId) ?? null;

  const openDetails = (tournament: ManagedTournament) => {
    updateMutation.reset();
    setSelectedId(tournament.id);
    setPendingStatus(null);
    setDetailsOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
  };

  const handleCreate = async (values: TournamentFormValues, image: TournamentFormImage, timeZone: CompetitionTimeZone) => {
    await createMutation.mutateAsync(buildFormData(values, image, timeZone));
    closeForm();
  };

  const handleUpdate = async (values: TournamentFormValues, image: TournamentFormImage, timeZone: CompetitionTimeZone) => {
    if (!editingId) return;
    await updateMutation.mutateAsync(buildFormData(values, image, timeZone, { id: editingId }));
    closeForm();
  };

  const changeStatus = async (id: string, status: TournamentStatus) => {
    await updateMutation.mutateAsync({ id, status });
    setPendingStatus(null);
  };

  const runConfirmation = async () => {
    if (!confirmation) return;
    await updateMutation.mutateAsync({ id: confirmation.tournament.id, status: 'ARCHIVE' });
    setConfirmation(null);
    setDetailsOpen(false);
    setSelectedId(null);
  };

  const canArchive = selected !== null && selected.nextStatuses.includes('ARCHIVE');
  const archived = selected?.status === 'ARCHIVE';
  const isReopenStatus = (status: TournamentStatus | null) =>
    selected?.status === 'INSCRIPTIONS_FERMEES' && status === 'INSCRIPTIONS_OUVERTES';
  const transitionLabel = (status: TournamentStatus) => isReopenStatus(status)
    ? t('manageTournaments.details.reopenRegistrations')
    : t(`manageTournaments.status.${TOURNAMENT_STATUS_KEYS[status]}`);

  const detailsContent = selected && (
    <div className="flex flex-col gap-4">
      <img src={selected.image} alt={selected.name} className="h-44 w-full rounded-lg object-cover" />

      <div className="flex items-start justify-between gap-3">
        <h2 className="section-title min-w-0 wrap-anywhere text-brand-green">{selected.name}</h2>
        <Badge className={`border ${TOURNAMENT_STATUS_BADGES[selected.catalogStatus ?? selected.status]}`}>
          {selected.registrationOpen && selected.remainingPlaces === 0 ? tt('registration.full') : t(`manageTournaments.status.${TOURNAMENT_STATUS_KEYS[selected.catalogStatus ?? selected.status]}`)}
        </Badge>
      </div>

      {!selected.format && <ConvertTournament key={selected.id} id={selected.id} />}
      {selected.description && <p className="wrap-anywhere text-sm text-muted-foreground">{selected.description}</p>}

      <Separator />

      <div className="grid grid-cols-2 gap-3">
        <Detail label={t('manageTournaments.details.date')} value={selected.dateLabel} />
        <Detail label={t('manageTournaments.details.location')} value={selected.location} />
        {selected.clubName && <Detail label={t('manageTournaments.details.club')} value={selected.clubName} />}
        <Detail label={tt('dialog.entryFee')} value={`${selected.entryFee} MAD`} />
        <Detail label={tt('registration.course')} value={selected.courseName || tt('registration.notConfigured')} />
        <Detail label={tt('registration.opens')} value={tournamentScheduleDate(selected.registrationOpensAt, i18n.language, selected.localSchedule?.registrationOpensAt)} />
        <Detail label={tt('registration.closes')} value={tournamentScheduleDate(selected.registrationClosesAt, i18n.language, selected.localSchedule?.registrationClosesAt)} />
        <Places tournament={selected} />
      </div>
      <p className="text-sm text-brand-green">{tt(selected.entryFee > 0 ? 'payments.offline' : 'registration.free')}</p>
      <ConfigurationNotice tournament={selected} />
      <Link className="font-medium text-brand-green underline" to={`/manage-tournaments/${selected.id}/participants`}>{tt('registration.participants')}</Link>
      <RequestState error={updateMutation.error} />
      {archived ? <p className="rounded-lg border border-border bg-muted/10 p-3 text-sm text-foreground">{tt('registration.archivedReadOnly')}</p> : <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/10 p-3">
        <Label htmlFor="tournament-next-status" className="text-xs text-muted-foreground">{t('manageTournaments.details.changeStatus')}</Label>
        {selected.registrationReopenBlockReason && (
          <p className="text-sm text-foreground">{selected.registrationReopenBlockReason}</p>
        )}
        {selected.nextStatuses.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('manageTournaments.details.noStatusChange')}</p>
        ) : (
          <>
            <Select
              value={pendingStatus && selected.nextStatuses.includes(pendingStatus) ? pendingStatus : null}
              items={selected.nextStatuses.map((status) => ({ value: status, label: transitionLabel(status) }))}
              onValueChange={(value) => setPendingStatus((value ?? null) as TournamentStatus | null)}
            >
              <SelectTrigger id="tournament-next-status" className="w-full border-border">
                <SelectValue placeholder={t('manageTournaments.details.statusLabel')} />
              </SelectTrigger>
              <SelectContent>
                {selected.nextStatuses.map((status) => (
                  <SelectItem key={status} value={status}>
                    {transitionLabel(status)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('manageTournaments.details.statusHint')}</p>
            <Button

              disabled={!pendingStatus || !selected.nextStatuses.includes(pendingStatus) || isSaving || detailQuery.isFetching}
              aria-busy={updateMutation.isPending}
              onClick={() => pendingStatus && void submit(() => changeStatus(selected.id, pendingStatus))}
            >
              {isReopenStatus(pendingStatus)
                ? t(updateMutation.isPending ? 'manageTournaments.details.reopeningRegistrations' : 'manageTournaments.details.reopenRegistrations')
                : t('manageTournaments.details.changeStatus')}
            </Button>
          </>
        )}
      </div>}

      {!archived && <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          className="gap-2 border-border"
          disabled={isSaving || detailQuery.isFetching}
          onClick={() => {
            updateMutation.reset();
            setEditingId(selected.id);
            setFormOpen(true);
          }}
        >
          <Pencil size={16} />
          {t('manageTournaments.details.edit')}
        </Button>
        {canArchive && (
          <Button variant="outline" className="gap-2 border-border" onClick={() => setConfirmation({ kind: 'archive', tournament: selected })}>
            <Archive size={16} />
            {t('manageTournaments.details.archive')}
          </Button>
        )}
        <DeleteRecordButton tournamentPreview name={selected.name} endpoint={`/tournaments/${selected.id}`}
          disabled={isSaving} refresh={[[ 'tournaments' ], [ 'apex' ], [ 'test-data' ]]}
          onArchive={canArchive ? () => setConfirmation({ kind: 'archive', tournament: selected }) : undefined}
          onDeleted={() => { setDetailsOpen(false); setSelectedId(null); }} />
      </div>}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-secondary via-secondary to-secondary/85 p-6 text-white shadow-xl shadow-secondary/10 sm:p-8">
        <div className="absolute -right-16 -top-16 h-52 w-52 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-gold-highlight"><Sparkles size={15} /> APEX NETWORK</div>
            <h1 className="hero-title">{t('manageTournaments.title')}</h1>
            <p className="max-w-2xl text-sm text-on-forest-muted">{tt('registration.participants')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => { setEditingId(null); setFormOpen(true); }} className="gap-2 shadow-lg">
              <Plus size={17} />{t('manageTournaments.add')}
            </Button>
            <Button variant="secondary" nativeButton={false} render={<Link to="/manage-tournaments/programme" />}>
              {tt('scorecards.manageProgramme')}
            </Button>
          </div>
        </div>
      </section>

      <CourseParSection />
      <Card className="rounded-2xl border-border bg-card p-4 shadow-panel backdrop-blur sm:p-5">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-green" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                placeholder={t('manageTournaments.searchPlaceholder')}
                className="pl-10"
              />
            </div>
            <Button
              onClick={() => {
                setEditingId(null);
                setFormOpen(true);
              }}
              className="hidden gap-2 sm:flex"
            >
              <Plus size={16} />
              {t('manageTournaments.add')}
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">{t('manageTournaments.filterStatus')}</Label>
              <Select
                value={statusFilter}
                items={[{ value: 'all', label: t('manageTournaments.all') }, ...TOURNAMENT_STATUSES.map((status) => ({ value: status, label: t(`manageTournaments.status.${TOURNAMENT_STATUS_KEYS[status]}`) }))]}
                onValueChange={value => {
                  setPage(0);
                  setParams(previous => {
                    if (value && value !== 'all') previous.set('status', value);
                    else previous.delete('status');
                    return previous;
                  }, { replace: true });
                }}
              >
                <SelectTrigger className="w-full border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('manageTournaments.all')}</SelectItem>
                  {TOURNAMENT_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {t(`manageTournaments.status.${TOURNAMENT_STATUS_KEYS[status]}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">{t('manageTournaments.filterLocation')}</Label>
              <Select
                value={locationFilter}
                items={locations.map((location) => ({ value: location, label: location === 'all' ? t('manageTournaments.allLocations') : location }))}
                onValueChange={(value) => { setLocationFilter(value ?? 'all'); setPage(0); }}
              >
                <SelectTrigger className="w-full border-border">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((location) => (
                    <SelectItem key={location} value={location}>
                      {location === 'all' ? t('manageTournaments.allLocations') : location}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </Card>

      {listQuery.isError ? <RequestState error={listQuery.error} retry={listQuery.refetch} /> : loading ? (
        <p className="text-sm text-muted-foreground">{t('manageTournaments.loading')}</p>
      ) : tournaments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('manageTournaments.empty')}</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {tournaments.map((tournament) => (
            <Card
              key={tournament.id}
              onClick={() => openDetails(tournament)}
              role="button" tabIndex={0}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDetails(tournament); } }}
              className="group cursor-pointer overflow-hidden rounded-2xl border-border bg-card p-0 shadow-panel transition duration-300 hover:-translate-y-1 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="relative">
                <img src={tournament.image} alt={tournament.name} className="h-48 w-full object-cover transition duration-500 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-secondary/55 via-transparent to-transparent" />
                <Badge className={`absolute right-3 top-3 border ${TOURNAMENT_STATUS_BADGES[tournament.catalogStatus ?? tournament.status]}`}>
                  {tournament.registrationOpen && tournament.remainingPlaces === 0 ? tt('registration.full') : t(`manageTournaments.status.${TOURNAMENT_STATUS_KEYS[tournament.catalogStatus ?? tournament.status]}`)}
                </Badge>
              </div>
              <div className="space-y-2 p-5">
                {!tournament.format && <Badge variant="outline">LEGACY</Badge>}
                <h3 className="flex items-center gap-2 wrap-anywhere font-serif text-lg font-bold text-brand-green"><Trophy size={17} className="shrink-0 text-primary" />{tournament.name}</h3>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <MapPin size={12} />
                  {tournament.location}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Calendar size={12} />
                  {tournament.dateLabel}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Users size={12} />
                  <Places tournament={tournament} />
                </div>
                <div className="mt-auto font-serif text-lg font-bold text-primary">{tournament.entryFee} MAD</div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {(page > 0 || tournaments.length === pageSize) && <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={page === 0 || listQuery.isFetching} onClick={() => setPage(current => current - 1)}>{tt('registration.previous')}</Button>
        <Button variant="outline" disabled={tournaments.length < pageSize || listQuery.isFetching} onClick={() => setPage(current => current + 1)}>{tt('registration.next')}</Button>
      </div>}

      {isDesktop ? (
        <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
          <DialogContent className="bg-surface sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-serif text-lg font-bold text-brand-green">
                {t('manageTournaments.details.title')}
              </DialogTitle>
            </DialogHeader>
            <div className="max-h-[70vh] overflow-y-auto"><RequestState loading={detailQuery.isFetching} error={detailQuery.error} retry={detailQuery.refetch} />{!detailQuery.isError && detailsContent}</div>
          </DialogContent>
        </Dialog>
      ) : (
        <Drawer open={detailsOpen} onOpenChange={setDetailsOpen}>
          <DrawerContent className="bg-surface">
            <DrawerHeader>
              <DrawerTitle className="font-serif text-lg font-bold text-brand-green">
                {t('manageTournaments.details.title')}
              </DrawerTitle>
            </DrawerHeader>
            <div className="max-h-[70vh] overflow-y-auto px-4 pb-6"><RequestState loading={detailQuery.isFetching} error={detailQuery.error} retry={detailQuery.refetch} />{!detailQuery.isError && detailsContent}</div>
          </DrawerContent>
        </Drawer>
      )}

      {formOpen && (!editingId || editing?.status !== 'ARCHIVE') && (
        <TournamentFormDialog
          open={formOpen}
          onOpenChange={(open) => { if (!isSaving) { if (open) setFormOpen(true); else closeForm(); } }}
          isSaving={isSaving}
          error={editingId ? updateMutation.error : createMutation.error}
          onSubmit={editingId ? handleUpdate : handleCreate}
          initialValues={editing ? toFormValues(editing) : undefined}
          initialImageUrl={editing?.image}
        />
      )}

      {confirmation && (
        <Dialog open onOpenChange={(open) => !open && !isSaving && setConfirmation(null)}>
          <DialogContent className="bg-surface sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-serif text-lg text-brand-green">
                {t('manageTournaments.confirm.archiveTitle')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'manageTournaments.confirm.archiveDescription',
                  { name: confirmation.tournament.name },
                )}
              </DialogDescription>
            </DialogHeader>
            <RequestState error={updateMutation.error} />
            <DialogFooter>
              <Button variant="outline" disabled={isSaving} onClick={() => setConfirmation(null)}>
                {t('manageTournaments.confirm.cancel')}
              </Button>
              <Button variant="destructive" onClick={() => void submit(runConfirmation)} disabled={isSaving}>
                {t('manageTournaments.confirm.archiveConfirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm text-brand-green">{value}</span>
    </div>
  );
}
