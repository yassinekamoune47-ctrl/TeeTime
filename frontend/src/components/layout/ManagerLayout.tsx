import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import Sidebar from './Sidebar';
import BottomNav from './BottomNav';
import { AnimatedOutlet, ScrollToTop } from './RouteTransition';
import { navigationForRole } from '@/routes/navigation';
import { featureFlags } from '@/routes/feature-flags';
import NotificationDropdown from '@/features/notifications/components/NotificationDropdown';
import { useManagerDashboard } from '@/features/dashboard/hooks/useManagerDashboard';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuthStore } from '@/features/auth/store';
import AppLayout from './AppLayout';
import ManagerClubMenu from './ManagerClubMenu';

const managerItems = navigationForRole('MANAGER');

function pageTranslationKey(pathname: string) {
  if (pathname.startsWith('/manager/shop')) return 'shopManagement';
  if (pathname.startsWith('/manager/tournaments')) return 'managerTournaments';
  // Check membership-catalog before members: '/manager/membership-catalog' also starts with '/manager/members'.
  if (pathname.startsWith('/manager/membership-catalog')) return 'membershipCatalog';
  if (pathname.startsWith('/manager/members')) return 'members';
  if (pathname.startsWith('/manager/club-subscriptions')) return 'clubSubscriptions';
  if (pathname.startsWith('/manager/payments')) return 'payments';
  if (pathname === '/profile') return 'profile';
  return 'dashboard';
}

export default function ManagerLayout() {
  const { pathname } = useLocation();
  const { t } = useTranslation('app');
  const { data } = useManagerDashboard();
  const club = data?.club;

  return (
    <div className="min-h-screen bg-background">
      <ScrollToTop />
      <Sidebar items={managerItems} premium club={club ? { name: club.name, logoURL: club.logoURL } : null} />
      <div className="pt-20 md:ml-20 xl:ml-72">
        <header className="fixed inset-x-0 top-0 z-50 flex h-20 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 shadow-panel backdrop-blur-xl sm:px-6 md:left-20 lg:px-8 xl:left-72">
          <div className="min-w-0">
            <p className="mb-0.5 hidden items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-ink sm:flex">
              Teepal <ChevronRight size={11} aria-hidden="true" /> {club?.name ?? 'Espace responsable'}
            </p>
            <h1 className="truncate font-serif text-xl font-semibold tracking-tight text-brand-green sm:text-2xl">
              {t(`nav.${pageTranslationKey(pathname)}`)}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <ManagerClubMenu />
            {club && <div className="hidden items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5 shadow-sm lg:flex">
              <Avatar className="size-8 border border-border bg-muted">
                <AvatarImage src={club.logoURL} alt="" className="object-cover" />
                <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">{club.name.slice(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="max-w-44 truncate text-xs font-semibold text-brand-green">{club.name}</span>
            </div>}
            {featureFlags.notifications && <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-background shadow-sm"><NotificationDropdown /></div>}
          </div>
        </header>
        <main className="mx-auto min-w-0 max-w-[1600px] p-4 pb-24 sm:px-6 md:pb-8 lg:px-8">
          <AnimatedOutlet routeOrder={managerItems.map(item => item.to)} />
        </main>
      </div>
      <BottomNav items={managerItems} premium />
    </div>
  );
}

export function ProfileRoleLayout() {
  const role = useAuthStore(state => state.user?.role);
  return role === 'MANAGER' ? <ManagerLayout /> : <AppLayout />;
}
