import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getApiErrorMessage } from '@/lib/apiError';
import { clubPaymentsApi, type ClubPayment } from '../api/clubPayments.api';
import { clubSubscriptionsApi } from '../api/clubSubscriptions.api';

const money = (value: number) => `${value.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MAD`;
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('fr-MA') : '—';

export default function ClubPaymentsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [subscriptionId, setSubscriptionId] = useState('');
  const [dueDateId, setDueDateId] = useState('NONE');
  const [amount, setAmount] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'PENDING' | 'PAID'>('PENDING');
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['club-payments', search, status, page], queryFn: () => clubPaymentsApi.list({ search, status: status === 'ALL' ? '' : status, page, perPage: 15 }) });
  const subscriptions = useQuery({
    queryKey: ['club-payment-subscriptions'],
    queryFn: () => clubSubscriptionsApi.list({ search: '', periodicity: '', status: '', expiresFrom: '', expiresTo: '', page: 1, perPage: 100 }),
  });
  const selectedSubscription = subscriptions.data?.items.find(item => item.id === subscriptionId);
  const create = useMutation({
    mutationFn: () => clubPaymentsApi.create({ clubSubscriptionId: subscriptionId, ...(dueDateId !== 'NONE' ? { dueDateId } : {}), amount: Number(amount).toFixed(2), status: paymentStatus, ...(method.trim() ? { method: method.trim() } : {}), ...(reference.trim() ? { reference: reference.trim() } : {}) }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['club-payments'] }); void queryClient.invalidateQueries({ queryKey: ['manager-dashboard'] }); toast.success('Paiement enregistré.'); setOpen(false); setSubscriptionId(''); setDueDateId('NONE'); setAmount(''); setPaymentStatus('PENDING'); setMethod(''); setReference(''); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });
  const markPaid = useMutation({
    mutationFn: (payment: ClubPayment) => clubPaymentsApi.markPaid(payment.id, { ...(payment.method ? { method: payment.method } : {}), ...(payment.reference ? { reference: payment.reference } : {}) }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['club-payments'] }); void queryClient.invalidateQueries({ queryKey: ['manager-dashboard'] }); toast.success('Paiement marqué comme encaissé.'); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });
  const result = query.data;

  return <div className="flex flex-col gap-6">
    <WorkspacePageHeader title="Gestion des paiements" description="Suivez les paiements réellement enregistrés pour les abonnements de votre club." actions={<Button className="gap-2" onClick={() => setOpen(true)}><Plus size={16} />Enregistrer un paiement</Button>} />
    <div className="grid gap-4 sm:grid-cols-2"><Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total encaissé</p><p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{money(result?.totals.paid ?? 0)}</p></Card><Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">En attente · non encaissé</p><p className="mt-2 font-serif text-2xl font-semibold text-warning">{money(result?.totals.pending ?? 0)}</p></Card></div>
    <Card className="page-panel space-y-4 p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_220px]"><div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" aria-label="Rechercher un adhérent" placeholder="Rechercher un adhérent" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div><Select value={status} onValueChange={value => { setStatus(value ?? 'ALL'); setPage(1); }}><SelectTrigger aria-label="Filtrer par statut"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">Tous les statuts</SelectItem><SelectItem value="PENDING">En attente</SelectItem><SelectItem value="PAID">Encaissés</SelectItem></SelectContent></Select></div>
      {query.isPending ? <div role="status" className="space-y-3 py-4">{[0,1,2].map(i => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}<span className="sr-only">Chargement des paiements…</span></div>
        : query.isError ? <div className="grid justify-items-center gap-3 py-12 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger les paiements.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw size={15} />Réessayer</Button></div>
        : result?.items.length ? <><div className="space-y-3 md:hidden">{result.items.map(payment => <PaymentCard key={payment.id} payment={payment} onMarkPaid={() => markPaid.mutate(payment)} busy={markPaid.isPending} />)}</div><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-border text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3">Adhérent</th><th className="px-3 py-3">Échéance</th><th className="px-3 py-3">Montant</th><th className="px-3 py-3">Statut</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">Action</th></tr></thead><tbody className="divide-y divide-border">{result.items.map(payment => <tr key={payment.id}><td className="px-3 py-3 font-medium">{payment.memberName}</td><td className="px-3 py-3">{date(payment.dueDate)}</td><td className="px-3 py-3">{money(payment.amount)}</td><td className="px-3 py-3"><PaymentStatus status={payment.status} /></td><td className="px-3 py-3">{date(payment.paidAt)}</td><td className="px-3 py-3">{payment.status === 'PENDING' && <Button size="sm" variant="outline" disabled={markPaid.isPending} onClick={() => markPaid.mutate(payment)}><Check size={14} />Marquer encaissé</Button>}</td></tr>)}</tbody></table></div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm"><span className="text-muted-foreground">{result.pagination.total} paiement(s)</span><div className="flex items-center gap-2"><Button aria-label="Page précédente" variant="outline" size="icon" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></Button><span>{page} / {result.pagination.lastPage}</span><Button aria-label="Page suivante" variant="outline" size="icon" disabled={page >= result.pagination.lastPage} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></Button></div></div></>
        : <div className="grid justify-items-center gap-2 py-14 text-center"><Banknote className="size-9 text-muted-foreground" aria-hidden /><h2 className="font-serif text-lg font-semibold text-brand-green">Aucun paiement</h2><p className="max-w-md text-sm text-muted-foreground">Les paiements ajoutés pour les abonnements de ce club apparaîtront ici.</p></div>}
    </Card>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>Enregistrer un paiement</DialogTitle><DialogDescription>Choisissez un abonnement et indiquez uniquement une somme réelle. Une échéance est une prévision, pas un encaissement.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={event => { event.preventDefault(); if (subscriptionId && Number(amount) > 0) create.mutate(); }}>
      <div className="space-y-2"><Label htmlFor="payment-subscription">Abonnement *</Label><Select value={subscriptionId} onValueChange={id => { if (!id) return; setSubscriptionId(id); setDueDateId('NONE'); }}><SelectTrigger id="payment-subscription" className="w-full"><SelectValue>{(id) => { const item = subscriptions.data?.items.find((subscription) => String(subscription.id) === String(id)); return item ? `${item.memberName} · ${item.startDate} – ${item.endDate}` : subscriptions.isPending ? 'Chargement…' : 'Choisir un abonnement'; }}</SelectValue></SelectTrigger><SelectContent>{(subscriptions.data?.items ?? []).map(item => <SelectItem key={item.id} value={item.id}>{item.memberName} · {item.startDate} – {item.endDate}</SelectItem>)}</SelectContent></Select>{subscriptions.isError && <p role="alert" className="text-xs text-destructive">Impossible de charger les abonnements.</p>}</div>
      {selectedSubscription && <div className="space-y-2"><Label htmlFor="payment-due">Échéance prévue (facultatif)</Label><Select value={dueDateId} onValueChange={value => setDueDateId(value ?? 'NONE')}><SelectTrigger id="payment-due" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NONE">Sans échéance</SelectItem>{selectedSubscription.dueDates.map(due => <SelectItem key={due.id} value={due.id!}>{due.dueDate} · {money(Number(due.amount))} (prévu)</SelectItem>)}</SelectContent></Select></div>}
      <div className="space-y-2"><Label htmlFor="payment-amount">Montant (MAD) *</Label><Input id="payment-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="payment-status">Statut *</Label><Select value={paymentStatus} onValueChange={value => { if (value === 'PENDING' || value === 'PAID') setPaymentStatus(value); }}><SelectTrigger id="payment-status" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="PENDING">En attente (non encaissé)</SelectItem><SelectItem value="PAID">Encaissé</SelectItem></SelectContent></Select></div>
      <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="payment-method">Mode de paiement</Label><Input id="payment-method" maxLength={40} value={method} onChange={event => setMethod(event.target.value)} placeholder="Espèces, carte…" /></div><div className="space-y-2"><Label htmlFor="payment-reference">Référence</Label><Input id="payment-reference" maxLength={120} value={reference} onChange={event => setReference(event.target.value)} /></div></div>
      <DialogFooter><Button type="button" variant="outline" disabled={create.isPending} onClick={() => setOpen(false)}>Annuler</Button><Button type="submit" disabled={create.isPending || !subscriptionId || !(Number(amount) > 0)} aria-busy={create.isPending}>{create.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button></DialogFooter>
    </form></DialogContent></Dialog>
  </div>;
}

function PaymentStatus({ status }: { status: ClubPayment['status'] }) {
  return <Badge className={status === 'PAID' ? 'border-success/30 bg-success-surface text-success' : 'border-warning/30 bg-warning-surface text-warning'}>{status === 'PAID' ? 'Encaissé' : 'En attente · non encaissé'}</Badge>;
}

function PaymentCard({ payment, onMarkPaid, busy }: { payment: ClubPayment; onMarkPaid: () => void; busy: boolean }) {
  return <article className="rounded-xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate font-semibold text-foreground">{payment.memberName}</h3><p className="mt-1 text-xs text-muted-foreground">Échéance : {date(payment.dueDate)}</p></div><PaymentStatus status={payment.status} /></div><div className="mt-3 flex items-center justify-between gap-3"><span className="font-serif text-lg font-semibold text-brand-green">{money(payment.amount)}</span><span className="text-xs text-muted-foreground">{date(payment.paidAt)}</span></div>{payment.status === 'PENDING' && <Button className="mt-3 w-full" variant="outline" disabled={busy} onClick={onMarkPaid}><Check size={14} />Marquer encaissé</Button>}</article>;
}


