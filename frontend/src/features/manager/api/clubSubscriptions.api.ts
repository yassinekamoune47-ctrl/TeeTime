import { api } from '@/api/apiConfig';

export type SubscriptionPeriodicity = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus = 'UPCOMING' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';

export interface SubscriptionDueDate {
  id?: string;
  dueDate: string;
  amount: number | string;
  status?: 'PLANNED';
}

export interface ClubSubscription {
  id: string;
  clubMemberId: string;
  memberName: string;
  clubId: string;
  clubName: string | null;
  periodicity: SubscriptionPeriodicity;
  membershipId?: string | null;
  membershipTitle?: string | null;
  durationMonths?: number | null;
  totalPrice: number;
  startDate: string;
  endDate: string;
  status: SubscriptionStatus;
  scheduleVersion: number;
  dueDates: SubscriptionDueDate[];
  history?: { id: string; changedAt: string | null; changedBy: string | null; snapshot: { periodicity: SubscriptionPeriodicity; durationMonths?: number | null; membershipTitle?: string | null; totalPrice: number; startDate: string; endDate: string; schedule: SubscriptionDueDate[] } }[];
}

export interface SubscriptionInput {
  clubMemberId?: string;
  membershipId?: string;
  periodicity: SubscriptionPeriodicity;
  totalPrice: string;
  startDate: string;
  endDate: string;
  dueDates: { dueDate: string; amount: string }[];
}

export interface SubscriptionFormula {
  id: string;
  title: string;
  description: string;
  price: number;
  durationMonths: number;
  status: string;
}

interface Envelope<T> {
  data: T;
  pagination?: { currentPage: number; perPage: number; total: number; lastPage: number };
  clubs?: { id: string; name: string }[];
  summary?: { total: number; active: number; upcoming: number; expired: number };
}

export const clubSubscriptionsApi = {
  list: async (params: { search: string; clubId?: string; periodicity: string; status: string; expiresFrom: string; expiresTo: string; page: number; perPage: number }) => {
    const response = await api.get<Envelope<ClubSubscription[]>>('/club-subscriptions', { params });
    return {
      items: response.data.data,
      ...(response.data.pagination ?? { currentPage: 1, perPage: 10, total: 0, lastPage: 1 }),
      clubs: response.data.clubs ?? [],
      summary: response.data.summary ?? { total: 0, active: 0, upcoming: 0, expired: 0 },
    };
  },
  members: async (params: { search: string; clubId?: string; page: number; perPage: number }) => {
    const response = await api.get<Envelope<{ id: string; fullName: string; clubId: string; clubName: string }[]>>('/club-subscriptions/members', { params });
    return { items: response.data.data, ...(response.data.pagination ?? { currentPage: 1, perPage: 20, total: 0, lastPage: 1 }) };
  },
  formulas: async (clubId?: string) => {
    const response = await api.get<Envelope<SubscriptionFormula[]>>('/club-subscriptions/formulas', { params: clubId ? { clubId } : {} });
    return response.data.data;
  },
  get: async (id: string) => (await api.get<Envelope<ClubSubscription>>(`/club-subscriptions/${id}`)).data.data,
  create: async (input: SubscriptionInput) => (await api.post<Envelope<ClubSubscription>>('/club-subscriptions', input)).data.data,
  update: async (id: string, input: SubscriptionInput) => (await api.put<Envelope<ClubSubscription>>(`/club-subscriptions/${id}`, input)).data.data,
  remove: async (id: string) => (await api.delete<Envelope<null>>(`/club-subscriptions/${id}`)).data,
};
