import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  trend?: string;
  premium?: boolean;
}

export default function KpiCard({ label, value, icon: Icon, trend, premium = false }: KpiCardProps) {
  if (premium) return (
    <Card className="relative min-h-36 overflow-hidden p-5 motion-safe:transition motion-safe:hover:-translate-y-0.5">
      <div className="absolute -right-8 -top-8 size-28 rounded-full bg-action/8" />
      <div className="relative flex h-full flex-col justify-between gap-5">
        <div className="flex items-start justify-between gap-4">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-action-muted text-action-ink"><Icon size={19} /></span>
        </div>
        <div className="flex items-end justify-between gap-3"><span className="font-serif text-3xl font-semibold tracking-tight wrap-anywhere text-brand-green tabular-nums">{value}</span>{trend && <span className="rounded-full bg-success-surface px-2.5 py-1 text-xs font-semibold text-success">{trend}</span>}</div>
      </div>
    </Card>
  );
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-widest text-muted-foreground">{label}</span>
          <span className="font-serif text-2xl font-bold text-brand-green">{value}</span>
          {trend && <span className="text-xs text-action-ink">{trend}</span>}
        </div>
        <div className="flex h-10 w-10 items-center justify-center shrink-0 rounded-xl bg-action-muted">
          <Icon size={20} className="text-action-ink" />
        </div>
      </div>
    </Card>
  );
}
