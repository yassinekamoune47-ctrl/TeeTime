import { api } from '@/api/apiConfig';

export type MemberStatus = 'ACTIF' | 'EN_ATTENTE_PAIEMENT' | 'EXPIRE' | 'SUSPENDU';
export interface ClubMember {
  id: string; lastName: string; firstName: string; fullName: string; phone: string | null;
  email: string | null; address: string | null; status: MemberStatus;
  membershipId: string | null; membershipType: string | null; createdAt: string | null; clubId: string; clubName: string | null;
  history: { id: string; planName: string; status: string; paymentStatus: string; startDate: string | null; endDate: string | null; createdAt: string }[];
}
export type MemberInput = Pick<ClubMember, 'lastName' | 'firstName' | 'phone' | 'email' | 'address' | 'status' | 'membershipId'> & { clubId?: string };
export interface MemberPage { items: ClubMember[]; currentPage: number; perPage: number; total: number; lastPage: number; membershipTypes: { id: string; name: string; clubId: string; clubName: string }[]; clubs: { id: string; name: string }[]; }
interface ApiEnvelope<T> { data: T; pagination?: Omit<MemberPage, 'items' | 'membershipTypes' | 'clubs'>; membershipTypes?: MemberPage['membershipTypes']; clubs?: MemberPage['clubs']; }

export const clubMembersApi = {
  list: async (params: { search: string; status: string; membershipId: string; clubId?: string; page: number; perPage: number }) => {
    const response = await api.get<ApiEnvelope<ClubMember[]>>('/club-members', { params });
    return { items: response.data.data, ...(response.data.pagination ?? { currentPage: 1, perPage: 10, total: 0, lastPage: 1 }), membershipTypes: response.data.membershipTypes ?? [], clubs: response.data.clubs ?? [] };
  },
  get: async (id: string) => (await api.get<ApiEnvelope<ClubMember>>(`/club-members/${id}`)).data.data,
  create: async (data: MemberInput) => (await api.post<ApiEnvelope<ClubMember>>('/club-members', data)).data.data,
  update: async (id: string, data: MemberInput) => (await api.put<ApiEnvelope<ClubMember>>(`/club-members/${id}`, data)).data.data,
};
