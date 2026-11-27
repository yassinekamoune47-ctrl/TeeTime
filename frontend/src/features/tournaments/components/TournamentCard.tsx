import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Trophy, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/features/auth/store';
import { TOURNAMENT_STATUS_BADGES, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import type { Tournament } from '@/features/tournaments/types';
import { ConfigurationNotice, Places } from '@/features/tournaments/components/RegistrationTools';
import { tournamentScheduleDate } from '@/features/tournaments/utils';
import { COMPETITION_FORMATS } from '@/features/tournaments/competition-rules';
import { CompetitionStatus } from './CompetitionStatus';

interface TournamentCardProps {
  tournament: Tournament;
}

export default function TournamentCard({ tournament }: TournamentCardProps) {
  const { t, i18n } = useTranslation('tournaments');
  const status = tournament.catalogStatus ?? tournament.status;
  const player = useAuthStore(state => state.user?.role === 'PLAYER');
  const canRegister = player && tournament.canRegister && !tournament.isRegistered;
  const action = canRegister
    ? t(tournament.format && tournament.remainingPlaces === 0 ? 'registration.joinWaitlist' : 'card.register')
    : t('card.viewDetails');

  return (
    <Link to={`/tournaments/${tournament.id}`} aria-label={`${action} · ${tournament.name}`}
      className="group block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <Card
        className="h-full overflow-hidden rounded-2xl border-border bg-card p-0 shadow-panel motion-safe:transition motion-safe:duration-300 motion-safe:group-hover:-translate-y-1 group-hover:shadow-xl"
      >
        <div className="flex flex-col h-full">
          {/* Image */}
          <div className="relative w-full">
            <img
              src={tournament.image}
              alt={tournament.name}
              loading="lazy"
              decoding="async"
              className="h-56 w-full object-cover motion-safe:transition motion-safe:duration-500 motion-safe:group-hover:scale-105 md:h-64"
            />
            {/* Status badge — top right of image */}
            <div className="absolute inset-0 bg-gradient-to-t from-secondary/65 via-transparent to-transparent" />
            <Badge
              className={`absolute top-3 right-3 border ${TOURNAMENT_STATUS_BADGES[status]}`}
            >
              {tournament.format || (tournament.registrationOpen && tournament.remainingPlaces === 0)
                ? <CompetitionStatus state={tournament.competitionState} status={status}
                    registrationOpen={tournament.registrationOpen} remainingPlaces={tournament.remainingPlaces} />
                : t(`status.${TOURNAMENT_STATUS_KEYS[status]}`)}
            </Badge>
          </div>

          {/* Info */}
          <div className="flex flex-1 flex-col gap-3 p-5 md:p-6">
            <h3 className="wrap-anywhere font-serif text-xl font-bold text-brand-green md:text-2xl">
              {tournament.name}
            </h3>

            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin size={14} />
              <span className="min-w-0 wrap-anywhere">{tournament.location}</span>
            </div>

            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Calendar size={14} />
              <span>{tournamentScheduleDate(tournament.date, i18n.language, tournament.localSchedule?.date)}</span>
            </div>

            {tournament.clubName && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Trophy size={12} className="text-primary" />
                <span className="min-w-0 wrap-anywhere">{tournament.clubName}</span>
              </div>
            )}

            <p className="wrap-anywhere text-sm text-brand-green">{t('registration.course')} : {tournament.courseName || t('registration.notConfigured')}</p>
            {tournament.format && <p className="text-sm font-medium">{COMPETITION_FORMATS[tournament.format]}</p>}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users size={12} className="text-primary" />
              <Places tournament={tournament} />
            </div>
            <ConfigurationNotice tournament={tournament} />
            <p className="mt-auto font-serif text-2xl font-bold text-primary">
              {tournament.entryFee} MAD
              <span className="text-sm font-normal text-muted-foreground"> {t('dialog.entryFee')}</span>
            </p>
            {!tournament.format && <p className="text-xs text-brand-green">{t(tournament.entryFee > 0 ? 'payments.offline' : 'registration.free')}</p>}
            {player && (tournament.isRegistered
              ? <Badge variant="outline" className="w-fit">{t('registration.alreadyRegistered')}</Badge>
              : !canRegister && !tournament.configurationIncomplete && tournament.registrationBlockReason &&
                <p className="text-sm text-muted-foreground">{tournament.registrationBlockReason}</p>)}
            <span className={`inline-flex min-h-11 w-full items-center justify-center rounded-lg border px-3 text-center text-sm font-medium ${canRegister
              ? 'border-transparent gold-action group-hover:bg-button-gold-hover group-active:bg-button-gold-active'
              : 'border-border bg-background text-foreground group-hover:bg-muted'}`}>
              {action}
            </span>
          </div>
        </div>
      </Card>
    </Link>
  );
}
