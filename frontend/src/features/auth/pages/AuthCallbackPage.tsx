import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/features/auth/store';
import { authApi } from '@/api/endpoints/auth.api';
import { homeForRole } from '@/routes/navigation';
import { WorkspaceLoading } from '@/components/shared/WorkspaceLoading';

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void authApi.me().then(({ data }) => {
      if (!data.success || !data.data?.id) throw new Error('Session unavailable');
      login(data.data);
      navigate(homeForRole(data.data.role), { replace: true });
    }).catch(() => navigate('/login?google=session', { replace: true }));
  }, [login, navigate]);

  return <WorkspaceLoading />;
}
