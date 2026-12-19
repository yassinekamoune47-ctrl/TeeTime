import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { ArrowLeft } from 'lucide-react';
import { ConvertTournament } from '../components/ConvertTournament';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApexPagination, CancelRegistration, ConfigurationNotice, HandicapEditor, Places, RegistrationBadge, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { RegistrationPayment } from '@/features/tournaments/components/RegistrationPayment';
import { ScoringAdmin } from '@/features/tournaments/components/ScoringAdmin';
import AddParticipantDialog from '@/features/tournaments/components/AddParticipantDialog';
import { useAdminRegistrations, useDebouncedSearch, useParticipantsCsv, useSingleSubmit, useTournamentDetail, useUpdateEventHandicap, useUpdateRegistrationPayment } from '@/features/tournaments/hooks';
import { tournamentDate, tournamentScheduleDate } from '@/features/tournaments/utils';
import { PAYMENT_STATUSES, REGISTRATION_STATUSES, type RegistrationDTO, type RegistrationFilters } from '@/features/tournaments/types';

function ParticipantCard({ registration, readOnly, showTournament }: { registration: RegistrationDTO; readOnly: boolean; showTournament: boolean }) {
  const { t, i18n } = useTranslation('tournaments');
  const mutation = useUpdateEventHandicap();
  const payment = useUpdateRegistrationPayment();
  return <Card className="golf-card space-y-3 p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <h2 className="wrap-anywhere font-serif text-lg font-semibold text-brand-green">{registration.participantName}</h2>
      <RegistrationBadge status={registration.status} />
    </div>
    {showTournament && <Link className="wrap-anywhere text-sm font-medium text-brand-green underline underline-offset-4 hover:text-brand-ink"
      to={`/manage-tournaments/${registration.tournamentId}/participants?status=${registration.status}`}>{registration.tournament.name}</Link>}
    <RegistrationPayment paymentStatus={registration.paymentStatus} paymentAmount={registration.paymentAmount}
      entryFee={registration.tournament.entryFee} enabled={registration.tournament.status !== 'ARCHIVE' && registration.status !== 'CANCELLED'}
      onSave={data => payment.mutateAsync({ id: registration.id, data })} />
    <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-border/70 bg-background/60 p-3 text-sm">
      <div><dt className="text-xs text-muted-foreground">{t('registration.category')}</dt><dd className="font-medium">{t(`registration.${registration.category}`)}</dd></div>
      <div><dt className="text-xs text-muted-foreground">{t('registration.origin')}</dt><dd className="font-medium">{t(`registration.${registration.origin}`)}</dd></div>
      <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t('registration.createdAt')}</dt><dd className="font-medium">{tournamentDate(registration.createdAt, i18n.language)}</dd></div>
      {registration.cancelledAt && <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t('registration.cancelledAt')}</dt><dd className="font-medium">{tournamentDate(registration.cancelledAt, i18n.language)}</dd></div>}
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
  const status = REGISTRATION_STATUSES.find(value => value === requestedStatus);
  const paymentStatus = PAYMENT_STATUSES.find(value => value === params.get('paymentStatus'));
  function setFilter(field: 'status' | 'paymentStatus', value: string | undefined) {
    setPage(0);
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set(field, value);
      else next.delete(field);
      return next;
    });
  }
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(0);
  const q = useDebouncedSearch(search);
  const filters: RegistrationFilters = { q: q || undefined, category, status, paymentStatus };
  const detail = useTournamentDetail(id);
  const query = useAdminRegistrations(id, filters, page);
  const csv = useParticipantsCsv(id, filters);
  const submit = useSingleSubmit();
  const archived = detail.data?.status === 'ARCHIVE';
  const readOnly = archived || !detail.data || detail.isError;
  return <div className="space-y-6">
    <Link className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-brand-green shadow-xs transition-colors hover:border-primary/45 hover:bg-muted/60" to="/manage-tournaments"><ArrowLeft size={16} aria-hidden />{t('registration.back')}</Link>
    <WorkspacePageHeader
      title={`${t(isGlobal ? 'registration.allRegistrations' : 'registration.participants')}${detail.data ? ` — ${detail.data.name}` : ''}`}
      description={detail.data ? `${tournamentScheduleDate(detail.data.date, i18n.language, detail.data.localSchedule?.date)} · ${detail.data.courseName || t('registration.notConfigured')}` : undefined}
      actions={detail.data?.format === 'STROKE_PLAY' ? <Link className="inline-flex min-h-10 items-center rounded-xl gold-action px-4 py-2 text-sm font-semibold shadow-sm" to={`/manage-tournaments/${id}/programme`}>Programme, groupes et scoring</Link> : undefined}
    />
    {!isGlobal && <RequestState loading={detail.isPending} error={detail.error} retry={detail.refetch} />}
    {detail.data && !detail.isError && <Card className="page-panel space-y-3 p-5">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <div><p className="text-xs text-muted-foreground">{t('registration.opens')}</p><p className="font-medium">{tournamentScheduleDate(detail.data.registrationOpensAt, i18n.language, detail.data.localSchedule?.registrationOpensAt)}</p></div>
        <div><p className="text-xs text-muted-foreground">{t('registration.closes')}</p><p className="font-medium">{tournamentScheduleDate(detail.data.registrationClosesAt, i18n.language, detail.data.localSchedule?.registrationClosesAt)}</p></div>
        <div><Places tournament={detail.data} /></div>
      </div>
      <ConfigurationNotice tournament={detail.data} />
      {archived && <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-foreground">{t('registration.archivedReadOnly')}</p>}
      <p className="text-sm text-muted-foreground">{t(detail.data.entryFee > 0 ? 'payments.offline' : 'registration.free')}</p>
    </Card>}
    {detail.data && !detail.isError && !detail.data.format && <>
      <ConvertTournament key={`convert-${id}`} id={id} />
      <ScoringAdmin key={`scoring-${id}`} tournamentId={id} clubId={detail.data.clubId ?? undefined} readOnly={readOnly} />
    </>}
    <Card className="page-panel space-y-4 p-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-2"><Label htmlFor="registration-search">{t('registration.search')}</Label><Input id="registration-search" value={search} onChange={event => { setPage(0); setSearch(event.target.value); }} /></div>
        <div className="space-y-2"><Label htmlFor="registration-category">{t('registration.category')}</Label>
          <Select value={category ?? 'all'} onValueChange={value => { setPage(0); setCategory(value === 'FIRST_SERIES' || value === 'SECOND_SERIES' ? value : undefined); }}>
            <SelectTrigger id="registration-category" className="w-full"><SelectValue>{t(`registration.${category ?? 'all'}`)}</SelectValue></SelectTrigger>
            <SelectContent>{(['all', 'FIRST_SERIES', 'SECOND_SERIES'] as const).map(value => <SelectItem key={value} value={value}>{t(`registration.${value}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label htmlFor="registration-status">{t('registration.status')}</Label>
          <Select value={status ?? 'all'} onValueChange={value => setFilter('status', REGISTRATION_STATUSES.find(candidate => candidate === value))}>
            <SelectTrigger id="registration-status" className="w-full"><SelectValue>{status ? t(`history.status.${status}`) : t('registration.all')}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('registration.all')}</SelectItem>
              {REGISTRATION_STATUSES.map(value => <SelectItem key={value} value={value}>{t(`history.status.${value}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label htmlFor="registration-payment-filter">{t('payments.label')}</Label>
          <Select value={paymentStatus ?? 'all'} onValueChange={value => setFilter('paymentStatus', PAYMENT_STATUSES.find(candidate => candidate === value))}>
            <SelectTrigger id="registration-payment-filter" className="w-full"><SelectValue>{paymentStatus ? t(`payments.status.${paymentStatus}`) : t('registration.all')}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('registration.all')}</SelectItem>
              {PAYMENT_STATUSES.map(value => <SelectItem key={value} value={value}>{t(`payments.status.${value}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      {!isGlobal && <div className="flex flex-wrap gap-2">
        {!archived && <Button disabled={readOnly || detail.isFetching || !(detail.data?.registrationOpen || detail.data?.canAddLateParticipant) || detail.data.remainingPlaces === 0}
          onClick={() => setAdding(true)}>{t('registration.add')}</Button>}
        <Button variant="outline" disabled={csv.isPending || query.isFetching || query.isError || q !== search.trim()} onClick={() => void submit(() => csv.mutateAsync())}>{csv.isPending ? t('registration.loading') : t('registration.csv')}</Button>
      </div>}
      <RequestState error={csv.error} />
    </Card>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={!query.data?.length} />
    {!query.isError && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{query.data?.map(registration => <ParticipantCard key={registration.id} registration={registration} readOnly={readOnly} showTournament={isGlobal} />)}</div>}
    <ApexPagination page={page} onChange={setPage} count={query.data?.length ?? 0} busy={query.isFetching || q !== search.trim()} />
    {adding && !readOnly && <AddParticipantDialog tournamentId={id} paid={(detail.data?.entryFee ?? 0) > 0} late={detail.data?.canAddLateParticipant} onClose={() => setAdding(false)} />}
  </div>;
}
