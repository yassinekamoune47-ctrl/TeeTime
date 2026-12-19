import { api } from '@/api/apiConfig';
import type { ApiResponse } from '@/features/auth/types';
import type { CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';

interface PageEnvelope<T> extends ApiResponse<T> { pagination?: { currentPage: number; perPage: number; total: number; lastPage: number }; }
export interface ClubTournamentInput { name: string; description: string; date: string; courseId: string; location: string; registrationOpensAt: string; registrationClosesAt: string; entryFee: string; maxParticipants: string; }

export const clubTournamentsApi = {
  list: async (params: { search: string; status: string; page: number; perPage: number }) => {
    const response = await api.get<PageEnvelope<TournamentResponse[]>>('/manager/tournaments', { params });
    return { items: response.data.data, pagination: response.data.pagination ?? { currentPage: 1, perPage: 15, total: 0, lastPage: 1 } };
  },
  create: async (data: ClubTournamentInput) => (await api.post<ApiResponse<TournamentResponse>>('/manager/tournaments', data)).data.data,
  update: async (id: string, data: ClubTournamentInput) => (await api.put<ApiResponse<TournamentResponse>>(`/manager/tournaments/${id}`, data)).data.data,
  timeZone: async () => (await api.get<ApiResponse<CompetitionTimeZone>>('/manager/tournaments/time-zone')).data.data,
  courses: async (clubId: string) => {
    const response = await api.get<Array<{ id: string | number; name: string; club_id: string | number; is_active: boolean }>>('/golf-courses');
    return response.data.filter(course => String(course.club_id) === clubId && course.is_active);
  },
};
