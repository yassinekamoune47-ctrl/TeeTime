import { useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, FileText, Paperclip, RefreshCw, Search, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useDebouncedSearch } from '@/hooks/useDebouncedSearch';
import { getApiErrorMessage } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  clubPaymentsApi,
  type PayableMember,
  type PayableSubscription,
  type PaymentMethod,
} from '../api/clubPayments.api';
import { SettlementBadge, SettlementBar } from './PaymentBadges';
import { money, shortDate } from './paymentFormat';

const panel = 'rounded-xl border border-border bg-muted/20 p-4 sm:p-5';
const sectionTitle = 'font-serif text-sm font-semibold text-brand-ink';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selects an adhérent, e.g. when opened from their fiche. */
  memberId?: string;
  memberName?: string;
}

export function RecordPaymentDialog({ open, onOpenChange, memberId, memberName }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[min(48rem,calc(100%-2rem))] lg:max-w-[min(64rem,calc(100%-2rem))]">
        {/* Mounted only while open, so every entry starts from a clean form. */}
        {open && <PaymentForm onOpenChange={onOpenChange} memberId={memberId} memberName={memberName} />}
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({ onOpenChange, memberId, memberName }: Omit<Props, 'open'>) {
  const ids = useId();
  const cache = useQueryClient();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedSearch(search);
  const [selectedMemberId, setSelectedMemberId] = useState(memberId ?? '');
  const [subscriptionId, setSubscriptionId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod | ''>('');
  const [methodDetail, setMethodDetail] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const options = useQuery({
    queryKey: ['club-payment-options', memberId ?? '', debounced],
    queryFn: () => (memberId ? clubPaymentsApi.optionsForMember(memberId) : clubPaymentsApi.options(debounced)),
  });

  const members = useMemo(() => options.data ?? [], [options.data]);
  const member: PayableMember | undefined = members.find((item) => item.id === selectedMemberId);
  const subscriptions = useMemo(() => member?.subscriptions ?? [], [member]);
  // With a single subscription left to settle, that one is the choice: derived, never stored.
  const unsettledOnly = subscriptions.filter((item) => item.remainingAmount > 0);
  const effectiveSubscriptionId =
    subscriptionId || (unsettledOnly.length === 1 ? unsettledOnly[0].id : '');
  const subscription: PayableSubscription | undefined = subscriptions.find((item) => item.id === effectiveSubscriptionId);

  const remaining = subscription?.remainingAmount ?? 0;
  const typed = Number(amount.replace(',', '.'));
  const amountValid = Number.isFinite(typed) && typed > 0;
  const overLimit = amountValid && subscription ? typed > remaining + 0.005 : false;
  const methodDetailMissing = method === 'AUTRE' && !methodDetail.trim();
  const canSubmit = Boolean(subscription) && amountValid && !overLimit && !methodDetailMissing && !attachmentError;

  const create = useMutation({
    mutationFn: () =>
      clubPaymentsApi.create({
        clubSubscriptionId: effectiveSubscriptionId,
        amount: typed.toFixed(2),
        ...(method ? { method } : {}),
        ...(method === 'AUTRE' && methodDetail.trim() ? { methodDetail: methodDetail.trim() } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        attachment,
      }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['club-payments'] }),
        cache.invalidateQueries({ queryKey: ['club-payment-options'] }),
        cache.invalidateQueries({ queryKey: ['club-members'] }),
        cache.invalidateQueries({ queryKey: ['club-subscriptions'] }),
        cache.invalidateQueries({ queryKey: ['manager-dashboard'] }),
      ]);
      toast.success('Paiement enregistré en brouillon. Validez-le pour le comptabiliser.');
      onOpenChange(false);
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const pickFile = (file: File | null) => {
    if (!file) {
      setAttachment(null);
      setAttachmentError(null);
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setAttachment(null);
      setAttachmentError('La pièce jointe ne doit pas dépasser 5 Mo.');
      return;
    }
    setAttachment(file);
    setAttachmentError(null);
  };

  const memberList = useMemo(
    () => (memberId ? members.filter((item) => item.id === memberId) : members),
    [memberId, members],
  );

  return (
    <>
        <DialogHeader>
          <DialogTitle>Encaisser un paiement</DialogTitle>
          <DialogDescription>
            Choisissez l’adhérent et l’abonnement concerné, puis saisissez le montant du paiement. Le paiement est créé en
            brouillon : il ne sera comptabilisé qu’après validation.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit && !create.isPending) create.mutate();
          }}
        >
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4">
              <section aria-labelledby={`${ids}-member`} className={panel}>
                <h3 id={`${ids}-member`} className={sectionTitle}>
                  Adhérent
                </h3>
                {memberId ? (
                  <p className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium">
                    <UserRound size={15} className="text-brand-green" aria-hidden />
                    {memberName ?? member?.fullName ?? 'Adhérent sélectionné'}
                  </p>
                ) : (
                  <>
                    <div className="relative mt-3">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <Input
                        className="pl-9"
                        aria-label="Rechercher un adhérent par nom ou CIN"
                        placeholder="Nom, prénom ou CIN…"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </div>
                    <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-border bg-surface">
                      {options.isPending ? (
                        <div role="status" className="space-y-2 p-2">
                          {[0, 1, 2].map((index) => (
                            <div key={index} className="h-10 animate-pulse rounded-md bg-muted" />
                          ))}
                          <span className="sr-only">Chargement des adhérents…</span>
                        </div>
                      ) : options.isError ? (
                        <div className="grid justify-items-center gap-2 p-5 text-center">
                          <p role="alert" className="text-xs text-destructive">
                            Impossible de charger les adhérents.
                          </p>
                          <Button type="button" size="sm" variant="outline" onClick={() => void options.refetch()}>
                            <RefreshCw size={14} />
                            Réessayer
                          </Button>
                        </div>
                      ) : memberList.length === 0 ? (
                        <p className="p-5 text-center text-xs text-muted-foreground">
                          {debounced ? `Aucun adhérent ne correspond à « ${debounced} ».` : 'Aucun adhérent dans ce club.'}
                        </p>
                      ) : (
                        <ul className="divide-y divide-border">
                          {memberList.map((item) => {
                            const unsettled = item.subscriptions.filter((entry) => entry.remainingAmount > 0);
                            const selected = item.id === selectedMemberId;
                            return (
                              <li key={item.id}>
                                <button
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => {
                                    setSelectedMemberId(item.id);
                                    setSubscriptionId('');
                                  }}
                                  className={cn(
                                    'flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm motion-safe:transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                                    selected && 'bg-action-muted',
                                  )}
                                >
                                  <span className="min-w-0">
                                    <span className="block truncate font-medium">{item.fullName}</span>
                                    <span className="block truncate text-xs text-muted-foreground">
                                      {item.cinNumber ? `CIN ${item.cinNumber} · ` : ''}
                                      {item.subscriptions.length === 0
                                        ? 'Aucun abonnement'
                                        : unsettled.length === 0
                                          ? 'Tout est réglé'
                                          : `${unsettled.length} abonnement(s) à régler`}
                                    </span>
                                  </span>
                                  {selected && <CheckCircle2 size={16} className="shrink-0 text-brand-green" aria-hidden />}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </section>

              <section aria-labelledby={`${ids}-subscription`} className={panel}>
                <h3 id={`${ids}-subscription`} className={sectionTitle}>
                  Abonnement à régler
                </h3>
                {!member ? (
                  <p className="mt-3 text-xs text-muted-foreground">Sélectionnez d’abord un adhérent.</p>
                ) : subscriptions.length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Cet adhérent n’a aucun abonnement. Créez-en un depuis « Abonnements » avant d’encaisser.
                  </p>
                ) : unsettledOnly.length === 0 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Tous les abonnements de cet adhérent sont soldés. Il n’y a rien à encaisser.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {unsettledOnly.map((item) => {
                      const selected = item.id === effectiveSubscriptionId;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setSubscriptionId(item.id)}
                            className={cn(
                              'w-full rounded-lg border border-border bg-surface p-3 text-left motion-safe:transition-colors hover:border-brand-green/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                              selected && 'border-brand-green/60 ring-2 ring-brand-green/20',
                            )}
                          >
                            <span className="flex items-start justify-between gap-2">
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium">
                                  {item.membershipTitle ?? 'Abonnement'}
                                  {item.durationMonths ? ` · ${item.durationMonths} mois` : ''}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {shortDate(item.startDate)} → {shortDate(item.endDate)}
                                </span>
                              </span>
                              <SettlementBadge status={item.paymentStatus} className="shrink-0" />
                            </span>
                            <span className="mt-2 block">
                              <SettlementBar paid={item.paidAmount} pending={item.pendingAmount} total={item.totalPrice} />
                            </span>
                            <span className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span>
                                Total {money(item.totalPrice)} · Comptabilisé {money(item.paidAmount)}
                                {item.pendingAmount > 0 ? ` · Brouillon ${money(item.pendingAmount)}` : ''}
                              </span>
                              <span className="font-semibold text-brand-green">Reste {money(item.remainingAmount)}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <section aria-labelledby={`${ids}-payment`} className={panel}>
              <h3 id={`${ids}-payment`} className={sectionTitle}>
                Paiement
              </h3>

              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Label htmlFor={`${ids}-amount`}>Montant du paiement (MAD) *</Label>
                  {subscription && remaining > 0 && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      onClick={() => setAmount(remaining.toFixed(2))}
                    >
                      Solder le reste ({money(remaining)})
                    </Button>
                  )}
                </div>
                <Input
                  id={`${ids}-amount`}
                  className="no-spinner font-serif text-lg"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  max={subscription ? remaining : undefined}
                  required
                  disabled={!subscription}
                  aria-invalid={overLimit || undefined}
                  aria-describedby={`${ids}-amount-hint`}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0,00"
                />
                <p
                  id={`${ids}-amount-hint`}
                  role={overLimit ? 'alert' : undefined}
                  className={cn('text-xs', overLimit ? 'text-destructive' : 'text-muted-foreground')}
                >
                  {!subscription
                    ? 'Choisissez un abonnement pour saisir un montant.'
                    : overLimit
                      ? `Le montant dépasse le reste à payer (${money(remaining)}).`
                      : `Reste à payer sur cet abonnement : ${money(remaining)}.`}
                </p>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${ids}-method`}>Moyen de paiement</Label>
                  <Select
                    value={method || 'NONE'}
                    onValueChange={(value) => {
                      const next = value === 'NONE' ? '' : (value as PaymentMethod);
                      setMethod(next);
                      if (next !== 'AUTRE') setMethodDetail('');
                    }}
                  >
                    <SelectTrigger id={`${ids}-method`} className="w-full">
                      <SelectValue>
                        {(value) =>
                          value && value !== 'NONE' ? PAYMENT_METHOD_LABELS[value as PaymentMethod] : 'Non précisé'
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">Non précisé</SelectItem>
                      {PAYMENT_METHODS.map((item) => (
                        <SelectItem key={item} value={item}>
                          {PAYMENT_METHOD_LABELS[item]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${ids}-reference`}>Référence (facultatif)</Label>
                  <Input
                    id={`${ids}-reference`}
                    maxLength={120}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="N° de chèque, virement…"
                  />
                </div>
              </div>

              {method === 'AUTRE' && (
                <div className="mt-3 space-y-2">
                  <Label htmlFor={`${ids}-method-detail`}>Précisez le moyen *</Label>
                  <Input
                    id={`${ids}-method-detail`}
                    maxLength={60}
                    required
                    aria-invalid={methodDetailMissing || undefined}
                    value={methodDetail}
                    onChange={(event) => setMethodDetail(event.target.value)}
                    placeholder="Mandat postal, prélèvement…"
                  />
                </div>
              )}

              <div className="mt-3 space-y-2">
                <Label htmlFor={`${ids}-attachment`}>Pièce jointe (facultatif)</Label>
                <input
                  ref={fileInput}
                  id={`${ids}-attachment`}
                  type="file"
                  className="sr-only"
                  accept={ATTACHMENT_ACCEPT}
                  onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                />
                {attachment ? (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                    <FileText size={15} className="shrink-0 text-brand-green" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{attachment.name}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`Retirer la pièce jointe ${attachment.name}`}
                      onClick={() => {
                        pickFile(null);
                        if (fileInput.current) fileInput.current.value = '';
                      }}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="outline" className="w-full gap-2" onClick={() => fileInput.current?.click()}>
                    <Paperclip size={15} />
                    Joindre un reçu
                  </Button>
                )}
                <p role={attachmentError ? 'alert' : undefined} className={cn('text-xs', attachmentError ? 'text-destructive' : 'text-muted-foreground')}>
                  {attachmentError ?? 'JPG, PNG, WEBP ou PDF · 5 Mo maximum.'}
                </p>
              </div>

              <div className="mt-3 space-y-2">
                <Label htmlFor={`${ids}-notes`}>Note interne (facultatif)</Label>
                <Textarea
                  id={`${ids}-notes`}
                  maxLength={4000}
                  rows={2}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Visible par l’équipe du club uniquement."
                />
              </div>

              <p className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-surface px-3 py-2 text-xs text-warning">
                <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />
                <span>
                  Enregistré en <Badge className="border-warning/30 bg-warning-surface px-1.5 text-warning">Brouillon</Badge>, le
                  paiement n’entre dans les comptes qu’une fois validé.
                </span>
              </p>
            </section>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={create.isPending} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={!canSubmit || create.isPending} aria-busy={create.isPending}>
              {create.isPending ? 'Enregistrement…' : 'Enregistrer en brouillon'}
            </Button>
          </DialogFooter>
        </form>
    </>
  );
}
