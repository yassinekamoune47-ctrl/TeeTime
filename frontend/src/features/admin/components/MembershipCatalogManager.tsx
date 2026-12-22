import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, LoaderCircle, Pencil, Plus, Power, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/api/apiConfig';
import { useAuthStore } from '@/features/auth/store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getApiErrorMessage } from '@/lib/apiError';

type Offer = { id: string; title: string; description: string; price: number; durationMonths: number; status: 'ACTIVE' | 'SUSPENDED'; club: { id: string; name: string } | null };
type Club = { id: string; name: string };
type CatalogResponse = { data: Offer[]; clubs: Club[] };
type Draft = { id?: string; clubId: string; title: string; description: string; price: string; durationMonths: string; status: Offer['status'] };
/** Always offered; a club may also add any other duration from 1 to 60 months. */
const defaultDurations = [1, 3, 6, 12, 24];
const DURATION_MIN = 1;
const DURATION_MAX = 60;
const durationLabel = (months: number) => months === 12 ? '1 an (12 mois)' : months === 24 ? '2 ans (24 mois)' : `${months} mois`;
const initialDraft = (clubId: string, months: number | ''): Draft => ({ clubId, title: months === '' ? '' : `Abonnement ${durationLabel(months)}`, description: '', price: '', durationMonths: months === '' ? '' : String(months), status: 'ACTIVE' });
const money = (value: number) => `${new Intl.NumberFormat('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} MAD`;

/** Unconfigured duration: the price is typed straight into the card's price slot. */
function InlineActivate({ months, busy, onActivate, onMore }: { months: number; busy: boolean; onActivate: (price: string) => void; onMore: () => void }) {
  const [price, setPrice] = useState('');
  const inputId = `activate-price-${months}`;
  return <form className="flex flex-1 flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (price.trim()) onActivate(price); }}>
    <div className="flex flex-1 flex-col justify-center gap-1">
      <Label htmlFor={inputId} className="sr-only">Prix de la formule {months} mois, en MAD</Label>
      <div className="flex items-baseline gap-2">
        <Input id={inputId} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={price} onChange={(event) => setPrice(event.target.value)}
          className="no-spinner h-auto w-36 rounded-none border-0 border-b-2 border-dashed border-input bg-transparent px-0 py-1 font-serif !text-3xl font-semibold text-brand-green shadow-none placeholder:text-muted-foreground/40 focus-visible:border-primary focus-visible:border-solid focus-visible:ring-0" />
        <span className="font-serif text-3xl font-semibold text-muted-foreground">MAD</span>
      </div>
      {price.trim()
        ? <p className="text-sm text-muted-foreground">Tarif prêt : activez la formule pour la proposer aux adhérents.</p>
        : <p className="text-sm font-medium text-destructive">Durée non activée : aucun tarif n’est proposé aux adhérents.</p>}
    </div>
    <div className="mt-auto space-y-2 border-t border-border pt-3">
      <Button type="submit" className="w-full" disabled={busy || !price.trim()}>{busy ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Power aria-hidden="true" />} Activer pour utiliser</Button>
      <button type="button" onClick={onMore} className="block w-full text-center text-xs font-medium text-brand-green underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Ajouter un nom et une description</button>
    </div>
  </form>;
}

export default function MembershipCatalogManager() {
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN');
  const canManageCatalog = useAuthStore((state) => state.user?.role === 'MANAGER');
  const cache = useQueryClient();
  const [selectedClubId, setSelectedClubId] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const catalog = useQuery({
    queryKey: ['membership-catalog'],
    queryFn: () => api.get<CatalogResponse>('/membership-catalog').then((response) => response.data),
  });
  const clubs = catalog.data?.clubs ?? [];
  const activeClubId = isAdmin ? selectedClubId : clubs[0]?.id ?? '';
  const selectedClub = clubs.find((club) => club.id === activeClubId);
  const clubOffers = (catalog.data?.data ?? []).filter((offer) => offer.club?.id === activeClubId);
  // The five standard durations, plus any extra duration this club has already created.
  // Active formulas first, then deactivated ones, then durations with no price; by duration inside each group.
  const slotRank = (months: number) => {
    const offer = clubOffers.find((item) => item.durationMonths === months);
    return offer ? (offer.status === 'ACTIVE' ? 0 : 1) : 2;
  };
  const durationSlots = [...new Set([...defaultDurations, ...clubOffers.map((offer) => offer.durationMonths)])]
    .sort((a, b) => slotRank(a) - slotRank(b) || a - b);
  const save = useMutation({
    mutationFn: (data: Draft) => data.id
      ? api.patch('/memberships/update', { id: data.id, title: data.title, description: data.description, price: Number(data.price), durationMonths: Number(data.durationMonths), status: data.status })
      : api.post('/memberships/add', { title: data.title, description: data.description, price: Number(data.price), durationMonths: Number(data.durationMonths) }),
    onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['membership-catalog'] }); await cache.invalidateQueries({ queryKey: ['memberships'] }); await cache.invalidateQueries({ queryKey: ['club-subscription-formulas'] }); setDraft(null); toast.success('Formule enregistrée.'); },
    onError: (error) => toast.error(getApiErrorMessage(error, 'Impossible d’enregistrer la formule.')),
  });
  const toggleStatus = useMutation({
    mutationFn: (offer: Offer) => api.patch('/memberships/update', { id: offer.id, status: offer.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }),
    onSuccess: async () => { await cache.invalidateQueries({ queryKey: ['membership-catalog'] }); await cache.invalidateQueries({ queryKey: ['memberships'] }); await cache.invalidateQueries({ queryKey: ['club-subscription-formulas'] }); toast.success('Statut de la formule mis à jour.'); },
    onError: (error) => toast.error(getApiErrorMessage(error, 'Impossible de modifier le statut.')),
  });

  return <section className="space-y-5">
    <header className="flex flex-col gap-4 rounded-2xl border border-forest bg-forest p-5 text-on-forest shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-7">
      <div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-highlight">{canManageCatalog ? 'Gestion du club' : 'Supervision Teepal'}</p><h1 className="font-serif text-3xl font-semibold tracking-tight text-on-forest sm:text-4xl">Catalogue des abonnements</h1><p className="mt-2 max-w-2xl text-sm text-on-forest-muted">{canManageCatalog ? 'Configurez indépendamment les tarifs de votre club. Les contrats existants conservent leur prix historique.' : 'Consultez les formules et tarifs configurés par les responsables de chaque club.'}</p></div>
      {isAdmin && <div className="w-full sm:w-64"><Label htmlFor="catalog-club">Club à consulter</Label><Select value={selectedClubId} onValueChange={(id) => { if (id) setSelectedClubId(id); }}><SelectTrigger id="catalog-club" className="mt-2 w-full"><SelectValue>{(id) => id ? clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible' : 'Choisir un club'}</SelectValue></SelectTrigger><SelectContent>{clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select></div>}
    </header>
    {catalog.isPending ? <Card className="flex min-h-48 items-center justify-center gap-2 p-6 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Chargement du catalogue…</Card> : catalog.isError ? <Card className="flex flex-col items-center gap-3 p-8 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger le catalogue de ce club.</p><Button variant="outline" onClick={() => void catalog.refetch()}><RefreshCw aria-hidden="true" /> Réessayer</Button></Card> : !selectedClub ? <Card className="p-6 text-sm text-muted-foreground">Choisissez un club pour afficher et configurer ses formules.</Card> : <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-foreground">{selectedClub.name}</h2><p className="text-sm text-muted-foreground">Une formule par durée, de {DURATION_MIN} à {DURATION_MAX} mois. Les formules désactivées ne sont pas proposées aux adhérents.</p></div>
        {canManageCatalog && <Button onClick={() => setDraft(initialDraft(activeClubId, ''))}><Plus aria-hidden="true" /> Ajouter une durée</Button>}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {durationSlots.map((months) => {
          const offer = clubOffers.find((item) => item.durationMonths === months);
          return <Card key={months} className="flex min-h-56 flex-col gap-3 rounded-2xl border-border p-5 shadow-panel">
            <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-brand-green">Formule</p><h3 className="mt-1 font-serif text-xl font-semibold text-foreground">{offer?.title ?? durationLabel(months)}</h3></div>{offer && <Badge className={offer.status === 'ACTIVE' ? 'border-success/30 bg-success-surface text-success' : 'border-border bg-muted text-muted-foreground'}>{offer.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>}</div>
            <p className="text-sm text-muted-foreground">Durée : {months} mois</p>
            {offer ? <>
              <p className={`font-serif text-3xl font-semibold ${offer.status === 'ACTIVE' ? 'text-brand-green' : 'text-muted-foreground'}`}>{money(offer.price)}</p>
              <p className="min-h-10 flex-1 text-sm text-muted-foreground">{offer.description || 'Aucune description renseignée.'}</p>
              <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-3">{canManageCatalog ? <><Button variant="outline" className="flex-1" onClick={() => setDraft({ id: offer.id, clubId: activeClubId, title: offer.title, description: offer.description, price: String(offer.price), durationMonths: String(offer.durationMonths), status: offer.status })}><Pencil aria-hidden="true" /> Modifier</Button><Button variant="outline" className="flex-1" disabled={toggleStatus.isPending} onClick={() => toggleStatus.mutate(offer)}><Power aria-hidden="true" /> {offer.status === 'ACTIVE' ? 'Désactiver' : 'Activer'}</Button></> : <p className="w-full pt-2 text-xs text-muted-foreground">Consultation seule · gestion assurée par le responsable du club.</p>}</div>
            </> : canManageCatalog
              ? <InlineActivate months={months} busy={save.isPending} onMore={() => setDraft(initialDraft(activeClubId, months))} onActivate={(price) => save.mutate({ ...initialDraft(activeClubId, months), price })} />
              : <div className="flex flex-1 flex-col justify-center gap-1"><p className="font-serif text-3xl font-semibold text-muted-foreground/50">— MAD</p><p className="text-sm font-medium text-destructive">Durée non activée : aucun tarif n’est proposé aux adhérents.</p></div>}
          </Card>;
        })}
      </div>
    </>}

    <Dialog open={canManageCatalog && draft !== null} onOpenChange={(open) => { if (!open && !save.isPending) setDraft(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{draft?.id ? 'Modifier la formule' : 'Activer une formule'}</DialogTitle><DialogDescription>{selectedClub?.name ?? 'Club'} · Le prix est lu dans le catalogue au moment d’une nouvelle souscription.</DialogDescription></DialogHeader>{draft && <form id="membership-catalog-form" className="space-y-4" onSubmit={(event) => { event.preventDefault(); save.mutate(draft); }}>
      <div className="space-y-2"><Label htmlFor="offer-title">Nom de la formule</Label><Input id="offer-title" required maxLength={255} placeholder="Ex. Abonnement 9 mois" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="offer-duration">Durée (en mois)</Label><Input id="offer-duration" type="number" inputMode="numeric" min={DURATION_MIN} max={DURATION_MAX} step="1" required placeholder="Ex. 9" value={draft.durationMonths} onChange={(event) => setDraft({ ...draft, durationMonths: event.target.value })} aria-describedby="offer-duration-hint" /><p id="offer-duration-hint" className="text-xs text-muted-foreground">De {DURATION_MIN} à {DURATION_MAX} mois, une seule formule par durée.</p></div>
        <div className="space-y-2"><Label htmlFor="offer-price">Prix (en MAD)</Label><Input id="offer-price" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="Ex. 4500" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} aria-describedby="offer-price-hint" /><p id="offer-price-hint" className="text-xs text-muted-foreground">Montant en dirhams (MAD), toutes taxes comprises.</p></div>
      </div>
      <div className="space-y-2"><Label htmlFor="offer-description">Description</Label><Textarea id="offer-description" rows={3} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></div>
      {draft.id && <div className="space-y-2"><Label htmlFor="offer-status">Statut</Label><Select value={draft.status} onValueChange={(value) => value && setDraft({ ...draft, status: value as Offer['status'] })}><SelectTrigger id="offer-status" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="SUSPENDED">Inactive</SelectItem></SelectContent></Select></div>}
    </form>}<DialogFooter><Button variant="outline" disabled={save.isPending} onClick={() => setDraft(null)}>Annuler</Button><Button type="submit" form="membership-catalog-form" disabled={save.isPending || !draft?.title.trim() || !draft?.price || !draft?.durationMonths}>{save.isPending ? 'Enregistrement…' : <><Check aria-hidden="true" /> Enregistrer</>}</Button></DialogFooter></DialogContent></Dialog>
  </section>;
}
