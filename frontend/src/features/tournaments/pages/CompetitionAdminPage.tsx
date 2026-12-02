import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { DeleteRecordButton } from '@/components/shared/DeleteRecordButton';
import { CompetitionForm } from '../components/CompetitionForm';
import { CompetitionProgramme } from '../components/CompetitionProgramme';
import { RequestState } from '../components/RegistrationTools';
import { useParticipantsCsv } from '../hooks';
import { competitionApi, type AdminCompetition, type EntryStatus } from '../competition.api';
import { COMPETITION_FORMATS, ENTRY_LABELS, moroccoDateTime } from '../competition-rules';

const actions: Record<string, string> = {
  publish: 'Publier', suspend: 'Suspendre', resume: 'Reprendre', start: 'Démarrer', finish: 'Terminer',
  cancel: 'Annuler le tournoi', results: 'Publier le classement final',
};

function CompetitionAdminPage() {
  const [page, setPage] = useState(1);
  const [id, setId] = useState('');
  const [cancel, setCancel] = useState(false);
  const [archive, setArchive] = useState(false);
  const [formRevision, setFormRevision] = useState(0);
  const [clock, setClock] = useState(0);
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: ['competition-admin', page], queryFn: () => competitionApi.catalog(page) });
  const details = useQuery({ queryKey: ['competition-admin-detail', id], queryFn: () => competitionApi.show(id), enabled: !!id });
  const task = useMutation({
    mutationFn: (action: () => Promise<AdminCompetition>) => action(),
    onSuccess: event => {
      client.setQueryData(['competition-admin-detail', event.id], event);
      void client.invalidateQueries({ queryKey: ['competition-admin'] });
      void client.invalidateQueries({ queryKey: ['tournaments'] });
      setId(event.id);
      setCancel(false);
      setArchive(false);
    },
  });
  const event = details.data;
  const localDate = (value?: string | null) => moroccoDateTime(value, false, catalog.data?.timeZone);
  const csv = useParticipantsCsv(id, {});
  const readOnly = event?.status === 'ARCHIVE';
  const startsAt = event?.date ? Date.parse(event.date) : Number.POSITIVE_INFINITY;
  const observedAt = Math.max(clock, details.dataUpdatedAt);
  const hasStarted = observedAt >= startsAt;

  useEffect(() => {
    if (!Number.isFinite(startsAt) || hasStarted) return;
    let timer: number;
    const checkStart = () => {
      const current = Date.now();
      if (current >= startsAt) {
        setClock(current);
      } else {
        timer = window.setTimeout(checkStart, Math.min(startsAt - current, 2_147_483_647));
      }
    };
    timer = window.setTimeout(checkStart, Math.min(Math.max(0, startsAt - Date.now()), 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [startsAt, hasStarted]);

  const controls = !event || readOnly ? [] : event.competitionState === 'DRAFT' ? ['publish']
    : event.competitionState === 'SUSPENDED' ? ['resume', 'cancel']
    : event.competitionState !== 'PUBLISHED' ? []
    : event.status === 'EN_DIRECT' ? ['suspend', 'finish', 'cancel']
    : event.status === 'TERMINE' ? (event.adminResults.length ? ['results'] : [])
    : event.status === 'INSCRIPTIONS_OUVERTES' ? ['suspend', 'cancel', ...(hasStarted ? ['start'] : [])] : [];
  const canEdit = event && !readOnly && (event.competitionState === 'DRAFT' || (['PUBLISHED', 'SUSPENDED'].includes(event.competitionState) && event.status === 'INSCRIPTIONS_OUVERTES'));
  const canDecide = canEdit && event.competitionState !== 'DRAFT' && !hasStarted;

  function selectEvent(value: string) {
    setId(value);
    setCancel(false);
    setArchive(false);
    task.reset();
  }

  return <div className="space-y-6">
    <WorkspacePageHeader title="Gestion des tournois"
      description={<Link to="/tournaments" className="rounded-sm font-medium text-brand-green underline decoration-primary underline-offset-4 hover:decoration-current">Voir les tournois publics</Link>}
      actions={<Button onClick={() => { selectEvent(''); setFormRevision(value => value + 1); }} disabled={task.isPending}>Nouveau tournoi</Button>} />
    <RequestState loading={catalog.isPending || (!!id && details.isPending)} error={catalog.error ?? details.error ?? task.error}
      retry={catalog.isError ? catalog.refetch : details.isError ? details.refetch : undefined} />
    {task.isSuccess && <p role="status" className="rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm font-medium text-brand-green">Modifications enregistrées.</p>}
    {catalog.data && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {catalog.data.events.data.map(item => <Button key={item.id} variant={item.id === id ? 'default' : 'outline'}
          className="h-auto min-w-0 flex-col items-start gap-1.5 rounded-xl border-border bg-card p-4 text-left whitespace-normal wrap-anywhere text-card-foreground shadow-sm hover:border-primary/60 hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground" aria-pressed={item.id === id}
          disabled={task.isPending} onClick={() => selectEvent(item.id)}>
          <span className="title-hover font-semibold">{item.name}</span><span className="text-xs font-normal text-muted-foreground">{COMPETITION_FORMATS[item.format]} · {localDate(item.date)}</span>
        </Button>)}
      </div>
      {catalog.data.events.last_page > 1 && <div className="flex gap-2">
        <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</Button>
        <Button variant="outline" disabled={page >= catalog.data.events.last_page} onClick={() => setPage(page + 1)}>Suivant</Button>
      </div>}
      {event && <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
        <h2 className="wrap-anywhere font-serif text-xl font-semibold text-brand-green">{event.name}</h2>
        {readOnly && <div className="space-y-2 text-sm">
          <p className="font-medium text-foreground">Ce tournoi est archivé. Ses informations et ses inscriptions sont en lecture seule.</p>
          <dl className="grid gap-3 rounded-xl border border-border bg-background p-4 wrap-anywhere sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Tournoi</dt><dd>{localDate(event.date)} – {localDate(event.endsAt)}</dd></div>
            <div><dt className="text-muted-foreground">Lieu et parcours</dt><dd>{event.location} · {event.courseName}</dd></div>
            <div><dt className="text-muted-foreground">Ouverture des inscriptions</dt><dd>{localDate(event.registrationOpensAt)}</dd></div>
            <div><dt className="text-muted-foreground">Clôture des inscriptions</dt><dd>{localDate(event.registrationClosesAt)}</dd></div>
          </dl>
          <p className="whitespace-pre-wrap wrap-anywhere text-muted-foreground">{event.description}</p>
          <Button variant="outline" disabled={csv.isPending} aria-busy={csv.isPending} onClick={() => csv.mutate()}>
            {csv.isPending ? 'Export en cours…' : 'Exporter en CSV'}
          </Button>
          <RequestState error={csv.error} />
        </div>}
        <p>{event.registeredCount} confirmé(s) · {event.remainingPlaces} place(s) restante(s)</p>
        {event.private && <p className="text-sm">Invitation privée · Identifiant {event.id}. Transmettez le code par un canal privé.</p>}
        {!readOnly && <div className="flex flex-wrap gap-2">
          {controls.map(action => <Button key={action} variant={action === 'cancel' ? 'destructive' : 'outline'} disabled={task.isPending}
            onClick={() => action === 'cancel' ? setCancel(true) : task.mutate(() => competitionApi.lifecycle(event.id, action))}>{actions[action]}</Button>)}
          <DeleteRecordButton tournamentPreview name={event.name} endpoint={`/admin/competitions/${event.id}`}
            disabled={task.isPending} refresh={[[ 'competition-admin' ], [ 'tournaments' ], [ 'test-data' ]]}
            onArchive={() => setArchive(true)}
            onDeleted={() => selectEvent('')} />
        </div>}
        {!readOnly && cancel && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm" role="alert">
          <p>Confirmer l’annulation et prévenir les inscrits ?</p>
          <Button variant="destructive" disabled={task.isPending} onClick={() => task.mutate(() => competitionApi.lifecycle(event.id, 'cancel'))}>Confirmer l’annulation</Button>
          <Button variant="outline" onClick={() => setCancel(false)}>Retour</Button>
        </div>}
        {!readOnly && archive && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm" role="alert">
          <p>Archiver ce tournoi et conserver ses inscriptions ?</p>
          <Button disabled={task.isPending} onClick={() => task.mutate(() => competitionApi.lifecycle(event.id, 'archive'))}>Confirmer l’archivage</Button>
          <Button variant="outline" disabled={task.isPending} onClick={() => setArchive(false)}>Retour</Button>
        </div>}
      </section>}
      {(!id || canEdit) && <CompetitionForm key={`${id}:${formRevision}`} event={event} clubs={catalog.data.clubs} courses={catalog.data.courses} timeZone={catalog.data.timeZone}
        busy={task.isPending} save={data => task.mutate(() => competitionApi.save(data, event?.id), {
          onSuccess: () => setFormRevision(value => value + 1),
        })} />}
      {event && <>
        <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
          <h2 className="font-serif text-xl font-semibold text-brand-green">Participants</h2>
          {!event.participants.length && <p className="rounded-xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">Aucune inscription.</p>}
          <ul className="space-y-2">{event.participants.map(entry => <li key={entry.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4 text-sm">
            <div className="min-w-0 wrap-anywhere"><p className="font-semibold">{entry.name}</p><p className="text-muted-foreground">{entry.category} · Handicap {entry.handicap} · {ENTRY_LABELS[entry.status]}</p></div>
            {canDecide && ['CONFIRMED', 'PENDING', 'WAITLISTED'].includes(entry.status) && <div className="flex flex-wrap gap-2">
              {(['CONFIRMED', 'REJECTED', ...(event.rules.waitlist ? ['WAITLISTED'] : [])] as EntryStatus[])
                .filter(status => status !== entry.status).map(status => <Button key={status} size="sm" variant="outline"
                  disabled={task.isPending || (status === 'CONFIRMED' && event.remainingPlaces === 0)}
                  onClick={() => task.mutate(() => competitionApi.decide(event.id, entry.id, status))}>
                  {status === 'CONFIRMED' ? 'Accepter' : status === 'REJECTED' ? 'Refuser' : 'Mettre en attente'}
                </Button>)}
              <DeleteRecordButton preserveHistory name={entry.name} endpoint={`/admin/competitions/${event.id}/entries/${entry.id}`}
                disabled={task.isPending} refresh={[[ 'competition-admin' ], [ 'competition-admin-detail', event.id ], [ 'tournaments' ], [ 'competition-mine' ]]} />
            </div>}
          </li>)}</ul>
        </section>
        <CompetitionProgramme event={event} holes={catalog.data.courses.find(course => String(course.id) === event.courseId)?.number_of_holes ?? 0}
          busy={task.isPending} run={action => task.mutate(action)} />
      </>}
    </>}
  </div>;
}

export default CompetitionAdminPage;
