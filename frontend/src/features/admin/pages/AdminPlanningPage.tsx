import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { api } from '@/api/apiConfig';
import { getApiErrorMessage, getValidationFieldError } from '@/lib/apiError';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';

const endpoint = '/admin/planning';
const field = 'grid min-w-0 gap-1.5 text-sm font-medium';
const statuses = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', FULL: 'Complet', CLOSED: 'Fermé' } as const;

type Window = { start: string; end: string };
type Course = { id: number; name: string; is_active: boolean };
type Catalog = Window & { clubs: { id: number; name: string; courses: Course[] }[] };
type Departure = { id: number; date: string; time: string; capacity: number; booked: number; hasReservations: boolean; status: keyof typeof statuses };
type EditFields = { date: string; time: string; capacity: number; closed: boolean };

function feedback(error: unknown) {
  return getValidationFieldError(error, 'planning') ?? getApiErrorMessage(error);
}

export default function AdminPlanningPage() {
  const [clubId, setClubId] = useState('');
  const [courseId, setCourseId] = useState('');
  const catalog = useQuery({
    queryKey: ['adminPlanningCatalog'],
    queryFn: async () => (await api.get<{ data: Catalog }>(endpoint + '/catalog')).data.data,
  });
  const club = catalog.data?.clubs.find(item => String(item.id) === clubId);
  const course = club?.courses.find(item => String(item.id) === courseId);

  return <div className="space-y-6">
    <WorkspacePageHeader title="Planning des départs" description="Créez et publiez les disponibilités gérées par TeeTime pour les clubs et parcours enregistrés." />
    {catalog.isPending && <p role="status" className="text-sm text-muted-foreground">Chargement des clubs…</p>}
    {catalog.isError && <Card className="p-4">
      <p role="alert">{feedback(catalog.error)}</p>
      <Button variant="outline" className="self-start" onClick={() => void catalog.refetch()}>Réessayer</Button>
    </Card>}
    {catalog.data && <Card className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
      <label className={field}>Club
        <NativeSelect value={clubId} onChange={event => { setClubId(event.target.value); setCourseId(''); }}>
          <option value="">Choisir un club</option>
          {catalog.data.clubs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </NativeSelect>
      </label>
      <label className={field}>Parcours
        <NativeSelect value={courseId} disabled={!club?.courses.length} onChange={event => setCourseId(event.target.value)}>
          <option value="">Choisir un parcours</option>
          {club?.courses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </NativeSelect>
      </label>
      {(!catalog.data.clubs.length || (club && !club.courses.length)) && <p className="text-sm text-muted-foreground sm:col-span-2">Aucun parcours à gérer dans cette sélection.</p>}
    </Card>}
    {course && catalog.data && <CoursePlanning key={course.id} course={course} window={catalog.data} />}
  </div>;
}

function CoursePlanning({ course, window }: { course: Course; window: Window }) {
  const client = useQueryClient();
  const [date, setDate] = useState(window.start);
  const [selected, setSelected] = useState<number[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [editing, setEditing] = useState<Departure | null>(null);
  const [deleting, setDeleting] = useState<Departure | null>(null);
  const [notice, setNotice] = useState('');
  const { register, handleSubmit, control, formState: { errors } } = useForm<{ from: string; to: string; times: string; capacity: number }>({
    defaultValues: { from: window.start, to: window.start, times: '', capacity: 4 },
  });
  const from = useWatch({ control, name: 'from' });

  const departures = useQuery({
    queryKey: ['adminPlanning', course.id, date],
    queryFn: async () => (await api.get<{ data: Departure[] }>(endpoint, { params: { courseId: course.id, date } })).data.data,
  });
  const refresh = async () => {
    await Promise.all(['adminPlanning', 'timeSlots', 'courseDates', 'courseSlots', 'admin-dashboard'].map(key =>
      client.invalidateQueries({ queryKey: [key] })));
  };
  const action = useMutation({
    mutationFn: async (task: () => Promise<string>) => task(),
    onMutate: () => setNotice(''),
    onSuccess: async message => {
      setNotice(message);
      setSelected([]);
      setAuthorized(false);
      setEditing(null);
      setDeleting(null);
      await refresh();
    },
  });

  const drafts = departures.data?.filter(row => row.status === 'DRAFT') ?? [];
  const allDraftsSelected = drafts.length > 0 && drafts.every(row => selected.includes(row.id));
  const busy = action.isPending;

  return <>
    <Card className="gap-4 p-4 sm:p-6">
      <h3 className="font-serif text-xl font-semibold text-brand-green">Créer des brouillons</h3>
      <p className="text-sm text-muted-foreground">Fenêtre du {window.start} au {window.end}. Chaque heure est ajoutée à chaque date de l’intervalle. Choisissez la même date pour un seul jour.</p>
      {!course.is_active && <p role="status" className="text-sm text-muted-foreground">Ce parcours est suspendu. Les départs existants restent consultables.</p>}
      <form className="grid gap-4 sm:grid-cols-3" onSubmit={handleSubmit(values => {
        const dates: string[] = [];
        const day = new Date(values.from + 'T00:00:00Z');
        while (Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) <= values.to && dates.length < 14) {
          dates.push(day.toISOString().slice(0, 10));
          day.setUTCDate(day.getUTCDate() + 1);
        }
        action.mutate(async () => {
          const { data } = await api.post<{ data: { count: number } }>(endpoint, {
            courseId: course.id, dates, times: values.times.trim().split(/[\s,;]+/), capacity: values.capacity,
          });
          setDate(values.from);
          return data.data.count + ' départ(s) ajouté(s) en brouillon.';
        });
      })}>
        <label className={field}>Du
          <Input type="date" required min={window.start} max={window.end} {...register('from', { required: true })} />
        </label>
        <label className={field}>Au
          <Input type="date" required min={from} max={window.end} {...register('to', { required: true })} />
        </label>
        <label className={field}>Places par départ
          <Input type="number" required min={1} max={4} {...register('capacity', { valueAsNumber: true, required: true, min: 1, max: 4 })} />
        </label>
        <label className={field + ' sm:col-span-3'}>Heures de départ
          <Textarea spellCheck={false} required placeholder="08:00, 08:10, 08:20" {...register('times', {
            validate: value => {
              const times = value.trim().split(/[\s,;]+/);
              return times.length <= 96 && new Set(times).size === times.length && times.every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
                || 'Saisissez jusqu’à 96 heures distinctes au format HH:MM.';
            },
          })} aria-invalid={Boolean(errors.times)} aria-describedby={errors.times ? 'planning-times-error' : 'planning-times-hint'} />
          {errors.times ? <span role="alert" id="planning-times-error" className="text-destructive">{errors.times.message}</span>
            : <span id="planning-times-hint" className="font-normal text-muted-foreground">Séparez les heures par des virgules ou des retours à la ligne.</span>}
        </label>
        <Button type="submit" className="justify-self-start" disabled={busy || !course.is_active}>
          <CalendarClock aria-hidden /> Ajouter les départs
        </Button>
      </form>
    </Card>

    {notice && <p role="status" className="rounded-xl border border-border bg-card p-3 text-sm text-brand-green">{notice}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Enregistrement en cours…</p>}
    {action.isError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-foreground">{feedback(action.error)}</p>}

    <Card className="gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className="font-serif text-xl font-semibold text-brand-green">Départs du parcours</h3>
        <label className={field}>Date du planning
          <Input type="date" value={date} disabled={busy} onChange={event => {
            if (!event.target.value) return;
            setDate(event.target.value);
            setAuthorized(false);
            action.reset();
          }} />
        </label>
      </div>
      {departures.isPending && <p role="status" className="text-sm text-muted-foreground">Chargement des départs…</p>}
      {departures.isError && <div className="space-y-2">
        <p role="alert">{feedback(departures.error)}</p>
        <Button variant="outline" onClick={() => void departures.refetch()}>Réessayer</Button>
      </div>}
      {departures.data?.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Aucun départ pour cette date.</p>}
      {(drafts.length > 0 || selected.length > 0) && <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-background p-4">
        <p className="text-sm text-muted-foreground">La sélection est conservée lorsque vous changez de date pour ce parcours.</p>
        <div className="flex flex-wrap gap-2">
          {drafts.length > 0 && <Button variant="outline" disabled={busy} onClick={() => {
            const ids = drafts.map(row => row.id);
            setSelected(current => allDraftsSelected ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])]);
          }}>
            {allDraftsSelected ? 'Désélectionner ce jour' : 'Sélectionner les brouillons du jour'}
          </Button>}
          {selected.length > 0 && <Button variant="ghost" disabled={busy} onClick={() => setSelected([])}>Vider la sélection</Button>}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={authorized} disabled={busy} onChange={event => setAuthorized(event.target.checked)} />
          Je confirme que TeeTime est autorisé à proposer les départs sélectionnés.
        </label>
        <Button disabled={!selected.length || !authorized || busy || !course.is_active} onClick={() => action.mutate(async () => {
          const { data } = await api.post<{ data: { count: number } }>(endpoint + '/publish', { courseId: course.id, ids: selected, authorized });
          return data.data.count + ' départ(s) publié(s).';
        })}>Publier la sélection ({selected.length})</Button>
      </div>}
      {!!departures.data?.length && <ul className="space-y-2">
        {departures.data.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {row.status === 'DRAFT' && <input type="checkbox" className="size-4 shrink-0" aria-label={'Sélectionner le départ de ' + row.time}
              checked={selected.includes(row.id)} disabled={busy} onChange={event => {
                const checked = event.target.checked;
                setSelected(ids => checked ? [...ids, row.id] : ids.filter(id => id !== row.id));
              }} />}
            <span className="font-semibold tabular-nums">{row.time}</span>
            <Badge variant={row.status === 'PUBLISHED' ? 'secondary' : row.status === 'DRAFT' ? 'default' : 'outline'}>{statuses[row.status]}</Badge>
            <span className="text-sm text-muted-foreground">{row.status === 'CLOSED' ? 0 : Math.max(0, row.capacity - row.booked)} / {row.capacity} places</span>
          </div>
          {row.hasReservations ? <span className="text-xs text-muted-foreground">Historique de réservation conservé</span> : <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} aria-label={'Modifier le départ de ' + row.time} onClick={() => { action.reset(); setEditing(row); }}>Modifier</Button>
            <Button variant="destructive" disabled={busy} aria-label={'Supprimer le départ de ' + row.time} onClick={() => { action.reset(); setDeleting(row); }}>Supprimer</Button>
          </div>}
        </li>)}
      </ul>}
    </Card>

    {editing && <EditDeparture key={editing.id} departure={editing} busy={busy} error={action.error}
      close={() => setEditing(null)} save={values => action.mutate(async () => {
        await api.put(endpoint + '/' + editing.id, values);
        return 'Départ modifié.';
      })} />}
    <Dialog open={Boolean(deleting)} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Supprimer le départ</DialogTitle>
          <DialogDescription>Confirmer la suppression du départ de {deleting?.time} le {deleting?.date}.</DialogDescription>
        </DialogHeader>
        {action.error && deleting && <p role="alert" className="text-sm text-destructive">{feedback(action.error)}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setDeleting(null)}>Annuler</Button>
          <Button variant="destructive" disabled={busy || !deleting} onClick={() => action.mutate(async () => {
            await api.delete(endpoint + '/' + deleting?.id);
            return 'Départ supprimé.';
          })}>Supprimer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

function EditDeparture({ departure, busy, error, close, save }: {
  departure: Departure; busy: boolean; error: unknown; close: () => void; save: (values: EditFields) => void;
}) {
  const { register, handleSubmit } = useForm<EditFields>({
    defaultValues: { date: departure.date, time: departure.time, capacity: departure.capacity, closed: departure.status === 'CLOSED' },
  });
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Modifier le départ</DialogTitle>
        <DialogDescription>Modifiez la date, l’heure ou la capacité de ce départ sans réservation.</DialogDescription>
      </DialogHeader>
      <form className="grid gap-4" onSubmit={handleSubmit(values => save({ ...values, closed: Boolean(values.closed) }))}>
        <label className={field}>Date<Input type="date" required {...register('date')} /></label>
        <label className={field}>Heure<Input type="time" required {...register('time')} /></label>
        <label className={field}>Places<Input type="number" required min={1} max={4} {...register('capacity', { valueAsNumber: true })} /></label>
        {departure.status !== 'DRAFT' && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" {...register('closed')} /> Fermer le départ aux réservations
        </label>}
        {Boolean(error) && <p role="alert" className="text-sm text-destructive">{feedback(error)}</p>}
        <DialogFooter>
          <Button variant="outline" type="button" disabled={busy} onClick={close}>Annuler</Button>
          <Button type="submit" disabled={busy}>Enregistrer</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
