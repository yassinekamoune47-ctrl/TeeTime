import { api } from '@/api/apiConfig';
import type { ApiResponse } from '@/features/auth/types';

interface SessionSettings {
  idleMinutes: number;
  defaultMinutes: number;
  maximumMinutes: number;
}

export const sessionSettingsApi = {
  get: () => api.get<ApiResponse<SessionSettings>>('/admin/settings/session').then(response => response.data.data),
  update: (idleMinutes: number) => api.put<ApiResponse<SessionSettings>>('/admin/settings/session', { idleMinutes })
    .then(response => response.data.data),
};
