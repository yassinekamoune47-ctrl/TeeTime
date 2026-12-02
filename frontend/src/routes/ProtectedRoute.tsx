import {useAuthStore} from "@/features/auth/store.ts";
import {useAuth} from "@/features/auth/hooks/useAuth.ts";
import {Navigate, Outlet} from "react-router-dom";
import { WorkspaceLoading } from '@/components/shared/WorkspaceLoading';
import { useEffect } from 'react';

export default function ProtectedRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { isLoading } = useAuth(); // calling it will trigger the queryFn which calls the GET /auth/me, which zustand via loginStore()

  useEffect(() => {
    if (!isAuthenticated) return;

    const root = document.getElementById('root');
    const hide = () => { root?.setAttribute('hidden', ''); };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
      root?.removeAttribute('hidden');
    };
  }, [isAuthenticated]);

  if (isLoading) {
    return <WorkspaceLoading />;
  }

  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
}
