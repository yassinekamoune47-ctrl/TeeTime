import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarDays, ChevronLeft, ChevronRight, Eye, LoaderCircle, Pencil, Plus, Search, CreditCard, BadgeCheck, Clock3, CalendarX, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import KpiCard from '@/components/shared/KpiCard';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthStore } from '@/features/auth/store';
import { getApiErrorMessage } from '@/lib/apiError';
import { clubSubscriptionsApi, type ClubSubscription, type SubscriptionInput, type SubscriptionStatus } from '../api/clubSubscriptions.api';

type Mode = 'create' | 'edit' | 'detail' | null;
const statusLabels: Record<SubscriptionStatus, string> = {
  UPCOMING: 'À venir', ACTIVE: 'En cours', EXPIRING_SOON: 'Bientôt expiré', EXPIRED: 'Expiré',
};
const statusTones: Record<SubscriptionStatus, string> = {
  UPCOMING: 'border-border bg-muted text-muted-foreground',
  ACTIVE: 'border-success/30 bg-success-surface text-success',
  EXPIRING_SOON: 'border-warning/30 bg-warning-surface text-warning',
  EXPIRED: 'border-border bg-muted text-muted-foreground',
};
const emptyInput: SubscriptionInput = {
  periodicity: 'YEARLY', totalPrice: '', startDate: '', endDate: '', dueDates: [{ dueDate: '', amount: '' }],
};
const dateInputValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const money = (amount: number | string) => `${Number(amount).toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MAD`;
const dateLabel = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('fr-MA', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const panel = 'rounded-xl border border-border bg-muted/20 p-4 sm:p-5';
const sectionTitle = 'mb-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-ink';
const durationLabel = (months: number) => months === 12 ? '1 an (12 mois)' : months === 24 ? '2 ans (24 mois)' : `${months} mois`;

function SubscriptionForm({ value, busy, isAdmin, clubs, onCancel, onSave }: {
  value: ClubSubscription | null; busy: boolean; isAdmin: boolean; clubs: { id: string; name: string }[];
  onCancel: () => void; onSave: (input: SubscriptionInput) => void;
}) {
  const [form, setForm] = useState<SubscriptionInput>(value ? {
    clubMemberId: value.clubMemberId, periodicity: value.periodicity, totalPrice: String(value.totalPrice),
    startDate: value.startDate, endDate: value.endDate,
    dueDates: value.dueDates.map(({ dueDate, amount }) => ({ dueDate, amount: String(amount) })),
  } : { ...emptyInput, startDate: dateInputValue(new Date()) });
  const [memberSearch, setMemberSearch] = useState('');
  const [memberName, setMemberName] = useState(value?.memberName ?? '');
  const [selectedClub, setSelectedClub] = useState(value?.clubId ?? '');
  const [error, setError] = useState('');
  const memberQuery = useQuery({
    queryKey: ['club-subscription-members', isAdmin, selectedClub, memberSearch],
    queryFn: () => clubSubscriptionsApi.members({ search: memberSearch, ...(isAdmin && selectedClub ? { clubId: selectedClub } : {}), page: 1, perPage: 30 }),
    enabled: !value && (!isAdmin || Boolean(selectedClub)),
  });
  const formulaQuery = useQuery({
    queryKey: ['club-subscription-formulas', isAdmin, selectedClub],
    queryFn: () => clubSubscriptionsApi.formulas(isAdmin ? selectedClub : undefined),
    enabled: !value && (!isAdmin || Boolean(selectedClub)),
  });
  const selectedFormula = formulaQuery.data?.find((formula) => formula.id === form.membershipId);
  const durationMonths = selectedFormula?.durationMonths ?? value?.durationMonths ?? null;
  const startPreview = form.startDate ? new Date(`${form.startDate}T00:00:00`) : new Date();
  const endPreview = durationMonths ? new Date(startPreview) : null;
  if (endPreview && durationMonths) {
    const originalDay = endPreview.getDate();
    endPreview.setDate(1);
    endPreview.setMonth(endPreview.getMonth() + durationMonths);
    const lastDay = new Date(endPreview.getFullYear(), endPreview.getMonth() + 1, 0).getDate();
    endPreview.setDate(Math.min(originalDay, lastDay));
  }
  const scheduledTotal = useMemo(() => form.dueDates.reduce((sum, due) => sum + (Number(due.amount) || 0), 0), [form.dueDates]);
  const changeDue = (index: number, key: 'dueDate' | 'amount', text: string) => setForm((current) => ({
    ...current, dueDates: current.dueDates.map((due, i) => i === index ? { ...due, [key]: text } : due),
  }));

  return <form onSubmit={(event) => {
    event.preventDefault(); setError('');
    if (!value && !form.clubMemberId) { setError('Sélectionnez un adhérent.'); return; }
    if (!value && !form.membershipId) { setError('Sélectionnez une formule active du club.'); return; }
    if (value && (!form.startDate || (!durationMonths && (!form.endDate || form.endDate <= form.startDate)))) { setError('La date de fin doit être postérieure à la date de début.'); return; }
    if (!value && !form.startDate) { setError('Sélectionnez une date de début.'); return; }
    if (!form.dueDates.length || form.dueDates.some((due) => !due.dueDate || !(Number(due.amount) > 0))) { setError('Chaque échéance prévue doit avoir une date et un montant positif.'); return; }
    if (!value && selectedFormula && Math.abs(scheduledTotal - selectedFormula.price) >= 0.01) { setError('Le total des échéances prévues doit être égal au prix de la formule.'); return; }
    onSave({ ...form, ...(selectedFormula ? { totalPrice: String(selectedFormula.price), periodicity: selectedFormula.durationMonths < 12 ? 'MONTHLY' : 'YEARLY', startDate: form.startDate } : {}), ...(durationMonths && form.startDate ? { endDate: dateInputValue(endPreview!) } : {}), dueDates: form.dueDates.map((due) => ({ ...due, amount: Number(due.amount).toFixed(2) })) });
  }} className="space-y-5">
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">
        <section aria-labelledby="subscription-who-title" className={panel}>
          <h3 id="subscription-who-title" className={sectionTitle}>Adhérent</h3>
          {value ? (
            <p className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"><span className="font-medium">{value.memberName}</span>{isAdmin && value.clubName ? ` · ${value.clubName}` : ''}</p>
          ) : (
            <div className="space-y-4">
              {isAdmin && <div className="space-y-2"><Label htmlFor="subscription-club">Club *</Label><Select value={selectedClub} onValueChange={(id) => { if (id) { setSelectedClub(id); setForm((current) => ({ ...current, clubMemberId: undefined, membershipId: undefined, dueDates: [{ dueDate: '', amount: '' }] })); setMemberSearch(''); } }}><SelectTrigger id="subscription-club" className="w-full"><SelectValue>{(id) => id ? clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible' : 'Choisir un club'}</SelectValue></SelectTrigger><SelectContent>{clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select></div>}
              <div className="space-y-2">
                <Label htmlFor="subscription-member-search">Adhérent *</Label>
                <Input id="subscription-member-search" value={memberSearch} onChange={(event) => { setMemberSearch(event.target.value); setMemberName(''); setForm((current) => ({ ...current, clubMemberId: undefined, membershipId: undefined })); }} placeholder="Rechercher par nom" />
                <Select value={form.clubMemberId ?? ''} onValueChange={(id) => { const member = memberQuery.data?.items.find((item) => item.id === id); if (id) { setSelectedClub(member?.clubId ?? selectedClub); setMemberName(member?.fullName ?? ''); setForm((current) => ({ ...current, clubMemberId: id, membershipId: undefined })); } }} disabled={memberQuery.isLoading || (isAdmin && !selectedClub)}><SelectTrigger className="w-full" aria-label="Sélectionner un adhérent"><SelectValue>{(id) => id ? (memberQuery.data?.items.find((item) => String(item.id) === String(id))?.fullName ?? memberName ?? 'Adhérent sélectionné') : memberQuery.isLoading ? 'Chargement…' : 'Sélectionner un adhérent'}</SelectValue></SelectTrigger><SelectContent>{(memberQuery.data?.items ?? []).map((member) => <SelectItem key={member.id} value={member.id}>{member.fullName}{isAdmin ? ` · ${member.clubName}` : ''}</SelectItem>)}</SelectContent></Select>
                {memberQuery.isError && <p role="alert" className="text-sm text-destructive">Impossible de charger les adhérents.</p>}
                {memberQuery.data?.items.length === 0 && <p className="text-xs text-muted-foreground">Aucun adhérent ne correspond à cette recherche.</p>}
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="subscription-plan-title" className={panel}>
          <h3 id="subscription-plan-title" className={sectionTitle}>{value ? 'Contrat' : 'Formule'}</h3>
          {!value ? (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="subscription-formula">Formule d’abonnement *</Label>
                <Select value={form.membershipId ?? ''} onValueChange={(id) => { const formula = formulaQuery.data?.find((item) => item.id === id); if (formula) setForm((current) => ({ ...current, membershipId: formula.id, dueDates: [{ dueDate: current.startDate, amount: Number(formula.price).toFixed(2) }] })); }} disabled={formulaQuery.isLoading || (isAdmin && !selectedClub) || !form.clubMemberId}><SelectTrigger id="subscription-formula" className="w-full"><SelectValue>{(id) => id ? formulaQuery.data?.find((formula) => String(formula.id) === String(id))?.title ?? 'Formule indisponible' : !form.clubMemberId ? 'Sélectionnez d’abord un adhérent' : formulaQuery.isLoading ? 'Chargement des formules…' : 'Choisir une formule'}</SelectValue></SelectTrigger><SelectContent>{(formulaQuery.data ?? []).map((formula) => <SelectItem key={formula.id} value={formula.id}>{formula.title} · {durationLabel(formula.durationMonths)} · {money(formula.price)}</SelectItem>)}</SelectContent></Select>
                {formulaQuery.isError && <p role="alert" className="text-sm text-destructive">Impossible de charger les formules de ce club.</p>}
                {formulaQuery.data?.length === 0 && <p className="text-xs text-muted-foreground">Aucune formule active disponible pour ce club. Configurez-la dans le catalogue des abonnements.</p>}
              </div>
              {selectedFormula && <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-muted-foreground"><span>{selectedFormula.title} · {durationLabel(selectedFormula.durationMonths)}</span><span className="font-serif text-base font-semibold text-brand-green">{money(selectedFormula.price)}</span></p>}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="subscription-periodicity">Périodicité *</Label><Select value={form.periodicity} onValueChange={(periodicity) => { if (periodicity === 'MONTHLY' || periodicity === 'YEARLY') setForm((current) => ({ ...current, periodicity })); }}><SelectTrigger id="subscription-periodicity" className="w-full"><SelectValue>{(periodicity) => periodicity === 'YEARLY' ? 'Annuelle' : 'Mensuelle'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="MONTHLY">Mensuelle</SelectItem><SelectItem value="YEARLY">Annuelle</SelectItem></SelectContent></Select></div>
              <div className="space-y-2"><Label htmlFor="subscription-price">Prix total (MAD) *</Label><Input id="subscription-price" className="no-spinner" type="number" min="0.01" step="0.01" required value={form.totalPrice} onChange={(event) => setForm((current) => ({ ...current, totalPrice: event.target.value }))} /></div>
            </div>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <section aria-labelledby="subscription-period-title" className={panel}>
          <h3 id="subscription-period-title" className={sectionTitle}>Période</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="subscription-start">Date de début *</Label><Input id="subscription-start" type="date" required value={form.startDate} onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value, dueDates: current.dueDates.map((due, index) => index === 0 && current.dueDates.length === 1 ? { ...due, dueDate: event.target.value } : due) }))} /></div>
            {durationMonths || !value ? (
              // On creation the end date always follows the formula; only a legacy subscription
              // without a stored duration lets the manager set it by hand.
              <div className="space-y-2"><Label htmlFor="subscription-end">Date de fin</Label><Input id="subscription-end" type="date" readOnly aria-readonly="true" tabIndex={-1} className="bg-muted/50" value={durationMonths && form.startDate ? dateInputValue(endPreview!) : ''} aria-describedby="subscription-end-hint" /><p id="subscription-end-hint" className="text-xs text-muted-foreground">{durationMonths ? `Calculée depuis la durée de la formule (${durationLabel(durationMonths)}).` : 'Choisissez une formule pour la calculer.'}</p></div>
            ) : (
              <div className="space-y-2"><Label htmlFor="subscription-end">Date de fin *</Label><Input id="subscription-end" type="date" required min={form.startDate || undefined} value={form.endDate} onChange={(event) => setForm((current) => ({ ...current, endDate: event.target.value }))} /></div>
            )}
          </div>
        </section>

        <section aria-labelledby="subscription-due-title" className={panel}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 id="subscription-due-title" className={`${sectionTitle} mb-1`}>Échéances prévues</h3>
              <p className="text-xs text-muted-foreground">Prévisionnel : aucun paiement n’est encaissé ici.</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setForm((current) => ({ ...current, dueDates: [...current.dueDates, { dueDate: '', amount: '' }] }))}>Ajouter une échéance</Button>
          </div>
          <div className="mt-3 space-y-3">
            {form.dueDates.map((due, index) => <div key={index} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-2"><Label htmlFor={`due-date-${index}`}>Date prévue</Label><Input id={`due-date-${index}`} type="date" required value={due.dueDate} onChange={(event) => changeDue(index, 'dueDate', event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor={`due-amount-${index}`}>Montant prévu (MAD)</Label><Input id={`due-amount-${index}`} className="no-spinner" type="number" min="0.01" step="0.01" required value={due.amount} onChange={(event) => changeDue(index, 'amount', event.target.value)} /></div>
              <Button type="button" variant="ghost" className="text-destructive" disabled={form.dueDates.length === 1} aria-label={`Retirer l’échéance ${index + 1}`} onClick={() => setForm((current) => ({ ...current, dueDates: current.dueDates.filter((_, i) => i !== index) }))}>Retirer</Button>
            </div>)}
          </div>
          <p className="mt-3 flex items-baseline justify-between gap-2 border-t border-border pt-3 text-sm text-muted-foreground">Total des échéances prévues <span className="font-serif text-base font-semibold text-foreground">{money(scheduledTotal)}</span></p>
          {form.totalPrice && Math.abs(scheduledTotal - Number(form.totalPrice)) >= 0.01 && <p role="alert" className="text-xs text-warning">Le total des échéances diffère du prix total ({money(Number(form.totalPrice))}). Vérifiez la répartition.</p>}
        </section>
      </div>
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-surface px-3 py-2 text-sm text-destructive">{error}</p>}
    <DialogFooter className="sticky -bottom-5 z-10 bg-muted sm:-bottom-6"><Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Annuler</Button><Button type="submit" disabled={busy} aria-busy={busy}>{busy && <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />}{busy ? 'Enregistrement…' : value ? 'Enregistrer les modifications' : 'Créer l’abonnement'}</Button></DialogFooter>
  </form>;
}

export default function ClubSubscriptionsPage() {
  const role = useAuthStore((state) => state.user?.role);
  const isAdmin = role === 'ADMIN';
  const [search, setSearch] = useState('');
  const [clubId, setClubId] = useState('ALL');
  const [periodicity, setPeriodicity] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [expiresFrom, setExpiresFrom] = useState('');
  const [expiresTo, setExpiresTo] = useState('');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<Mode>(null);
  const [selected, setSelected] = useState<ClubSubscription | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ClubSubscription | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['club-subscriptions', isAdmin, search, clubId, periodicity, status, expiresFrom, expiresTo, page],
    queryFn: () => clubSubscriptionsApi.list({ search, ...(isAdmin && clubId !== 'ALL' ? { clubId } : {}), periodicity: periodicity === 'ALL' ? '' : periodicity, status: status === 'ALL' ? '' : status, expiresFrom, expiresTo, page, perPage: 10 }),
  });
  const pageData = query.data ?? { items: [], currentPage: 1, perPage: 10, total: 0, lastPage: 1, clubs: [], summary: { total: 0, active: 0, upcoming: 0, expired: 0 } };
  const mutation = useMutation({
    mutationFn: (input: SubscriptionInput) => mode === 'edit' && selected ? clubSubscriptionsApi.update(selected.id, input) : clubSubscriptionsApi.create(input),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['club-subscriptions'] }); toast.success(mode === 'edit' ? 'Abonnement mis à jour.' : 'Abonnement créé.'); setMode(null); setSelected(null); },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => clubSubscriptionsApi.remove(id),
    onSuccess: async (_, id) => {
      const deleted = pageData.items.find((item) => item.id === id);
      if (deleted) toast.success(`L’abonnement de ${deleted.memberName} a été supprimé.`);
      setPendingDelete(null);
      if (page > 1 && pageData.items.length === 1) setPage((current) => current - 1);
      await queryClient.invalidateQueries({ queryKey: ['club-subscriptions'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error, 'Impossible de supprimer cet abonnement.')),
  });
  const openDetail = async (item: ClubSubscription, nextMode: 'detail' | 'edit') => {
    setSelected(item); setMode(nextMode); setDetailLoading(true); setDetailError(false);
    try { setSelected(await clubSubscriptionsApi.get(item.id)); } catch { setDetailError(true); } finally { setDetailLoading(false); }
  };
  const resetFilters = () => { setSearch(''); setClubId('ALL'); setPeriodicity('ALL'); setStatus('ALL'); setExpiresFrom(''); setExpiresTo(''); setPage(1); };
  const hasFilters = Boolean(search || (isAdmin && clubId !== 'ALL') || periodicity !== 'ALL' || status !== 'ALL' || expiresFrom || expiresTo);

  return <div className="flex flex-col gap-6">
    <header className="flex flex-col gap-5 rounded-2xl border border-forest bg-forest px-5 py-6 text-on-forest shadow-panel sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-8"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-highlight">{isAdmin ? 'Administration Teepal' : 'Espace club'}</p><h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Gestion des abonnements</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-on-forest-muted">{isAdmin ? 'Pilotez les contrats des adhérents de tous les clubs.' : 'Suivez les contrats et échéances de votre club.'}</p></div><Button className="w-full shrink-0 bg-button-gold text-primary-foreground shadow-sm hover:bg-button-gold-hover sm:w-auto" onClick={() => { setSelected(null); setMode('create'); }}><Plus aria-hidden="true" /> Ajouter un abonnement</Button></header>
    <section aria-label="Statistiques des abonnements" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <KpiCard premium label="Total des contrats" value={query.data?.summary.total ?? '—'} icon={CreditCard} />
      <KpiCard premium label="Abonnements actifs" value={query.data?.summary.active ?? '—'} icon={BadgeCheck} />
      <KpiCard premium label="En attente" value={query.data?.summary.upcoming ?? '—'} icon={Clock3} />
      <KpiCard premium label="Expirés" value={query.data?.summary.expired ?? '—'} icon={CalendarX} />
    </section>
    <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-panel">
      <div className="flex flex-col gap-3 border-b border-border bg-muted/20 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-5">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Rechercher par nom d’adhérent" placeholder="Rechercher un adhérent…" className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
        {isAdmin && <Select value={clubId} onValueChange={(value) => { setClubId(value ?? 'ALL'); setPage(1); }}><SelectTrigger aria-label="Filtrer par club" className="w-full sm:w-52"><SelectValue>{(id) => id === 'ALL' || !id ? 'Tous les clubs' : pageData.clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="ALL">Tous les clubs</SelectItem>{pageData.clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select>}
        <Select value={periodicity} onValueChange={(value) => { setPeriodicity(value ?? 'ALL'); setPage(1); }}><SelectTrigger aria-label="Filtrer par périodicité" className="w-full sm:w-44"><SelectValue>{(id) => id === 'MONTHLY' ? 'Mensuelle' : id === 'YEARLY' ? 'Annuelle' : 'Toutes les périodicités'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="ALL">Toutes les périodicités</SelectItem><SelectItem value="MONTHLY">Mensuelle</SelectItem><SelectItem value="YEARLY">Annuelle</SelectItem></SelectContent></Select>
        <Select value={status} onValueChange={(value) => { setStatus(value ?? 'ALL'); setPage(1); }}><SelectTrigger aria-label="Filtrer par statut" className="w-full sm:w-48"><SelectValue>{(id) => statusLabels[id as SubscriptionStatus] ?? 'Tous les statuts'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="ALL">Tous les statuts</SelectItem>{Object.entries(statusLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select>
        <div className="grid grid-cols-2 gap-2 sm:w-auto"><Input aria-label="Expiration à partir du" type="date" value={expiresFrom} onChange={(event) => { setExpiresFrom(event.target.value); setPage(1); }} /><Input aria-label="Expiration jusqu’au" type="date" value={expiresTo} onChange={(event) => { setExpiresTo(event.target.value); setPage(1); }} /></div>
        {hasFilters && <Button variant="ghost" onClick={resetFilters}>Effacer les filtres</Button>}
      </div>
      {query.isLoading ? <div role="status" className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Chargement des abonnements…</div> : query.isError ? <div className="p-10 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger les abonnements.</p><Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>Réessayer</Button></div> : pageData.items.length === 0 ? <div className="flex min-h-64 flex-col items-center justify-center p-8 text-center"><CalendarDays className="mb-3 size-9 text-muted-foreground" aria-hidden="true" /><h2 className="font-medium text-foreground">{hasFilters ? 'Aucun résultat' : 'Aucun abonnement pour le moment'}</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">{hasFilters ? 'Modifiez vos critères ou effacez les filtres.' : 'Créez un abonnement pour commencer le suivi des adhérents.'}</p>{hasFilters && <Button className="mt-4" variant="outline" onClick={resetFilters}>Effacer les filtres</Button>}</div> : <>
        <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-muted/40 text-xs uppercase text-muted-foreground"><tr>{['Adhérent', ...(isAdmin ? ['Club'] : []), 'Périodicité', 'Prix', 'Début', 'Expiration', 'Statut', 'Actions'].map((heading) => <th key={heading} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead><tbody>{pageData.items.map((item) => <tr key={item.id} className="border-t border-border"><td className="px-4 py-3 font-medium">{item.memberName}</td>{isAdmin && <td className="px-4 py-3">{item.clubName ?? '—'}</td>}<td className="px-4 py-3">{item.durationMonths ? `${item.durationMonths} mois` : item.periodicity === 'MONTHLY' ? 'Mensuelle' : 'Annuelle'}</td><td className="px-4 py-3">{money(item.totalPrice)}</td><td className="px-4 py-3">{dateLabel(item.startDate)}</td><td className="px-4 py-3">{dateLabel(item.endDate)}</td><td className="px-4 py-3"><Badge className={statusTones[item.status]}>{statusLabels[item.status]}</Badge></td><td className="px-4 py-3"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" aria-label={`Consulter ${item.memberName}`} onClick={() => void openDetail(item, 'detail')}><Eye aria-hidden="true" /></Button><Button variant="ghost" size="icon" aria-label={`Modifier ${item.memberName}`} onClick={() => void openDetail(item, 'edit')}><Pencil aria-hidden="true" /></Button><Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" aria-label="Supprimer cet abonnement" title="Supprimer" disabled={deleteMutation.isPending} onClick={() => setPendingDelete(item)}><Trash2 aria-hidden="true" /></Button></div></td></tr>)}</tbody></table></div>
        <div className="grid gap-3 p-3 md:hidden">{pageData.items.map((item) => <article key={item.id} className="rounded-xl border border-border p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate font-medium">{item.memberName}</h2>{isAdmin && <p className="truncate text-sm text-muted-foreground">{item.clubName}</p>}</div><Badge className={statusTones[item.status]}>{statusLabels[item.status]}</Badge></div><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-xs text-muted-foreground">Périodicité</dt><dd>{item.durationMonths ? `${item.durationMonths} mois` : item.periodicity === 'MONTHLY' ? 'Mensuelle' : 'Annuelle'}</dd></div><div><dt className="text-xs text-muted-foreground">Prix</dt><dd>{money(item.totalPrice)}</dd></div><div><dt className="text-xs text-muted-foreground">Début</dt><dd>{dateLabel(item.startDate)}</dd></div><div><dt className="text-xs text-muted-foreground">Expiration</dt><dd>{dateLabel(item.endDate)}</dd></div></dl><div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-border pt-2"><Button variant="outline" size="sm" onClick={() => void openDetail(item, 'detail')}><Eye aria-hidden="true" /> Consulter</Button><Button variant="outline" size="sm" onClick={() => void openDetail(item, 'edit')}><Pencil aria-hidden="true" /> Modifier</Button><Button variant="destructive" size="sm" disabled={deleteMutation.isPending} onClick={() => setPendingDelete(item)}><Trash2 aria-hidden="true" /> Supprimer</Button></div></article>)}</div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4"><p className="text-sm text-muted-foreground">{pageData.total} abonnement{pageData.total > 1 ? 's' : ''}</p><div className="flex gap-2"><Button variant="outline" size="sm" aria-label="Page précédente" disabled={page <= 1 || query.isFetching} onClick={() => setPage((current) => current - 1)}><ChevronLeft className="size-4" /> Précédent</Button><span className="flex items-center px-2 text-sm text-muted-foreground">{pageData.currentPage} / {pageData.lastPage}</span><Button variant="outline" size="sm" aria-label="Page suivante" disabled={page >= pageData.lastPage || query.isFetching} onClick={() => setPage((current) => current + 1)}>Suivant <ChevronRight className="size-4" /></Button></div></div>
      </>}
    </Card>
    <Dialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open && !deleteMutation.isPending) setPendingDelete(null); }}><DialogContent className="rounded-2xl border-border shadow-overlay sm:max-w-md"><DialogHeader><DialogTitle>Supprimer cet abonnement ?</DialogTitle><DialogDescription>Voulez-vous vraiment supprimer cet abonnement ? Cette action est irréversible.</DialogDescription></DialogHeader>{pendingDelete && <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium text-foreground">{pendingDelete.memberName}</p>}<DialogFooter><Button type="button" variant="outline" disabled={deleteMutation.isPending} onClick={() => setPendingDelete(null)}>Annuler</Button><Button type="button" variant="destructive" disabled={!pendingDelete || deleteMutation.isPending} aria-busy={deleteMutation.isPending} onClick={() => pendingDelete && deleteMutation.mutate(pendingDelete.id)}>{deleteMutation.isPending && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}Supprimer</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !mutation.isPending) { setMode(null); setSelected(null); } }}><DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl border-border shadow-overlay sm:max-w-[min(48rem,calc(100%-2rem))] lg:max-w-[min(64rem,calc(100%-2rem))]"><DialogHeader><DialogTitle>{mode === 'detail' ? 'Fiche abonnement' : mode === 'edit' ? 'Modifier un abonnement' : 'Ajouter un abonnement'}</DialogTitle><DialogDescription>{mode === 'detail' ? 'Détails du contrat et des échéances prévues.' : 'Les échéances saisies sont prévisionnelles; aucun paiement n’est enregistré ici.'}</DialogDescription></DialogHeader>
      {mode === 'detail' ? detailLoading ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">Chargement de la fiche…</p> : detailError || !selected ? <div className="space-y-3"><p role="alert" className="text-sm text-destructive">Impossible de charger la fiche abonnement.</p><Button variant="outline" onClick={() => selected && void openDetail(selected, 'detail')}>Réessayer</Button></div> : <div className="space-y-5"><dl className="grid gap-4 sm:grid-cols-2">{[['Adhérent', selected.memberName], ['Club', selected.clubName], ['Formule', selected.membershipTitle ?? (selected.durationMonths ? `${selected.durationMonths} mois` : selected.periodicity === 'MONTHLY' ? 'Mensuelle' : 'Annuelle')], ['Prix total', money(selected.totalPrice)], ['Date de début', dateLabel(selected.startDate)], ['Date de fin', dateLabel(selected.endDate)]].map(([label, value]) => <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{value ?? '—'}</dd></div>)}</dl><div><p className="mb-2 text-sm font-medium">Statut actuel</p><Badge className={statusTones[selected.status]}>{statusLabels[selected.status]}</Badge></div><section className="space-y-2"><h3 className="font-medium">Échéances prévues</h3>{selected.dueDates.length ? selected.dueDates.map((due) => <div key={due.id ?? due.dueDate} className="flex justify-between gap-4 rounded-lg border border-border p-3 text-sm"><span>{dateLabel(due.dueDate)}</span><span>{money(due.amount)}</span></div>) : <p className="text-sm text-muted-foreground">Aucune échéance prévue.</p>}<p className="text-xs text-muted-foreground">Les échéances affichées ne sont pas des paiements encaissés.</p></section><section className="space-y-2"><h3 className="font-medium">Historique des modifications</h3>{(selected.history ?? []).length ? (selected.history ?? []).map((revision) => <article key={revision.id} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium">Version précédente · {dateLabel(revision.changedAt?.slice(0, 10) ?? null)}{revision.changedBy ? ` · ${revision.changedBy}` : ''}</p><p className="mt-1 text-muted-foreground">{revision.snapshot.membershipTitle ?? (revision.snapshot.durationMonths ? `${revision.snapshot.durationMonths} mois` : revision.snapshot.periodicity === 'MONTHLY' ? 'Mensuelle' : 'Annuelle')} · {money(revision.snapshot.totalPrice)} · {dateLabel(revision.snapshot.startDate)} — {dateLabel(revision.snapshot.endDate)}</p><p className="text-xs text-muted-foreground">Échéancier antérieur :</p><ul className="mt-1 space-y-1">{revision.snapshot.schedule.map((due, index) => <li key={index} className="flex justify-between gap-3 text-xs text-muted-foreground"><span>{dateLabel(due.dueDate)}</span><span>{money(due.amount)}</span></li>)}</ul></article>) : <p className="text-sm text-muted-foreground">Aucune modification enregistrée.</p>}</section><DialogFooter><Button variant="outline" onClick={() => setMode(null)}>Fermer</Button><Button onClick={() => setMode('edit')}><Pencil className="size-4" /> Modifier</Button></DialogFooter></div> : mode ? <SubscriptionForm key={`${mode}-${selected?.id ?? 'new'}`} value={mode === 'edit' ? selected : null} busy={mutation.isPending} isAdmin={isAdmin} clubs={query.data?.clubs ?? []} onCancel={() => setMode(null)} onSave={(input) => mutation.mutate(input)} /> : null}</DialogContent></Dialog>
  </div>;
}
