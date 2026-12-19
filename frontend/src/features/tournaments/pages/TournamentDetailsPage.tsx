import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import Footer from '@/components/layout/Footer';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAuthStore } from '@/features/auth/store';
import { UserFacingError } from '@/lib/apiError';
import { TOURNAMENT_STATUS_BADGES, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import { CompetitionRegistration } from '../components/CompetitionRegistration';
import { CompetitionStatus } from '../components/CompetitionStatus';
import { Places, RequestState } from '../components/RegistrationTools';
import TournamentRegistration from '../components/TournamentRegistration';
import { TournamentLeaderboard } from '../components/TournamentLeaderboard';
import type { Competition } from '../competition.api';
import { useTournamentDetail, useTournamentIdentity } from '../hooks';
import { mapTournament, tournamentScheduleDate } from '../utils';

const invalidTournament = new UserFacingError('Tournoi introuvable.');
const sessionError = new UserFacingError('Impossible de vérifier votre connexion. Veuillez réessayer.');

export default function TournamentDetailsPage() {
  const { t, i18n } = useTranslation('tournaments');
  const { tournamentId } = useParams();
  const id = tournamentId && /^\d+$/.test(tournamentId) ? tournamentId : undefined;
  const user = useAuthStore(state => state.user);
  const identity = useTournamentIdentity();
  const auth = useAuth();
  const sessionLoading = !user && auth.isPending;
  const sessionFailed = !user && auth.isError;
  const query = useTournamentDetail(id, !sessionLoading && !sessionFailed);
  const tournament = query.data && mapTournament(query.data);
  const error = !id ? invalidTournament : sessionFailed ? sessionError : query.error;
  const showDetails = tournament && !sessionLoading && !sessionFailed;

  const details = tournament && (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {[
        [t('dialog.club'), tournament.clubName || t('registration.notConfigured')],
        [t('registration.course'), tournament.courseName || t('registration.notConfigured')],
        [t('dialog.location'), tournament.location],
        [t('dialog.date'), tournamentScheduleDate(tournament.date, i18n.language, tournament.localSchedule?.date)],
        [t('registration.opens'), tournamentScheduleDate(tournament.registrationOpensAt, i18n.language, tournament.localSchedule?.registrationOpensAt)],
        [t('registration.closes'), tournamentScheduleDate(tournament.registrationClosesAt, i18n.language, tournament.localSchedule?.registrationClosesAt)],
        [t('dialog.entryFee'), `${tournament.entryFee} MAD`],
      ].map(([label, value]) => (
        <div key={label} className="min-w-0 space-y-1 rounded-xl border border-border bg-background/60 p-3.5">
          <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
          <dd className="wrap-anywhere font-medium text-foreground">{value}</dd>
        </div>
      ))}
      <div className="space-y-1 rounded-xl border border-border bg-background/60 p-3.5">
        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('dialog.capacity')}</dt>
        <dd aria-live="polite">
          {tournament.maxParticipants != null && <p>{t('card.capacity', { max: tournament.maxParticipants })}</p>}
          <Places tournament={tournament} />
        </dd>
      </div>
      {!tournament.format && <div className="space-y-1 rounded-xl border border-border bg-background/60 p-3.5">
        <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t('registration.handicap')}</dt>
        <dd>{t('registration.handicapRange')}</dd>
      </div>}
    </dl>
  );

  const status = tournament && (tournament.catalogStatus ?? tournament.status);

  return <div className="min-h-screen bg-background">
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <Link to="/tournaments" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-brand-green shadow-xs transition-colors hover:border-primary/45 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring">
        <ArrowLeft size={16} aria-hidden />{t('registration.back')}
      </Link>
      <div className={showDetails ? 'grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]' : undefined}>
        {showDetails && <img src={tournament.image} alt="" className="order-last aspect-video w-full rounded-2xl border border-border object-cover shadow-panel md:order-first md:aspect-square" />}
        <div className="page-panel min-w-0 space-y-5 p-5 sm:p-7">
          <h1 className="hero-title text-brand-green">{tournament?.name ?? t('page.title')}</h1>
          {showDetails && status && <Badge className={`border ${TOURNAMENT_STATUS_BADGES[status]}`}>
            {(tournament.format && status !== 'INSCRIPTIONS_FERMEES') || (tournament.registrationOpen && tournament.remainingPlaces === 0)
              ? <CompetitionStatus state={tournament.competitionState} status={status}
                  registrationOpen={tournament.registrationOpen} remainingPlaces={tournament.remainingPlaces} />
              : t(`status.${TOURNAMENT_STATUS_KEYS[status]}`)}
          </Badge>}
          <RequestState loading={!!id && (sessionLoading || (!sessionFailed && query.isPending))}
            error={error} retry={!id ? undefined : sessionFailed ? auth.refetch : query.refetch} />
          {showDetails && (tournament.format
            ? <>
                {!query.isError && <CompetitionRegistration key={`${identity}:${tournament.id}`} event={query.data as Competition} refreshing={query.isFetching} />}
                <p className="whitespace-pre-wrap wrap-anywhere text-sm text-muted-foreground">{tournament.description}</p>
                {details}
              </>
            : !query.isError
              ? <TournamentRegistration key={`${identity}:${tournament.id}`} tournament={tournament} refreshing={query.isFetching}>
                  <p className="whitespace-pre-wrap wrap-anywhere text-sm text-muted-foreground">{tournament.description}</p>
                  {details}
                </TournamentRegistration>
              : details)}
        </div>
      </div>
      {showDetails && !query.isError && (!tournament.format || tournament.format === 'STROKE_PLAY') &&
        <TournamentLeaderboard tournamentId={tournament.id} />}
    </main>
    <Footer showDescription={false} />
  </div>;
}
