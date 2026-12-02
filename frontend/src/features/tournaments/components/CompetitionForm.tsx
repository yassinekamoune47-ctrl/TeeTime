import { NativeSelect } from '@/components/ui/native-select';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { COMPETITION_FORMATS, moroccoDateTime, moroccoInputTimestamp, type CompetitionTimeZone } from '../competition-rules';
import { tournamentDateIssues } from '../date-validation';
import type { AdminCompetition, Category, ClubOption, CourseOption, Format } from '../competition.api';

interface Form {
  testData?: boolean;
  name: string; description: string; clubId: string; courseId: string;
  date: string; endsAt: string; opensAt: string; closesAt: string; fee: string; capacity: string;
  format: Format; private: boolean; invite: string; approval: boolean; waitlist: boolean;
  conditions: string; categories: Category[]; official: boolean; source: string; image?: FileList;
}

const field = 'grid min-w-0 gap-1.5 text-sm font-medium';

export function CompetitionForm({ event, clubs, courses, timeZone, save, busy }: {
  event?: AdminCompetition; clubs: ClubOption[]; courses: CourseOption[]; timeZone: CompetitionTimeZone;
  save: (data: FormData) => void; busy: boolean;
}) {
  const { t } = useTranslation('tournaments');
  const { control, register, setValue, handleSubmit, setError, formState: { errors } } = useForm<Form>({ defaultValues: {
    name: event?.name ?? '', description: event?.description ?? '', clubId: event?.clubId ?? '', courseId: event?.courseId ?? '',
    date: moroccoDateTime(event?.date, true, timeZone), endsAt: moroccoDateTime(event?.endsAt, true, timeZone),
    opensAt: moroccoDateTime(event?.registrationOpensAt, true, timeZone), closesAt: moroccoDateTime(event?.registrationClosesAt, true, timeZone),
    fee: String(event?.entryFee ?? 0), capacity: event?.maxParticipants ? String(event.maxParticipants) : '',
    format: event?.format ?? 'STROKE_PLAY', private: event?.private ?? false, invite: '', approval: event?.rules.approval ?? true,
    waitlist: event?.rules.waitlist ?? false, conditions: event?.rules.conditions ?? '',
    categories: event?.rules.categories ?? [{ name: '', min: 0, max: 54 }],
    official: event?.rules.official ?? false, source: event?.rules.source ?? '',
  } });
  const clubId = useWatch({ control, name: 'clubId' });
  const privateEvent = useWatch({ control, name: 'private' });
  const official = useWatch({ control, name: 'official' });
  const categories = useFieldArray({ control, name: 'categories' });

  function submit(values: Form) {
    const timestamps = {
      date: moroccoInputTimestamp(values.date, timeZone),
      opensAt: moroccoInputTimestamp(values.opensAt, timeZone),
      closesAt: moroccoInputTimestamp(values.closesAt, timeZone),
      endsAt: moroccoInputTimestamp(values.endsAt, timeZone),
    };
    const invalidFields = (Object.keys(timestamps) as (keyof typeof timestamps)[]).filter(key => !Number.isFinite(timestamps[key]));
    if (invalidFields.length) {
      invalidFields.forEach((key, index) => setError(key, { message: t('mvpForm.invalidMoroccoTime') }, { shouldFocus: index === 0 }));
      return;
    }
    const { date: start, opensAt: opens, closesAt: closes, endsAt: ends } = timestamps;
    const dates = tournamentDateIssues(start, opens, closes, event ? null : undefined);
    if (dates.start) setError('date', { message: t(dates.start) }, { shouldFocus: true });
    if (dates.closes) setError('closesAt', { message: t(dates.closes) }, { shouldFocus: !dates.start });
    if (ends <= start) setError('endsAt', { message: t('mvpForm.endingAfterStart') }, { shouldFocus: !dates.start && !dates.closes });
    if (dates.start || dates.closes || ends <= start) return;

    const data = new FormData();
    for (const [key, value] of Object.entries(values)) {
      if (key !== 'categories' && key !== 'image' && value !== undefined) {
        data.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
      }
    }
    values.categories.forEach((item, index) => {
      for (const [key, value] of Object.entries(item)) data.set(`categories[${index}][${key}]`, String(value));
    });
    if (values.image?.[0]) data.set('image', values.image[0]);
    save(data);
  }

  return <form onSubmit={handleSubmit(submit)} className="grid min-w-0 gap-5 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
    <h2 className="font-serif text-xl font-semibold text-brand-green">{event ? 'Informations du tournoi' : 'Créer un tournoi'}</h2>
    {!event && <label className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm">
      <input type="checkbox" className="size-4 shrink-0 accent-primary" {...register('testData')} />
      Créer comme tournoi TEST. Réservé aux scénarios de recette.
    </label>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={field}>Nom du tournoi<Input required maxLength={255} {...register('name')} /></label>
      <label className={field}>Format<NativeSelect {...register('format')}>
        {Object.entries(COMPETITION_FORMATS).map(([key, value]) => <option value={key} key={key}>{value}</option>)}
      </NativeSelect></label>
      <label className={field}>Club<NativeSelect required {...register('clubId', { onChange: () => setValue('courseId', '') })}>
        <option value="">Choisir un club</option>{clubs.map(club => <option value={club.id} key={club.id}>{club.name}</option>)}
      </NativeSelect></label>
      <label className={field}>Parcours<NativeSelect required {...register('courseId')}>
        <option value="">Choisir un parcours</option>{courses.filter(course => String(course.club_id) === clubId).map(course => <option value={course.id} key={course.id}>{course.name}</option>)}
      </NativeSelect></label>
      <fieldset className="grid min-w-0 gap-3 rounded-xl border border-border bg-background p-3 sm:col-span-2 sm:grid-cols-2 sm:p-4">
        <legend className="px-1 text-sm font-semibold text-brand-green">Horaires du Maroc</legend>
        {([['date','Début du tournoi'], ['endsAt','Fin prévue'], ['opensAt','Ouverture des inscriptions'], ['closesAt','Clôture des inscriptions']] as const).map(([key, label]) =>
          <div key={key} className={field}>
            <label htmlFor={`competition-${key}`}>{label}</label>
            <Input id={`competition-${key}`} type="datetime-local" required {...register(key)} aria-invalid={!!errors[key]}
              aria-describedby={errors[key] ? `competition-${key}-error` : undefined} />
            {errors[key]?.message && <p id={`competition-${key}-error`} role="alert" className="text-xs text-destructive">{errors[key].message}</p>}
          </div>)}
      </fieldset>
      <label className={field}>Frais (MAD)<Input type="number" step="0.01" min={0} max={99999999.99} required {...register('fee')} /></label>
      <label className={field}>Capacité<Input type="number" min={1} max={1000} required {...register('capacity')} /></label>
    </div>
    <label className={field}>Description<Textarea required maxLength={15000} {...register('description')} /></label>
    <label className={field}>Conditions de participation et règles locales<Textarea required maxLength={12000} {...register('conditions')} /></label>
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold text-brand-green">Catégories et bornes de handicap incluses</legend>
      {categories.fields.map((item, index) => <div key={item.id} className="grid items-end gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto]">
        <label className={field}>Nom<Input required maxLength={80} {...register(`categories.${index}.name`)} /></label>
        <label className={field}>Minimum<Input type="number" step="0.1" min={-54} max={54} required {...register(`categories.${index}.min`)} /></label>
        <label className={field}>Maximum<Input type="number" step="0.1" min={-54} max={54} required {...register(`categories.${index}.max`)} /></label>
        <Button type="button" variant="outline" disabled={categories.fields.length <= 1} onClick={() => categories.remove(index)}>Retirer</Button>
      </div>)}
      <Button type="button" variant="outline" disabled={categories.fields.length >= 20} onClick={() => categories.append({ name: '', min: 0, max: 54 })}>Ajouter une catégorie</Button>
    </fieldset>
    <div className="grid gap-2 text-sm sm:grid-cols-2">
      <label className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5"><input type="checkbox" className="size-4 shrink-0 accent-primary" {...register('approval')} /> Validation manuelle</label>
      <label className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5"><input type="checkbox" className="size-4 shrink-0 accent-primary" {...register('waitlist')} /> Liste d’attente</label>
      <label className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5"><input type="checkbox" className="size-4 shrink-0 accent-primary" {...register('private')} /> Tournoi privé sur invitation</label>
      <label className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5"><input type="checkbox" className="size-4 shrink-0 accent-primary" {...register('official')} /> Compétition officielle vérifiée</label>
    </div>
    {privateEvent && <label className={field}>{event?.private ? 'Nouveau code privé (facultatif)' : 'Code privé à transmettre aux invités'}
      <Input type="password" autoComplete="new-password" minLength={12} maxLength={64} required={!event?.private} {...register('invite')} />
    </label>}
    {official && <label className={field}>Lien officiel de l’organisateur ou de la fédération
      <Input type="url" required maxLength={255} {...register('source')} />
    </label>}
    <label className={field}>Affiche<Input type="file" accept="image/*" {...register('image')} /></label>
    <Button type="submit" disabled={busy} className="w-full sm:w-auto sm:justify-self-start">{event ? 'Enregistrer' : 'Créer le brouillon'}</Button>
  </form>;
}
