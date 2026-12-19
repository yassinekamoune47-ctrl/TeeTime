import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, AlertCircle, Users, Banknote, Crown, CircleDollarSign, Trophy, Building2 } from 'lucide-react';
import KpiCard from '@/components/shared/KpiCard';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useManagerDashboard } from '../hooks/useManagerDashboard';

const ManagerCharts = lazy(() => import('./ManagerCharts'));

function formatNumber(value: number) {
  return new Intl.NumberFormat('fr-MA').format(Math.round(value));
}

function ManagerDashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="h-[136px] animate-pulse rounded-xl bg-muted" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-[420px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function ManagerDashboard() {
  const { t } = useTranslation('app');
  const { data, isLoading, isError, refetch } = useManagerDashboard();

  if (isLoading) return <ManagerDashboardSkeleton />;
  if (isError || !data) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-muted-foreground">{t('dashboard.manager.error')}</p>
        <button type="button" className="mt-3 text-sm font-medium text-brand-green underline underline-offset-4" onClick={() => void refetch()}>
          Réessayer
        </button>
      </Card>
    );
  }

  const k = data.kpis;
  const club = data.club;

  return (
    <div className="flex flex-col gap-7">
      <WorkspacePageHeader
        title={t('nav.dashboard')}
        description={club
          ? <span className="flex flex-wrap items-center gap-2">Espace responsable du club <strong className="text-on-forest">{club.name}</strong>{club.city ? <span className="text-on-forest-muted">· {club.city}</span> : null}</span>
          : t('dashboard.manager.kpis.todayReservations')}
        actions={club ? (
          <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-3 py-2 backdrop-blur-sm">
            <Avatar className="size-11 border border-white/20 bg-white/10">
              <AvatarImage src={club.logoURL} alt="" />
              <AvatarFallback className="bg-primary/20 text-sm font-bold text-gold-highlight"><Building2 size={16} /></AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="max-w-[220px] truncate text-sm font-semibold text-on-forest">{club.name}</p>
              <p className="text-[11px] uppercase tracking-[0.16em] text-on-forest-muted">Votre club</p>
            </div>
          </div>
        ) : undefined}
      />
      {club && (
        <Card className="overflow-hidden border-primary/15 p-0">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <Avatar className="size-14 border border-border bg-muted">
                <AvatarImage src={club.logoURL} alt="" className="object-cover" />
                <AvatarFallback className="bg-primary/10 text-primary"><Building2 size={20} /></AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Club affecté</p>
                <p className="truncate font-serif text-xl font-semibold text-brand-green">{club.name}</p>
                <p className="text-sm text-muted-foreground">{club.city || 'Maroc'} · accès limité à ce club</p>
              </div>
            </div>
            <div className="rounded-lg bg-secondary/10 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-brand-green">Isolation active :</span> vos données, adhérents, paiements et tournois sont filtrés côté API.
            </div>
          </div>
        </Card>
      )}
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard premium label={t('dashboard.manager.kpis.todayReservations')} value={formatNumber(k.todayReservations)} icon={CalendarCheck} />
        <KpiCard premium label={t('dashboard.manager.kpis.pendingRequests')} value={formatNumber(k.pendingRequests)} icon={AlertCircle} />
        <KpiCard premium label="Adhérents" value={formatNumber(k.totalMembers)} icon={Users} />
        <KpiCard premium label="Abonnements actifs" value={formatNumber(k.activeSubscriptions)} icon={Crown} />
        <KpiCard premium label="Abonnements expirés" value={formatNumber(k.expiredSubscriptions)} icon={Crown} />
        <KpiCard premium label="Paiements encaissés" value={`${formatNumber(k.paidTotal)} MAD`} icon={CircleDollarSign} />
        <KpiCard premium label="Paiements en attente" value={`${formatNumber(k.pendingPayments)} · ${formatNumber(k.pendingPaymentTotal)} MAD`} icon={Banknote} />
        <KpiCard premium label="Tournois du club" value={formatNumber(k.tournaments)} icon={Trophy} />
        <KpiCard premium label={t('dashboard.manager.kpis.todayRevenue')} value={`${formatNumber(k.todayRevenue)} MAD`} icon={Banknote} />
      </div>

      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-serif text-lg font-semibold text-brand-green">Activités récentes</h2>
        {data.recentActivity.length ? <ul className="mt-4 divide-y divide-border">{data.recentActivity.map((activity) => <li key={activity.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-medium text-foreground">{activityLabel(activity.action)}</span><time className="text-xs text-muted-foreground">{activity.createdAt ? new Date(activity.createdAt).toLocaleString('fr-MA') : '—'}</time></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Aucune activité enregistrée pour le moment.</p>}
      </section>

      {/* Charts + Pending Actions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <Suspense fallback={<div className="h-[420px] animate-pulse rounded-xl bg-muted" />}>
            <ManagerCharts data={data} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

function activityLabel(action: string) {
  const labels: Record<string, string> = {
    'club_member.create': 'Adhérent ajouté', 'club_member.update': 'Fiche adhérent modifiée',
    'club_subscription.create': 'Abonnement créé', 'club_subscription.update': 'Abonnement modifié',
    'club.payment.record': 'Paiement enregistré', 'club.payment.confirm': 'Paiement encaissé',
  };
  return labels[action] ?? 'Activité du club';
}
