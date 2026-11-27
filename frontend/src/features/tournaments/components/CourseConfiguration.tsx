import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Flag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { competitionApi, type CoursePars, type ScoringConfiguration } from '../competition.api';
import { useSingleSubmit } from '../hooks';
import { RequestState } from './RegistrationTools';

const validPar = (value: string) => /^[1-9]\d{0,4}$/.test(value) && Number(value) <= 65535;

function values(holes: CoursePars['holes'] = []) {
  const result = Array<string>(18).fill('');
  for (const hole of holes) result[hole.holeNumber - 1] = String(hole.par);
  return result;
}

export function CourseParSection() {
  const [opened, setOpened] = useState(false);
  return <Card className="min-w-0 p-4 sm:p-6">
    <details className="group" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
      <summary className="flex cursor-pointer items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
        <Flag className="size-5 shrink-0 text-brand-green" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="section-title block text-brand-green">Pars des parcours</span>
          <span className="block text-sm text-muted-foreground">Gérez les 18 trous de chaque parcours sans modifier les tournois déjà configurés.</span>
        </span>
        <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden />
      </summary>
      {opened && <div className="mt-5 border-t border-border pt-4"><CourseConfiguration /></div>}
    </details>
  </Card>;
}

type Props = { tournamentId: string; clubId?: string; configuration?: ScoringConfiguration; disabled: boolean;
  onSaved: (saved: ScoringConfiguration) => Promise<void> } | {
  tournamentId?: never; clubId?: never; configuration?: never; disabled?: never; onSaved?: never;
};

export function CourseConfiguration({ tournamentId, clubId, configuration, disabled, onSaved }: Props) {
  const prefix = useId();
  const submit = useSingleSubmit();
  const client = useQueryClient();
  const courses = useQuery({
    queryKey: ['scoring-courses'],
    queryFn: ({ signal }) => competitionApi.scoringCourses(signal),
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const compatible = courses.data?.filter(course => course.number_of_holes === 18 && (!clubId || String(course.club_id) === clubId)) ?? [];
  const [selection, setSelection] = useState<string>();
  const courseId = configuration?.golfCourseId ?? selection ?? '';
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const key = ['course-pars', courseId];
  const saved = useQuery({
    queryKey: key, enabled: !!courseId,
    queryFn: ({ signal }) => competitionApi.coursePars(courseId, signal),
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const courseValues = values(saved.data?.holes);
  const baseline = configuration ? values(configuration.holes) : courseValues;
  const pars = drafts[courseId] ?? baseline;
  const filled = pars.filter(validPar).length;
  const dirty = pars.some((value, i) => value !== baseline[i]);
  const total = pars.reduce((sum, value) => sum + (validPar(value) ? Number(value) : 0), 0);
  const ready = !!configuration || !!saved.data;
  const save = useMutation({
    mutationFn: async () => {
      const holes = pars.map((par, index) => ({ holeNumber: index + 1, par: Number(par) }));
      if (!tournamentId) return competitionApi.saveCoursePars(courseId, holes);
      const result = await competitionApi.configureScoring(tournamentId, Number(courseId), holes);
      await onSaved(result);
      return { golfCourseId: courseId, holes, totalPar: total };
    },
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, result);
      setDrafts(previous => {
        const next = { ...previous };
        delete next[courseId];
        return next;
      });
    },
  });
  const canSave = !!courseId && ready && filled === 18 && (dirty || (!!tournamentId && !configuration))
    && courses.isSuccess && !disabled && !save.isPending;
  function edit(next: string[]) {
    save.reset();
    setDrafts(previous => ({ ...previous, [courseId]: next }));
  }

  return <form className="min-w-0 space-y-4" onSubmit={event => {
    event.preventDefault();
    if (canSave) void submit(() => save.mutateAsync());
  }}>
    <RequestState loading={courses.isPending} error={courses.error} retry={courses.refetch} />
    {courses.isSuccess && compatible.length === 0 && <p role="status">Aucun parcours de 18 trous compatible.</p>}
    <fieldset className="min-w-0 space-y-3" disabled={disabled || save.isPending || !courses.isSuccess}>
      <legend className="font-semibold">Parcours et pars</legend>
      <Label htmlFor={prefix + '-course'}>Parcours</Label>
      <NativeSelect id={prefix + '-course'} value={courseId} required disabled={!!configuration} onChange={event => {
        save.reset();
        setSelection(event.target.value);
      }}>
        <option value="">Choisir un parcours</option>
        {compatible.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
      </NativeSelect>
      {courseId && <RequestState loading={saved.isPending && !configuration} error={saved.error} retry={saved.refetch} />}
      {courseId && ready && <>
        {tournamentId && <p className="text-sm text-muted-foreground">L’enregistrement met à jour ce tournoi et les pars de référence du parcours.</p>}
        {configuration && saved.data?.totalPar != null && courseValues.some((value, i) => value !== baseline[i]) &&
          <Button type="button" variant="outline" className="h-auto whitespace-normal" disabled={dirty}
            onClick={() => edit(courseValues)}>Utiliser les pars du parcours · {saved.data.totalPar}</Button>}
        {!configuration && !saved.data?.holes.length && !dirty && <p role="status" className="text-sm text-muted-foreground">
          Aucun par enregistré pour ce parcours. Renseignez les 18 trous.
        </p>}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {pars.map((value, index) => {
            const id = prefix + '-par-' + index;
            const invalid = value !== '' && !validPar(value);
            return <div key={index} className="min-w-0 space-y-1">
              <Label htmlFor={id}>Trou {index + 1}</Label>
              <Input id={id} type="text" inputMode="numeric" required value={value}
                aria-invalid={invalid} aria-describedby={invalid ? prefix + '-error' : undefined}
                onChange={event => edit(pars.map((item, i) => i === index ? event.target.value : item))} />
            </div>;
          })}
        </div>
        {pars.some(value => value && !validPar(value)) && <p id={prefix + '-error'} role="alert" className="text-sm text-destructive">
          Saisissez un nombre entier de 1 à 65 535 pour chaque trou.
        </p>}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3">
          <div role="status" className="text-sm tabular-nums">
            <p className="font-semibold">PAR total · {filled === 18 ? total : '—'}</p>
            <p className="text-muted-foreground">{filled}/18 trous valides{dirty && ' · Modifications non enregistrées'}</p>
          </div>
          <Button type="submit" disabled={!canSave} aria-busy={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer les pars'}</Button>
        </div>
      </>}
    </fieldset>
    <RequestState error={save.error} />
    {save.isSuccess && <p role="status" className="text-sm text-brand-green">Pars enregistrés.</p>}
  </form>;
}

