import {api} from "@/api/apiConfig.ts";
import type {ApiResponse, AuthUserDTO} from "@/features/auth/types.ts";
import type {ManagerListProps} from "@/features/manager/types.ts";
import type {EUStatus, SearchUsers} from "@/api/types.ts";
import type {updateUserDataRequest, updateUserPasswordRequest, User} from "@/types/user.types.ts";

interface RegistrationHistory {
    data: { id: number; tournament_id: number; name: string; status: string; payment_status: string | null;
        created_at: string | null; source: 'registration' | 'competition' }[];
    current_page: number;
    last_page: number;
}

export const userApi = {
    registrationHistory: (id: string, page: number, signal: AbortSignal) =>
        api.get<ApiResponse<RegistrationHistory>>(`/users/${id}/registration-history`, { params: { page }, signal })
            .then(response => response.data.data),
    getAllUsers: ({ page = 0, size = 10 }) =>
        api.post<ApiResponse<User[]>>('/users/all', { page, size }),

    searchUsers: (searchUser: SearchUsers) =>
        api.post<ApiResponse<User[]>>('/users/all', searchUser),

    getAllManagers: ({ page = 0, size = 10 }) =>
        api.post<ApiResponse<ManagerListProps[]>>('/users/managers', { page, size }),

    changeUserStatus: ({ userId, status }: { userId: string; status: Exclude<EUStatus, ''> }) =>
        api.patch('/users/change-status', { userId, status }),

    updateMyData: (data: updateUserDataRequest) =>
        api.patch<ApiResponse<AuthUserDTO>>('/users/updateMyData', data),

    updateMyPassword: (data: updateUserPasswordRequest) =>
        api.put('/users/updateMyPassword', data),

    updateMyProfilePicture: (file: File) => {
        const fd = new FormData();
        fd.append('profilePic', file);
        return api.put('/users/updateMyPP', fd);
    }
}
