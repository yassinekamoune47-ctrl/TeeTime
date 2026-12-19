import { useTranslation } from 'react-i18next';
import { Activity, Banknote, Building2, CalendarCheck, Crown, Trophy, Users, UserPlus } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar } from 'recharts';
import KpiCard from '@/components/shared/KpiCard';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Card } from '@/components/ui/card';
import { useAdminDashboard } from '../hooks/useAdminDashboard';

const number = (value: number) => new Intl.NumberFormat('fr-MA').format(value);
const month = (value: string) => {
  const date = new Date(`${value}-01T12:00:00`);
  return new Intl.DateTimeFormat('fr-MA', { month: 'short' }).format(date);
};

export default function AdminDashboard() {
  const { t } = useTranslation('app');
  const { data, isLoading, isError, refetch } = useAdminDashboard();

  if (isLoading) return <div className="space-y-6" aria-busy="true" aria-label="Chargement du tableau de bord"><div className="h-36 animate-pulse rounded-2xl bg-muted"/><div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-muted" />)}</div><div className="h-72 animate-pulse rounded-2xl bg-muted"/></div>;
  if (isError || !data) return <Card className="p-8 text-center"><p className="text-muted-foreground">Impossible de charger les statistiques de la plateforme.</p><button className="mt-3 text-sm font-semibold text-brand-green underline" onClick={() => void refetch()}>Réessayer</button></Card>;

  const k = data.kpis;
  return <div className="flex flex-col gap-6">
    <WorkspacePageHeader title="Dashboard administrateur" description="Vue globale de l’activité de la plateforme TeeTime." />
    <section aria-label="Indicateurs globaux" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard premium label="Utilisateurs" value={number(k.totalUsers)} icon={Users}/>
      <KpiCard premium label="Nouveaux utilisateurs ce mois" value={number(k.newUsersThisMonth)} icon={UserPlus}/>
      <KpiCard premium label="Clubs actifs / total" value={`${number(k.activeClubs)} / ${number(k.totalClubs)}`} icon={Building2}/>
      <KpiCard premium label="Tournois actifs" value={number(k.activeTournaments)} icon={Trophy}/>
      <KpiCard premium label="Réservations (30 jours)" value={number(k.reservationsLast30Days)} icon={CalendarCheck} trend={`${k.reservationsTrendPct >= 0 ? '+' : ''}${k.reservationsTrendPct}%`}/>
      <KpiCard premium label="Réservations en attente" value={number(k.pendingReservations)} icon={Activity}/>
      <KpiCard premium label="Demandes d’adhésion en attente" value={number(k.pendingMembershipRequests)} icon={Crown}/>
      <KpiCard premium label="Revenus (30 jours)" value={`${number(k.revenueLast30Days)} MAD`} icon={Banknote} trend={`${k.revenueTrendPct >= 0 ? '+' : ''}${k.revenueTrendPct}%`}/>
    </section>
    <section className="grid grid-cols-1 gap-5 xl:grid-cols-2" aria-label="Graphiques d’activité">
      <Card className="min-w-0 p-4 sm:p-5"><h2 className="mb-4 font-serif text-lg font-semibold text-brand-green">Évolution des utilisateurs</h2><div className="h-64" role="img" aria-label="Évolution cumulée des utilisateurs sur six mois"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.usersGrowth}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="month" tickFormatter={month}/><YAxis/><Tooltip labelFormatter={value => month(String(value))}/><Area type="monotone" dataKey="players" name="Joueurs" stackId="1" stroke="#2D6A4F" fill="#2D6A4F" fillOpacity={0.25}/><Area type="monotone" dataKey="managers" name="Responsables" stackId="1" stroke="#C9A84C" fill="#C9A84C" fillOpacity={0.3}/><Area type="monotone" dataKey="influencers" name="Influenceurs" stackId="1" stroke="#52677A" fill="#52677A" fillOpacity={0.2}/></AreaChart></ResponsiveContainer></div></Card>
      <Card className="min-w-0 p-4 sm:p-5"><h2 className="mb-4 font-serif text-lg font-semibold text-brand-green">Réservations des 7 derniers jours</h2><div className="h-64" role="img" aria-label="Nombre de réservations par jour"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.reservationsTrend}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="date" tickFormatter={v => new Date(`${v}T12:00:00`).toLocaleDateString('fr-MA',{weekday:'short'})}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="count" name="Réservations" fill="#2D6A4F" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></Card>
      <Card className="min-w-0 p-4 sm:p-5 xl:col-span-2"><h2 className="mb-4 font-serif text-lg font-semibold text-brand-green">Clubs les plus actifs</h2>{data.topClubs.length ? <ul className="divide-y divide-border">{data.topClubs.map((club, index) => <li key={`${club.name}-${index}`} className="flex items-center justify-between gap-4 py-3"><span className="truncate font-medium">{club.name}</span><span className="shrink-0 text-sm tabular-nums text-muted-foreground">{number(club.count)} réservations</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Aucune donnée de réservation disponible.</p>}</Card>
    </section>
  </div>;
}
