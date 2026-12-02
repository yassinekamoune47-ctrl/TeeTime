import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { api } from '@/api/apiConfig';
import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { TOURNAMENT_STATUS_KEYS } from '@/lib/constants';
import type { TournamentStatus } from '@/api/endpoints/tournament.api';
import type { AdminRecentReservation } from '../types';
import AdminReservationsTable from './AdminReservationsTable';
import AdminPendingReservations from './AdminPendingReservations';

export type DashboardDetail = 'reservations' | 'approvals' | 'tournaments';

type TournamentRow = {
  id: string; name: string; status: TournamentStatus; date: string | null; location: string;
  club: string | null; course: string | null; managedCompetition: boolean;
};
type MembershipRow = { id: string; userFullName: string; planName: string; clubName: string | null; createdAt: string };
type DetailResponse = { last: boolean } & (
  | { view: 'reservations' | 'pending-reservations'; items: (AdminRecentReservation & { createdAt: string | null })[] }
  | { view: 'pending-memberships'; items: MembershipRow[] }
  | { view: 'active-tournaments'; items: TournamentRow[] }
);

const root = '/admin/platform-dashboard';
const messages = 'dashboard.admin.details.';

export default function AdminDashboardDetails({ detail }: { detail: DashboardDetail }) {
  const { t, i18n } = useTranslation('app');
  const [params] = useSearchParams();
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 100000 ? rawPage : 1;
  const memberships = detail === 'approvals' && params.get('kind') === 'memberships';
  const view = detail === 'reservations' ? 'reservations' : detail === 'tournaments' ? 'active-tournaments'
    : memberships ? 'pending-memberships' : 'pending-reservations';
  const query = useQuery({
    queryKey: ['admin-dashboard', 'details', view, page],
    queryFn: async () => (await api.get<{ data: DetailResponse }>('/dashboard/admin/details', { params: { view, page } })).data.data,
  });
  const locale = i18n.language;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Africa/Casablanca' });
  const locationForPage = (next: number) => {
    const url = new URLSearchParams(params);
    url.set('page', String(next));
    return root + '?' + url.toString();
  };

  return <div className="space-y-5">
    <Button variant="outline" nativeButton={false} render={<Link to={root} />}>
      <ArrowLeft aria-hidden />{t(messages + 'back')}
    </Button>
    <WorkspacePageHeader title={t(messages + detail)} description={t(messages + detail + 'Description')} />
    {detail === 'approvals' && <nav className="flex flex-wrap gap-2" aria-label={t(messages + 'approvals')}>
      <Button variant={memberships ? 'outline' : 'default'} aria-current={memberships ? undefined : 'page'}
        nativeButton={false} render={<Link to={root + '?detail=approvals'} />}>{t(messages + 'reservationRequests')}</Button>
      <Button variant={memberships ? 'default' : 'outline'} aria-current={memberships ? 'page' : undefined}
        nativeButton={false} render={<Link to={root + '?detail=approvals&kind=memberships'} />}>{t(messages + 'membershipRequests')}</Button>
    </nav>}
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} />
    {query.data?.view === 'reservations' && <AdminReservationsTable reservations={query.data.items} showCreatedAt />}
    {query.data?.view === 'pending-reservations' && <AdminPendingReservations requests={query.data.items} />}
    {query.data?.view === 'pending-memberships' && <Card className="p-4 sm:p-6">
      <RequestState empty={!query.data.items.length} />
      {query.data.items.length > 0 && <ul className="space-y-2">
        {query.data.items.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
          <div className="min-w-0 wrap-anywhere">
            <p className="font-semibold text-foreground">{row.userFullName}</p>
            <p className="text-sm text-muted-foreground">{[row.planName, row.clubName].filter(Boolean).join(' · ')}</p>
          </div>
          {row.createdAt && <time dateTime={row.createdAt} className="text-xs text-muted-foreground">{dateFormat.format(new Date(row.createdAt))}</time>}
        </li>)}
      </ul>}
    </Card>}
    {query.data?.view === 'active-tournaments' && <Card className="p-4 sm:p-6">
      <RequestState empty={!query.data.items.length} />
      {query.data.items.length > 0 && <ul className="space-y-2">
        {query.data.items.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
          <div className="min-w-0 wrap-anywhere">
            <p className="font-semibold text-foreground">{row.name}</p>
            <p className="text-sm text-muted-foreground">{[row.club || row.location, row.course, row.date && dateFormat.format(new Date(row.date))].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{t('manageTournaments.status.' + TOURNAMENT_STATUS_KEYS[row.status])}</Badge>
            <Button variant="outline" nativeButton={false} render={<Link to={row.managedCompetition ? '/admin/competitions' : '/manage-tournaments/' + row.id + '/participants'} />}>
              {t(messages + (row.managedCompetition ? 'competitions' : 'participants'))}<ArrowUpRight aria-hidden />
            </Button>
          </div>
        </li>)}
      </ul>}
    </Card>}
    {(page > 1 || query.data?.last === false) && <nav className="flex flex-wrap items-center gap-3" aria-label={t(messages + 'pagination')}>
      {page > 1 && <Button variant="outline" nativeButton={false} render={<Link to={locationForPage(page - 1)} />}>{t(messages + 'previous')}</Button>}
      <span className="text-sm text-muted-foreground">{t(messages + 'page', { page })}</span>
      {query.data?.last === false && <Button variant="outline" nativeButton={false} render={<Link to={locationForPage(page + 1)} />}>{t(messages + 'next')}</Button>}
    </nav>}
  </div>;
}
