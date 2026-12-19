import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Pencil, Plus, RefreshCw, Search, Trophy, Users } from 'lucide-react';
import { toast } from 'sonner';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthStore } from '@/features/auth/store';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';
import { moroccoDateTime, moroccoInputTimestamp } from '@/features/tournaments/competition-rules';
import { getApiErrorMessage } from '@/lib/apiError';
import { clubTournamentsApi, type ClubTournamentInput } from '../api/clubTournaments.api';

const blank: ClubTournamentInput = { name: '', description: '', date: '', courseId: '', location: '', registrationOpensAt: '', registrationClosesAt: '', entryFee: '0', maxParticipants: '' };
const statusText: Record<string, string> = { BROUILLON: 'Brouillon', A_VENIR: 'À venir', INSCRIPTIONS_OUVERTES: 'Inscriptions ouvertes', INSCRIPTIONS_FERMEES: 'Inscriptions fermées', AVANT_TOURNOI: 'À venir', EN_DIRECT: 'En direct', TERMINE: 'Terminé', RESULTATS_PUBLIES: 'Résultats publiés', ARCHIVE: 'Archivé' };

function localValue(value: string | null | undefined) { return moroccoDateTime(value, true); }
function toForm(item?: TournamentResponse): ClubTournamentInput {
  if (!item) return blank;
  return { name: item.name, description: item.description ?? '', date: item.localSchedule?.date ?? localValue(item.date), courseId: item.courseId ?? '', location: item.location, registrationOpensAt: item.localSchedule?.registrationOpensAt ?? localValue(item.registrationOpensAt), registrationClosesAt: item.localSchedule?.registrationClosesAt ?? localValue(item.registrationClosesAt), entryFee: String(item.entryFee ?? 0), maxParticipants: item.maxParticipants ? String(item.maxParticipants) : '' };
}
function apiInput(value: ClubTournamentInput, zone: Awaited<ReturnType<typeof clubTournamentsApi.timeZone>>) {
  return { ...value, date: new Date(moroccoInputTimestamp(value.date, zone)).toISOString(), registrationOpensAt: new Date(moroccoInputTimestamp(value.registrationOpensAt, zone)).toISOString(), registrationClosesAt: new Date(moroccoInputTimestamp(value.registrationClosesAt, zone)).toISOString(), entryFee: Number(value.entryFee).toFixed(2), maxParticipants: value.maxParticipants || '' };
}

export default function ClubTournamentsPage() {
  const clubId = useAuthStore(state => state.user?.clubId ?? '');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TournamentResponse | null>(null);
  const [form, setForm] = useState(blank);
  const [validationError, setValidationError] = useState('');
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['manager-club-tournaments', search, status, page], queryFn: () => clubTournamentsApi.list({ search, status: status === 'ALL' ? '' : status, page, perPage: 15 }) });
  const courses = useQuery({ queryKey: ['manager-tournament-courses', clubId], queryFn: () => clubTournamentsApi.courses(clubId), enabled: open && Boolean(clubId) });
  const zone = useQuery({ queryKey: ['manager-tournament-time-zone'], queryFn: clubTournamentsApi.timeZone, enabled: open, staleTime: Infinity });
  const save = useMutation({
    mutationFn: () => zone.data ? (editing ? clubTournamentsApi.update(editing.id, apiInput(form, zone.data)) : clubTournamentsApi.create(apiInput(form, zone.data))) : Promise.reject(new Error('Le fuseau horaire est indisponible.')),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['manager-club-tournaments'] }); void queryClient.invalidateQueries({ queryKey: ['manager-dashboard'] }); toast.success(editing ? 'Tournoi mis à jour.' : 'Tournoi créé en brouillon.'); setOpen(false); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });
  const result = query.data;
  const startCreate = () => { setEditing(null); setForm(blank); setValidationError(''); setOpen(true); };
  const startEdit = (item: TournamentResponse) => { setEditing(item); setForm(toForm(item)); setValidationError(''); setOpen(true); };
  const submit = (event: FormEvent) => {
    event.preventDefault(); setValidationError('');
    if (!clubId) { setValidationError('Aucun club n’est affecté à ce compte.'); return; }
    if (!form.courseId || !form.name.trim() || !form.location.trim() || !form.date || !form.registrationOpensAt || !form.registrationClosesAt || !(Number(form.entryFee) >= 0)) { setValidationError('Complétez les champs obligatoires avec des valeurs valides.'); return; }
    if (form.registrationClosesAt <= form.registrationOpensAt || form.registrationClosesAt > form.date) { setValidationError('La clôture des inscriptions doit suivre leur ouverture et précéder le tournoi.'); return; }
    if (form.maxParticipants && !(Number(form.maxParticipants) > 0)) { setValidationError('La capacité doit être supérieure à zéro.'); return; }
    if (!zone.data || !Number.isFinite(moroccoInputTimestamp(form.date, zone.data))) { setValidationError('L’horaire du tournoi est invalide.'); return; }
    save.mutate();
  };
  const setField = (key: keyof ClubTournamentInput, value: string) => setForm(current => ({ ...current, [key]: value }));

  return <div className="flex flex-col gap-6">
    <WorkspacePageHeader title="Tournois du club" description="Créez et mettez à jour les tournois de votre club." actions={<Button className="gap-2" onClick={startCreate}><Plus size={16} />Créer un tournoi</Button>} />
    <Card className="page-panel space-y-4 p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_240px]"><div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Rechercher un tournoi" className="pl-9" placeholder="Rechercher un tournoi" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div><Select value={status} onValueChange={value => { setStatus(value ?? 'ALL'); setPage(1); }}><SelectTrigger aria-label="Filtrer les tournois par statut"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">Tous les statuts</SelectItem>{Object.entries(statusText).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select></div>
      {query.isPending ? <div role="status" className="space-y-3 py-4">{[0,1,2].map(i => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}<span className="sr-only">Chargement des tournois…</span></div>
        : query.isError ? <div className="grid justify-items-center gap-3 py-12 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger les tournois du club.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw size={15} />Réessayer</Button></div>
        : result?.items.length ? <><div className="grid gap-3">{result.items.map(item => <article key={item.id} className="rounded-xl border border-border bg-card p-4 sm:p-5"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"><div className="min-w-0 space-y-2"><div className="flex flex-wrap items-center gap-2"><h2 className="wrap-anywhere font-serif text-lg font-semibold text-brand-green">{item.name}</h2><Badge variant="outline">{statusText[item.status] ?? item.status}</Badge></div><p className="text-sm text-muted-foreground">{item.description || 'Aucune description.'}</p><div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><CalendarDays size={14} />{item.date ? moroccoDateTime(item.date) : 'Date à confirmer'}</span><span className="inline-flex items-center gap-1.5"><MapPin size={14} />{item.courseName || item.location}</span><span className="inline-flex items-center gap-1.5"><Users size={14} />{item.registeredCount} participant(s) confirmé(s){item.maxParticipants ? ` · ${item.remainingPlaces ?? 0} place(s)` : ''}</span></div></div><Button variant="outline" className="shrink-0 gap-2" disabled={item.status === 'ARCHIVE'} onClick={() => startEdit(item)}><Pencil size={15} />Modifier</Button></div></article>)}</div><div className="flex items-center justify-between border-t border-border pt-3 text-sm"><span className="text-muted-foreground">{result.pagination.total} tournoi(s)</span><div className="flex items-center gap-2"><Button aria-label="Page précédente" variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></Button><span>{page} / {result.pagination.lastPage}</span><Button aria-label="Page suivante" variant="outline" size="icon" disabled={page >= result.pagination.lastPage} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></Button></div></div></>
        : <div className="grid justify-items-center gap-2 py-14 text-center"><Trophy className="size-9 text-muted-foreground" aria-hidden /><h2 className="font-serif text-lg font-semibold text-brand-green">Aucun tournoi dans ce club</h2><p className="max-w-md text-sm text-muted-foreground">Les tournois créés par le responsable de ce club apparaîtront ici.</p><Button onClick={startCreate}><Plus size={15} />Créer un tournoi</Button></div>}
    </Card>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing ? 'Modifier le tournoi' : 'Créer un tournoi'}</DialogTitle><DialogDescription>Le tournoi sera associé automatiquement à votre club. Il commencera en brouillon.</DialogDescription></DialogHeader><form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2 sm:col-span-2"><Label htmlFor="club-tournament-name">Nom *</Label><Input id="club-tournament-name" maxLength={255} required value={form.name} onChange={event => setField('name', event.target.value)} /></div><div className="space-y-2 sm:col-span-2"><Label htmlFor="club-tournament-description">Description</Label><textarea id="club-tournament-description" maxLength={20000} rows={3} value={form.description} onChange={event => setField('description', event.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring" /></div><div className="space-y-2"><Label htmlFor="club-tournament-course">Parcours *</Label><Select value={form.courseId} onValueChange={value => { if (value) setField('courseId', value); }}><SelectTrigger id="club-tournament-course" className="w-full"><SelectValue placeholder={courses.isPending ? 'Chargement…' : 'Choisir un parcours'} /></SelectTrigger><SelectContent>{(courses.data ?? []).map(course => <SelectItem key={course.id} value={String(course.id)}>{course.name}</SelectItem>)}</SelectContent></Select>{courses.isError && <p role="alert" className="text-xs text-destructive">Impossible de charger les parcours.</p>}{courses.data?.length === 0 && !courses.isPending && <p className="text-xs text-muted-foreground">Aucun parcours actif n’est rattaché à ce club.</p>}</div><div className="space-y-2"><Label htmlFor="club-tournament-location">Lieu *</Label><Input id="club-tournament-location" maxLength={255} required value={form.location} onChange={event => setField('location', event.target.value)} /></div>
        {[['date', 'Date et heure du tournoi *'], ['registrationOpensAt', 'Ouverture des inscriptions *'], ['registrationClosesAt', 'Clôture des inscriptions *']].map(([key, label]) => <div key={key} className="space-y-2"><Label htmlFor={`club-tournament-${key}`}>{label}</Label><Input id={`club-tournament-${key}`} type="datetime-local" required value={form[key as keyof ClubTournamentInput]} onChange={event => setField(key as keyof ClubTournamentInput, event.target.value)} /></div>)}
        <div className="space-y-2"><Label htmlFor="club-tournament-fee">Droit d’inscription (MAD) *</Label><Input id="club-tournament-fee" type="number" min="0" step="0.01" required value={form.entryFee} onChange={event => setField('entryFee', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="club-tournament-capacity">Capacité maximale</Label><Input id="club-tournament-capacity" type="number" min="1" step="1" value={form.maxParticipants} onChange={event => setField('maxParticipants', event.target.value)} /></div>
      </div>{validationError && <p role="alert" className="text-sm text-destructive">{validationError}</p>}{(zone.isError || courses.isError) && <Button type="button" variant="outline" onClick={() => { void zone.refetch(); void courses.refetch(); }}>Réessayer de charger les options</Button>}<DialogFooter><Button type="button" variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>Annuler</Button><Button type="submit" disabled={save.isPending || courses.isPending || !zone.data || !courses.data?.length} aria-busy={save.isPending}>{save.isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer en brouillon'}</Button></DialogFooter>
    </form></DialogContent></Dialog>
  </div>;
}

