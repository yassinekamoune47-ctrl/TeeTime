import { useTranslation } from 'react-i18next';
import { Calendar, MapPin, Trophy, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { TOURNAMENT_STATUS_BADGES, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import type { Tournament } from '@/features/tournaments/types';
import { ConfigurationNotice, Places } from '@/features/tournaments/components/RegistrationTools';
import { tournamentDate } from '@/features/tournaments/utils';
import { COMPETITION_FORMATS, moroccoDateTime } from '@/features/tournaments/competition-rules';
import { CompetitionStatus } from './CompetitionStatus';

interface TournamentCardProps {
  tournament: Tournament;
  onClick: () => void;
}

export default function TournamentCard({ tournament, onClick }: TournamentCardProps) {
  const { t, i18n } = useTranslation('tournaments');
  const status = tournament.catalogStatus ?? tournament.status;

  return (
    <Card
      className="group overflow-hidden rounded-2xl border-white/80 bg-white/95 dark:border-border dark:bg-card p-0 shadow-md shadow-secondary/5 transition duration-300 hover:-translate-y-1 hover:shadow-xl md:h-full focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`${t('card.viewDetails')} : ${tournament.name}`}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(); } }}
    >
      <div className="flex flex-col h-full">
        {/* Image */}
        <div className="relative w-full">
          <img
            src={tournament.image}
            alt={tournament.name}
            loading="lazy"
            decoding="async"
            className="h-56 w-full object-cover transition duration-500 group-hover:scale-105 md:h-64"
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
          <h3 className="font-serif text-xl font-bold text-brand-green md:text-2xl">
            {tournament.name}
          </h3>

          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin size={14} />
            <span>{tournament.location}</span>
          </div>

          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Calendar size={14} />
            <span>{tournament.format ? moroccoDateTime(tournament.date) : tournamentDate(tournament.date, i18n.language)}</span>
          </div>

          {tournament.clubName && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Trophy size={12} className="text-primary" />
              <span>{tournament.clubName}</span>
            </div>
          )}

          <p className="text-sm text-brand-green">{t('registration.course')} : {tournament.courseName || t('registration.notConfigured')}</p>
          {tournament.format && <p className="text-sm font-medium">{COMPETITION_FORMATS[tournament.format]}</p>}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users size={12} className="text-primary" />
            <Places tournament={tournament} />
          </div>
          <ConfigurationNotice tournament={tournament} />
          <p className="mt-auto font-serif text-2xl font-bold text-primary">
            {tournament.entryFee} MAD
            <span className="text-sm font-normal text-muted-foreground"> {tournament.format ? 'Frais d’inscription' : t('registration.indicativeFee')}</span>
          </p>
          {!tournament.format && <p className="text-xs text-brand-green">{t('registration.free')}</p>}
        </div>
      </div>
    </Card>
  );
}
