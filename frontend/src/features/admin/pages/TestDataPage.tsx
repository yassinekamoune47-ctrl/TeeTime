import { NativeSelect } from '@/components/ui/native-select';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/api/apiConfig';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';

type RecordInfo = { type: string; id: number; name: string; createdAt: string | null; exists: boolean; context: string[]; count?: number; effect?: string };
type Marker = RecordInfo & { markerId: number; credentials?: { sessions: number; personal_access_tokens: number } };
type Plan = {
  items: Marker[];
  dependencies: { parentType: string; parentId: number; type: string; id: number; selected: boolean }[];
  blockers: string[];
  token: string;
};

const base = '/admin/test-data';
const labels: Record<string, string> = {
  tournaments: 'Tournois', users: 'Comptes', registrations: 'Inscriptions aux tournois', reservations: 'Réservations',
  golf_courses: 'Parcours', competition_entries: 'Inscriptions aux compétitions', results: 'Résultats (ID du tournoi)',
  groups: 'Groupes (ID du tournoi)', clubs: 'Clubs', guests: 'Invités', time_slots: 'Créneaux',
  memberships: 'Offres d’adhésion', membership_requests: 'Demandes d’adhésion', products: 'Produits',
  product_variants: 'Variantes', notifications: 'Notifications',
};

const label = (type: string) => labels[type] ?? type;

export default function TestDataPage() {
  const client = useQueryClient();
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [markType, setMarkType] = useState('tournaments');
  const [id, setId] = useState('');
  const [candidate, setCandidate] = useState<RecordInfo | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [review, setReview] = useState<{ ids: number[]; plan: Plan } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const query = useQuery({
    queryKey: ['test-data', type, page],
    queryFn: () => api.get<{ data: { data: Marker[]; last_page: number }; types: string[] }>(base, {
      params: { type: type || undefined, page },
    }).then(response => response.data),
  });
  const types = query.data?.types ?? [];
  const refresh = () => client.invalidateQueries({ queryKey: ['test-data'] });
  const inspect = useMutation({
    mutationFn: () => api.get<{ data: RecordInfo }>(base + '/record', { params: { type: markType, id } }).then(response => response.data.data),
    onSuccess: setCandidate,
  });
  const mark = useMutation({
    mutationFn: (record: RecordInfo) => api.post(base + '/markers', { type: record.type, id: record.id, confirmedTest: true }),
    onSuccess: async () => { setCandidate(null); setId(''); await refresh(); toast.success('Marquage TEST enregistré.'); },
  });
  const unmark = useMutation({
    mutationFn: (markerId: number) => api.delete(base + '/markers/' + markerId),
    onSuccess: async (_, markerId) => { setSelected(items => items.filter(item => item !== markerId)); await refresh(); },
  });
  const preview = useMutation({
    mutationFn: (ids: number[]) => api.post<{ data: Plan }>(base + '/preview', { markers: ids }).then(response => response.data.data),
    onSuccess: (plan, ids) => { setConfirmed(false); setReview({ ids, plan }); },
  });
  const destroy = useMutation({
    mutationFn: ({ ids, plan }: { ids: number[]; plan: Plan }) => api.delete<{ deleted: number }>(base, {
      data: { markers: ids, token: plan.token, confirmed: true },
    }).then(response => response.data.deleted),
    onSuccess: async (count, { ids }) => {
      setReview(null);
      setSelected(items => items.filter(item => !ids.includes(item)));
      await client.invalidateQueries();
      toast.success(count + ' enregistrement(s) de test supprimé(s).');
    },
  });

  function openPreview(ids: number[]) {
    destroy.reset();
    preview.mutate(ids);
  }

  return <div className="space-y-5">
    <WorkspacePageHeader title="Gestion des données de test" description="Identifiez les données de recette et vérifiez leurs dépendances avant de les supprimer." />
    <Card className="p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); mark.reset(); inspect.mutate(); }}>
        <label className="grid w-full gap-1.5 text-sm font-medium sm:w-auto">Type à marquer
          <NativeSelect value={markType} onChange={event => setMarkType(event.target.value)}>
            {types.map(kind => <option key={kind} value={kind}>{label(kind)}</option>)}
          </NativeSelect>
        </label>
        <label className="grid w-full gap-1.5 text-sm font-medium sm:w-auto">Identifiant
          <Input required type="number" min="1" step="1" value={id} onChange={event => setId(event.target.value)} />
        </label>
        <Button type="submit" disabled={inspect.isPending || !types.length} aria-busy={inspect.isPending}>Vérifier avant de marquer</Button>
      </form>
      <RequestState error={inspect.error} />
    </Card>
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border bg-card p-4">
      <label className="grid w-full gap-1.5 text-sm font-medium sm:w-auto">Filtrer par type
        <NativeSelect value={type} onChange={event => { setType(event.target.value); setPage(1); }}>
          <option value="">Tous les types</option>
          {types.map(kind => <option key={kind} value={kind}>{label(kind)}</option>)}
        </NativeSelect>
      </label>
      <div className="flex flex-wrap gap-2">
        {selected.length > 0 && <Button variant="outline" onClick={() => setSelected([])}>Vider la sélection</Button>}
        <Button variant="destructive" disabled={!selected.length || preview.isPending} onClick={() => openPreview(selected)}>
          Examiner la suppression ({selected.length})
        </Button>
      </div>
    </div>
    <RequestState loading={query.isPending || preview.isPending} error={query.error ?? preview.error ?? unmark.error}
      retry={query.isError ? query.refetch : undefined} empty={query.data?.data.data.length === 0} />
    <ul className="space-y-2">{query.data?.data.data.map(row => <li key={row.markerId}>
      <Card className="flex-col justify-between gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <label className="flex min-w-0 items-center gap-3">
          <input type="checkbox" className="size-4 shrink-0 accent-secondary focus-visible:outline-2 focus-visible:outline-ring" checked={selected.includes(row.markerId)}
            disabled={!row.exists || (selected.length >= 50 && !selected.includes(row.markerId))}
            onChange={event => setSelected(items => event.target.checked ? [...items, row.markerId] : items.filter(item => item !== row.markerId))} />
          <div className="min-w-0">
            <p className="wrap-anywhere font-medium">{row.name} <Badge variant="outline">TEST</Badge></p>
            <p className="text-sm text-muted-foreground">{label(row.type)} · #{row.id} · {row.createdAt ?? 'Date inconnue'}{!row.exists && ' · Enregistrement absent'}</p>
            {!!row.context.length && <p className="wrap-anywhere text-sm text-muted-foreground">{row.context.join(' · ')}</p>}
          </div>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={unmark.isPending} onClick={() => unmark.mutate(row.markerId)}>Retirer le marquage</Button>
          <Button variant="destructive" disabled={!row.exists || preview.isPending} onClick={() => openPreview([row.markerId])}>Supprimer</Button>
        </div>
      </Card>
    </li>)}</ul>
    <div className="flex gap-2">
      <Button variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage(page - 1)}>Précédent</Button>
      <Button variant="outline" disabled={page >= (query.data?.data.last_page ?? 1) || query.isFetching} onClick={() => setPage(page + 1)}>Suivant</Button>
    </div>
    <Dialog open={!!candidate} onOpenChange={open => { if (!open && !mark.isPending) setCandidate(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto wrap-anywhere">
        <DialogHeader><DialogTitle>Confirmer le marquage TEST</DialogTitle>
          <DialogDescription>{candidate && [label(candidate.type), '#' + candidate.id, candidate.name, ...candidate.context].join(' · ')}. Confirmez que cet enregistrement a été créé pour un test.</DialogDescription>
        </DialogHeader>
        <RequestState error={mark.error} />
        <DialogFooter>
          <Button variant="outline" disabled={mark.isPending} onClick={() => setCandidate(null)}>Retour</Button>
          <Button disabled={!candidate || mark.isPending} onClick={() => candidate && mark.mutate(candidate)}>Confirmer le marquage</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!review} onOpenChange={open => { if (!open && !destroy.isPending) setReview(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto wrap-anywhere">
        <DialogHeader><DialogTitle>Suppression définitive</DialogTitle>
          <DialogDescription>Vérifiez chaque enregistrement et ses dépendances avant de confirmer.</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">{review?.plan.items.map(row => <li key={row.markerId}>
          {label(row.type)} · #{row.id} · {row.name}
          {row.count !== undefined && ' · ' + row.count + ' ligne(s)'}
          {!!row.context.length && ' · ' + row.context.join(' · ')}
          {row.effect && <p className="text-muted-foreground">{row.effect}</p>}
          {row.credentials && <p className="text-muted-foreground">
            Accès de ce compte à révoquer · {row.credentials.sessions} session(s), {row.credentials.personal_access_tokens} jeton(s)
          </p>}
        </li>)}</ul>
        {!!review?.plan.dependencies.length && <ul className="list-disc space-y-1 pl-5 text-sm">{review.plan.dependencies.map((row, index) => <li key={index}>
          {label(row.parentType)} #{row.parentId} → {label(row.type)} #{row.id} · {row.selected ? 'Sélectionné' : 'À conserver'}
        </li>)}</ul>}
        {!!review?.plan.blockers.length && <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{review.plan.blockers.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
        <RequestState error={destroy.error} />
        {review && !review.plan.blockers.length && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-secondary focus-visible:outline-2 focus-visible:outline-ring" checked={confirmed} disabled={destroy.isPending} onChange={event => setConfirmed(event.target.checked)} />
          Je confirme la suppression définitive de cette sélection.
        </label>}
        <DialogFooter>
          <Button variant="outline" disabled={destroy.isPending} onClick={() => setReview(null)}>Retour</Button>
          <Button variant="destructive" disabled={!review || !!review.plan.blockers.length || !confirmed || destroy.isPending || destroy.isError}
            onClick={() => review && destroy.mutate(review)}>Supprimer définitivement</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
