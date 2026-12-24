import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CalendarCheck, AlertCircle, Users, Banknote, Crown, CircleDollarSign, Trophy, Building2, ArrowUpRight, ShoppingBag } from 'lucide-react';
import KpiCard from '@/components/shared/KpiCard';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useManagerDashboard } from '../hooks/useManagerDashboard';
import { useManagerShopSummary } from '@/features/shop/hooks/useShop';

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
  const { data: shop } = useManagerShopSummary();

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
          ? <span className="flex flex-wrap items-center gap-2"><span>Bienvenue dans votre espace responsable ·</span><strong className="text-on-forest">{club.name}</strong>{club.city ? <span className="text-on-forest-muted">· {club.city}</span> : null}</span>
          : 'Bienvenue dans votre espace responsable'}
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
        <KpiCard premium label="Commandes boutique en attente" value={formatNumber(shop?.pendingOrders ?? 0)} icon={ShoppingBag} />
        <KpiCard premium label="Commandes confirmées" value={formatNumber(shop?.confirmedOrders ?? 0)} icon={ShoppingBag} />
        <KpiCard premium label="Commandes livrées" value={formatNumber(shop?.deliveredOrders ?? 0)} icon={ShoppingBag} />
        <KpiCard premium label="Produits actifs · ruptures" value={`${formatNumber(shop?.activeProducts ?? 0)} · ${formatNumber(shop?.outOfStockProducts ?? 0)}`} icon={ShoppingBag} />
        <KpiCard premium label="Montant confirmé / livré · non encaissé" value={`${formatNumber(shop?.confirmedAmount ?? 0)} MAD`} icon={Banknote} />
      </div>

      <section aria-labelledby="manager-club-management-title" className="space-y-4">
        <div>
          <h2 id="manager-club-management-title" className="font-serif text-xl font-semibold text-brand-green">Gestion de mon club</h2>
          <p className="mt-1 text-sm text-muted-foreground">Accédez aux principaux outils de gestion de {club?.name ?? 'votre club'}.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <ManagerModuleCard title="Gestion des adhérents" description="Consulter et gérer les adhérents du club." to="/manager/members" icon={Users} />
          <ManagerModuleCard title="Gestion des abonnements" description="Suivre les contrats individuels et leurs statuts." to="/manager/club-subscriptions" icon={Crown} />
          <ManagerModuleCard title="Catalogue des abonnements" description="Gérer les formules et tarifs du club." to="/manager/membership-catalog" icon={CircleDollarSign} />
          <ManagerModuleCard title="Paiements" description="Consulter les règlements et échéances." to="/manager/payments" icon={Banknote} />
          <ManagerModuleCard title="Boutique" description="Gérer les produits, les prix et les stocks de votre club." to="/manager/shop" icon={ShoppingBag} />
        </div>
      </section>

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

function ManagerModuleCard({ title, description, to, icon: Icon }: { title: string; description: string; to?: string; icon: typeof Users }) {
  return (
    <Card className="flex min-h-[190px] flex-col border-border p-4 transition-colors hover:border-primary/35">
      <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon size={19} aria-hidden="true" /></div>
      <h3 className="mt-4 font-semibold text-foreground">{title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      {to ? (
        <Link to={to} className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg gold-action px-3.5 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          Accéder <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      ) : (
        <span className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-border bg-muted/50 px-3.5 py-2 text-sm font-medium text-muted-foreground" aria-label={`${title} : accès indisponible`}>Accès indisponible</span>
      )}
    </Card>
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
