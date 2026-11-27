import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getApiErrorMessage } from '@/lib/apiError';
import { STATUS_TONE } from '@/lib/constants';
import { APEX_PAGE_SIZE, useCancelRegistration, useSingleSubmit } from '@/features/tournaments/hooks';
import { handicapSchema } from '@/features/tournaments/utils';
import type { RegistrationDTO, RegistrationStatus } from '@/features/tournaments/types';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';

export function RequestState({ loading, error, retry, empty }: {
  loading?: boolean; error?: unknown; retry?: () => unknown; empty?: boolean;
}) {
  const { t } = useTranslation('tournaments');
  if (loading) return <p role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
    <LoaderCircle className="size-4 shrink-0 text-brand-ink motion-safe:animate-spin" aria-hidden />
    {t('registration.loading')}
  </p>;
  if (error) return <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-danger-surface p-3 text-sm">
    <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
    <div className="min-w-0 space-y-2">
      <p className="break-words text-foreground">{getApiErrorMessage(error, t('registration.error'))}</p>
      {retry && <Button variant="outline" type="button" onClick={() => { void retry(); }}>{t('registration.retry')}</Button>}
    </div>
  </div>;
  return empty ? <p className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-muted px-3 py-4 text-sm text-muted-foreground">
    <Inbox className="size-4 shrink-0" aria-hidden />{t('registration.empty')}
  </p> : null;
}

export function ApexPagination({ page, onChange, count, busy }: {
  page: number; onChange: (page: number) => void; count: number; busy: boolean;
}) {
  const { t } = useTranslation('tournaments');
  if (page === 0 && count < APEX_PAGE_SIZE) return null;
  return <div className="flex flex-wrap items-center justify-center gap-3">
    <Button type="button" variant="outline" disabled={page === 0 || busy} onClick={() => onChange(page - 1)}>{t('registration.previous')}</Button>
    <span aria-live="polite" className="text-sm font-medium tabular-nums text-muted-foreground">{t('registration.page', { page: page + 1 })}</span>
    <Button type="button" variant="outline" disabled={count < APEX_PAGE_SIZE || busy} onClick={() => onChange(page + 1)}>{t('registration.next')}</Button>
  </div>;
}

export function Places({ tournament }: { tournament: TournamentResponse }) {
  const { t } = useTranslation('tournaments');
  return <div className="space-y-1 text-sm">
    <p>{t('registration.registered', { count: tournament.registeredCount ?? 0 })}</p>
    <p className="text-muted-foreground">{tournament.maxParticipants == null
        ? t('registration.unlimited')
        : tournament.remainingPlaces === 0
          ? t('registration.full')
          : t('registration.places', { count: tournament.remainingPlaces ?? 0 })}</p>
  </div>;
}

export function ConfigurationNotice({ tournament }: { tournament: TournamentResponse }) {
  const { t } = useTranslation('tournaments');
  if (!tournament.configurationIncomplete) return null;
  return <div className="space-y-1 break-words text-sm text-foreground">
    <p className="font-medium">{t('registration.configuration')}</p>
    {!!tournament.configurationIssues?.length && <ul className="list-disc space-y-1 pl-5">
      {tournament.configurationIssues.map(issue => <li key={issue}>{issue}</li>)}
    </ul>}
  </div>;
}

export function RegistrationBadge({ status }: { status: RegistrationStatus | 'PENDING' | 'WAITLISTED' | 'REJECTED' }) {
  const { t } = useTranslation('tournaments');
  const tone = status === 'CONFIRMED' ? STATUS_TONE.success
    : status === 'PAYMENT_FAILED' || status === 'REJECTED' ? STATUS_TONE.danger
    : status === 'INVITED' ? STATUS_TONE.info
    : status === 'CANCELLED' ? STATUS_TONE.neutral : STATUS_TONE.warning;
  return <Badge className={tone}>{t(`history.status.${status}`)}</Badge>;
}

export function CancelRegistration({ registration }: { registration: RegistrationDTO }) {
  const { t } = useTranslation('tournaments');
  const [open, setOpen] = useState(false);
  const mutation = useCancelRegistration();
  const submit = useSingleSubmit();
  if (!registration.canCancel) return null;
  return <>
    <Button variant="outline" onClick={() => setOpen(true)}>{t('registration.cancel')}</Button>
    <Dialog open={open} onOpenChange={value => !mutation.isPending && setOpen(value)}>
      <DialogContent className="bg-surface">
        <DialogHeader>
          <DialogTitle>{t('registration.confirmCancel')}</DialogTitle>
          <DialogDescription>{registration.participantName} — {registration.tournament.name}. {t('registration.cancelHint')}</DialogDescription>
        </DialogHeader>
        <RequestState error={mutation.error} />
        <DialogFooter>
          <Button variant="outline" disabled={mutation.isPending} onClick={() => setOpen(false)}>{t('registration.keep')}</Button>
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => void submit(async () => {
            await mutation.mutateAsync(registration.id);
            setOpen(false);
          })}>{mutation.isPending ? t('registration.saving') : t('registration.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}

export function HandicapEditor({ value, label, pending, onSave }: {
  value: number | null; label: string; pending: boolean; onSave: (value: number) => Promise<unknown>;
}) {
  const { t } = useTranslation('tournaments');
  const id = useId();
  const submit = useSingleSubmit();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<{ handicap: string }>({
    defaultValues: { handicap: value == null ? '' : String(value) },
  });
  return <form className="flex flex-col gap-2" onSubmit={handleSubmit(data => {
    const parsed = handicapSchema.safeParse(data.handicap);
    if (!parsed.success) { setError('handicap', { message: t('registration.handicapError') }); return; }
    return submit(() => onSave(Number(parsed.data)));
  })}>
    <Label htmlFor={id}>{label}</Label>
    <div className="flex flex-wrap gap-2">
      <Input id={id} type="number" min="0" max="18" step="0.1" required className="w-28" aria-invalid={!!errors.handicap} {...register('handicap')} />
      <Button type="submit" disabled={pending}>{pending ? t('registration.saving') : t('registration.save')}</Button>
    </div>
    {errors.handicap && <p role="alert" className="text-xs text-destructive">{errors.handicap.message}</p>}
  </form>;
}
