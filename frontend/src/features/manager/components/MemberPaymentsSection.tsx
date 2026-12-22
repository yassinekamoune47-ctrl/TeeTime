import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, ExternalLink, FileText, LoaderCircle, Paperclip, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getApiErrorMessage } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import type { ClubMember, MemberSubscription } from '../api/clubMembers.api';
import { clubPaymentsApi, type ClubPayment, type PaymentAttachment } from '../api/clubPayments.api';
import { RecordPaymentDialog } from './RecordPaymentDialog';
import { PaymentStatusBadge, SettlementBadge, SettlementBar } from './PaymentBadges';
import { methodLabel, money, shortDate } from './paymentFormat';

const subscriptionStatusLabel: Record<MemberSubscription['status'], string> = {
  UPCOMING: 'À venir',
  ACTIVE: 'Actif',
  EXPIRING_SOON: 'Bientôt expiré',
  EXPIRED: 'Expiré',
};

function useObjectUrl(blob: Blob | null | undefined) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  // Release superseded URLs. Not done in an effect cleanup: StrictMode replays cleanups and would revoke a URL still on screen.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== url) URL.revokeObjectURL(previous.current);
    previous.current = url;
  }, [url]);
  return url;
}

/** The receipt sits on a private disk: it is only fetched once the manager asks for it. */
function AttachmentChip({ paymentId, attachment }: { paymentId: string; attachment: PaymentAttachment }) {
  const [wanted, setWanted] = useState(false);
  const query = useQuery({
    queryKey: ['club-payments', paymentId, 'attachment'],
    queryFn: () => clubPaymentsApi.attachmentBlob(paymentId),
    enabled: wanted,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const url = useObjectUrl(query.data);

  if (!wanted) {
    return (
      <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-xs" onClick={() => setWanted(true)}>
        <Paperclip className="size-3" aria-hidden="true" />
        Voir la pièce jointe
      </Button>
    );
  }
  if (query.isPending) {
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <LoaderCircle className="size-3 motion-safe:animate-spin" aria-hidden="true" />
        Chargement de la pièce jointe…
      </span>
    );
  }
  if (query.isError || !url) {
    return (
      <span role="alert" className="inline-flex items-center gap-1.5 text-xs text-destructive">
        <TriangleAlert className="size-3" aria-hidden="true" />
        Pièce jointe indisponible.
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      {attachment.type === 'image' ? (
        <img src={url} alt={`Reçu ${attachment.name}`} className="h-12 w-20 rounded border border-border object-cover" />
      ) : (
        <FileText className="size-4 text-brand-green" aria-hidden="true" />
      )}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-xs font-medium text-brand-green underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      >
        Ouvrir <ExternalLink className="size-3" aria-hidden="true" />
        <span className="sr-only"> la pièce jointe dans un nouvel onglet</span>
      </a>
    </span>
  );
}

function PaymentRow({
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
    <li className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-serif text-base font-semibold text-brand-green">{money(payment.amount)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {methodLabel(payment.method, payment.methodDetail)}
            {payment.reference ? ` · Réf. ${payment.reference}` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {payment.status === 'PAID'
              ? `Comptabilisé le ${shortDate(payment.paidAt)}`
              : `Saisi le ${shortDate(payment.createdAt)}`}
            {payment.recordedBy ? ` · ${payment.recordedBy}` : ''}
          </p>
        </div>
        <PaymentStatusBadge status={payment.status} />
      </div>
      {payment.notes && <p className="mt-2 text-xs text-muted-foreground">{payment.notes}</p>}
      {(payment.attachment || payment.status === 'PENDING') && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span>{payment.attachment && <AttachmentChip paymentId={payment.id} attachment={payment.attachment} />}</span>
          {payment.status === 'PENDING' && (
            <span className="flex gap-2">
              <Button type="button" size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={onValidate}>
                <Check className="size-3" aria-hidden="true" />
                Valider
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 text-destructive hover:bg-destructive/10"
                aria-label={`Supprimer le brouillon de ${money(payment.amount)}`}
                disabled={busy}
                onClick={onDiscard}
              >
                <Trash2 className="size-3" aria-hidden="true" />
              </Button>
            </span>
          )}
        </div>
      )}
    </li>
  );
}

/** What the adhérent owes, what they have paid, how, and what is still open. */
export function MemberPaymentsSection({ member, onRefresh }: { member: ClubMember; onRefresh: () => void }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const cache = useQueryClient();
  const settlement = member.settlement;
  const subscriptions = member.subscriptions ?? [];

  const afterChange = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['club-payments'] }),
      cache.invalidateQueries({ queryKey: ['club-payment-options'] }),
      cache.invalidateQueries({ queryKey: ['club-members'] }),
      cache.invalidateQueries({ queryKey: ['manager-dashboard'] }),
    ]);
    onRefresh();
  };

  const validate = useMutation({
    mutationFn: (payment: ClubPayment) =>
      clubPaymentsApi.validate(payment.id, {
        ...(payment.method ? { method: payment.method } : {}),
        ...(payment.methodDetail ? { methodDetail: payment.methodDetail } : {}),
        ...(payment.reference ? { reference: payment.reference } : {}),
      }),
    onSuccess: async () => {
      await afterChange();
      toast.success('Paiement comptabilisé.');
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const discard = useMutation({
    mutationFn: (payment: ClubPayment) => clubPaymentsApi.discard(payment.id),
    onSuccess: async () => {
      await afterChange();
      toast.success('Brouillon supprimé.');
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const busy = validate.isPending || discard.isPending;

  return (
    <section aria-labelledby="member-payments-title" className="space-y-4 rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="member-payments-title" className="font-medium text-foreground">
            Paiements
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Ce que l’adhérent doit, ce qu’il a réglé et comment. Un brouillon n’entre dans les comptes qu’après
            validation.
          </p>
        </div>
        <Button type="button" className="gap-2" disabled={subscriptions.length === 0} onClick={() => setDialogOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          Encaisser
        </Button>
      </div>

      {!settlement || settlement.subscriptionCount === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-lg border border-dashed border-border bg-surface px-4 py-8 text-center">
          <Banknote className="size-7 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            Aucun abonnement à régler. Attribuez une formule pour pouvoir encaisser un paiement.
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Solde global</p>
              <SettlementBadge status={settlement.paymentStatus} />
            </div>
            <div className="mt-3">
              <SettlementBar paid={settlement.paidAmount} pending={settlement.pendingAmount} total={settlement.totalPrice} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              {[
                ['Total dû', money(settlement.totalPrice), 'text-foreground'],
                ['Comptabilisé', money(settlement.paidAmount), 'text-success'],
                ['Brouillons', money(settlement.pendingAmount), 'text-warning'],
                ['Reste à payer', money(settlement.remainingAmount), settlement.remainingAmount > 0 ? 'text-destructive' : 'text-success'],
              ].map(([label, value, tone]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className={cn('mt-0.5 font-semibold', tone)}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <ul className="space-y-3">
            {subscriptions.map((subscription) => {
              const payments = subscription.payments ?? [];
              const remaining = subscription.remainingAmount ?? 0;
              return (
                <li key={subscription.id} className="rounded-lg border border-border bg-surface p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {subscription.membershipTitle ?? `Abonnement ${subscription.durationMonths ?? ''} mois`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {shortDate(subscription.startDate)} → {shortDate(subscription.endDate)} ·{' '}
                        {subscriptionStatusLabel[subscription.status]}
                      </p>
                    </div>
                    {subscription.paymentStatus && <SettlementBadge status={subscription.paymentStatus} />}
                  </div>
                  <div className="mt-3">
                    <SettlementBar
                      paid={subscription.paidAmount ?? 0}
                      pending={subscription.pendingAmount ?? 0}
                      total={subscription.totalPrice}
                    />
                  </div>
                  <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      Total {money(subscription.totalPrice)} · Comptabilisé {money(subscription.paidAmount ?? 0)}
                      {(subscription.pendingAmount ?? 0) > 0 ? ` · Brouillon ${money(subscription.pendingAmount ?? 0)}` : ''}
                    </span>
                    <span className={cn('font-semibold', remaining > 0 ? 'text-destructive' : 'text-success')}>
                      {remaining > 0 ? `Reste ${money(remaining)}` : 'Soldé'}
                    </span>
                  </p>
                  {payments.length > 0 && (
                    <ul className="mt-3 space-y-2 border-t border-border pt-3">
                      {payments.map((payment) => (
                        <PaymentRow
                          key={payment.id}
                          payment={payment}
                          busy={busy}
                          onValidate={() => validate.mutate(payment)}
                          onDiscard={() => discard.mutate(payment)}
                        />
                      ))}
                    </ul>
                  )}
                  {payments.length === 0 && (
                    <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
                      Aucun paiement enregistré sur cet abonnement.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <RecordPaymentDialog
        open={dialogOpen}
        onOpenChange={(next) => {
          setDialogOpen(next);
          if (!next) onRefresh();
        }}
        memberId={member.id}
        memberName={member.fullName}
      />
    </section>
  );
}
