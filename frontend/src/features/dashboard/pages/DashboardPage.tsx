import { useAuthStore } from '@/features/auth/store';
import { lazy, Suspense } from 'react';
import { dashboardModules } from '@/routes/lazy';
import { WorkspaceLoading } from '@/components/shared/WorkspaceLoading';

const ApexDashboard = lazy(dashboardModules.ADMIN);
const PlayerDashboard = lazy(dashboardModules.PLAYER);
const ManagerDashboard = lazy(dashboardModules.MANAGER);

export default function DashboardPage() {
  const role = useAuthStore((s) => s.user?.role);

  return (
    <Suspense fallback={<WorkspaceLoading />}>
      {role === 'ADMIN' && <ApexDashboard />}
      {role === 'MANAGER' && <ManagerDashboard />}
      {role === 'PLAYER' && <PlayerDashboard />}
    </Suspense>
  );
}
