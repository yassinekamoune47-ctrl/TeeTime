import { UserFacingError } from '@/lib/apiError';
import { api } from '@/api/apiConfig';
import type { ApiResponse } from '@/features/auth/types';
import type { CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import type { CompetitionState, Format } from '@/features/tournaments/competition.api';
import type { AddParticipantInput, ApexPageParams, ApexDashboardDTO, ApexGuest, ApexPlayer, GuestInput, GuestMergePreview, PaymentUpdate, PublicParticipant, RegistrationDTO, RegistrationFilters } from '@/features/tournaments/types';

/** MVP lifecycle plus legacy values, retained for existing tournaments. */
export type TournamentStatus =
  | 'BROUILLON'
  | 'A_VENIR'
  | 'INSCRIPTIONS_OUVERTES'
  | 'INSCRIPTIONS_FERMEES'
  | 'AVANT_TOURNOI'
  | 'EN_DIRECT'
  | 'TERMINE'
  | 'RESULTATS_PUBLIES'
  | 'ARCHIVE';

export interface TournamentResponse {
  id: string;
  name: string;
  description: string;
  date: string | null;
  location: string;
  courseName: string;
  clubId?: string | null;
  courseId?: string | null;
  clubName: string | null;
  status: TournamentStatus;
  catalogStatus?: TournamentStatus;
  imageUrl?: string | null;
  format?: Format;
  competitionState?: CompetitionState;
  registrationOpen?: boolean;
  canAddLateParticipant?: boolean;
  entryFee: number;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  localSchedule?: Record<'date' | 'registrationOpensAt' | 'registrationClosesAt', string | null>;
  maxParticipants: number | null;
  registeredCount: number;
  remainingPlaces: number | null;
  canRegister: boolean;
  isRegistered?: boolean;
  registrationBlockReason: string | null;
  configurationIncomplete: boolean;
  configurationIssues?: string[];
  /** Statuses the APEX lifecycle authorises from the current one. */
  nextStatuses: TournamentStatus[];
  registrationReopenBlockReason?: string | null;
}

export interface LeaderboardRow {
  round?: number | null;
  scorecardId: string;
  name: string;
  totalStrokes: number | null;
  relativeToPar: number | null;
  holesPlayed: number;
  finished: boolean;
  rank: string | null;
  isViewer: boolean;
}

export interface TournamentLeaderboard {
  state: 'DRAFT' | 'LIVE' | 'LOCKED' | 'OFFICIAL';
  pollIntervalMs: number | null;
  publishedAt: string | null;
  series: Record<'FIRST_SERIES' | 'SECOND_SERIES', LeaderboardRow[]>;
}

export type TournamentPayload = FormData | Record<string, unknown>;

export type TournamentSearchParams = {
  q?: string;
  view?: 'upcoming' | 'open' | 'live' | 'finished';
  clubId?: string;
  format?: Format;
  status?: string;
  location?: string;
  date?: string;
  page?: number;
  size?: number;
};

export const tournamentApi = {
  timeZone: () => api.get<ApiResponse<CompetitionTimeZone>>('/tournaments/time-zone', { timeout: 15_000 }).then(res => res.data.data),
  venues: async () => {
    const [clubs, courses] = await Promise.all([
      api.get<{ id: number; name: string; status: string }[]>('/clubs'),
      api.get<{ id: number; name: string; club_id: number }[]>('/golf-courses'),
    ]);
    return { clubs: clubs.data.filter(club => club.status === 'ACTIVE'), courses: courses.data };
  },
  // APEX Admin only: lists every tournament, drafts included.
  search: (params: TournamentSearchParams) =>
    api.post('/tournaments/search', params).then(res => res.data?.data as TournamentResponse[]),
  // Public catalogue reads do not depend on a CSRF cookie.
  publicSearch: async (params: TournamentSearchParams, signal: AbortSignal) => {
    const { data: page } = await api.get<ApiResponse<TournamentResponse[]> & { hasMore: boolean }>(
      '/tournaments/public-search', { params, signal, timeout: 15_000 },
    );
    if (page?.success !== true || !Array.isArray(page.data) || typeof page.hasMore !== 'boolean') {
      throw new UserFacingError('Le catalogue des tournois a renvoyé une réponse invalide. Veuillez réessayer.');
    }
    return page;
  },
  create: (data: TournamentPayload) => api.post('/tournaments', data).then(res => res.data?.data),
  update: (data: TournamentPayload) => {
    // PHP parses multipart uploads on POST; preserve the existing PUT operation.
    if (data instanceof FormData) {
      data.set('_method', 'PUT');
      return api.post('/tournaments', data).then(res => res.data?.data);
    }
    return api.put('/tournaments', data).then(res => res.data?.data);
  },
  delete: (id: string) => api.delete(`/tournaments/${id}`).then(res => res.data?.data),
  detail: (id: string) => api.get<ApiResponse<TournamentResponse>>(`/tournaments/${id}`).then(res => res.data.data),
  adminLeaderboard: (id: string, signal?: AbortSignal, round?: number) =>
    api.get<ApiResponse<TournamentLeaderboard>>(`/admin/tournaments/${id}/scoring/leaderboard`, { signal, params: { round } }).then(res => res.data.data),
  leaderboard: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<TournamentLeaderboard>>(`/tournaments/${id}/leaderboard`, { signal }).then(res => res.data.data),
  register: (id: string) => api.post<ApiResponse<RegistrationDTO>>(`/tournaments/${id}/registrations`).then(res => res.data.data),
  participants: (id: string, params: ApexPageParams) => api.get<ApiResponse<PublicParticipant[]>>(`/tournaments/${id}/participants`, { params }).then(res => res.data.data),
  myRegistrations: (params: ApexPageParams, signal?: AbortSignal) => api.get<ApiResponse<RegistrationDTO[]>>('/me/registrations', { params, signal }).then(res => res.data.data),
  cancelRegistration: (id: string) => api.delete<ApiResponse<RegistrationDTO>>(`/registrations/${id}`).then(res => res.data.data),
  updatePayment: ({ id, data }: { id: string; data: PaymentUpdate }) =>
    api.patch<ApiResponse<RegistrationDTO>>(`/admin/registrations/${id}/payment`, data).then(res => res.data.data),
  adminRegistrations: (id: string, params: RegistrationFilters & ApexPageParams) => api.get<ApiResponse<RegistrationDTO[]>>(`/admin/tournaments${id ? "/" + id : ""}/registrations`, { params }).then(res => res.data.data),
  addParticipant: ({ id, data }: { id: string; data: AddParticipantInput }) => api.post<ApiResponse<RegistrationDTO>>(`/admin/tournaments/${id}/participants`, data).then(res => res.data.data),
  updateEventHandicap: ({ id, handicapEvent }: { id: string; handicapEvent: number }) => api.patch<ApiResponse<RegistrationDTO>>(`/admin/registrations/${id}`, { handicapEvent }).then(res => res.data.data),
  participantsCsv: (id: string, params: RegistrationFilters) => api.get<Blob>(`/admin/tournaments/${id}/participants.csv`, { params, responseType: 'blob' }).then(res => res.data),
  players: (q: string, pagination: ApexPageParams) => api.get<ApiResponse<ApexPlayer[]>>('/admin/players', { params: { q, ...pagination } }).then(res => res.data.data),
  updatePlayer: ({ id, ...data }: { id: string } & Partial<Pick<GuestInput, 'firstName' | 'lastName' | 'phoneNumber' | 'gender' | 'currentHandicap'>>) =>
    api.patch<ApiResponse<ApexPlayer>>(`/admin/players/${id}`, data).then(res => res.data.data),
  guests: (q: string, pagination: ApexPageParams) => api.get<ApiResponse<ApexGuest[]>>('/admin/guests', { params: { q, ...pagination } }).then(res => res.data.data),
  createGuest: (data: GuestInput) => api.post<ApiResponse<ApexGuest>>('/admin/guests', data).then(res => res.data.data),
  updateGuest: ({ id, data }: { id: string; data: GuestInput }) => api.put<ApiResponse<ApexGuest>>(`/admin/guests/${id}`, data).then(res => res.data.data),
  archiveGuest: ({ id, archived }: { id: string; archived: boolean }) => api.patch<ApiResponse<ApexGuest>>(`/admin/guests/${id}/archive`, { archived }).then(res => res.data.data),
  guestMergePreview: ({ guestId, playerId }: { guestId: string; playerId: string }) =>
    api.get<ApiResponse<GuestMergePreview>>(`/admin/guests/${guestId}/merge-preview`, { params: { playerId } }).then(res => res.data.data),
  mergeGuest: ({ guestId, playerId, token }: { guestId: string; playerId: string; token: string }) =>
    api.post<ApiResponse<{ guest: ApexGuest; registrationCount: number }>>(`/admin/guests/${guestId}/merge`, { playerId, token, confirmed: true }).then(res => res.data.data),
  apexDashboard: () => api.get<ApiResponse<ApexDashboardDTO>>('/dashboard/apex').then(res => res.data.data),
};
