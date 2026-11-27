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
export const REGISTRATION_STATUSES = ['CONFIRMED', 'PENDING_PAYMENT', 'PAYMENT_FAILED', 'INVITED', 'CANCELLED'] as const;
export type RegistrationStatus = typeof REGISTRATION_STATUSES[number];
export const PAYMENT_STATUSES = ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAID', 'WAIVED', 'NOT_REQUIRED', 'UNTRACKED'] as const;
export type PaymentStatus = typeof PAYMENT_STATUSES[number];
export type PaymentUpdate = { paymentStatus: Exclude<PaymentStatus, 'NOT_REQUIRED' | 'UNTRACKED'>; reason?: string };
export interface PaymentDetails {
  paymentStatus: PaymentStatus;
  paymentAmount: number | null;
}
export type RegistrationOrigin = 'PLAYER' | 'ADMIN' | 'GUEST';

export interface PublicParticipant {
  id: string;
  participantName: string;
  handicapEvent: number;
  category: RegistrationCategory;
  status: RegistrationStatus;
}

export interface RegistrationDTO extends PublicParticipant, PaymentDetails {
  tournamentId: string;
  userId: string | null;
  guestId: string | null;
  origin: RegistrationOrigin;
  createdAt: string;
  cancelledAt: string | null;
  canCancel: boolean;
  canEditHandicap: boolean;
  tournament: Pick<TournamentResponse, 'id' | 'name' | 'date' | 'location' | 'courseName' | 'status' | 'imageUrl' | 'entryFee'>;
}

export interface ApexPageParams {
  page: number;
  size: number;
}

export interface RegistrationFilters {
  q?: string;
  category?: RegistrationCategory;
  status?: RegistrationStatus;
  paymentStatus?: PaymentStatus;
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
  mergedIntoPlayerId: string | null;
  email: string | null;
  phoneNumber: string | null;
  archivedAt: string | null;
  active: boolean;
}

export interface ApexPlayer extends Omit<ApexGuest, 'currentHandicap' | 'mergedIntoPlayerId'> {
  currentHandicap: number | null;
  frmglLicenseNumber: string | null;
  status: string;
}

export interface GuestMergePreview {
  guest: ApexGuest;
  player: { id: string; name: string; email: string };
  registrations: {
    id: string;
    type: 'registrations' | 'competition_entries';
    tournamentId: string;
    tournamentName: string;
    status: RegistrationStatus | 'PENDING' | 'WAITLISTED' | 'REJECTED';
    reference: string | null;
  }[];
  conflicts: { tournamentId: string; tournamentName: string }[];
  token: string;
}

export type AddParticipantInput = (
  | { userId: string }
  | { guestId: string }
  | { guest: GuestInput }
) & { handicapEvent?: number; reason?: string };

export interface ApexDashboardDTO {
  tournaments: number;
  openTournaments: number;
  confirmedRegistrations: number;
  cancelledRegistrations: number;
  players: number;
  guests: number;
  recentRegistrations: RegistrationDTO[];
}
