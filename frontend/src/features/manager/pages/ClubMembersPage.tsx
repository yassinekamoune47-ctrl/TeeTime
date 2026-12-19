import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, LoaderCircle, Pencil, Plus, Search, Users, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/features/auth/store';
import { clubMembersApi, type ClubMember, type MemberInput, type MemberStatus } from '../api/clubMembers.api';

const statuses: { value: MemberStatus; label: string; tone: string }[] = [
  { value: 'ACTIF', label: 'Actif', tone: 'border-success/30 bg-success-surface text-success' },
  { value: 'EN_ATTENTE_PAIEMENT', label: 'En attente de paiement', tone: 'border-warning/30 bg-warning-surface text-warning' },
  { value: 'EXPIRE', label: 'Expiré', tone: 'border-border bg-muted text-muted-foreground' },
  { value: 'SUSPENDU', label: 'Suspendu', tone: 'border-destructive/30 bg-danger-surface text-destructive' },
];
const blank: MemberInput = { lastName: '', firstName: '', phone: '', email: '', address: '', status: 'ACTIF', membershipId: null };

function MemberForm({ value, busy, isAdmin, clubs, membershipTypes, onCancel, onSave }: { value: ClubMember | null; busy: boolean; isAdmin: boolean; clubs: { id: string; name: string }[]; membershipTypes: { id: string; name: string; clubId: string }[]; onCancel: () => void; onSave: (data: MemberInput) => void }) {
  const [form, setForm] = useState<MemberInput>(value ? { lastName: value.lastName, firstName: value.firstName, phone: value.phone ?? '', email: value.email ?? '', address: value.address ?? '', status: value.status, membershipId: value.membershipId, clubId: value.clubId } : blank);
  const [error, setError] = useState('');
  const change = (key: Exclude<keyof MemberInput, 'status'>, text: string) => setForm((old) => ({ ...old, [key]: text }));
  return <form onSubmit={(event) => { event.preventDefault(); setError(''); if (!form.lastName.trim() || !form.firstName.trim()) { setError('Le nom et le prénom sont obligatoires.'); return; } if (isAdmin && !form.clubId) { setError('Sélectionnez un club pour cet adhérent.'); return; } const data = { ...form, lastName: form.lastName.trim(), firstName: form.firstName.trim(), phone: form.phone?.trim() || null, email: form.email?.trim() || null, address: form.address?.trim() || null }; if (!isAdmin) delete data.clubId; onSave(data); }} className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      {isAdmin && <div className="space-y-2 sm:col-span-2"><Label htmlFor="member-club">Club</Label><Select value={form.clubId ?? ''} onValueChange={(value) => value && setForm((old) => ({ ...old, clubId: value, membershipId: null }))}><SelectTrigger id="member-club" className="w-full"><SelectValue placeholder="Choisir un club" /></SelectTrigger><SelectContent>{clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select></div>}
      <div className="space-y-2"><Label htmlFor="member-first">Prénom <span aria-hidden="true">*</span></Label><Input id="member-first" autoComplete="given-name" required maxLength={120} value={form.firstName} onChange={(e) => change('firstName', e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="member-last">Nom <span aria-hidden="true">*</span></Label><Input id="member-last" autoComplete="family-name" required maxLength={120} value={form.lastName} onChange={(e) => change('lastName', e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="member-phone">Téléphone</Label><Input id="member-phone" type="tel" autoComplete="tel" maxLength={32} value={form.phone ?? ''} onChange={(e) => change('phone', e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="member-email">Adresse e-mail</Label><Input id="member-email" type="email" autoComplete="email" maxLength={255} value={form.email ?? ''} onChange={(e) => change('email', e.target.value)} /></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="member-address">Adresse</Label><Textarea id="member-address" autoComplete="street-address" maxLength={2000} rows={2} value={form.address ?? ''} onChange={(e) => change('address', e.target.value)} /></div>
      {membershipTypes.length > 0 && (
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="member-membership">Type d’abonnement</Label>
          <Select value={form.membershipId ?? 'AUCUN'} onValueChange={(value) => value && setForm((old) => ({ ...old, membershipId: value === 'AUCUN' ? null : value }))}>
            <SelectTrigger id="member-membership" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="AUCUN">Aucun abonnement associé</SelectItem>
              {membershipTypes.filter((item) => !isAdmin || item.clubId === form.clubId).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="member-status">Statut adhérent</Label><Select value={form.status} onValueChange={(value) => value && setForm((old) => ({ ...old, status: value as MemberStatus }))}><SelectTrigger id="member-status" className="w-full"><SelectValue /></SelectTrigger><SelectContent>{statuses.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <DialogFooter><Button type="button" variant="outline" onClick={onCancel}>Annuler</Button><Button type="submit" disabled={busy}>{busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busy ? 'Enregistrement…' : 'Enregistrer'}</Button></DialogFooter>
  </form>;
}

export default function ClubMembersPage() {
  const cache = useQueryClient();
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('TOUS');
  const [membershipId, setMembershipId] = useState('TOUS');
  const [clubId, setClubId] = useState('TOUS');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<ClubMember | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const query = useQuery({ queryKey: ['club-members', isAdmin, search, status, membershipId, clubId, page], queryFn: () => clubMembersApi.list({ search, status: status === 'TOUS' ? '' : status, membershipId: membershipId === 'TOUS' ? '' : membershipId, ...(isAdmin && clubId !== 'TOUS' ? { clubId } : {}), page, perPage: 10 }) });
  const mutation = useMutation({ mutationFn: (input: MemberInput) => mode === 'edit' && selected ? clubMembersApi.update(selected.id, input) : clubMembersApi.create(input), onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['club-members'] }); toast.success(mode === 'edit' ? 'Adhérent mis à jour.' : 'Adhérent ajouté.'); setMode(null); setSelected(null); }, onError: (error: unknown) => { const message = (error as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data; toast.error(message?.errors ? Object.values(message.errors).flat().join(' ') : message?.message ?? 'Une erreur est survenue.'); } });
  const pageCount = query.data?.lastPage ?? 1;
  const hasFilters = Boolean(search) || status !== 'TOUS' || membershipId !== 'TOUS' || (isAdmin && clubId !== 'TOUS');
  const activeCount = useMemo(() => statuses.find((s) => s.value === status)?.label, [status]);
  const openDetail = async (member: ClubMember) => {
    setSelected(member);
    setMode('detail');
    setDetailLoading(true);
    setDetailError(false);
    try {
      setSelected(await clubMembersApi.get(member.id));
    } catch {
      setDetailError(true);
    } finally {
      setDetailLoading(false);
    }
  };
  return <main className="mx-auto w-full max-w-7xl space-y-7 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <header className="relative flex flex-col gap-5 overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-panel sm:flex-row sm:items-end sm:justify-between sm:p-7"><div className="absolute -right-12 -top-16 size-48 rounded-full bg-primary/5"/><div className="relative"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-brand-green">{isAdmin ? 'Administration TeeTime' : 'Espace club'}</p><h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Gestion des adhérents</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{isAdmin ? 'Consultez et gérez les adhérents de tous les clubs.' : 'Consultez et mettez à jour les fiches des membres de votre club.'}</p></div><Button className="relative w-full shadow-sm sm:w-auto" onClick={() => { setSelected(null); setMode('create'); }}><Plus aria-hidden="true" /> Ajouter un adhérent</Button></header>
    <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-panel">
      <div className="flex flex-col gap-3 border-b border-border bg-muted/20 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-5">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Rechercher par nom, téléphone ou e-mail" placeholder="Rechercher un adhérent…" className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
        {isAdmin && <Select value={clubId} onValueChange={(value) => { if (value) { setClubId(value); setMembershipId('TOUS'); setPage(1); } }}><SelectTrigger aria-label="Filtrer par club" className="w-full sm:w-56"><SelectValue placeholder="Tous les clubs" /></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les clubs</SelectItem>{(query.data?.clubs ?? []).map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select>}
        <Select value={status} onValueChange={(value) => { if (value) { setStatus(value); setPage(1); } }}><SelectTrigger aria-label="Filtrer par statut" className="w-full sm:w-56"><SelectValue placeholder="Tous les statuts" /></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les statuts</SelectItem>{statuses.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select>
        <Select value={membershipId} onValueChange={(value) => { if (value) { setMembershipId(value); setPage(1); } }}><SelectTrigger aria-label="Filtrer par type d’abonnement" className="w-full sm:w-56"><SelectValue placeholder="Tous les abonnements" /></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les abonnements</SelectItem>{(query.data?.membershipTypes ?? []).filter((item) => !isAdmin || clubId === 'TOUS' || item.clubId === clubId).map((item) => <SelectItem key={item.id} value={item.id}>{isAdmin ? `${item.name} · ${item.clubName}` : item.name}</SelectItem>)}</SelectContent></Select>
      </div>
      {query.isLoading ? <div role="status" className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Chargement des adhérents…</div> : query.isError ? <div className="p-10 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger les adhérents.</p><Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>Réessayer</Button></div> : !query.data?.items.length ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><span className="mb-3 grid size-12 place-items-center rounded-full bg-action-muted text-action-ink"><Users aria-hidden="true" /></span><h2 className="font-medium text-foreground">{hasFilters ? 'Aucun résultat' : 'Aucun adhérent pour le moment'}</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">{hasFilters ? 'Modifiez la recherche ou le filtre pour afficher des fiches.' : 'Ajoutez le premier adhérent pour commencer votre registre.'}</p></div> : <><div className="space-y-3 p-3 lg:hidden">{query.data.items.map((member) => { const badge = statuses.find((s) => s.value === member.status)!; return <article key={member.id} className="rounded-xl border border-border bg-surface p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate font-medium text-foreground">{member.fullName}</h2><p className="mt-1 break-all text-xs text-muted-foreground">{member.email || 'E-mail non renseigné'}</p>{isAdmin && <p className="mt-1 truncate text-xs text-muted-foreground">{member.clubName}</p>}</div><Badge className={badge.tone}>{badge.label}</Badge></div><div className="mt-3 grid grid-cols-2 gap-2 text-sm"><span className="truncate text-muted-foreground">{member.phone || 'Téléphone non renseigné'}</span><span className="truncate text-right text-muted-foreground">{member.membershipType || 'Sans abonnement'}</span></div><div className="mt-3 flex justify-end gap-2 border-t border-border pt-2"><Button variant="outline" size="sm" onClick={() => void openDetail(member)}><Eye aria-hidden="true" /> Consulter</Button><Button variant="outline" size="sm" onClick={() => { setSelected(member); setMode('edit'); }}><Pencil aria-hidden="true" /> Modifier</Button></div></article>; })}</div><div className="hidden overflow-x-auto lg:block"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Nom complet</th><th className="px-5 py-3 font-medium">Téléphone</th><th className="px-5 py-3 font-medium">E-mail</th>{isAdmin && <th className="px-5 py-3 font-medium">Club</th>}<th className="px-5 py-3 font-medium">Statut</th><th className="px-5 py-3 font-medium">Abonnement</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{query.data.items.map((member) => { const badge = statuses.find((s) => s.value === member.status)!; return <tr key={member.id} className="hover:bg-muted/30"><td className="px-5 py-4 font-medium text-foreground">{member.fullName}</td><td className="px-5 py-4 text-muted-foreground">{member.phone || '—'}</td><td className="px-5 py-4 text-muted-foreground">{member.email || '—'}</td>{isAdmin && <td className="px-5 py-4 text-muted-foreground">{member.clubName || '—'}</td>}<td className="px-5 py-4"><Badge className={badge.tone}>{badge.label}</Badge></td><td className="px-5 py-4 text-muted-foreground">{member.membershipType || '—'}</td><td className="px-5 py-4"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" aria-label={`Consulter ${member.fullName}`} onClick={() => void openDetail(member)}><Eye aria-hidden="true" /></Button><Button variant="ghost" size="icon" aria-label={`Modifier ${member.fullName}`} onClick={() => { setSelected(member); setMode('edit'); }}><Pencil aria-hidden="true" /></Button></div></td></tr>; })}</tbody></table></div><footer className="flex flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{query.data.total} adhérent{query.data.total > 1 ? 's' : ''}{activeCount ? ` · ${activeCount}` : ''}</span><div className="flex items-center justify-between gap-3 sm:justify-end"><span>Page {query.data.currentPage} sur {pageCount}</span><div className="flex gap-1"><Button variant="outline" size="icon" aria-label="Page précédente" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}><ChevronLeft aria-hidden="true" /></Button><Button variant="outline" size="icon" aria-label="Page suivante" disabled={page >= pageCount} onClick={() => setPage((n) => n + 1)}><ChevronRight aria-hidden="true" /></Button></div></div></footer></>}
    </Card>
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !mutation.isPending) { setMode(null); setSelected(null); } }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{mode === 'detail' ? 'Fiche adhérent' : mode === 'edit' ? 'Modifier un adhérent' : 'Ajouter un adhérent'}</DialogTitle><DialogDescription>{mode === 'detail' ? 'Coordonnées et informations disponibles sur cet adhérent.' : 'Les champs marqués d’un astérisque sont obligatoires.'}</DialogDescription></DialogHeader>{mode === 'detail' && selected ? detailLoading ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">Chargement de la fiche...</p> : detailError ? <div className="space-y-4"><p role="alert" className="text-sm text-destructive">Impossible de charger la fiche adhérent.</p><Button variant="outline" onClick={() => void openDetail(selected)}>Réessayer</Button></div> : <div className="space-y-5"><dl className="grid gap-4 sm:grid-cols-2">{[['Prénom', selected.firstName], ['Nom', selected.lastName], ['Téléphone', selected.phone], ['E-mail', selected.email], ['Adresse', selected.address], ['Club', selected.clubName], ['Abonnement', selected.membershipType]].map(([label, value]) => <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm text-foreground">{value || 'Non renseigné'}</dd></div>)}</dl><div><p className="mb-2 text-sm font-medium">Statut actuel</p><Badge className={statuses.find((s) => s.value === selected.status)?.tone}>{statuses.find((s) => s.value === selected.status)?.label}</Badge></div><section><h3 className="mb-2 text-sm font-medium">Historique disponible</h3>{selected.history.length ? <ul className="space-y-2">{selected.history.map((entry) => <li key={entry.id} className="rounded-xl border border-border p-3 text-sm"><p className="font-medium">{entry.planName}</p><p className="mt-1 text-muted-foreground">{entry.status} · Paiement : {entry.paymentStatus}</p><p className="text-xs text-muted-foreground">{entry.startDate || '—'} – {entry.endDate || '—'}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun historique associé à cette fiche.</p>}</section><DialogFooter><Button variant="outline" onClick={() => setMode(null)}>Fermer</Button><Button onClick={() => setMode('edit')}>Modifier</Button></DialogFooter></div> : mode ? <MemberForm value={mode === 'edit' ? selected : null} busy={mutation.isPending} isAdmin={isAdmin} clubs={query.data?.clubs ?? []} membershipTypes={query.data?.membershipTypes ?? []} onCancel={() => setMode(null)} onSave={(input) => mutation.mutate(input)} /> : null}</DialogContent></Dialog>
  </main>;
}
