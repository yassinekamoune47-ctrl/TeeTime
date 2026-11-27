import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Flag, MapPin, Search, Ticket, Trophy, UserRound, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { resolveFileUrl } from '@/lib/fileUrl';
import { CancelRegistration, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { PaymentBadge } from '@/features/tournaments/components/RegistrationPayment';
import { competitionApi, type EntryStatus } from '@/features/tournaments/competition.api';
import { useMyRegistrations, useTournamentIdentity } from '@/features/tournaments/hooks';
import { tournamentDate } from '@/features/tournaments/utils';
import type { PaymentStatus, RegistrationDTO } from '@/features/tournaments/types';
import { STATUS_TONE, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';

const pageSize = 8;
const fallbackCover = '/royal-golf-rabat-course.jpg';
const statuses = {
  CONFIRMED: { icon: CheckCircle2, color: STATUS_TONE.success },
  PENDING: { icon: Clock, color: STATUS_TONE.warning },
  WAITLISTED: { icon: Clock, color: STATUS_TONE.warning },
  REJECTED: { icon: XCircle, color: STATUS_TONE.danger },
  CANCELLED: { icon: XCircle, color: STATUS_TONE.neutral },
  PENDING_PAYMENT: { icon: Clock, color: STATUS_TONE.warning },
  PAYMENT_FAILED: { icon: XCircle, color: STATUS_TONE.danger },
  INVITED: { icon: UserRound, color: STATUS_TONE.info },
};
const filters = ['all', 'CONFIRMED', 'PENDING_PAYMENT', 'PAYMENT_FAILED', 'INVITED', 'PENDING', 'REJECTED', 'CANCELLED'] as const;
type Filter = typeof filters[number];
type HistoryItem = {
  key: string; title: string; status: EntryStatus; date: string | null;
  paymentStatus: PaymentStatus;
  image?: string | null; location?: string | null; course?: string | null; createdAt?: string | null;
  name?: string | null; handicap: number; category: string; reference?: string;
  registration?: RegistrationDTO;
};

function matchesStatus(status: EntryStatus, filter: Filter) {
  return filter === 'all' || status === filter || (filter === 'PENDING' && status === 'WAITLISTED');
}

function normalizeSearch(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function HistoryCard({ item }: { item: HistoryItem }) {
  const { t, i18n } = useTranslation('tournaments');
  const badge = statuses[item.status];
  const Icon = badge.icon;
  return <article className="group grid min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm motion-safe:transition-shadow hover:shadow-lg sm:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:flex lg:flex-col">
    <div className="relative h-44 overflow-hidden bg-secondary sm:h-full sm:min-h-44 lg:h-48">
      <img src={resolveFileUrl(item.image) || fallbackCover} alt="" loading="lazy" decoding="async"
        onError={event => { if (!event.currentTarget.src.endsWith(fallbackCover)) event.currentTarget.src = fallbackCover; }}
        className="absolute inset-0 size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
      <span className={'absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 border text-xs font-semibold ' + badge.color}>
        <Icon className="size-3.5" aria-hidden />{t('history.status.' + item.status)}
      </span>
    </div>
    <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-5">
      <div className="space-y-2">
        <h2 className="section-title text-brand-green">{item.title}</h2>
        <PaymentBadge status={item.paymentStatus} />
        <div className="space-y-1.5 text-sm text-muted-foreground">
          <p className="flex gap-2"><CalendarDays className="size-4 shrink-0 text-brand-green" aria-hidden />{tournamentDate(item.date, i18n.language)}</p>
          {(item.course || item.location) && <p className="flex gap-2"><MapPin className="size-4 shrink-0 text-brand-green" aria-hidden />
            <span className="break-words">{[item.course, item.location].filter(Boolean).join(' · ')}</span>
          </p>}
        </div>
      </div>
      <dl className="grid min-w-0 gap-x-4 gap-y-3 border-t border-border pt-3 text-sm min-[420px]:grid-cols-2">
        {item.name && <div><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><UserRound size={13} aria-hidden />{t(item.registration?.guestId ? 'history.guest' : 'history.player')}</dt><dd className="break-words font-medium">{item.name}</dd></div>}
        {item.createdAt && <div><dt className="text-xs text-muted-foreground">{t('registration.createdAt')}</dt><dd className="font-medium">{tournamentDate(item.createdAt, i18n.language)}</dd></div>}
        <div><dt className="flex items-center gap-1.5 text-xs text-muted-foreground"><Flag size={13} aria-hidden />{t('registration.eventHandicap')}</dt><dd className="break-words font-medium">{item.handicap.toLocaleString(i18n.language)} · {item.category}</dd></div>
        {item.reference && <div><dt className="text-xs text-muted-foreground">{t('history.reference')}</dt><dd className="break-all font-medium">{item.reference}</dd></div>}
        {item.registration?.cancelledAt && <div><dt className="text-xs text-muted-foreground">{t('registration.cancelledAt')}</dt><dd>{tournamentDate(item.registration.cancelledAt, i18n.language)}</dd></div>}
        {item.registration && <div><dt className="text-xs text-muted-foreground">{t('dialog.status')}</dt><dd>{t('status.' + TOURNAMENT_STATUS_KEYS[item.registration.tournament.status])}</dd></div>}
      </dl>
      {item.registration && <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {item.paymentStatus === 'NOT_REQUIRED' && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-green"><Ticket size={14} aria-hidden />{t('history.noPayment')}</span>}
        <CancelRegistration registration={item.registration} />
      </div>}
    </div>
  </article>;
}

export default function MyRegistrationsPage() {
  const { t } = useTranslation('tournaments');
  const identity = useTournamentIdentity();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const apex = useMyRegistrations();
  const competitions = useQuery({
    queryKey: ['competition-mine', identity],
    queryFn: async ({ signal }) => {
      const registrations = [];
      for (let current = 1; ; current++) {
        const batch = await competitionApi.mine(current, signal);
        registrations.push(...batch.data);
        if (current >= batch.last_page) return registrations;
      }
    },
    refetchInterval: 30_000,
  });
  const items: HistoryItem[] = [
    ...(apex.data ?? []).map(registration => ({
      key: 'apex:' + registration.id, title: registration.tournament.name, status: registration.status,
      paymentStatus: registration.paymentStatus,
      date: registration.tournament.date, image: registration.tournament.imageUrl, course: registration.tournament.courseName,
      location: registration.tournament.location, createdAt: registration.createdAt, name: registration.participantName,
      handicap: registration.handicapEvent, category: t('registration.' + registration.category), registration,
    })),
    ...(competitions.data ?? []).map(entry => ({
      key: 'competition:' + entry.id, title: entry.tournamentName, status: entry.status,
      paymentStatus: entry.paymentStatus,
      date: entry.date, image: entry.imageUrl, course: entry.courseName, location: entry.location, createdAt: entry.createdAt,
      name: entry.name, handicap: entry.handicap, category: entry.category, reference: entry.reference,
    })),
  ];
  items.sort((a, b) => (Date.parse(b.createdAt || b.date || '') || 0) - (Date.parse(a.createdAt || a.date || '') || 0));
  const searchTerm = normalizeSearch(search);
  const matches = items.filter(item => matchesStatus(item.status, filter) && normalizeSearch(item.title).includes(searchTerm));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const loading = apex.isPending || competitions.isPending;
  const error = apex.error ?? competitions.error;
  const fullyLoaded = !loading && !error;

  return <main className="mx-auto w-full min-w-0 max-w-6xl space-y-5 pb-5 sm:space-y-7">
    <header className="relative isolate overflow-hidden rounded-3xl bg-secondary px-5 py-7 text-white shadow-lg sm:px-8 sm:py-9">
      <img src={fallbackCover} alt="" className="absolute inset-0 -z-20 size-full object-cover object-center opacity-40" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-forest via-forest/90 to-forest/55" />
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0 space-y-2">
          <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-widest text-[#f2d394]"><Trophy size={16} aria-hidden /> APEX NETWORK</p>
          <h1 className="hero-title">{t('registration.mine')}</h1>
          <p className="max-w-md text-sm leading-relaxed text-white/90 sm:text-base">{t('history.subtitle')}</p>
        </div>
        <Button nativeButton={false} render={<Link to="/tournaments" />}>
          {t('history.discover')}<ArrowRight size={16} aria-hidden />
        </Button>
      </div>
    </header>

    {fullyLoaded && items.length > 0 && <section aria-label={t('history.filters')} className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="font-semibold text-brand-green">{t('history.total', { count: items.length })}</p>
        <label className="relative block w-full sm:max-w-xs">
          <span className="sr-only">{t('history.search')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" className="pl-9" value={search} placeholder={t('history.search')} onChange={event => { setSearch(event.target.value); setPage(0); }} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {filters.map(value => <Button key={value} size="sm" variant="outline" aria-pressed={value === filter}
          className={value === filter ? 'bg-secondary text-white hover:bg-secondary/90' : undefined}
          onClick={() => { setFilter(value); setPage(0); }}>
          {t('history.filter.' + value)}
          <span className="rounded-full bg-current/10 px-1.5 tabular-nums">{items.filter(item => matchesStatus(item.status, value)).length}</span>
        </Button>)}
      </div>
    </section>}

    {error && <div className="rounded-2xl border border-border bg-card px-4"><RequestState error={error}
      retry={() => { if (apex.isError) void apex.refetch(); if (competitions.isError) void competitions.refetch(); }} /></div>}
    {loading && <section aria-busy="true">
      <p role="status" className="mb-3 text-sm text-muted-foreground">{t('registration.loading')}</p>
      <div aria-hidden className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map(index => <div key={index} className="h-56 rounded-2xl border border-border bg-muted motion-safe:animate-pulse" />)}
      </div>
    </section>}

    {fullyLoaded && !items.length && <section className="grid justify-items-center gap-3 rounded-3xl border border-dashed border-border bg-card px-5 py-12 text-center sm:py-16">
      <div className="grid size-16 place-items-center rounded-2xl bg-secondary/10 text-brand-green"><Ticket size={30} aria-hidden /></div>
      <h2 className="section-title text-brand-green">{t('history.emptyTitle')}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{t('history.emptyBody')}</p>
      <Button className="mt-2" nativeButton={false} render={<Link to="/tournaments" />}>{t('history.discover')}<ArrowRight size={16} aria-hidden /></Button>
    </section>}
    {fullyLoaded && items.length > 0 && !matches.length && <section className="rounded-2xl border border-dashed border-border bg-card p-7 text-center">
      <p role="status" className="text-sm text-muted-foreground">{t('history.noMatches')}</p>
      <Button className="mt-3" variant="outline" onClick={() => { setSearch(''); setFilter('all'); setPage(0); }}>{t('history.reset')}</Button>
    </section>}
    {!loading && <div className="grid gap-4 lg:grid-cols-2">
      {matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(item => <HistoryCard key={item.key} item={item} />)}
    </div>}
    {pageCount > 1 && <div className="flex flex-wrap items-center justify-center gap-3">
      <Button variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t('registration.previous')}</Button>
      <span aria-live="polite" className="text-sm text-muted-foreground">{currentPage + 1} / {pageCount}</span>
      <Button variant="outline" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>{t('registration.next')}</Button>
    </div>}
  </main>;
}
