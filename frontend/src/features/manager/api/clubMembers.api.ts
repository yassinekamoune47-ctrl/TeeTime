import { api } from '@/api/apiConfig';
import type { ClubPayment, SettlementStatus } from './clubPayments.api';

export type MemberStatus = 'ACTIF' | 'EN_ATTENTE_PAIEMENT' | 'EXPIRE' | 'SUSPENDU';
export type MemberGender = 'MALE' | 'FEMALE';
export interface MemberMembershipOption { id: string; name: string; price: number; durationMonths: number; clubId: string; clubName: string; }
export interface MemberSubscription {
  id: string; membershipTitle: string | null; durationMonths: number | null; totalPrice: number;
  startDate: string; endDate: string; status: 'UPCOMING' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';
  /** Present once the payments of the subscription are loaded (fiche adhérent). */
  paidAmount?: number; pendingAmount?: number; remainingAmount?: number;
  paymentStatus?: Exclude<SettlementStatus, 'NONE'>;
  payments?: ClubPayment[];
}
/** The member's balance across every subscription they hold. */
export interface MemberSettlement {
  totalPrice: number; paidAmount: number; pendingAmount: number; remainingAmount: number;
  subscriptionCount: number; paymentStatus: SettlementStatus;
}
export type CinSide = 'front' | 'back';
export interface CinDocument { url: string; type: 'image' | 'pdf'; }
export interface ClubMember {
  id: string; lastName: string; firstName: string; fullName: string; phone: string | null;
  gender: MemberGender | null;
  cinNumber?: string | null; birthDate?: string | null; cinFront?: CinDocument | null; cinBack?: CinDocument | null;
  emergencyContactName?: string | null; emergencyContactPhone?: string | null;
  email: string | null; address: string | null; status: MemberStatus;
  membershipId: string | null; membershipType: string | null; membershipPrice: number | null; membershipDurationMonths: number | null; createdAt: string | null; clubId: string; clubName: string | null;
  history: { id: string; planName: string; status: string; paymentStatus: string; startDate: string | null; endDate: string | null; createdAt: string }[];
  subscriptions?: MemberSubscription[];
  settlement?: MemberSettlement;
}
export type MemberInput = Pick<ClubMember, 'lastName' | 'firstName' | 'gender' | 'phone' | 'email' | 'address' | 'status' | 'membershipId' | 'cinNumber' | 'birthDate' | 'emergencyContactName' | 'emergencyContactPhone'> & { clubId?: string };
/** Per side: a File uploads, null deletes the stored document, undefined leaves it unchanged. */
export type CinChanges = Partial<Record<CinSide, File | null>>;
export const CIN_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const CIN_MAX_BYTES = 5 * 1024 * 1024;
export interface MemberPage { items: ClubMember[]; currentPage: number; perPage: number; total: number; lastPage: number; membershipTypes: MemberMembershipOption[]; clubs: { id: string; name: string }[]; summary: { total: number; active: number; inactive: number; newThisMonth: number }; }
interface ApiEnvelope<T> { data: T; pagination?: Omit<MemberPage, 'items' | 'membershipTypes' | 'clubs' | 'summary'>; summary?: MemberPage['summary']; membershipTypes?: MemberPage['membershipTypes']; clubs?: MemberPage['clubs']; }

export const clubMembersApi = {
  list: async (params: { search: string; status: string; membershipId: string; clubId?: string; page: number; perPage: number }) => {
    const response = await api.get<ApiEnvelope<ClubMember[]>>('/club-members', { params });
    return { items: response.data.data, ...(response.data.pagination ?? { currentPage: 1, perPage: 10, total: 0, lastPage: 1 }), summary: response.data.summary ?? { total: 0, active: 0, inactive: 0, newThisMonth: 0 }, membershipTypes: response.data.membershipTypes ?? [], clubs: response.data.clubs ?? [] };
  },
  get: async (id: string) => (await api.get<ApiEnvelope<ClubMember>>(`/club-members/${id}`)).data.data,
  create: async (data: MemberInput) => (await api.post<ApiEnvelope<ClubMember>>('/club-members', data)).data.data,
  update: async (id: string, data: MemberInput) => (await api.put<ApiEnvelope<ClubMember>>(`/club-members/${id}`, data)).data.data,
  uploadCin: async (id: string, side: CinSide, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return (await api.post<ApiEnvelope<ClubMember>>(`/club-members/${id}/cin/${side}`, body)).data.data;
  },
  deleteCin: async (id: string, side: CinSide) => (await api.delete<ApiEnvelope<ClubMember>>(`/club-members/${id}/cin/${side}`)).data.data,
  /** Identity documents are private: fetched with the session through the API client, never linked publicly. */
  cinBlob: async (id: string, side: CinSide, signal?: AbortSignal) => (await api.get<Blob>(`/club-members/${id}/cin/${side}`, { responseType: 'blob', signal })).data,
};
