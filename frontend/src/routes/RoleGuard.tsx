import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '@/features/auth/store';
import { homeForRole } from '@/routes/navigation';
import { canAccessPage, type RestrictedPage } from '@/routes/page-access';

export function guardPage(page: RestrictedPage) {
  return function RoleGuard() {
    const user = useAuthStore((s) => s.user);
    if (!user) return <Navigate to="/login" replace />;
    return canAccessPage(page, user.role) ? <Outlet /> : <Navigate to={homeForRole(user.role)} replace />;
  };
}
