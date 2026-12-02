import type { TournamentResponse, TournamentStatus } from '@/api/endpoints/tournament.api';

export type { TournamentStatus };

export interface Tournament extends TournamentResponse {
  image: string;
}

export interface TournamentFilterValues {
  date: string;
  location: string;
  status: string;
}

export type RegistrationCategory = 'FIRST_SERIES' | 'SECOND_SERIES';
export type RegistrationStatus = 'CONFIRMED' | 'CANCELLED';
export type RegistrationOrigin = 'PLAYER' | 'ADMIN' | 'GUEST';

export interface PublicParticipant {
  id: string;
  participantName: string;
  handicapEvent: number;
  category: RegistrationCategory;
  status: RegistrationStatus;
}

export interface RegistrationDTO extends PublicParticipant {
  tournamentId: string;
  userId: string | null;
  guestId: string | null;
  origin: RegistrationOrigin;
  createdAt: string;
  cancelledAt: string | null;
  canCancel: boolean;
  canEditHandicap: boolean;
  tournament: Pick<TournamentResponse, 'id' | 'name' | 'date' | 'location' | 'courseName' | 'status' | 'imageUrl'>;
}

export interface ApexPageParams {
  page: number;
  size: number;
}

export interface RegistrationFilters {
  q?: string;
  category?: RegistrationCategory;
  status?: RegistrationStatus;
}

export interface GuestInput {
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  currentHandicap: number;
  email?: string;
  phoneNumber?: string;
}

export interface ApexGuest extends Omit<GuestInput, 'email' | 'phoneNumber'> {
  id: string;
  email: string | null;
  phoneNumber: string | null;
  archivedAt: string | null;
  active: boolean;
}

export interface ApexPlayer extends Omit<ApexGuest, 'currentHandicap'> {
  currentHandicap: number | null;
  frmglLicenseNumber: string | null;
  status: string;
}

export type AddParticipantInput = (
  | { userId: string }
  | { guestId: string }
  | { guest: GuestInput }
) & { handicapEvent?: number };

export interface ApexDashboardDTO {
  tournaments: number;
  openTournaments: number;
  confirmedRegistrations: number;
  cancelledRegistrations: number;
  players: number;
  guests: number;
  recentRegistrations: RegistrationDTO[];
}
