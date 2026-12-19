import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthStore } from '@/features/auth/store';
import { usePublicParticipants, useRegisterTournament, useSingleSubmit } from '@/features/tournaments/hooks';
import { ApexPagination, ConfigurationNotice, RequestState, RegistrationBadge } from '@/features/tournaments/components/RegistrationTools';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';

export default function TournamentRegistration({ tournament, refreshing, children }: {
  tournament: TournamentResponse;
  refreshing: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation('tournaments');
  const user = useAuthStore(s => s.user);
  const [confirm, setConfirm] = useState(false);
  const mutation = useRegisterTournament();
  const submit = useSingleSubmit();
  const maySeeParticipants = (user?.role === 'PLAYER' || user?.role === 'ADMIN') && tournament.status !== 'BROUILLON';
  const [page, setPage] = useState(0);
  const participants = usePublicParticipants(tournament.id, maySeeParticipants, page);
  const missingHandicap = user?.currentHandicap == null || user.currentHandicap === '';
  const canRegister = tournament.canRegister && !tournament.isRegistered && !mutation.isSuccess;
  const feeNotice = t(tournament.entryFee > 0 ? 'payments.offline' : 'registration.free');

  return <div className="space-y-5 border-t border-border pt-4">
    <p className="font-medium text-brand-green">{feeNotice}</p>
    <ConfigurationNotice tournament={tournament} />
    {user?.role === 'PLAYER' && (tournament.isRegistered || mutation.isSuccess) ? <div className="space-y-2" role="status">
      <p className="font-medium text-brand-green">{t('registration.alreadyRegistered')}</p>
      {mutation.data && <RegistrationBadge status={mutation.data.status} />}
      <Link className="block text-sm text-brand-green underline" to="/my-registrations">{t('registration.mine')}</Link>
    </div> : tournament.configurationIncomplete ? null : !user ? <div className="space-y-2 text-sm">
      {tournament.registrationBlockReason && <p>{tournament.registrationBlockReason}</p>}
      <Link to="/login" className="text-brand-green underline">{t('registration.login')}</Link>
    </div> : user.role === 'PLAYER' ? <>
      {canRegister ? <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={refreshing || mutation.isPending} onClick={() => setConfirm(true)}>{t('card.register')}</Button> : <div className="space-y-2 text-sm">
        <p>{tournament.registrationBlockReason || t('registration.unavailable')}</p>
        {missingHandicap && <p>{t('registration.missingHandicap')}</p>}
        {tournament.registrationOpen && tournament.remainingPlaces !== 0 &&
          <Link className="text-brand-green underline" to="/profile">{t('registration.profile')}</Link>}
      </div>}
      <RequestState error={mutation.error} />
      <Link className="block text-sm text-brand-green underline" to="/my-registrations">{t('registration.mine')}</Link>
    </> : <p className="text-sm text-muted-foreground">{tournament.registrationBlockReason || t('registration.playerOnly')}</p>}
    {user?.role === 'ADMIN' && <Link className="text-brand-green underline" to={`/manage-tournaments/${tournament.id}/participants`}>{t('registration.participants')}</Link>}
    {children}
    {maySeeParticipants && <section className="space-y-3">
      <h3 className="font-serif text-lg font-semibold text-brand-green">{t('registration.participants')}</h3>
      <RequestState loading={participants.isPending} error={participants.error} retry={participants.refetch} />
      {!participants.isPending && !participants.isError && (['FIRST_SERIES', 'SECOND_SERIES'] as const).map(category => {
        const people = (participants.data ?? []).filter(person => person.category === category);
        return <div key={category} className="space-y-2">
          <h4 className="font-medium text-brand-green">{t(`registration.${category}`)}</h4>
          {people.length === 0 ? <RequestState empty /> : <ul className="space-y-2">
            {people.map(person => <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/60 p-3 text-sm">
              <p className="font-medium">{person.participantName} · <span className="text-muted-foreground">{t('registration.handicap')} : {person.handicapEvent}</span></p>
              <RegistrationBadge status={person.status} />
            </li>)}
          </ul>}
        </div>;
      })}
      <ApexPagination page={page} onChange={setPage} count={participants.data?.length ?? 0} busy={participants.isFetching} />
    </section>}
    <Dialog open={confirm} onOpenChange={value => !mutation.isPending && setConfirm(value)}>
      <DialogContent className="bg-surface">
        <DialogHeader>
          <DialogTitle>{t(tournament.entryFee > 0 ? 'registration.confirmPaidRegistration' : 'registration.confirmRegister')}</DialogTitle>
          <DialogDescription>{tournament.name} — {feeNotice}</DialogDescription>
        </DialogHeader>
        <RequestState error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={() => setConfirm(false)}>{t('registration.close')}</Button>
          <Button disabled={mutation.isPending || refreshing || !canRegister} onClick={() => void submit(async () => {
            await mutation.mutateAsync(tournament.id);
            setConfirm(false);
          })}>{mutation.isPending ? t('registration.saving') : t('registration.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
