import { NativeSelect } from '@/components/ui/native-select';
import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Sparkles, Trophy } from 'lucide-react';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import TournamentSearchBar from '@/features/tournaments/components/TournamentSearchBar';
import TournamentCard from '@/features/tournaments/components/TournamentCard';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import type { TournamentFilterValues } from '@/features/tournaments/types';
import type { TournamentSearchParams } from '@/api/endpoints/tournament.api';
import { useDebouncedSearch, useTournamentIdentity, usePublicTournamentSearch } from '@/features/tournaments/hooks';
import { mapTournament } from '@/features/tournaments/utils';
import { useQuery } from '@tanstack/react-query';
import { competitionApi, type Format } from '@/features/tournaments/competition.api';
import { COMPETITION_FORMATS } from '@/features/tournaments/competition-rules';
import { PrivateCompetition } from '@/features/tournaments/components/CompetitionRegistration';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAuthStore } from '@/features/auth/store';
import { UserFacingError } from '@/lib/apiError';

const sessionError = new UserFacingError('Impossible de vérifier votre connexion. Veuillez réessayer.');
const catalogError = new UserFacingError('Impossible de charger les tournois. Veuillez réessayer.');
const clubsError = new UserFacingError('Impossible de charger les clubs. Veuillez réessayer.');

export default function TournamentsPage() {
  const { t } = useTranslation('tournaments');
  const identity = useTournamentIdentity();
  const user = useAuthStore(state => state.user);
  const auth = useAuth();
  const sessionLoading = !user && auth.isPending;
  const sessionFailed = !user && auth.isError;
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get('tournoi');
  const selectedId = requestedId && /^\d+$/.test(requestedId) ? requestedId : undefined;
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<TournamentFilterValues>({ date: '', location: '', status: '' });
  const [view, setView] = useState<TournamentSearchParams['view']>();
  const [page, setPage] = useState(0);
  const [clubId, setClubId] = useState('');
  const [format, setFormat] = useState<Format | ''>('');
  const clubs = useQuery({ queryKey: ['competition-club-options'], queryFn: competitionApi.clubOptions, retry: false });
  const q = useDebouncedSearch(searchInput);
  const location = useDebouncedSearch(filters.location);
  const query = usePublicTournamentSearch({ q: q || undefined, location: location || undefined,
    date: filters.date || undefined, status: filters.status === 'INSCRIPTIONS_OUVERTES' ? undefined : filters.status || undefined, clubId: clubId || undefined,
    format: format || undefined, view, page, size: 24 });
  const tournaments = query.data?.data.map(mapTournament) ?? [];
  const error = query.isError ? catalogError : sessionFailed ? sessionError : clubs.isError ? clubsError : undefined;

  function retryFailedRequests() {
    if (query.isError) void query.refetch();
    if (sessionFailed) void auth.refetch();
    if (clubs.isError) void clubs.refetch();
  }

  if (selectedId) return <Navigate to={`/tournaments/${selectedId}`} replace />;

  return (
    <div className="min-h-screen bg-background">
      <main>
        <section className="relative overflow-hidden bg-linear-to-br from-forest via-forest-elevated to-secondary py-12 text-on-forest sm:py-16">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(201,168,76,0.28),transparent_42%)]" />
          <div className="relative mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-3"><div className="inline-flex items-center gap-2 rounded-full border border-gold-highlight/25 bg-black/20 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-gold-highlight"><Sparkles size={14} /> Tournois TeeTime</div><h1 className="hero-title text-white">{t('page.title')}</h1></div>
            <TournamentSearchBar name={searchInput} onNameChange={value => { setSearchInput(value); setPage(0); }}
              filters={filters} onFiltersChange={value => {
                if (value.status !== filters.status) setView(value.status === 'INSCRIPTIONS_OUVERTES' ? 'open' : undefined);
                setFilters(value);
                setPage(0);
              }} />
          </div>
        </section>
        <section className="bg-gradient-to-b from-background to-muted/20 py-10 sm:py-14">
          <div className="mx-auto max-w-7xl space-y-7 px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-3 font-serif text-2xl font-bold text-brand-green"><Trophy className="text-primary" />{t('page.title')}</h2>
            </div>
            <div className="page-panel space-y-4 p-4 sm:p-5">
              <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
                <span className="hidden items-center gap-2 pb-2.5 text-xs font-semibold uppercase tracking-wider text-brand-ink lg:inline-flex">
                  <CalendarCheck size={17} className="text-primary" aria-hidden />
                  {t('search.filter')}
                </span>
                <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:min-w-52">Club<NativeSelect value={clubId} disabled={!clubs.data}
                  onChange={event => { setClubId(event.target.value); setPage(0); }}>
                  <option value="">Tous les clubs</option>{clubs.data?.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
                </NativeSelect></label>
                <label className="grid min-w-0 gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:min-w-52">Format<NativeSelect value={format}
                  onChange={event => { setFormat(event.target.value as Format | ''); setPage(0); }}>
                  <option value="">Tous les formats</option>{Object.entries(COMPETITION_FORMATS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </NativeSelect></label>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border/70 pt-3" aria-label={t('search.filter')}>
                {(['all', 'upcoming', 'open', 'live', 'finished'] as const).map(item => <Button key={item} size="sm"
                  variant={(view ?? 'all') === item ? 'default' : 'outline'} aria-pressed={(view ?? 'all') === item}
                  onClick={() => {
                    setView(item === 'all' ? undefined : item);
                    setFilters(current => ({ ...current, status: '' }));
                    setPage(0);
                  }}>
                  {item === 'live' ? 'En cours' : t(`registration.${item}`)}
                </Button>)}
              </div>
            </div>
            {!sessionLoading && !sessionFailed && <PrivateCompetition key={identity} />}
            <RequestState loading={query.isPending} error={error} retry={retryFailedRequests} />
            {query.isSuccess && tournaments.length === 0 && <RequestState empty />}
            {!!tournaments.length && <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-busy={query.isFetching}>
              {tournaments.map(tournament => <TournamentCard key={tournament.id} tournament={tournament} />)}
            </div>}
            <div className="flex items-center justify-center gap-3">
              <Button variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage(current => current - 1)}>{t('registration.previous')}</Button>
              <span className="text-sm" aria-live="polite">{t('registration.page', { page: page + 1 })}</span>
              <Button variant="outline" disabled={!query.data?.hasMore || query.isFetching || query.isError} onClick={() => setPage(current => current + 1)}>{t('registration.next')}</Button>
            </div>
          </div>
        </section>
      </main>
      <Footer showDescription={false} />
    </div>
  );
}
