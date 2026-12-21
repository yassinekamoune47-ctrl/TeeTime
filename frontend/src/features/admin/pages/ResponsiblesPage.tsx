import { useEffect, useMemo, useState } from 'react';
import {
  Building2, ChevronLeft, ChevronRight, KeyRound, Mail, Pencil, Phone,
  Plus, RefreshCw, Search, ShieldCheck, ShieldOff, UserCog, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { useResponsibles } from '@/features/admin/hooks/useResponsibles.ts';
import ResponsibleDialog from '@/features/admin/components/ResponsibleDialog.tsx';
import type { Responsible, ResponsibleStatus } from '@/features/admin/types/responsible.types.ts';

type StatusFilter = ResponsibleStatus | '';
type DialogState = { mode: 'create' } | { mode: 'edit'; responsible: Responsible } | null;

function initials(responsible: Responsible) {
  return `${responsible.firstName?.[0] ?? ''}${responsible.lastName?.[0] ?? ''}`.toUpperCase() || 'R';
}

function StatusBadge({ status }: { status: ResponsibleStatus }) {
  const active = status === 'ACTIVE';
  return (
    <Badge variant="outline" className={`w-fit gap-1.5 border text-xs ${active
      ? 'border-secondary bg-secondary/15 text-brand-green'
      : 'border-danger-action/40 bg-danger-action/10 text-destructive'}`}>
      {active ? <ShieldCheck size={13} /> : <ShieldOff size={13} />}
      {active ? 'Actif' : 'Inactif'}
    </Badge>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Chargement des responsables">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex h-16 animate-pulse items-center gap-4 rounded-xl border border-border bg-card px-4">
          <div className="size-10 rounded-full bg-muted" />
          <div className="h-3 w-40 rounded bg-muted" />
          <div className="ml-auto h-3 w-24 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export default function ResponsiblesPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('');
  const [clubId, setClubId] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<DialogState>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo(() => ({
    search: debouncedSearch,
    status,
    clubId,
    page,
    perPage: 20,
  }), [debouncedSearch, status, clubId, page]);

  const { data, isLoading, isFetching, isError, refetch } = useResponsibles(filters);
  const responsibles = data?.items ?? [];
  const clubs = data?.clubs ?? [];
  const pagination = data?.pagination;
  const hasFilters = Boolean(debouncedSearch || status || clubId);

  const resetFilters = () => {
    setSearch(''); setStatus(''); setClubId(''); setPage(1);
  };

  const header = (
    <WorkspacePageHeader
      title="Gestion des responsables"
      description="Créez les responsables de club, affectez chacun à un seul club et gérez leurs accès."
      actions={
        <Button onClick={() => setDialog({ mode: 'create' })} className="gap-2">
          <Plus size={16} /> Nouveau responsable
        </Button>
      }
    />
  );

  const filterBar = (
    <Card className="p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_220px_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="responsible-search">Recherche</Label>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input id="responsible-search" className="pl-9" placeholder="Nom, prénom ou e-mail" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="responsible-status-filter">Statut</Label>
          <Select value={status} onValueChange={(value) => { setStatus((value ?? '') as StatusFilter); setPage(1); }}>
            <SelectTrigger id="responsible-status-filter" className="w-full border-border"><SelectValue placeholder="Tous les statuts" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Tous les statuts</SelectItem>
              <SelectItem value="ACTIVE">Actif</SelectItem>
              <SelectItem value="SUSPENDED">Inactif</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="responsible-club-filter">Club</Label>
          <Select value={clubId} onValueChange={(value) => { setClubId(value ?? ''); setPage(1); }}>
            <SelectTrigger id="responsible-club-filter" className="w-full border-border"><SelectValue>{(id) => !id ? 'Tous les clubs' : clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible'}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Tous les clubs</SelectItem>
              {clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2">
          <Button type="button" variant="outline" onClick={() => void refetch()} disabled={isFetching} aria-busy={isFetching} className="gap-2">
            <RefreshCw size={15} className={isFetching ? 'animate-spin motion-reduce:animate-none' : ''} /> Actualiser
          </Button>
          {hasFilters && <Button type="button" variant="ghost" onClick={resetFilters}>Effacer</Button>}
        </div>
      </div>
    </Card>
  );

  let content;
  if (isLoading) {
    content = <TableSkeleton />;
  } else if (isError) {
    content = (
      <Card className="p-8 text-center">
        <p className="text-sm text-muted-foreground">Impossible de charger les responsables.</p>
        <Button variant="outline" className="mt-4 gap-2" onClick={() => void refetch()}><RefreshCw size={15} /> Réessayer</Button>
      </Card>
    );
  } else if (responsibles.length === 0) {
    content = (
      <Card className="p-10 text-center">
        <UserCog size={30} className="mx-auto text-primary" />
        <p className="mt-3 font-serif text-lg font-semibold text-brand-green">Aucun responsable trouvé</p>
        <p className="mt-1 text-sm text-muted-foreground">{hasFilters ? 'Modifiez les filtres pour élargir la recherche.' : 'Créez le premier responsable de club.'}</p>
        <Button className="mt-5 gap-2" onClick={() => hasFilters ? resetFilters() : setDialog({ mode: 'create' })}>
          {hasFilters ? 'Effacer les filtres' : <><Plus size={16} /> Créer un responsable</>}
        </Button>
      </Card>
    );
  } else {
    content = (
      <>
        {/* Mobile / tablet cards */}
        <div className="grid gap-3 lg:hidden">
          {responsibles.map((responsible) => (
            <Card key={responsible.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3">
                <Avatar className="border border-border">
                  <AvatarImage src={responsible.club?.logoURL} alt="" />
                  <AvatarFallback className="bg-primary/15 text-xs font-bold text-primary">{initials(responsible)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-base font-semibold text-brand-green">{responsible.firstName} {responsible.lastName}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground"><Mail size={12} /> {responsible.email}</p>
                </div>
                <StatusBadge status={responsible.status} />
              </div>
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Building2 size={14} className="text-primary" />
                <span className="truncate">{responsible.club?.name ?? 'Aucun club affecté'}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDialog({ mode: 'edit', responsible })}><Pencil size={13} /> Gérer</Button>
                {responsible.phoneNumber && <a href={`tel:${responsible.phoneNumber}`} className="inline-flex h-7 items-center gap-1.5 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] font-medium text-foreground hover:bg-muted"><Phone size={13} /> Appeler</a>}
              </div>
            </Card>
          ))}
        </div>

        {/* Desktop table */}
        <Card className="hidden overflow-hidden lg:block">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Responsable</th>
                  <th scope="col" className="px-4 py-3 font-medium">Club affecté</th>
                  <th scope="col" className="px-4 py-3 font-medium">Contact</th>
                  <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {responsibles.map((responsible) => (
                  <tr key={responsible.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-9 border border-border">
                          <AvatarImage src={responsible.club?.logoURL} alt="" />
                          <AvatarFallback className="bg-primary/15 text-xs font-bold text-primary">{initials(responsible)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-brand-green">{responsible.firstName} {responsible.lastName}</p>
                          <p className="text-xs text-muted-foreground">Inscrit le {responsible.registerAt ? new Date(responsible.registerAt).toLocaleDateString('fr-MA') : '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2 text-muted-foreground"><Building2 size={14} className="text-primary" /> {responsible.club?.name ?? '—'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5"><Mail size={13} /> {responsible.email}</span>
                        {responsible.phoneNumber && <span className="flex items-center gap-1.5"><Phone size={13} /> {responsible.phoneNumber}</span>}
                      </span>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={responsible.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDialog({ mode: 'edit', responsible })}>
                        <Pencil size={13} /> Gérer
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </>
    );
  }

  const paginationBar = pagination && pagination.lastPage > 1 && (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>{pagination.total} responsable{pagination.total > 1 ? 's' : ''} · page {pagination.currentPage} sur {pagination.lastPage}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 1 || isFetching} onClick={() => setPage((current) => Math.max(1, current - 1))} className="gap-1"><ChevronLeft size={14} /> Précédent</Button>
        <Button size="sm" variant="outline" disabled={page >= pagination.lastPage || isFetching} onClick={() => setPage((current) => current + 1)} className="gap-1">Suivant <ChevronRight size={14} /></Button>
      </div>
    </div>
  );

  const summary = data && (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Card className="p-4"><Users size={16} className="text-primary" /><p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{pagination?.total ?? responsibles.length}</p><p className="text-xs text-muted-foreground">Responsables</p></Card>
      <Card className="p-4"><ShieldCheck size={16} className="text-secondary" /><p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{responsibles.filter((item) => item.status === 'ACTIVE').length}</p><p className="text-xs text-muted-foreground">Actifs sur cette page</p></Card>
      <Card className="p-4"><ShieldOff size={16} className="text-destructive" /><p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{responsibles.filter((item) => item.status === 'SUSPENDED').length}</p><p className="text-xs text-muted-foreground">Inactifs sur cette page</p></Card>
      <Card className="p-4"><KeyRound size={16} className="text-primary" /><p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{clubs.length}</p><p className="text-xs text-muted-foreground">Clubs disponibles</p></Card>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {header}
      {summary}
      {filterBar}
      {content}
      {paginationBar}
      <ResponsibleDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null); }}
        mode={dialog?.mode ?? 'create'}
        responsible={dialog?.mode === 'edit' ? dialog.responsible : null}
        clubs={clubs}
      />
    </div>
  );
}

