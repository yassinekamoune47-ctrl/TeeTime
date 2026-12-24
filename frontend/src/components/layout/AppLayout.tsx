import { useAuthStore } from '@/features/auth/store';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import Sidebar, { type NavItem } from './Sidebar';
import BottomNav from './BottomNav';
import { AnimatedOutlet, ScrollToTop } from './RouteTransition';
import { ChevronRight } from 'lucide-react';
import { sidebarNavigationForRole } from '@/routes/navigation';
import { featureFlags } from '@/routes/feature-flags';
import { canAccessPage } from '@/routes/page-access';
import NotificationDropdown from '@/features/notifications/components/NotificationDropdown';
import { useManagerDashboard } from '@/features/dashboard/hooks/useManagerDashboard';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export default function AppLayout() {
  const role = useAuthStore((s) => s.user?.role || 'PLAYER');
  const user = useAuthStore((s) => s.user);
  const { t } = useTranslation('app');
  const { pathname } = useLocation();
  const items = sidebarNavigationForRole(role);
  const canOpenProfile = canAccessPage('profile', role);
  const isAdminWorkspace = role === 'ADMIN';
  const isManagerWorkspace = role === 'MANAGER';
  const premiumWorkspace = true;
  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || 'A';
  const { data: managerDashboard } = useManagerDashboard({ enabled: isManagerWorkspace });
  const managedClub = isManagerWorkspace ? managerDashboard?.club : null;

  return (
    <div className="min-h-screen bg-background">
      <ScrollToTop />
      <Sidebar items={items} premium={premiumWorkspace} club={managedClub ? { name: managedClub.name, logoURL: managedClub.logoURL } : null} />

      <div className="pt-20 md:ml-20 xl:ml-72">
        {/* Top bar */}
        <header className="fixed inset-x-0 top-0 z-50 flex h-20 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 shadow-panel backdrop-blur-xl sm:px-6 md:left-20 lg:px-8 xl:left-72">
          <div className="min-w-0">
            {isAdminWorkspace && <p className="mb-0.5 hidden items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-ink sm:flex">Teepal <ChevronRight size={11} /> Administration</p>}
            {managedClub && <p className="mb-0.5 hidden items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-ink sm:flex">Teepal <ChevronRight size={11} /> {managedClub.name}</p>}
            <h1 className="truncate font-serif text-xl font-semibold tracking-tight text-brand-green sm:text-2xl">
              {t('nav.' + getCurrentPageKey(pathname, items))}
            </h1>
          </div>

          {/* Workspace actions */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            {managedClub && (
              <div className="hidden items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5 shadow-sm lg:flex">
                <Avatar className="size-8 border border-border bg-muted">
                  <AvatarImage src={managedClub.logoURL} alt="" className="object-cover" />
                  <AvatarFallback className="bg-primary/10 text-[10px] font-bold text-primary">{managedClub.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="max-w-44 truncate text-xs font-semibold text-brand-green">{managedClub.name}</span>
              </div>
            )}
            {featureFlags.notifications && <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-background shadow-sm"><NotificationDropdown /></div>}
            {canOpenProfile && <Link to="/profile" aria-label={t('nav.profile')} className="group flex items-center gap-3 rounded-xl border border-border bg-card py-1.5 pl-1.5 pr-2 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-ring sm:pr-4">
              <span className="flex size-9 items-center justify-center rounded-xl bg-forest-elevated text-xs font-bold text-on-forest shadow-sm">{initials}</span>
              <span className="hidden min-w-0 max-w-40 text-left sm:block">
                <span className="block truncate text-sm font-semibold leading-tight text-foreground">{user?.firstName} {user?.lastName}</span>
                <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-brand-ink">{role === 'ADMIN' ? t('nav.administrator') : managedClub?.name ?? t('nav.manager')}</span>
              </span>
            </Link>}
          </div>
        </header>

        <main className="mx-auto min-w-0 max-w-[1600px] p-4 pb-24 sm:px-6 md:pb-8 lg:px-8">
          <AnimatedOutlet routeOrder={items.flatMap(item => [item.to, ...(item.children?.map(child => child.to) ?? [])])} />
        </main>
      </div>

      <BottomNav items={items} premium={premiumWorkspace} />
    </div>
  );
}

function getCurrentPageKey(pathname: string, items: NavItem[]): string {
  if (pathname === '/admin/dashboard') return 'dashboard';
  if (pathname === '/notifications') return 'notifications';
  const match = items.flatMap(item => [item, ...(item.children ?? [])]).find(item => pathname.toLowerCase().replace(/\/+$/, '') === item.to || pathname.toLowerCase().startsWith(item.to + '/'));
  return match ? match.key.replace('nav.', '') : 'tournaments';
}
