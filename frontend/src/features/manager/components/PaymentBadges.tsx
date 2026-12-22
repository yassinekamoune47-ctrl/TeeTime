import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  PAYMENT_STATUS_LABELS,
  SETTLEMENT_LABELS,
  type PaymentStatus,
  type SettlementStatus,
} from '../api/clubPayments.api';
import { money } from './paymentFormat';

/** Brouillon until validated, then comptabilisé. */
export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  return (
    <Badge
      className={cn(
        status === 'PAID'
          ? 'border-success/30 bg-success-surface text-success'
          : 'border-warning/30 bg-warning-surface text-warning',
        className,
      )}
    >
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

const settlementTone: Record<SettlementStatus, string> = {
  PAID: 'border-success/30 bg-success-surface text-success',
  PARTIAL: 'border-warning/30 bg-warning-surface text-warning',
  UNPAID: 'border-destructive/30 bg-destructive/10 text-destructive',
  NONE: 'border-border bg-muted text-muted-foreground',
};

export function SettlementBadge({ status, className }: { status: SettlementStatus; className?: string }) {
  return <Badge className={cn(settlementTone[status], className)}>{SETTLEMENT_LABELS[status]}</Badge>;
}

/** A thin bar showing the comptabilisé share, with the draft share behind it. */
export function SettlementBar({ paid, pending, total }: { paid: number; pending: number; total: number }) {
  const share = (value: number) => (total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0);
  const paidShare = share(paid);
  const pendingShare = Math.min(100 - paidShare, share(pending));

  return (
    <div
      className="flex h-2 overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={`${money(paid)} comptabilisés et ${money(pending)} en brouillon sur ${money(total)}`}
    >
      <span className="bg-success motion-safe:transition-all" style={{ width: `${paidShare}%` }} />
      <span className="bg-warning/60 motion-safe:transition-all" style={{ width: `${pendingShare}%` }} />
    </div>
  );
}
