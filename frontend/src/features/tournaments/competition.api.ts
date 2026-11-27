import { api } from '@/api/apiConfig';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';
import type { COMPETITION_FORMATS, CompetitionTimeZone, ENTRY_LABELS } from './competition-rules';
import type { AddParticipantInput, PaymentDetails, PaymentUpdate } from './types';

export type Format = keyof typeof COMPETITION_FORMATS;
export type EntryStatus = keyof typeof ENTRY_LABELS;
export type CompetitionState = 'DRAFT' | 'PUBLISHED' | 'SUSPENDED' | 'CANCELLED' | 'ARCHIVED';
export interface Category { name: string; min: number; max: number }
export interface CompetitionRules {
  categories: Category[]; conditions: string; approval: boolean; waitlist: boolean; official: boolean; source: string | null;
}
export interface Entry extends PaymentDetails {
  id: string; reference: string; status: EntryStatus; handicap: number; category: string; name: string;
  decisionStatus: 'PENDING' | 'CONFIRMED' | 'WAITLISTED' | 'REJECTED' | 'CANCELLED';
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
  groupsRevision: string;
  adminGroups: Group[]; adminResults: Result[]; participants: Entry[];
}
export interface ClubOption { id: number; name: string }
export interface CourseOption extends ClubOption { club_id: number; number_of_holes: number }
export interface CoursePars {
  golfCourseId: string;
  holes: { holeNumber: number; par: number }[];
  totalPar: number | null;
}
export interface ScoringHole {
  id: string;
  golfCourseHoleId: string;
  holeNumber: number;
  par: number;
}
export interface ScoringConfiguration {
  tournamentId: string;
  golfCourseId: string;
  frozenAt: string | null;
  state: 'DRAFT' | 'LIVE' | 'LOCKED' | 'OFFICIAL';
  canEditPars: boolean;
  canEnterScores: boolean;
  holes: ScoringHole[];
}
export interface HoleScore {
  id: string;
  scorecardId: string;
  tournamentScoringHoleId: string;
  strokes: number;
  version: number;
  recordedBy: string;
  updatedBy: string | null;
}
interface ScorecardDetails { id: string; name: string; category: string; scores: HoleScore[] }
export type ApexScorecard = ScorecardDetails & { registrationId: null; competitionEntryId: string; round: number };
export type HistoricalScorecard = ScorecardDetails & { registrationId: string };
export type Scorecard = ApexScorecard | HistoricalScorecard;
export interface GeneratedScorecards { created: number; scorecards: Scorecard[] }
export interface ScoringGroup {
  groupId: string; round: number; time: string; hole: number; entryIds?: number[]; scorekeeperUserId: number | null;
}
export interface ScoringAssignment { id: string; name: string; groups: ScoringGroup[] }
export interface ScoringWorkspace { groups: ScoringGroup[]; configuration: ScoringConfiguration | null; cards: Scorecard[] }
export interface ScorekeeperAccount { id: number; name: string; status: string }
export type ScoringAction = 'freeze' | 'lock' | 'publish' | 'reopen';
interface Page<T> { data: T[]; current_page: number; last_page: number }
interface AdminCatalog { events: Page<Competition>; clubs: ClubOption[]; courses: CourseOption[]; timeZone: CompetitionTimeZone }
type GroupInput = Pick<Group, 'round' | 'time' | 'hole' | 'entryIds'>;
type ResultInput = Pick<Result, 'rank' | 'score' | 'entryIds'>;

const base = '/admin/competitions';
const scoring = (id: string) => `/admin/tournaments/${id}/scoring`;
export const competitionApi = {
  coursePars: (id: string, signal?: AbortSignal) =>
    api.get<{ data: CoursePars }>('/admin/golf-courses/' + id + '/pars', { signal }).then(res => res.data.data),
  saveCoursePars: (id: string, holes: CoursePars['holes']) =>
    api.put<{ data: CoursePars }>('/admin/golf-courses/' + id + '/pars', { holes }).then(res => res.data.data),
  scoringCourses: (signal?: AbortSignal) =>
    api.get<CourseOption[]>('/golf-courses', { signal }).then(res => res.data),
  scoringAssignments: (signal?: AbortSignal) =>
    api.get<{ data: ScoringAssignment[] }>('/scorekeeper/assignments', { signal }).then(res => res.data.data),
  scoringWorkspace: (id: string, signal?: AbortSignal) =>
    api.get<{ data: ScoringWorkspace }>(`/scorekeeper/tournaments/${id}`, { signal }).then(res => res.data.data),
  saveScore: (id: string, card: string, hole: string, strokes: number, version?: number) => {
    const url = `${scoring(id)}/scorecards/${card}/holes/${hole}`;
    return (version ? api.patch<{ data: HoleScore }>(url, { strokes, version }) : api.post<{ data: HoleScore }>(url, { strokes }))
      .then(res => res.data.data);
  },
  scorekeepers: (signal?: AbortSignal) =>
    api.get<{ data: ScorekeeperAccount[] }>('/admin/scorekeepers', { signal }).then(res => res.data.data),
  createScorekeeper: (data: { firstName: string; lastName: string; email: string; password: string }) =>
    api.post<{ data: ScorekeeperAccount }>('/admin/scorekeepers', data).then(res => res.data.data),
  promoteScorekeeper: (id: string) => api.put(`/admin/scorekeepers/${id}`),
  scoringGroups: (id: string, signal?: AbortSignal) =>
    api.get<{ data: ScoringGroup[] }>(`${scoring(id)}/groups`, { signal }).then(res => res.data.data),
  assignScorekeeper: (id: string, group: string, scorekeeperUserId: number | null) =>
    api.put<{ data: ScoringGroup[] }>(`${scoring(id)}/groups/${group}`, { scorekeeperUserId }).then(res => res.data.data),
  configureScoring: (id: string, golfCourseId: number, holes: { holeNumber: number; par: number }[]) =>
    api.put<{ data: ScoringConfiguration }>(`${scoring(id)}/configuration`, { golfCourseId, holes }).then(res => res.data.data),
  scoringAction: (id: string, action: ScoringAction) =>
    api.post<{ data: ScoringConfiguration }>(`${scoring(id)}/${action}`).then(res => res.data.data),
  scoringConfiguration: (id: string, signal?: AbortSignal) =>
    api.get<{ data: ScoringConfiguration }>(`${scoring(id)}/configuration`, { signal }).then(res => res.data.data),
  scorecards: (id: string, signal?: AbortSignal, round?: number) =>
    api.get<{ data: Scorecard[] }>(`${scoring(id)}/scorecards`, { signal, params: { round } }).then(res => res.data.data),
  generateScorecards: (id: string) =>
    api.post<{ data: GeneratedScorecards }>(`${scoring(id)}/scorecards`).then(res => res.data.data),
  catalog: (page: number) => api.get<{ data: AdminCatalog }>(base, { params: { page } }).then(res => res.data.data),
  clubOptions: () => api.get<ClubOption[]>('/clubs', { timeout: 15_000 }).then(res => res.data),
  show: (id: string) => api.get<{ data: AdminCompetition }>(`${base}/${id}`).then(res => res.data.data),
  save: (data: FormData, id?: string) => {
    if (id) data.set('_method', 'PUT');
    return api.post<{ data: AdminCompetition }>(id ? `${base}/${id}` : base, data).then(res => res.data.data);
  },
  lifecycle: (id: string, action: string) => api.patch(`${base}/${id}/lifecycle`, { action }).then(res => res.data.data as AdminCompetition),
  decide: (id: string, entry: string, status: EntryStatus) =>
    api.patch(`${base}/${id}/entries/${entry}`, { status }).then(res => res.data.data as AdminCompetition),
  updatePayment: (id: string, entry: string, data: PaymentUpdate) =>
    api.patch<{ data: AdminCompetition }>(`${base}/${id}/entries/${entry}/payment`, data).then(res => res.data.data),
  invite: (id: string, { handicapEvent, ...data }: AddParticipantInput) =>
    api.post<{ data: AdminCompetition }>(`${base}/${id}/entries`, { ...data, handicap: handicapEvent }).then(res => res.data.data),
  groups: (id: string, groups: GroupInput[], groupsRevision?: string) =>
    api.put(`${base}/${id}/groups`, { groups, groupsRevision }).then(res => res.data.data as AdminCompetition),
  results: (id: string, results: ResultInput[]) => api.put(`${base}/${id}/results`, { results }).then(res => res.data.data as AdminCompetition),
  access: (id: string, code?: string) => api.post<{ data: Competition }>(`/competitions/${id}/access`, { code }).then(res => res.data.data),
  register: (id: string, handicap: number, acceptConditions: boolean, code?: string) =>
    api.post<{ data: Entry }>(`/competitions/${id}/entries`, { handicap, acceptConditions, code }).then(res => res.data.data),
  mine: (page: number, signal?: AbortSignal) => api.get<{ data: Page<Entry> }>('/me/competition-entries', { params: { page }, signal }).then(res => res.data.data),
};
