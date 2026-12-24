import {useMutation} from "@tanstack/react-query";
import {authApi} from "@/api/endpoints/auth.api.ts";
import {toast} from "sonner";
import { useTranslation } from "react-i18next";
import {useAuthStore} from "@/features/auth/store.ts";
import { homeForRole } from '@/routes/navigation';
import { useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "@/lib/apiError.ts";
import axios from 'axios';

export function useMfaVerification() {
    const { t } = useTranslation('auth');
    const loginStore = useAuthStore((state) => state.login);
    const setMfaPending = useAuthStore((state) => state.setMfaPending);
    const navigate = useNavigate();

    return useMutation({
        mutationFn: authApi.mfaVerification,
        onSuccess: (response) => {
            if (response.data.success) {
                loginStore(response.data.data);
                toast.success(t('notification.loginSuccess'));
                navigate(homeForRole(useAuthStore.getState().user?.role), { replace: true });
            }
        },
        onError: (error) => {
            const status = axios.isAxiosError(error) ? error.response?.status : undefined;
            if (status === 401 || status === 429) {
                setMfaPending(false);
                navigate('/login?reason=mfa-expired', { replace: true });
            }
            toast.error(getApiErrorMessage(error, t('notification.mfaVerificationError')));
        }
    })
}
