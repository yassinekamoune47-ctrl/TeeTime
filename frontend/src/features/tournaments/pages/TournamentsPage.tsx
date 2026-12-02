import { NativeSelect } from '@/components/ui/native-select';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Sparkles, Trophy } from 'lucide-react';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import TournamentSearchBar from '@/features/tournaments/components/TournamentSearchBar';
import TournamentCard from '@/features/tournaments/components/TournamentCard';
import TournamentDialog from '@/features/tournaments/components/TournamentDialog';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import type { TournamentFilterValues } from '@/features/tournaments/types';
import type { TournamentSearchParams } from '@/api/endpoints/tournament.api';
import { useDebouncedSearch, useTournamentIdentity, useTournamentSearch } from '@/features/tournaments/hooks';
import { mapTournament } from '@/features/tournaments/utils';
import { useQuery } from '@tanstack/react-query';
import { competitionApi, type Format } from '@/features/tournaments/competition.api';
import { COMPETITION_FORMATS } from '@/features/tournaments/competition-rules';
import { PrivateCompetition } from '@/features/tournaments/components/CompetitionRegistration';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAuthStore } from '@/features/auth/store';
import { UserFacingError } from '@/lib/apiError';

const sessionError = new UserFacingError('Impossible de vérifier votre connexion. Veuillez réessayer.');

export default function TournamentsPage() {
  const { t } = useTranslation('tournaments');
  const identity = useTournamentIdentity();
  const user = useAuthStore(state => state.user);
  const auth = useAuth();
  const sessionLoading = !user && auth.isPending;
  const sessionFailed = !user && auth.isError;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('tournoi');
  const selectedId = requestedId && /^\d+$/.test(requestedId) ? requestedId : undefined;
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<TournamentFilterValues>({ date: '', location: '', status: '' });
  const [view, setView] = useState<TournamentSearchParams['view']>();
  const [page, setPage] = useState(0);
  const [clubId, setClubId] = useState('');
  const [format, setFormat] = useState<Format | ''>('');
  const clubs = useQuery({ queryKey: ['competition-club-options'], queryFn: competitionApi.clubOptions });
  const q = useDebouncedSearch(searchInput);
  const location = useDebouncedSearch(filters.location);
  const query = useTournamentSearch({ q: q || undefined, location: location || undefined,
    date: filters.date || undefined, status: filters.status === 'INSCRIPTIONS_OUVERTES' ? undefined : filters.status || undefined, clubId: clubId || undefined,
    format: format || undefined, view, page, size: 24 });
  const tournaments = [...(query.data ?? [])].sort((a, b) =>
    (a.date ? new Date(a.date).getTime() : Infinity) - (b.date ? new Date(b.date).getTime() : Infinity)
  ).map(mapTournament);

  function selectTournament(id?: string) {
    const params = new URLSearchParams(searchParams);
    if (id) params.set('tournoi', id);
    else params.delete('tournoi');
    setSearchParams(params, { replace: !id, preventScrollReset: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <main>
        <section className="relative overflow-hidden bg-secondary py-12 text-white sm:py-16">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(203,164,79,0.28),transparent_38%)]" />
          <div className="relative mx-auto max-w-7xl space-y-6 px-4 sm:px-6">
            <div className="max-w-2xl space-y-3"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-primary"><Sparkles size={15} /> Tournois APEX</div><h1 className="font-serif text-4xl font-bold sm:text-5xl">{t('page.title')}</h1></div>
            <TournamentSearchBar name={searchInput} onNameChange={value => { setSearchInput(value); setPage(0); }}
              filters={filters} onFiltersChange={value => {
                if (value.status !== filters.status) setView(value.status === 'INSCRIPTIONS_OUVERTES' ? 'open' : undefined);
                setFilters(value);
                setPage(0);
              }} />
          </div>
        </section>
        <section className="bg-gradient-to-b from-background to-muted/20 py-10 sm:py-14">
          <div className="mx-auto max-w-7xl space-y-7 px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-3 font-serif text-2xl font-bold text-brand-green"><Trophy className="text-primary" />{t('page.title')}</h2>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <CalendarCheck size={18} className="mb-2 text-primary" aria-hidden />
              <label className="grid gap-1 text-sm">Club<NativeSelect value={clubId}
                onChange={event => { setClubId(event.target.value); setPage(0); }}>
                <option value="">Tous les clubs</option>{clubs.data?.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
              </NativeSelect></label>
              <label className="grid gap-1 text-sm">Format<NativeSelect value={format}
                onChange={event => { setFormat(event.target.value as Format | ''); setPage(0); }}>
                <option value="">Tous les formats</option>{Object.entries(COMPETITION_FORMATS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </NativeSelect></label>
              {clubs.isError && <Button variant="outline" onClick={() => void clubs.refetch()}>Recharger les clubs</Button>}
            </div>
            <div className="flex flex-wrap gap-2" aria-label={t('search.filter')}>
              {(['all', 'upcoming', 'open', 'live', 'finished'] as const).map(item => <Button key={item}
                variant={(view ?? 'all') === item ? 'default' : 'outline'} aria-pressed={(view ?? 'all') === item}
                onClick={() => {
                  setView(item === 'all' ? undefined : item);
                  setFilters(current => ({ ...current, status: '' }));
                  setPage(0);
                }}>
                {item === 'live' ? 'En cours' : t(`registration.${item}`)}
              </Button>)}
            </div>
            {sessionLoading || sessionFailed
              ? <RequestState loading={sessionLoading} error={sessionFailed ? sessionError : undefined} retry={auth.refetch} />
              : <PrivateCompetition key={identity} />}
            <RequestState loading={query.isPending} error={query.error} retry={query.refetch} empty={!query.isPending && tournaments.length === 0} />
            {!query.isError && <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" aria-busy={query.isFetching}>
              {tournaments.map(tournament => <TournamentCard key={tournament.id} tournament={tournament} onClick={() => selectTournament(tournament.id)} />)}
            </div>}
            <div className="flex items-center justify-center gap-3">
              <Button variant="outline" disabled={page === 0 || query.isFetching} onClick={() => setPage(current => current - 1)}>{t('registration.previous')}</Button>
              <span className="text-sm">{t('registration.page', { page: page + 1 })}</span>
              <Button variant="outline" disabled={tournaments.length < 24 || query.isFetching || query.isError} onClick={() => setPage(current => current + 1)}>{t('registration.next')}</Button>
            </div>
          </div>
        </section>
      </main>
      <Footer showDescription={false} />
      {selectedId && <TournamentDialog
        tournamentId={selectedId}
        tournament={tournaments.find(item => item.id === selectedId)}
        sessionLoading={sessionLoading}
        sessionError={sessionFailed ? sessionError : undefined}
        retrySession={auth.refetch}
        onOpenChange={open => { if (!open) selectTournament(); }}
      />}
    </div>
  );
}
