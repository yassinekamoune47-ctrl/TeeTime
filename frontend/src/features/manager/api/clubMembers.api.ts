import { api } from '@/api/apiConfig';

export type MemberStatus = 'ACTIF' | 'EN_ATTENTE_PAIEMENT' | 'EXPIRE' | 'SUSPENDU';
export type MemberGender = 'MALE' | 'FEMALE';
export interface MemberMembershipOption { id: string; name: string; price: number; durationMonths: number; clubId: string; clubName: string; }
export interface MemberSubscription {
  id: string; membershipTitle: string | null; durationMonths: number | null; totalPrice: number;
  startDate: string; endDate: string; status: 'UPCOMING' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';
  paidAmount?: number; pendingAmount?: number;
}
export interface ClubMember {
  id: string; lastName: string; firstName: string; fullName: string; phone: string | null;
  gender: MemberGender | null;
  email: string | null; address: string | null; status: MemberStatus;
  membershipId: string | null; membershipType: string | null; membershipPrice: number | null; membershipDurationMonths: number | null; createdAt: string | null; clubId: string; clubName: string | null;
  history: { id: string; planName: string; status: string; paymentStatus: string; startDate: string | null; endDate: string | null; createdAt: string }[];
  subscriptions?: MemberSubscription[];
}
export type MemberInput = Pick<ClubMember, 'lastName' | 'firstName' | 'gender' | 'phone' | 'email' | 'address' | 'status' | 'membershipId'> & { clubId?: string };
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
};
