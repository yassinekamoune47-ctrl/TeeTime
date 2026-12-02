import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { userApi } from "@/api/endpoints/user.api.ts";
import { authApi } from "@/api/endpoints/auth.api.ts";
import { useAuthStore } from "@/features/auth/store.ts";
import { getApiErrorMessage } from "@/lib/apiError.ts";

export function useChangePP() {
    const login = useAuthStore((state) => state.login);

    return useMutation({
        mutationFn: userApi.updateMyProfilePicture,
        onSuccess: async () => {
            try {
                const res = await authApi.me();
                if (res.data.success) {
                    login(res.data.data);
                }
                toast.success('Photo de profil mise à jour.');
            } catch {
                toast.error('Impossible de recharger le profil mis à jour.');
            }
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, 'Impossible de modifier la photo de profil.'));
        }
    });
}