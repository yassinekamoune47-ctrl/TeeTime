import { useTranslation } from 'react-i18next';
import { MapPin, Calendar, Trophy, Users, Flag } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { TOURNAMENT_STATUS_BADGES, TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import type { Tournament } from '@/features/tournaments/types';
import { useTournamentDetail, useTournamentIdentity } from '@/features/tournaments/hooks';
import { mapTournament, tournamentDate } from '@/features/tournaments/utils';
import { Places, RequestState } from '@/features/tournaments/components/RegistrationTools';
import TournamentRegistration from '@/features/tournaments/components/TournamentRegistration';
import { CompetitionRegistration } from '@/features/tournaments/components/CompetitionRegistration';
import type { Competition } from '@/features/tournaments/competition.api';
import { moroccoDateTime } from '@/features/tournaments/competition-rules';
import { CompetitionStatus } from './CompetitionStatus';

interface TournamentDialogProps {
  tournamentId: string;
  tournament?: Tournament;
  sessionLoading: boolean;
  sessionError?: Error;
  retrySession: () => unknown;
  onOpenChange: (open: boolean) => void;
}

export default function TournamentDialog({
  tournamentId, tournament: initialTournament, sessionLoading, sessionError, retrySession, onOpenChange,
}: TournamentDialogProps) {
  const { t, i18n } = useTranslation('tournaments');
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const identity = useTournamentIdentity();
  const query = useTournamentDetail(tournamentId, !sessionLoading && !sessionError);
  const tournament = query.data ? mapTournament(query.data) : initialTournament;
  const title = tournament?.name ?? t('page.title');
  const canShowDetail = !sessionLoading && !sessionError && !query.isError && !!query.data;

  const details = tournament && (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <Calendar size={16} className="text-primary" />
        <span className="text-xs text-muted-foreground">{t('dialog.date')}</span>
        <span className="text-sm font-semibold text-foreground">{tournament.format ? moroccoDateTime(tournament.date) : tournamentDate(tournament.date, i18n.language)}</span>
      </div>
      <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <MapPin size={16} className="text-primary" />
        <span className="text-xs text-muted-foreground">{t('dialog.location')}</span>
        <span className="text-sm font-semibold text-foreground">{tournament.location}</span>
      </div>
      {tournament.clubName && (
        <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
          <Trophy size={16} className="text-primary" />
          <span className="text-xs text-muted-foreground">{t('dialog.club')}</span>
          <span className="text-sm font-semibold text-foreground">{tournament.clubName}</span>
        </div>
      )}
      <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <Users size={16} className="text-primary" />
        <span className="text-xs text-muted-foreground">{t('dialog.capacity')}</span>
        <Places tournament={tournament} />
      </div>
      <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <Flag size={16} className="text-primary" />
        <span className="text-xs text-muted-foreground">{tournament.format ? 'Frais d’inscription' : t('registration.indicativeFee')}</span>
        <span className="text-xl font-serif font-bold text-primary">{tournament.entryFee} MAD</span>
      </div>
      <div className="flex flex-col gap-1 rounded-lg border border-border p-3">
        <span className="text-xs text-muted-foreground">{t('dialog.status')}</span>
        <Badge className={`w-fit border ${TOURNAMENT_STATUS_BADGES[tournament.catalogStatus ?? tournament.status]}`}>
          {tournament.format || (tournament.registrationOpen && tournament.remainingPlaces === 0)
            ? <CompetitionStatus state={tournament.competitionState} status={tournament.catalogStatus ?? tournament.status}
                registrationOpen={tournament.registrationOpen} remainingPlaces={tournament.remainingPlaces} />
            : t(`status.${TOURNAMENT_STATUS_KEYS[tournament.catalogStatus ?? tournament.status]}`)}
        </Badge>
      </div>
    </div>
  );

  const content = (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="break-words font-serif text-2xl font-bold text-brand-green sm:text-3xl">{title}</h2>
      </div>
      <div>
        <p className="break-words text-sm text-muted-foreground">{tournament?.description}</p>
      </div>
      <RequestState loading={sessionLoading || (!sessionError && query.isPending)}
        error={sessionError ?? query.error} retry={sessionError ? retrySession : query.refetch} />
      {canShowDetail && tournament && <>
        <div>{details}</div>
        <dl className="space-y-3 text-sm">
          <div><dt className="text-muted-foreground">{t('registration.course')}</dt><dd>{tournament.courseName || t('registration.notConfigured')}</dd></div>
          <div><dt className="text-muted-foreground">{t('registration.opens')}</dt><dd>{tournamentDate(tournament.registrationOpensAt, i18n.language)}</dd></div>
          <div><dt className="text-muted-foreground">{t('registration.closes')}</dt><dd>{tournamentDate(tournament.registrationClosesAt, i18n.language)}</dd></div>
        </dl>
        {tournament.format
          ? <CompetitionRegistration key={`${identity}:${tournament.id}`} event={query.data as Competition} refreshing={query.isFetching} />
          : <TournamentRegistration key={`${identity}:${tournament.id}`} tournament={tournament} refreshing={query.isFetching} />}
      </>}
    </div>
  );

  // ─── Desktop: centered Dialog ───
  if (isDesktop) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[88vh] overflow-y-auto rounded-3xl border-white/70 bg-surface p-0 shadow-2xl sm:max-w-5xl">
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <div className="flex flex-col md:flex-row min-h-0">
            {tournament && <div className="relative h-64 w-full shrink-0 md:h-auto md:w-5/12 md:min-h-140">
              <img src={tournament.image} alt={tournament.name} className="h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-secondary/70 via-transparent to-transparent" />
            </div>}
            <div className="flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
              {content}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // ─── Mobile: bottom sheet Drawer ───
  return (
    <Drawer open onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[90vh] bg-surface">
        <DrawerTitle className="sr-only">{title}</DrawerTitle>
        <Button variant="ghost" className="shrink-0 self-end" onClick={() => onOpenChange(false)}>{t('registration.close')}</Button>
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {tournament && <div className="relative h-56 w-full shrink-0">
            <img src={tournament.image} alt={tournament.name} className="h-full w-full object-cover" />
          </div>}
          <div className="flex flex-1 flex-col gap-5 p-5">
            {content}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
