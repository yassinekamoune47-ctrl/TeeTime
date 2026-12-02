import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApexPagination, CancelRegistration, ConfigurationNotice, HandicapEditor, Places, RegistrationBadge, RequestState } from '@/features/tournaments/components/RegistrationTools';
import AddParticipantDialog from '@/features/tournaments/components/AddParticipantDialog';
import { useAdminRegistrations, useDebouncedSearch, useParticipantsCsv, useSingleSubmit, useTournamentDetail, useUpdateEventHandicap } from '@/features/tournaments/hooks';
import { tournamentDate } from '@/features/tournaments/utils';
import type { RegistrationDTO, RegistrationFilters } from '@/features/tournaments/types';

function ParticipantCard({ registration, readOnly, showTournament }: { registration: RegistrationDTO; readOnly: boolean; showTournament: boolean }) {
  const { t, i18n } = useTranslation('tournaments');
  const mutation = useUpdateEventHandicap();
  return <Card className="space-y-3 p-4">
    <h2 className="wrap-anywhere font-semibold text-brand-green">{registration.participantName}</h2>
    {showTournament && <Link className="wrap-anywhere text-sm text-brand-green underline underline-offset-4"
      to={`/manage-tournaments/${registration.tournamentId}/participants?status=${registration.status}`}>{registration.tournament.name}</Link>}
    <RegistrationBadge status={registration.status} />
    <dl className="space-y-2 text-sm">
      <div><dt className="text-muted-foreground">{t('registration.category')}</dt><dd>{t(`registration.${registration.category}`)}</dd></div>
      <div><dt className="text-muted-foreground">{t('registration.origin')}</dt><dd>{t(`registration.${registration.origin}`)}</dd></div>
      <div><dt className="text-muted-foreground">{t('registration.createdAt')}</dt><dd>{tournamentDate(registration.createdAt, i18n.language)}</dd></div>
      {registration.cancelledAt && <div><dt className="text-muted-foreground">{t('registration.cancelledAt')}</dt><dd>{tournamentDate(registration.cancelledAt, i18n.language)}</dd></div>}
    </dl>
    {!readOnly && registration.canEditHandicap ? <HandicapEditor key={registration.handicapEvent} value={registration.handicapEvent} label={t('registration.eventHandicap')}
      pending={mutation.isPending} onSave={handicapEvent => mutation.mutateAsync({ id: registration.id, handicapEvent })} /> : <div className="text-sm">
      <p>{t('registration.eventHandicap')} : {registration.handicapEvent}</p>
      <p className="text-xs text-muted-foreground">{t('registration.lockedHandicap')}</p>
    </div>}
    <RequestState error={mutation.error} />
    {!readOnly && <CancelRegistration registration={registration} />}
  </Card>;
}

export default function TournamentParticipantsPage() {
  const { id = '' } = useParams();
  const isGlobal = !id;
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation('tournaments');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<RegistrationFilters['category']>();
  const requestedStatus = params.get('status');
  const status = requestedStatus === 'CONFIRMED' || requestedStatus === 'CANCELLED' ? requestedStatus : undefined;
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(0);
  const q = useDebouncedSearch(search);
  const filters: RegistrationFilters = { q: q || undefined, category, status };
  const detail = useTournamentDetail(id);
  const query = useAdminRegistrations(id, filters, page);
  const csv = useParticipantsCsv(id, filters);
  const submit = useSingleSubmit();
  const archived = detail.data?.status === 'ARCHIVE';
  const readOnly = archived || !detail.data || detail.isError;
  return <div className="space-y-6">
    <Link className="text-sm text-brand-green underline" to="/manage-tournaments">{t('registration.back')}</Link>
    <h1 className="wrap-anywhere font-serif text-2xl font-bold text-brand-green">{t(isGlobal ? 'registration.allRegistrations' : 'registration.participants')}{detail.data ? ` — ${detail.data.name}` : ''}</h1>
    {!isGlobal && <RequestState loading={detail.isPending} error={detail.error} retry={detail.refetch} />}
    {detail.data && !detail.isError && <Card className="space-y-2 p-4">
      <p>{tournamentDate(detail.data.date, i18n.language)} · {detail.data.courseName || t('registration.notConfigured')}</p>
      <p className="text-sm">{t('registration.opens')} : {tournamentDate(detail.data.registrationOpensAt, i18n.language)}</p>
      <p className="text-sm">{t('registration.closes')} : {tournamentDate(detail.data.registrationClosesAt, i18n.language)}</p>
      <Places tournament={detail.data} />
      <ConfigurationNotice tournament={detail.data} />
      {archived && <p className="text-sm text-foreground">{t('registration.archivedReadOnly')}</p>}
      <p className="text-sm text-muted-foreground">{t('registration.free')}</p>
    </Card>}
    <Card className="space-y-4 p-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2"><Label htmlFor="registration-search">{t('registration.search')}</Label><Input id="registration-search" value={search} onChange={event => { setPage(0); setSearch(event.target.value); }} /></div>
        <div className="space-y-2"><Label htmlFor="registration-category">{t('registration.category')}</Label>
          <Select value={category ?? 'all'} onValueChange={value => { setPage(0); setCategory(value === 'FIRST_SERIES' || value === 'SECOND_SERIES' ? value : undefined); }}>
            <SelectTrigger id="registration-category" className="w-full"><SelectValue>{t(`registration.${category ?? 'all'}`)}</SelectValue></SelectTrigger>
            <SelectContent>{(['all', 'FIRST_SERIES', 'SECOND_SERIES'] as const).map(value => <SelectItem key={value} value={value}>{t(`registration.${value}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label htmlFor="registration-status">{t('registration.status')}</Label>
          <Select value={status ?? 'all'} onValueChange={value => {
            setPage(0);
            setParams(previous => {
              if (value === 'CONFIRMED' || value === 'CANCELLED') previous.set('status', value);
              else previous.delete('status');
              return previous;
            });
          }}>
            <SelectTrigger id="registration-status" className="w-full"><SelectValue>{t(`registration.${status ?? 'all'}`)}</SelectValue></SelectTrigger>
            <SelectContent>{(['all', 'CONFIRMED', 'CANCELLED'] as const).map(value => <SelectItem key={value} value={value}>{t(`registration.${value}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {!isGlobal && <div className="flex flex-wrap gap-2">
        {!archived && <Button disabled={readOnly || detail.isFetching} onClick={() => setAdding(true)}>{t('registration.add')}</Button>}
        <Button variant="outline" disabled={csv.isPending || query.isFetching || query.isError || q !== search.trim()} onClick={() => void submit(() => csv.mutateAsync())}>{csv.isPending ? t('registration.loading') : t('registration.csv')}</Button>
      </div>}
      <RequestState error={csv.error} />
    </Card>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={!query.data?.length} />
    {!query.isError && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{query.data?.map(registration => <ParticipantCard key={registration.id} registration={registration} readOnly={readOnly} showTournament={isGlobal} />)}</div>}
    <ApexPagination page={page} onChange={setPage} count={query.data?.length ?? 0} busy={query.isFetching || q !== search.trim()} />
    {adding && !readOnly && <AddParticipantDialog tournamentId={id} onClose={() => setAdding(false)} />}
  </div>;
}
