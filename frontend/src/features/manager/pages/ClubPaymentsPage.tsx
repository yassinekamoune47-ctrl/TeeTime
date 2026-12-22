import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  Check,
  ChevronLeft,
  ChevronRight,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getApiErrorMessage } from '@/lib/apiError';
import { clubPaymentsApi, type ClubPayment } from '../api/clubPayments.api';
import { RecordPaymentDialog } from '../components/RecordPaymentDialog';
import { PaymentStatusBadge } from '../components/PaymentBadges';
import { methodLabel, money, shortDate } from '../components/paymentFormat';

const statusFilterLabels: Record<string, string> = { ALL: 'Tous les statuts', PENDING: 'Brouillons', PAID: 'Comptabilisés' };

export default function ClubPaymentsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const cache = useQueryClient();

  const query = useQuery({
    queryKey: ['club-payments', search, status, page],
    queryFn: () => clubPaymentsApi.list({ search, status: status === 'ALL' ? '' : status, page, perPage: 15 }),
  });

  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['club-payments'] }),
      cache.invalidateQueries({ queryKey: ['club-payment-options'] }),
      cache.invalidateQueries({ queryKey: ['club-members'] }),
      cache.invalidateQueries({ queryKey: ['manager-dashboard'] }),
    ]);
  };

  const validate = useMutation({
    mutationFn: (payment: ClubPayment) =>
      clubPaymentsApi.validate(payment.id, {
        ...(payment.method ? { method: payment.method } : {}),
        ...(payment.methodDetail ? { methodDetail: payment.methodDetail } : {}),
        ...(payment.reference ? { reference: payment.reference } : {}),
      }),
    onSuccess: async () => {
      await refresh();
      toast.success('Paiement comptabilisé.');
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const discard = useMutation({
    mutationFn: (payment: ClubPayment) => clubPaymentsApi.discard(payment.id),
    onSuccess: async () => {
      await refresh();
      toast.success('Brouillon supprimé.');
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const busy = validate.isPending || discard.isPending;
  const result = query.data;

  return (
    <div className="flex flex-col gap-6">
      <WorkspacePageHeader
        title="Gestion des paiements"
        description="Encaissez les abonnements de votre club : chaque paiement est saisi en brouillon, puis comptabilisé après validation."
        actions={
          <Button className="gap-2" onClick={() => setOpen(true)}>
            <Plus size={16} />
            Encaisser un paiement
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total comptabilisé</p>
          <p className="mt-2 font-serif text-2xl font-semibold text-brand-green">{money(result?.totals.paid ?? 0)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Brouillons · en attente de validation
          </p>
          <p className="mt-2 font-serif text-2xl font-semibold text-warning">{money(result?.totals.pending ?? 0)}</p>
        </Card>
      </div>

      <Card className="page-panel space-y-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              className="pl-9"
              aria-label="Rechercher un adhérent, une CIN ou une référence"
              placeholder="Adhérent, CIN ou référence"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value ?? 'ALL');
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="Filtrer par statut">
              <SelectValue>{(value) => statusFilterLabels[String(value)] ?? statusFilterLabels.ALL}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Tous les statuts</SelectItem>
              <SelectItem value="PENDING">Brouillons</SelectItem>
              <SelectItem value="PAID">Comptabilisés</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {query.isPending ? (
          <div role="status" className="space-y-3 py-4">
            {[0, 1, 2].map((index) => (
              <div key={index} className="h-12 animate-pulse rounded-lg bg-muted" />
            ))}
            <span className="sr-only">Chargement des paiements…</span>
          </div>
        ) : query.isError ? (
          <div className="grid justify-items-center gap-3 py-12 text-center">
            <p role="alert" className="text-sm text-destructive">
              Impossible de charger les paiements.
            </p>
            <Button variant="outline" onClick={() => void query.refetch()}>
              <RefreshCw size={15} />
              Réessayer
            </Button>
          </div>
        ) : result?.items.length ? (
          <>
            <div className="space-y-3 md:hidden">
              {result.items.map((payment) => (
                <PaymentCard
                  key={payment.id}
                  payment={payment}
                  busy={busy}
                  onValidate={() => validate.mutate(payment)}
                  onDiscard={() => discard.mutate(payment)}
                />
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-3">Adhérent</th>
                    <th scope="col" className="px-3 py-3">Abonnement</th>
                    <th scope="col" className="px-3 py-3">Montant</th>
                    <th scope="col" className="px-3 py-3">Moyen</th>
                    <th scope="col" className="px-3 py-3">Statut</th>
                    <th scope="col" className="px-3 py-3">Date</th>
                    <th scope="col" className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.items.map((payment) => (
                    <tr key={payment.id}>
                      <td className="px-3 py-3 font-medium">{payment.memberName}</td>
                      <td className="px-3 py-3 text-muted-foreground">{payment.subscriptionTitle ?? '—'}</td>
                      <td className="px-3 py-3 font-semibold text-brand-green">{money(payment.amount)}</td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1.5">
                          {methodLabel(payment.method, payment.methodDetail)}
                          {payment.attachment && (
                            <Paperclip size={13} className="text-muted-foreground" aria-label="Pièce jointe" />
                          )}
                        </span>
                        {payment.reference && (
                          <span className="block text-xs text-muted-foreground">Réf. {payment.reference}</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <PaymentStatusBadge status={payment.status} />
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">
                        {shortDate(payment.paidAt ?? payment.createdAt)}
                      </td>
                      <td className="px-3 py-3">
                        {payment.status === 'PENDING' && (
                          <div className="flex justify-end gap-2">
                            <Button size="sm" disabled={busy} onClick={() => validate.mutate(payment)}>
                              <Check size={14} />
                              Valider
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8 text-destructive hover:bg-destructive/10"
                              aria-label={`Supprimer le brouillon de ${payment.memberName}`}
                              disabled={busy}
                              onClick={() => discard.mutate(payment)}
                            >
                              <Trash2 size={14} />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">{result.pagination.total} paiement(s)</span>
              <div className="flex items-center gap-2">
                <Button
                  aria-label="Page précédente"
                  variant="outline"
                  size="icon"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft size={16} />
                </Button>
                <span>
                  {page} / {result.pagination.lastPage}
                </span>
                <Button
                  aria-label="Page suivante"
                  variant="outline"
                  size="icon"
                  disabled={page >= result.pagination.lastPage}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="grid justify-items-center gap-2 py-14 text-center">
            <Banknote className="size-9 text-muted-foreground" aria-hidden />
            <h2 className="font-serif text-lg font-semibold text-brand-green">
              {search || status !== 'ALL' ? 'Aucun paiement ne correspond' : 'Aucun paiement'}
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              {search || status !== 'ALL'
                ? 'Modifiez la recherche ou le filtre de statut pour élargir les résultats.'
                : 'Les paiements encaissés pour les abonnements de ce club apparaîtront ici.'}
            </p>
            {!search && status === 'ALL' && (
              <Button className="mt-2 gap-2" onClick={() => setOpen(true)}>
                <Plus size={16} />
                Encaisser un paiement
              </Button>
            )}
          </div>
        )}
      </Card>

      <RecordPaymentDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

function PaymentCard({
  payment,
  busy,
  onValidate,
  onDiscard,
}: {
  payment: ClubPayment;
  busy: boolean;
  onValidate: () => void;
  onDiscard: () => void;
}) {
  return (
    <article className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-foreground">{payment.memberName}</h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">{payment.subscriptionTitle ?? 'Abonnement'}</p>
        </div>
        <PaymentStatusBadge status={payment.status} />
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <span className="font-serif text-lg font-semibold text-brand-green">{money(payment.amount)}</span>
        <span className="text-xs text-muted-foreground">{shortDate(payment.paidAt ?? payment.createdAt)}</span>
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        {methodLabel(payment.method, payment.methodDetail)}
        {payment.reference ? ` · Réf. ${payment.reference}` : ''}
        {payment.attachment && <Paperclip size={12} aria-label="Pièce jointe" />}
      </p>
      {payment.status === 'PENDING' && (
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" disabled={busy} onClick={onValidate}>
            <Check size={14} />
            Valider
          </Button>
          <Button
            variant="outline"
            className="text-destructive"
            aria-label={`Supprimer le brouillon de ${payment.memberName}`}
            disabled={busy}
            onClick={onDiscard}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      )}
    </article>
  );
}
