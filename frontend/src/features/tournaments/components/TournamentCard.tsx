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
        className="golf-card h-full overflow-hidden p-0"
      >
        <div className="flex flex-col h-full">
          {/* Image */}
          <div className="relative w-full overflow-hidden">
            <img
              src={tournament.image}
              alt={tournament.name}
              loading="lazy"
              decoding="async"
              className="h-56 w-full object-cover motion-safe:transition motion-safe:duration-500 motion-safe:group-hover:scale-105 md:h-64"
            />
            {/* Status badge — top right of image */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
            <Badge
              className={`absolute top-3 right-3 border shadow-sm backdrop-blur-xs ${TOURNAMENT_STATUS_BADGES[status]}`}
            >
              {tournament.format || (tournament.registrationOpen && tournament.remainingPlaces === 0)
                ? <CompetitionStatus state={tournament.competitionState} status={status}
                    registrationOpen={tournament.registrationOpen} remainingPlaces={tournament.remainingPlaces} />
                : t(`status.${TOURNAMENT_STATUS_KEYS[status]}`)}
            </Badge>
            {tournament.format && (
              <span className="absolute bottom-3 left-3 rounded-full border border-white/25 bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                {COMPETITION_FORMATS[tournament.format]}
              </span>
            )}
          </div>

          {/* Info */}
          <div className="flex flex-1 flex-col gap-3 p-5 md:p-6">
            <h3 className="wrap-anywhere font-serif text-xl font-bold text-brand-green md:text-2xl">
              {tournament.name}
            </h3>

            <div className="space-y-1.5 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <MapPin size={14} className="shrink-0 text-primary" />
                <span className="min-w-0 wrap-anywhere">{tournament.location}</span>
              </div>

              <div className="flex items-center gap-2">
                <Calendar size={14} className="shrink-0 text-primary" />
                <span>{tournamentScheduleDate(tournament.date, i18n.language, tournament.localSchedule?.date)}</span>
              </div>

              {tournament.clubName && (
                <div className="flex items-center gap-2 text-xs">
                  <Trophy size={13} className="shrink-0 text-primary" />
                  <span className="min-w-0 wrap-anywhere">{tournament.clubName}</span>
                </div>
              )}
            </div>

            <p className="wrap-anywhere text-xs font-medium text-brand-green">{t('registration.course')} : {tournament.courseName || t('registration.notConfigured')}</p>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users size={13} className="shrink-0 text-primary" />
              <Places tournament={tournament} />
            </div>
            <ConfigurationNotice tournament={tournament} />
            <div className="mt-auto space-y-3 border-t border-border/70 pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-serif text-2xl font-bold text-primary">
                  {tournament.entryFee} MAD
                  <span className="font-sans text-xs font-normal text-muted-foreground"> · {t('dialog.entryFee')}</span>
                </p>
                {!tournament.format && <p className="text-xs font-medium text-brand-green">{t(tournament.entryFee > 0 ? 'payments.offline' : 'registration.free')}</p>}
              </div>
              {player && (tournament.isRegistered
                ? <Badge variant="outline" className="w-fit">{t('registration.alreadyRegistered')}</Badge>
                : !canRegister && !tournament.configurationIncomplete && tournament.registrationBlockReason &&
                  <p className="text-xs text-muted-foreground">{tournament.registrationBlockReason}</p>)}
              <span className={`inline-flex min-h-11 w-full items-center justify-center rounded-xl border px-3 text-center text-sm font-semibold motion-safe:transition-colors ${canRegister
                ? 'border-transparent gold-action group-hover:bg-button-gold-hover group-active:bg-button-gold-active'
                : 'border-border bg-background text-foreground group-hover:bg-muted'}`}>
                {action}
              </span>
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
