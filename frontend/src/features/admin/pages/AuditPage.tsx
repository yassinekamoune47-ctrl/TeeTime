import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ChevronLeft, ChevronRight, Eye, ListFilter, PencilLine, Plus, ScrollText, Search, Trash2 } from 'lucide-react';
import { getAuditEvents, type AuditEvent } from '@/api/endpoints/audit.api';
import { useAuthStore } from '@/features/auth/store';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import {
  actionKinds, AUDIT_PAGE_SIZE, auditDateFormat, auditEventView, emptyAuditFilters, matchesAuditEvent, modules, type AuditFilters,
} from './audit-event-view';

const summaryCards = [
  { label: 'Total des activités', key: 'total', icon: Activity, style: 'bg-action-muted text-action-ink' },
  { label: 'Ajouts', key: 'addition', icon: Plus, style: actionKinds.addition.style },
  { label: 'Modifications', key: 'update', icon: PencilLine, style: actionKinds.update.style },
  { label: 'Suppressions', key: 'deletion', icon: Trash2, style: actionKinds.deletion.style },
] as const;

const columns = ['Date et heure', 'Utilisateur', 'Action', 'Module', 'Description', 'Adresse IP', 'Détails'];
const numberFormat = new Intl.NumberFormat('fr-MA');

async function searchAuditEvents(filters: AuditFilters, signal: AbortSignal) {
  const first = await getAuditEvents(1, signal);
  const matches = new Map(first.data.filter(event => matchesAuditEvent(event, filters)).map(event => [event.id, event]));
  for (let page = 2; page <= first.last_page; page += 4) {
    signal.throwIfAborted();
    const batch = await Promise.all(Array.from({ length: Math.min(4, first.last_page - page + 1) },
      (_, offset) => getAuditEvents(page + offset, signal)));
    for (const result of batch) {
      for (const event of result.data) {
        if (matchesAuditEvent(event, filters)) matches.set(event.id, event);
      }
    }
  }
  return [...matches.values()];
}

function ActionBadge({ event }: { event: AuditEvent }) {
  const { kind, label } = auditEventView(event);
  return kind === 'other'
    ? <Badge variant="outline" className={actionKinds.other.style}>{label}</Badge>
    : <Badge variant="outline" className={`whitespace-nowrap ${actionKinds[kind].style}`}>{actionKinds[kind].label}</Badge>;
}

function AuditDetails({ event, open, onClose, returnFocus }: { event: AuditEvent; open: boolean; onClose: () => void; returnFocus: HTMLButtonElement }) {
  const view = auditEventView(event);
  const fields = [
    ['Date et heure', auditDateFormat.format(new Date(event.created_at))],
    ['Utilisateur', view.actor],
    ['Module', view.module],
    ['Adresse IP', 'Non disponible'],
    ['Code de l’action', event.action],
    ['Type de ressource', event.subject_type],
    ['Identifiant de la ressource', event.subject_id],
    ['Événement', view.label],
  ];
  if (event.guestMerge) {
    fields.push(
      ['Compte joueur destinataire', `nº ${event.guestMerge.playerId}`],
      ['Inscriptions transférées', numberFormat.format(event.guestMerge.registrationCount)],
    );
  }
  if (event.scoringAssignment) {
    const { groupId, before, after } = event.scoringAssignment;
    fields.push(['Groupe', groupId], ['Ancien marqueur', before === null ? 'Aucun' : `nº ${before}`],
      ['Nouveau marqueur', after === null ? 'Aucun' : `nº ${after}`]);
  }
  if (event.scoreCorrection) {
    fields.push(['Coups avant correction', String(event.scoreCorrection.before)], ['Coups après correction', String(event.scoreCorrection.after)]);
  }
  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent finalFocus={() => returnFocus} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Détails de l’activité</DialogTitle>
          <DialogDescription>Événement nº {event.id}</DialogDescription>
        </DialogHeader>
        <ActionBadge event={event} />
        <dl className="grid gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div className="min-w-0" key={label}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="mt-1 wrap-anywhere font-medium">{value}</dd>
            </div>
          ))}
          {event.reason && <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs font-medium text-muted-foreground">Motif</dt>
            <dd className="mt-1 wrap-anywhere whitespace-pre-wrap">{event.reason}</dd>
          </div>}
        </dl>
        <DialogFooter><DialogClose render={<Button variant="outline" />}>Fermer</DialogClose></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [advanced, setAdvanced] = useState(false);
  const [filters, setFilters] = useState(emptyAuditFilters);
  const [selected, setSelected] = useState<{ event: AuditEvent; trigger: HTMLButtonElement } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { register, handleSubmit, reset, getValues, formState: { errors } } = useForm<AuditFilters>({ defaultValues: emptyAuditFilters });
  const userId = useAuthStore(state => state.user?.id);
  const queryClient = useQueryClient();
  const filtered = Object.values(filters).some(Boolean);
  const audit = useQuery({
    queryKey: ['audit', userId, page],
    queryFn: ({ signal }) => getAuditEvents(page, signal),
    enabled: !filtered,
    placeholderData: keepPreviousData,
  });
  const search = useQuery({
    queryKey: ['audit-search', userId, filters],
    queryFn: ({ signal }) => searchAuditEvents(filters, signal),
    enabled: filtered,
    staleTime: 30_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const request = filtered ? search : audit;
  const summaryEvents = filtered ? search.data : audit.data?.data;
  const tally = useMemo(() => {
    const counts = { addition: 0, update: 0, deletion: 0, login: 0, other: 0 };
    for (const event of summaryEvents ?? []) counts[auditEventView(event).kind]++;
    return counts;
  }, [summaryEvents]);
  const total = filtered ? search.data?.length : audit.data?.total;
  const rows = filtered ? search.data?.slice((page - 1) * AUDIT_PAGE_SIZE, page * AUDIT_PAGE_SIZE) : audit.data?.data;
  const lastPage = filtered ? Math.max(1, Math.ceil((total ?? 0) / AUDIT_PAGE_SIZE)) : audit.data?.last_page ?? 1;
  const loading = request.isPending || (!filtered && audit.isPlaceholderData);
  const hasRows = !loading && !!rows?.length;

  function applyFilters(values: AuditFilters) {
    const next = { ...values, search: values.search.trim(), actor: values.actor.trim(), module: values.module.trim() };
    setPage(1);
    setFilters(next);
  }

  function showDetails(event: AuditEvent, trigger: HTMLButtonElement) {
    setSelected({ event, trigger });
    setDetailsOpen(true);
  }

  return (
    <section className="mx-auto w-full min-w-0 max-w-7xl space-y-5">
      <WorkspacePageHeader title="Journal d’audit"
        description="Retrouvez l’auteur et le contexte des actions enregistrées sur la plateforme." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Résumé des activités">
        {summaryCards.map(({ label, key, icon: Icon, style }) => (
          <Card key={key} className="min-w-0">
            <CardContent className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-start">
              <span className={`shrink-0 rounded-lg border border-transparent p-2 ${style}`}><Icon aria-hidden="true" className="size-4" /></span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
                <p className="mt-1 font-serif text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
                  {loading || !summaryEvents ? '—' : numberFormat.format(key === 'total' ? total ?? summaryEvents.length : tally[key])}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{filtered ? 'Résultats filtrés' : key === 'total' ? 'Tout le journal' : 'Page affichée'}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="min-w-0 gap-0 py-0">
        <div className="space-y-4 border-b border-border p-4 sm:p-6">
          <div>
            <h2 className="font-serif text-xl font-semibold text-foreground">Historique des activités</h2>
            <p className="mt-1 text-sm text-muted-foreground">Les dates et heures sont affichées dans le fuseau de Casablanca.</p>
          </div>
          <form className="flex flex-col gap-4" onSubmit={handleSubmit(applyFilters, () => setAdvanced(true))}>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-[1_1_16rem] space-y-1.5">
                <Label htmlFor="audit-search">Rechercher dans le journal</Label>
                <div className="relative">
                  <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="audit-search" type="search" placeholder="Utilisateur, action ou module" className="w-full pl-9" {...register('search')} />
                </div>
              </div>
              <Button type="button" variant="outline" aria-expanded={advanced} aria-controls="audit-advanced" onClick={() => setAdvanced(value => !value)}>
                <ListFilter aria-hidden="true" data-icon="inline-start" /> Filtres avancés
              </Button>
              <Button type="submit">Rechercher</Button>
            </div>
            <div id="audit-advanced" hidden={!advanced}>
              <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-2 xl:grid-cols-5">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="audit-from">Date de début</Label>
                  <Input type="date" id="audit-from" className="w-full" {...register('from', { deps: ['to'] })} />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="audit-to">Date de fin</Label>
                  <Input type="date" id="audit-to" className="w-full" aria-invalid={!!errors.to} aria-describedby={errors.to ? 'audit-date-error' : undefined}
                    {...register('to', { validate: end => !end || !getValues('from') || end >= getValues('from') || 'La date de fin doit suivre la date de début.' })} />
                  {errors.to && <p id="audit-date-error" role="alert" className="text-xs text-destructive">{errors.to.message}</p>}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="audit-user">Identifiant utilisateur</Label>
                  <Input id="audit-user" inputMode="numeric" placeholder="Ex. 42" {...register('actor')} />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="audit-action">Action</Label>
                  <NativeSelect id="audit-action" {...register('kind')}>
                    <option value="">Toutes les actions</option>
                    {Object.entries(actionKinds).map(([key, action]) => <option key={key} value={key}>{action.label}</option>)}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="audit-module">Module</Label>
                  <Input id="audit-module" list="audit-module-options" placeholder="Tous les modules" {...register('module')} />
                  <datalist id="audit-module-options">{Object.values(modules).map(label => <option key={label} value={label} />)}</datalist>
                </div>
              </div>
            </div>
            {filtered && <div className="flex flex-wrap items-center gap-3">
              <Badge variant="secondary">Filtres actifs</Badge>
              <Button size="sm" type="button" variant="ghost" onClick={() => {
                void queryClient.cancelQueries({ queryKey: ['audit-search', userId, filters], exact: true });
                reset(emptyAuditFilters);
                applyFilters(emptyAuditFilters);
              }}>Réinitialiser</Button>
            </div>}
          </form>
        </div>

        {loading && <div className="flex items-center gap-3 p-6 text-sm text-muted-foreground" role="status">
          <span aria-hidden="true" className="size-4 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />
          {filtered ? 'Recherche dans le journal…' : 'Chargement du journal…'}
        </div>}
        {request.error && <div className="p-4 sm:p-6"><RequestState error={request.error} retry={request.refetch} /></div>}
        {!loading && !request.error && rows?.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-8 text-center sm:p-12">
            <span className="rounded-xl bg-muted p-3 text-muted-foreground"><ScrollText aria-hidden="true" className="size-5" /></span>
            <h3 className="font-medium">{filtered ? 'Aucune activité correspondante' : 'Aucune activité enregistrée'}</h3>
            {filtered && <p className="text-sm text-muted-foreground">Modifiez vos critères ou réinitialisez les filtres.</p>}
          </div>
        )}
        {hasRows && <>
          <ul aria-label="Activités du journal d’audit" className="divide-y divide-border lg:hidden">
            {rows?.map(event => {
              const view = auditEventView(event);
              return (
                <li key={event.id} className="space-y-3 p-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ActionBadge event={event} />
                    <time className="text-xs tabular-nums text-muted-foreground" dateTime={event.created_at}>{auditDateFormat.format(new Date(event.created_at))}</time>
                  </div>
                  <div className="space-y-1 wrap-anywhere">
                    <h3 className="font-semibold">{view.label}</h3>
                    <p className="text-sm text-muted-foreground">{view.actor} · {view.module}</p>
                    <p className="text-xs text-muted-foreground">{view.subject} · nº {event.subject_id}</p>
                    {event.reason && <p className="line-clamp-2 text-xs text-muted-foreground">Motif : {event.reason}</p>}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Adresse IP indisponible</span>
                    <Button size="sm" variant="outline" aria-label={`Détails de l’événement nº ${event.id}`}
                      onClick={click => showDetails(event, click.currentTarget)}>
                      <Eye aria-hidden="true" data-icon="inline-start" /> Détails
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring lg:block" tabIndex={0} role="region" aria-label="Tableau des activités, défilement horizontal disponible">
            <table className="w-full min-w-[46rem] border-collapse text-left text-sm">
              <caption className="sr-only">Activités du journal d’audit</caption>
              <thead className="border-b border-border bg-muted/50 text-xs font-semibold text-muted-foreground">
                <tr>{columns.map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows?.map(event => {
                  const view = auditEventView(event);
                  return (
                    <tr key={event.id} className="align-top text-foreground hover:bg-muted/35 motion-safe:transition-colors">
                      <td className="px-4 py-3.5"><time className="whitespace-nowrap tabular-nums" dateTime={event.created_at}>{auditDateFormat.format(new Date(event.created_at))}</time></td>
                      <td className="px-4 py-3.5"><span className="whitespace-nowrap font-medium">{view.actor}</span></td>
                      <td className="px-4 py-3.5"><ActionBadge event={event} /></td>
                      <td className="max-w-36 px-4 py-3.5 wrap-anywhere">{view.module}</td>
                      <td className="max-w-64 px-4 py-3.5 wrap-anywhere">
                        <span className="font-medium">{view.label}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{view.subject} · nº {event.subject_id}</span>
                        {event.reason && <span className="mt-1 line-clamp-2 text-xs text-muted-foreground">Motif : {event.reason}</span>}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-muted-foreground">Non disponible</td>
                      <td className="px-4 py-2.5">
                        <Button size="sm" variant="outline" aria-label={`Détails de l’événement nº ${event.id}`}
                          onClick={click => showDetails(event, click.currentTarget)}>
                          <Eye aria-hidden="true" data-icon="inline-start" /> Détails
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>}

        {(lastPage > 1 || page > 1) && (
          <nav aria-label="Pages du journal" className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4 sm:px-6">
            <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">Page {page}{!loading && ` sur ${lastPage}`}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>
                <ChevronLeft aria-hidden="true" data-icon="inline-start" /> Précédente
              </Button>
              <Button variant="outline" size="sm" disabled={page >= lastPage || loading} onClick={() => setPage(value => value + 1)}>
                Suivante <ChevronRight aria-hidden="true" data-icon="inline-end" />
              </Button>
            </div>
          </nav>
        )}
      </Card>

      {selected && <AuditDetails event={selected.event} open={detailsOpen} returnFocus={selected.trigger} onClose={() => setDetailsOpen(false)} />}
    </section>
  );
}
