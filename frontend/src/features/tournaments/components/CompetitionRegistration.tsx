import { featureFlags } from '@/routes/feature-flags';
import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronDown, LockKeyhole, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/features/auth/store';
import { RegistrationBadge, RequestState } from './RegistrationTools';
import { PaymentBadge } from './RegistrationPayment';
import { COMPETITION_FORMATS, moroccoDateTime, OFFICIAL_RULES } from '../competition-rules';
import { competitionApi, type Competition } from '../competition.api';

export function CompetitionRegistration({ event, code, refreshing = false }: { event: Competition; code?: string; refreshing?: boolean }) {
  const { t } = useTranslation('tournaments');
  const [review, setReview] = useState(false);
  const profile = useAuthStore(state => state.user);
  const client = useQueryClient();
  const { handleSubmit, register } = useForm<{ handicap: number; acceptConditions: boolean }>({
    defaultValues: { handicap: profile?.currentHandicap ? Number(profile.currentHandicap) : undefined, acceptConditions: false },
  });
  const mutation = useMutation({
    mutationFn: (data: { handicap: number; acceptConditions: boolean }) =>
      competitionApi.register(event.id, data.handicap, data.acceptConditions, code),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['competition-mine'] });
      void client.invalidateQueries({ queryKey: ['tournaments'] });
      void client.invalidateQueries({ queryKey: ['tournament'] });
    },
  });
  const entry = mutation.data ?? event.entry;
  const wait = event.remainingPlaces === 0 && event.rules.waitlist;
  const price = event.entryFee ? `${event.entryFee} MAD` : 'Gratuit';
  const closedMessage = { CANCELLED: 'Tournoi annulé', SUSPENDED: 'Tournoi suspendu', ARCHIVED: 'Tournoi archivé' } as const;
  const message = event.competitionState in closedMessage
    ? closedMessage[event.competitionState as keyof typeof closedMessage] : undefined;
  const canRegister = profile?.role === 'PLAYER' && event.canRegister;
  return <div className="space-y-4 border-t pt-4 text-sm">
    <div className="flex flex-wrap gap-x-4 gap-y-1 font-medium">
      <span>{COMPETITION_FORMATS[event.format]} · {price}</span>
      <a href={OFFICIAL_RULES[event.format]} target="_blank" rel="noreferrer" className="text-brand-green underline">Règles du format (The R&A)</a>
      {event.rules.official && event.rules.source && <a href={event.rules.source} target="_blank" rel="noreferrer" className="text-brand-green underline">Source de l’organisateur</a>}
    </div>
    {event.entryFee > 0 && <p className="text-muted-foreground">{t('payments.offline')}</p>}
    <p>Fin prévue le {moroccoDateTime(event.endsAt)} (heure du Maroc)</p>
    <div><h3 className="font-semibold text-brand-green">Conditions de participation</h3><p className="whitespace-pre-wrap">{event.rules.conditions}</p></div>
    <ul className="flex flex-wrap gap-2">
      {event.rules.categories.map(category => <li key={category.name} className="rounded-full bg-muted px-3 py-1">{category.name} · {category.min} à {category.max}</li>)}
    </ul>
    {event.groups.length > 0 && <section>
      <h3 className="font-semibold text-brand-green">Programme des départs</h3>
      <ul className="mt-2 grid gap-1">{event.groups.map(group => <li key={`${group.time}-${group.hole}`}>Tour {group.round} · {moroccoDateTime(group.time)} · Trou {group.hole} · {group.size} joueur(s){group.assigned && <strong> · Votre groupe</strong>}</li>)}</ul>
    </section>}
    {event.results.length > 0 && <section>
      <h3 className="font-semibold text-brand-green">Classement final validé par le comité</h3>
      <ul className="mt-2 grid gap-2">{event.results.map(result => <li key={result.entryIds.join('-')} className="rounded-xl border border-border bg-background/60 p-3">{result.category} · Rang {result.rank} · {result.players.join(', ')} · {result.score}</li>)}</ul>
    </section>}
    {message && <p className="font-medium text-destructive">{message}</p>}
    {entry ? <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-4" role="status">
      <div className="flex flex-wrap gap-2"><RegistrationBadge status={entry.status} /><PaymentBadge status={entry.paymentStatus} /></div>
      {mutation.isSuccess && entry.status === 'CONFIRMED' && <p>{t('registration.registrationConfirmed')}</p>}
      <p className="break-all">N° {entry.reference} · {entry.category}</p>
      <Link to="/my-registrations" className="text-brand-green underline">Mes inscriptions</Link>
    </div> : !profile && !message ? <Link className="text-brand-green underline" to="/login">Connectez-vous pour vous inscrire</Link>
      : canRegister && !review ? <Button disabled={refreshing} onClick={() => setReview(true)}>{t(wait ? 'registration.joinWaitlist' : 'card.register')}</Button>
      : canRegister && review ? <form className="space-y-3 rounded-xl border border-border bg-background/60 p-4" onSubmit={handleSubmit(data => {
        if (!refreshing && !mutation.isPending) mutation.mutate(data);
      })}>
        <label className="grid gap-1">Index de handicap<Input type="number" required step="0.1" min={-54} max={54}
          {...register('handicap', { valueAsNumber: true })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" required {...register('acceptConditions')} /> J’accepte les conditions de participation.</label>
        <p>{wait ? 'Demande de liste d’attente' : event.rules.approval ? 'Demande soumise au comité' : 'Inscription immédiate'} · {price}</p>
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={mutation.isPending || refreshing}>Confirmer {wait ? 'la demande' : 'l’inscription'}</Button>
          <Button variant="outline" type="button" disabled={mutation.isPending} onClick={() => setReview(false)}>Retour</Button></div>
        <RequestState error={mutation.error} />
      </form> : !message && <p>{event.registrationBlockReason ?? (event.remainingPlaces === 0 ? 'Tournoi complet.' : 'Un compte joueur actif est requis.')}</p>}
  </div>;
}

export function PrivateCompetition() {
  const role = useAuthStore(state => state.user?.role);
  const player = role === 'PLAYER';
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const { register, handleSubmit } = useForm<{ id: string; code: string }>();
  const access = useMutation({
    mutationFn: (data: { id: string; code: string }) => competitionApi.access(data.id, data.code),
  });

  const card = 'flex flex-col gap-3 rounded-2xl border border-primary/25 p-5 shadow-sm motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-md';

  if (role && !player && !featureFlags.competitions) return null;

  return <section className={featureFlags.competitions ? 'grid gap-4 md:grid-cols-2' : 'grid gap-4'} aria-label="Accès aux tournois">
    {featureFlags.competitions && <div className={`${card} bg-gradient-to-br from-card to-primary/10`}>
      <LockKeyhole className="size-9 rounded-xl bg-primary/15 p-2 text-brand-green" aria-hidden />
      <h3 className="font-serif text-xl font-semibold text-brand-green">Accéder à un tournoi privé</h3>
      <p className="text-sm text-muted-foreground">Vous avez reçu une invitation ? Munissez-vous de l’identifiant du tournoi et de votre code d’invitation.</p>
      <Button className="mt-auto self-start" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
        {expanded ? 'Fermer l’accès privé' : 'Ouvrir l’accès privé'}
        <ChevronDown className={expanded ? 'rotate-180 motion-safe:transition-transform' : 'motion-safe:transition-transform'} aria-hidden />
      </Button>
      <div id={panelId} hidden={!expanded} className="space-y-3 border-t border-primary/20 pt-3 text-sm">
        {!player ? <p>Connectez-vous avec un compte joueur pour utiliser votre invitation.</p>
          : <form className="flex flex-wrap items-end gap-3" onSubmit={handleSubmit(data => access.mutate(data))}>
            <label className="grid flex-1 gap-1">Identifiant du tournoi<Input type="number" min={1} required {...register('id')} /></label>
            <label className="grid flex-1 gap-1">Code d’invitation<Input type="password" required maxLength={64} {...register('code')} /></label>
            <Button type="submit" disabled={access.isPending}>Accéder</Button>
          </form>}
        <RequestState error={access.error} />
        {access.data && <div className="space-y-2">
          <h4 className="font-serif text-lg font-semibold text-brand-green">{access.data.name}</h4>
          <p>{access.data.clubName} · {access.data.courseName} · {moroccoDateTime(access.data.date)} · {access.data.remainingPlaces} place(s) disponible(s)</p>
          <p>{access.data.description}</p>
          <CompetitionRegistration key={access.data.id} event={access.data} code={access.variables?.code} />
        </div>}
      </div>
    </div>}
    {(!role || player) && <div className={`${card} bg-card`}>
      <UserRound className="size-9 rounded-xl bg-secondary/10 p-2 text-brand-green" aria-hidden />
      <h3 className="font-serif text-xl font-semibold text-brand-green">{player ? 'Espace joueur' : 'Connexion à un compte joueur'}</h3>
      <p className="text-sm text-muted-foreground">{player ? 'Retrouvez vos inscriptions et suivez leur statut.' : 'Connectez-vous pour vous inscrire à un tournoi et retrouver vos participations.'}</p>
      <Button variant="outline" className="mt-auto self-start" render={<Link to={player ? '/my-registrations' : '/login'} />} nativeButton={false}>
        {player ? 'Mes inscriptions' : 'Se connecter'}<ArrowRight aria-hidden />
      </Button>
    </div>}
  </section>;
}
