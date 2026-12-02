import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/features/auth/store.ts';
import { authApi } from '@/api/endpoints/auth.api';
import { homeForRole } from '@/routes/navigation';
import { UserFacingError } from '@/lib/apiError';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toUser, type LoginDTO } from '@/features/auth/types';
import { dashboard, dashboardModules } from '@/routes/lazy';

export function useLogin() {
    const loginStore = useAuthStore((state) => state.login);
    const setMfaPending = useAuthStore((state) => state.setMfaPending);
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { t } = useTranslation('auth');
    return useMutation({
        mutationFn: async (credentials: LoginDTO) => {
            const { data } = await authApi.login(credentials);
            if (Array.isArray(data?.availableMethods)) return data;
            if (data?.success !== true || !data.data?.id) {
                throw new UserFacingError(t('login.invalidResponse'));
            }

            const { role } = toUser(data.data);
            if ((role === 'ADMIN' || role === 'MANAGER' || role === 'PLAYER') && homeForRole(role) === '/dashboard') {
                void Promise.all([dashboard.lazy(), dashboardModules[role]()]).catch(() => {
                    // The router handles import failures when opening the route.
                });
            }

            const session = await authApi.me();
            if (session.data?.success !== true || session.data.data?.id !== data.data.id) {
                throw new UserFacingError(t('login.sessionUnavailable'));
            }

            return { ...data, data: session.data.data };
        },
        onSuccess: (response) => {
            // Drop any cached data from a previous session before hydrating
            // the new account, otherwise the old dashboard can flash through.
            queryClient.clear();

            // MFA response has availableMethods, NOT success
            if (response.availableMethods) {
                setMfaPending(true);
                navigate('/mfa-verification');
                return;
            }

            // Normal login response has success
            if (response.success) {
                loginStore(response.data);
                setMfaPending(false);
                navigate(homeForRole(useAuthStore.getState().user?.role), { replace: true });
            }
        },
    });
}
