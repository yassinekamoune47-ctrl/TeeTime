import { useMutation } from '@tanstack/react-query';
import { useAuthStore } from '@/features/auth/store.ts';
import { authApi } from '@/api/endpoints/auth.api';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '@/lib/apiError.ts';

export function useActivateMfa() {
    const { t } = useTranslation('auth');
    const setMfaPending = useAuthStore((state) => state.setMfaPending);
    const navigate = useNavigate();

    return useMutation({
        mutationFn: authApi.activateMfa,
        onSuccess: () => {
            setMfaPending(true);     // ← lets the verification page through its guard
            toast.success(t('mfa.codeSent', 'Le code d’activation vous a été envoyé par e-mail.'));
            navigate('/mfa-verification');
        },
        onError: (error) => {
            toast.error(getApiErrorMessage(error, t('notification.mfaActivationError', 'Impossible d’activer la double authentification.')));
        }
    });
}