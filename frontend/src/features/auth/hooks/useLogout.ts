import {useMutation, useQueryClient} from "@tanstack/react-query";
import {authApi} from "@/api/endpoints/auth.api.ts";
import {useNavigate} from "react-router-dom";
import {toast} from "sonner";
import {useAuthStore} from "@/features/auth/store.ts";
import { login } from '@/routes/lazy';

export function useLogout() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const logoutStore = useAuthStore((state) => state.logout);
    const clearSession = () => {
        logoutStore();
        queryClient.clear();
        navigate('/login', { replace: true });
        try {
            window.localStorage.setItem('apex:logout', String(Date.now()));
        } catch {
            // The server session is already invalidated when storage is unavailable.
        }
    };
    return useMutation({
        mutationFn: () => {
            void login.lazy().catch(() => {
                // The router handles import failures when opening the route.
            });
            return authApi.logout();
        },
        onSuccess: () => {
            clearSession();
            toast.success('Vous êtes déconnecté.');
        },
        onError: () => {
            toast.error('La déconnexion a échoué. Veuillez réessayer.');
        },
    })
}
