import {useTranslation} from "react-i18next";
import {useAuthStore} from "@/features/auth/store.ts";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {userApi} from "@/api/endpoints/user.api.ts";
import {toast} from "sonner";
import {getApiErrorMessage} from "@/lib/apiError.ts";
import {useInvalidateTournaments} from '@/features/tournaments/hooks';

export const useUpdateData = () => {
    const setUser = useAuthStore((state) => state.setUser);
    const client = useQueryClient();
    const {t} = useTranslation('app');
    const invalidateTournaments = useInvalidateTournaments();

    return useMutation({
        mutationFn: userApi.updateMyData,
        onSuccess: async ({ data }) => {
            await client.cancelQueries({ queryKey: ['auth', 'me'] });
            if (useAuthStore.getState().user?.id !== data.data.id) return;

            client.setQueryData(['auth', 'me'], data);
            setUser(data.data);
            await invalidateTournaments();
            toast.success(t('profile.profileTab.saved'));
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, t('profile.profileTab.saveError')));
        },
    });
}
