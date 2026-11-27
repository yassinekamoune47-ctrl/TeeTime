import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/apiConfig';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RequestState } from './RegistrationTools';

type Preview = { issues: string[]; registrations: number; needsEnd: boolean; start: string | null };

export function ConvertTournament({ id }: { id: string }) {
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const base = `/admin/tournaments/${id}`;
  const preview = useQuery({
    queryKey: ['conversion-preview', id],
    queryFn: ({ signal }) => api.get<{ data: Preview }>(`${base}/conversion-preview`, { signal }).then(res => res.data.data),
    enabled: open, retry: false, gcTime: 0,
  });
  const convert = useMutation({
    mutationFn: (data: FormData) => api.post(`${base}/convert-to-competition`, {
      endsAt: data.get('endsAt'), conditions: data.get('conditions'), confirmed: true,
    }),
    onSuccess: () => {
      toast.success('Conversion réussie. Les inscriptions sont conservées. Vous pouvez préparer le scoring.');
      navigate(`/manage-tournaments/${id}/programme`, { replace: true });
      for (const key of ['tournaments', 'competition-admin', 'competition-admin-detail', 'competition-mine', 'apex']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    },
  });
  const info = preview.data;
  if (!open) return <Button type="button" variant="outline" className="w-full whitespace-normal" onClick={() => setOpen(true)}>
    <Trophy aria-hidden />Convertir en compétition
  </Button>;

  return <form className="min-w-0 space-y-4 rounded-xl border border-primary/50 bg-card p-4 text-sm"
    onSubmit={event => {
      event.preventDefault();
      if (!convert.isPending && preview.isSuccess && !info?.issues.length) convert.mutate(new FormData(event.currentTarget));
    }}>
    <h3 className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
      LEGACY <ArrowRight aria-hidden className="size-4" /> COMPÉTITION APEX
    </h3>
    <RequestState loading={preview.isPending} error={preview.error} retry={preview.refetch} />
    {preview.isSuccess && info && <>
      <p>Stroke Play · {info.registrations} inscription(s). Le tournoi conserve son identifiant, ses dates, son parcours, ses participants et ses paiements.</p>
      {info.issues.length > 0 ? <div role="alert" className="rounded-lg bg-danger-surface p-3 text-foreground">
        <p className="font-semibold">À corriger dans la fiche du tournoi</p>
        <ul className="list-disc space-y-1 pl-4">{info.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
      </div> : <fieldset disabled={convert.isPending} className="min-w-0 space-y-3">
        {info.needsEnd && <div className="space-y-1">
          <Label htmlFor={prefix + '-end'}>Fin du tournoi (heure de Casablanca)</Label>
          <Input className="min-w-0" id={prefix + '-end'} name="endsAt" type="datetime-local" min={info.start ?? undefined} required />
        </div>}
        <div className="space-y-1">
          <Label htmlFor={prefix + '-rules'}>Conditions de participation</Label>
          <Textarea id={prefix + '-rules'} name="conditions" maxLength={12000} required />
        </div>
        <p className="text-muted-foreground">Deux séries de handicap (0 à 9 et 9,1 à 18), sans approbation ni liste d’attente. La conversion ne crée aucune carte de score.</p>
        <label className="flex items-start gap-2"><input className="mt-0.5 size-4 shrink-0" type="checkbox" required />
          Je confirme le passage définitif en compétition APEX.</label>
      </fieldset>}
    </>}
    <RequestState error={convert.error} />
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" disabled={convert.isPending} onClick={() => { convert.reset(); setOpen(false); }}>Annuler</Button>
      {preview.isSuccess && !info?.issues.length && <Button type="submit" disabled={convert.isPending || preview.isFetching}>
        {convert.isPending ? 'Conversion en cours…' : 'Confirmer la conversion'}
      </Button>}
    </div>
  </form>;
}
