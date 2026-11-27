import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { STATUS_TONE } from '@/lib/constants';
import { RequestState } from './RegistrationTools';
import type { PaymentDetails, PaymentStatus, PaymentUpdate } from '../types';

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  const { t } = useTranslation('tournaments');
  const tone = status === 'PAID' || status === 'WAIVED' ? STATUS_TONE.success
    : status === 'PAYMENT_FAILED' ? STATUS_TONE.danger
    : status === 'PENDING_PAYMENT' ? STATUS_TONE.warning : STATUS_TONE.neutral;
  return <Badge className={tone}>{t(`payments.status.${status}`)}</Badge>;
}

export function RegistrationPayment({ paymentStatus, paymentAmount, entryFee, enabled, onSave }: PaymentDetails & {
  entryFee: number; enabled: boolean; onSave: (data: PaymentUpdate) => Promise<unknown>;
}) {
  const { t, i18n } = useTranslation('tournaments');
  const [action, setAction] = useState<PaymentUpdate['paymentStatus'] | null>(null);
  const mutation = useMutation({ mutationFn: onSave });
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ defaultValues: { reason: '' } });
  const pending = isSubmitting || mutation.isPending;
  const actions: PaymentUpdate['paymentStatus'][] = enabled && (paymentAmount ?? entryFee) > 0 ? (
    paymentStatus === 'PENDING_PAYMENT' ? ['PAID', 'PAYMENT_FAILED', 'WAIVED']
    : paymentStatus === 'PAYMENT_FAILED' ? ['PENDING_PAYMENT', 'PAID', 'WAIVED']
    : paymentStatus === 'UNTRACKED' ? ['PAID', 'WAIVED'] : []
  ) : [];

  function select(next: PaymentUpdate['paymentStatus']) {
    mutation.reset();
    reset();
    setAction(next);
  }

  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-sm font-medium">{t('payments.label')}</span>
      <PaymentBadge status={paymentStatus} />
      {paymentAmount !== null && <span className="text-xs text-muted-foreground">
        {new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'MAD' }).format(paymentAmount)}
      </span>}
    </div>
    {actions.length > 0 && <div className="flex flex-wrap gap-2">
      {actions.map(status => <Button key={status} type="button" variant="outline" size="sm" onClick={() => select(status)}>
        {t(`payments.action.${status}`)}
      </Button>)}
    </div>}
    {mutation.isSuccess && <p role="status" className="text-sm text-success">{t('payments.saved')}</p>}
    <Dialog open={action !== null} onOpenChange={open => { if (!open && !pending) setAction(null); }}>
      {action && <DialogContent className="bg-surface">
        <DialogHeader>
          <DialogTitle>{t(`payments.action.${action}`)}</DialogTitle>
          <DialogDescription>{t(`payments.confirm.${action}`)}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" aria-busy={pending} noValidate onSubmit={handleSubmit(async ({ reason }) => {
          try {
            await mutation.mutateAsync({ paymentStatus: action, reason: reason.trim() || undefined });
            setAction(null);
          } catch {
            // Keep the dialog open with the submitted reason and server feedback.
          }
        })}>
          {action === 'WAIVED' && <div className="space-y-2">
            <Label htmlFor="waiver-reason">{t('payments.reason')}</Label>
            <Textarea id="waiver-reason" required disabled={pending} maxLength={1000} aria-invalid={!!errors.reason}
              aria-describedby={errors.reason ? 'waiver-reason-error' : undefined}
              {...register('reason', { validate: value => !!value.trim() || t('payments.reasonRequired') })} />
            {errors.reason && <p id="waiver-reason-error" role="alert" className="text-sm text-destructive">{errors.reason.message}</p>}
          </div>}
          <RequestState error={mutation.error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setAction(null)}>{t('registration.close')}</Button>
            <Button type="submit" disabled={pending}>{t(pending ? 'registration.saving' : 'registration.confirm')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>}
    </Dialog>
  </div>;
}
