import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Users, Building, CalendarCheck, AlertCircle, Trophy, Activity, Sparkles } from 'lucide-react';
import KpiCard from '@/components/shared/KpiCard';
import AdminReservationsTable from './AdminReservationsTable';
import AdminDashboardDetails, { type DashboardDetail } from './AdminDashboardDetails';
import AdminPendingReservations from './AdminPendingReservations';
import { useAdminDashboard } from '../hooks/useAdminDashboard';

const AdminCharts = lazy(() => import('./AdminCharts'));
const metricLink = 'grid cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring';

function formatNumber(value: number) {
  return new Intl.NumberFormat('fr-MA').format(Math.round(value));
}

function trendLabel(pct: number) {
  if (pct > 0) return `+${pct}%`;
  if (pct < 0) return `${pct}%`;
  return undefined;
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[92px] animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-[232px] animate-pulse rounded-xl bg-muted" />
      <div className="h-[232px] animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function AdminDashboard() {
  const [params] = useSearchParams();
  const detail = params.get('detail');
  const activeDetail: DashboardDetail | null = detail === 'reservations' || detail === 'approvals' || detail === 'tournaments' ? detail : null;
  return activeDetail ? <AdminDashboardDetails key={activeDetail} detail={activeDetail} /> : <PlatformOverview />;
}

function PlatformOverview() {
  const { t } = useTranslation('app');
  const { data, isLoading, isError } = useAdminDashboard();

  if (isLoading) return <DashboardSkeleton />;
  if (isError || !data) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        {t('dashboard.admin.error')}
      </div>
    );
  }

  const k = data.kpis;
  const pendingApprovals = k.pendingReservations + k.pendingMembershipRequests;

  return (
    <div className="flex flex-col gap-7">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#123426] via-[#1b4a35] to-[#2d6a4f] p-6 text-white shadow-[0_20px_60px_rgba(18,52,38,0.18)] sm:p-8">
        <div className="absolute -right-16 -top-24 size-72 rounded-full border border-white/10 bg-white/5" />
        <div className="absolute bottom-0 right-24 size-36 translate-y-1/2 rounded-full bg-primary/20 blur-2xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl"><span className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary"><Sparkles size={13} /> APEX Intelligence</span><h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('dashboard.admin.title')}</h2><p className="mt-3 max-w-xl text-sm leading-relaxed text-white/65">{t('dashboard.admin.subtitle')}</p></div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/10 px-4 py-3 backdrop-blur"><span className="flex size-10 items-center justify-center rounded-xl bg-primary text-[#173e2d]"><Activity size={19} /></span><div><p className="text-[10px] uppercase tracking-widest text-white/45">Live overview</p><p className="text-sm font-semibold">{formatNumber(pendingApprovals)} {t('dashboard.admin.kpis.pendingApprovals')}</p></div></div>
        </div>
      </section>
      {/* Platform statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <Link to="/users" className={metricLink}><KpiCard premium label={t('dashboard.admin.kpis.totalUsers')} value={formatNumber(k.totalUsers)} icon={Users} /></Link>
        <Link to="/clubs" className={metricLink}><KpiCard premium label={t('dashboard.admin.kpis.totalClubs')} value={formatNumber(k.totalClubs)} icon={Building} /></Link>
        <Link to="?detail=reservations" className={metricLink}><KpiCard premium label={t('dashboard.admin.kpis.totalReservations')} value={formatNumber(k.reservationsLast30Days)} icon={CalendarCheck} trend={trendLabel(k.reservationsTrendPct)} /></Link>
        <Link to="?detail=approvals" className={metricLink}><KpiCard premium label={t('dashboard.admin.kpis.pendingApprovals')} value={formatNumber(pendingApprovals)} icon={AlertCircle} /></Link>
        <Link to="?detail=tournaments" className={metricLink}><KpiCard premium label={t('dashboard.admin.kpis.activeTournaments')} value={formatNumber(k.activeTournaments)} icon={Trophy} /></Link>
        {/*<KpiCard label={t('dashboard.admin.kpis.revenue')} value={`${formatNumber(k.revenueLast30Days)} MAD`} icon={Banknote} trend={trendLabel(k.revenueTrendPct)} />*/}
      </div>

      <Suspense fallback={<div className="h-[520px] animate-pulse rounded-xl bg-muted" />}>
        <AdminCharts data={data} />
      </Suspense>

      <AdminPendingReservations requests={data.pendingReservationRequests} />

      {/* Recent reservations — includes the reservation date saved at booking time */}
      <AdminReservationsTable reservations={data.recentReservations} />
    </div>
  );
}
