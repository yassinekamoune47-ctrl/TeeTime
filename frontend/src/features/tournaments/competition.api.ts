import { api } from '@/api/apiConfig';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';
import type { COMPETITION_FORMATS, CompetitionTimeZone, ENTRY_LABELS } from './competition-rules';

export type Format = keyof typeof COMPETITION_FORMATS;
export type EntryStatus = keyof typeof ENTRY_LABELS;
export type CompetitionState = 'DRAFT' | 'PUBLISHED' | 'SUSPENDED' | 'CANCELLED' | 'ARCHIVED';
export interface Category { name: string; min: number; max: number }
export interface CompetitionRules {
  categories: Category[]; conditions: string; approval: boolean; waitlist: boolean; official: boolean; source: string | null;
}
export interface Entry {
  id: string; reference: string; status: EntryStatus; handicap: number; category: string; name: string;
  tournamentId: string; tournamentName: string; date: string; competitionState: CompetitionState;
  imageUrl?: string | null; location?: string | null; courseName?: string | null; createdAt?: string | null;
}
export interface Group { round: number; time: string; hole: number; size: number; entryIds?: number[]; assigned?: boolean }
export interface Result { rank: number; score: string; category: string; players: string[]; entryIds: number[] }
export interface Competition extends TournamentResponse {
  format: Format; competitionState: CompetitionState; endsAt: string;
  rules: CompetitionRules; entry: Entry | null; groups: Group[]; results: Result[];
}
export interface AdminCompetition extends Competition {
  clubId: string; courseId: string; private: boolean;
  adminGroups: Group[]; adminResults: Result[]; participants: Entry[];
}
export interface ClubOption { id: number; name: string }
export interface CourseOption extends ClubOption { club_id: number; number_of_holes: number }
interface Page<T> { data: T[]; current_page: number; last_page: number }
interface AdminCatalog { events: Page<Competition>; clubs: ClubOption[]; courses: CourseOption[]; timeZone: CompetitionTimeZone }
type GroupInput = Pick<Group, 'round' | 'time' | 'hole' | 'entryIds'>;
type ResultInput = Pick<Result, 'rank' | 'score' | 'entryIds'>;

const base = '/admin/competitions';
export const competitionApi = {
  catalog: (page: number) => api.get<{ data: AdminCatalog }>(base, { params: { page } }).then(res => res.data.data),
  clubOptions: () => api.get<ClubOption[]>('/clubs').then(res => res.data),
  show: (id: string) => api.get<{ data: AdminCompetition }>(`${base}/${id}`).then(res => res.data.data),
  save: (data: FormData, id?: string) => {
    if (id) data.set('_method', 'PUT');
    return api.post<{ data: AdminCompetition }>(id ? `${base}/${id}` : base, data).then(res => res.data.data);
  },
  lifecycle: (id: string, action: string) => api.patch(`${base}/${id}/lifecycle`, { action }).then(res => res.data.data as AdminCompetition),
  decide: (id: string, entry: string, status: EntryStatus) =>
    api.patch(`${base}/${id}/entries/${entry}`, { status }).then(res => res.data.data as AdminCompetition),
  groups: (id: string, groups: GroupInput[]) => api.put(`${base}/${id}/groups`, { groups }).then(res => res.data.data as AdminCompetition),
  results: (id: string, results: ResultInput[]) => api.put(`${base}/${id}/results`, { results }).then(res => res.data.data as AdminCompetition),
  access: (id: string, code?: string) => api.post<{ data: Competition }>(`/competitions/${id}/access`, { code }).then(res => res.data.data),
  register: (id: string, handicap: number, acceptConditions: boolean, code?: string) =>
    api.post<{ data: Entry }>(`/competitions/${id}/entries`, { handicap, acceptConditions, code }).then(res => res.data.data),
  mine: (page: number, signal?: AbortSignal) => api.get<{ data: Page<Entry> }>('/me/competition-entries', { params: { page }, signal }).then(res => res.data.data),
};
