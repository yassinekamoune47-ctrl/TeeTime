import { api } from '@/api/apiConfig.ts';
import type { ApiResponse } from '@/features/auth/types.ts';
import type {
  CreateResponsibleRequest,
  Responsible,
  ResponsibleList,
  ResponsibleStatus,
  UpdateResponsibleRequest,
} from '@/features/admin/types/responsible.types.ts';

/** Super-admin endpoints for CLUB_MANAGER accounts. */
export const responsibleApi = {
  list: (params: {
    search?: string;
    status?: ResponsibleStatus;
    clubId?: number;
    perPage?: number;
    page?: number;
  }) =>
    api.get<ApiResponse<ResponsibleList>>('/admin/responsibles', {
      params: {
        ...(params.search ? { search: params.search } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.clubId ? { club_id: params.clubId } : {}),
        ...(params.perPage ? { perPage: params.perPage } : {}),
        ...(params.page ? { page: params.page } : {}),
      },
    }),

  create: (payload: CreateResponsibleRequest) =>
    api.post<ApiResponse<Responsible>>('/admin/responsibles', payload),

  update: (id: string, payload: UpdateResponsibleRequest) =>
    api.put<ApiResponse<Responsible>>(`/admin/responsibles/${id}`, payload),

  setStatus: (id: string, status: ResponsibleStatus) =>
    api.patch<ApiResponse<Responsible>>(`/admin/responsibles/${id}/status`, { status }),

  resetPassword: (id: string, temporaryPassword: string) =>
    api.post<ApiResponse<{ id: string }>>(`/admin/responsibles/${id}/reset-password`, { temporaryPassword }),

  reassign: (id: string, clubId: string) =>
    api.patch<ApiResponse<Responsible>>(`/admin/responsibles/${id}/club`, { clubId }),
};
