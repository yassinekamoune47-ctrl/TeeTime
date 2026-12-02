import {useMutation, useQueryClient} from "@tanstack/react-query";
import {userApi} from "@/api/endpoints/user.api.ts";
import {toast} from "sonner";
import {getApiErrorMessage} from "@/lib/apiError";

export const useChangeUserStatus = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: userApi.changeUserStatus,
        onSuccess: async ({ data }) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['searchUsers'] }),
                queryClient.invalidateQueries({ queryKey: ['apex'] }),
                queryClient.invalidateQueries({ queryKey: ['tournaments'] }),
            ]);
            toast.success(data.message);
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, 'La modification du statut a échoué. Veuillez réessayer.'));
        }
    })
}
