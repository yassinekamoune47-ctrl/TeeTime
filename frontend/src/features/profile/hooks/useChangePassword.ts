import {useMutation} from "@tanstack/react-query";
import {toast} from "sonner";
import {userApi} from "@/api/endpoints/user.api.ts";
import {getApiErrorMessage} from "@/lib/apiError.ts";

export function useChangePassword() {
    return useMutation({
        mutationFn: userApi.updateMyPassword,
        onSuccess: () => {
            toast.success('Mot de passe mis à jour.');
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, 'Impossible de modifier le mot de passe.'));
        }
    })
}