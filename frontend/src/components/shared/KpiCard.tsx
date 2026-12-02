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
    <Card className="relative min-h-36 overflow-hidden border-0 bg-white p-5 dark:bg-card dark:ring-border shadow-[0_12px_35px_rgba(21,59,43,0.07)] ring-1 ring-black/5 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_45px_rgba(21,59,43,0.12)]">
      <div className="absolute -right-8 -top-8 size-28 rounded-full bg-primary/8 transition-transform duration-500 group-hover/card:scale-125" />
      <div className="relative flex h-full flex-col justify-between gap-5">
        <div className="flex items-start justify-between gap-4">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#173e2d] text-primary shadow-lg shadow-[#173e2d]/15"><Icon size={19} /></span>
        </div>
        <div className="flex items-end justify-between gap-3"><span className="font-serif text-3xl font-semibold tracking-tight text-[#173e2d] dark:text-brand-green">{value}</span>{trend && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{trend}</span>}</div>
      </div>
    </Card>
  );
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-widest text-muted-foreground">{label}</span>
          <span className="font-serif text-2xl font-bold text-brand-green">{value}</span>
          {trend && <span className="text-xs text-primary">{trend}</span>}
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <Icon size={20} className="text-primary" />
        </div>
      </div>
    </Card>
  );
}
