import { api } from '@/api/apiConfig';

export interface ClubPayment {
  id: string; clubId: string; clubName: string | null; clubSubscriptionId: string; memberName: string;
  dueDateId: string | null; dueDate: string | null; amount: number; currency: string; status: 'PENDING' | 'PAID';
  method: string | null; reference: string | null; paidAt: string | null; notes: string | null; createdAt: string | null; recordedBy: string | null;
}
interface Envelope<T> { data: T; pagination?: { currentPage: number; perPage: number; total: number; lastPage: number }; totals?: { paid: number; pending: number }; }

export const clubPaymentsApi = {
  list: async (params: { search: string; status: string; page: number; perPage: number }) => {
    const response = await api.get<Envelope<ClubPayment[]>>('/club-payments', { params });
    return { items: response.data.data, pagination: response.data.pagination ?? { currentPage: 1, perPage: 20, total: 0, lastPage: 1 }, totals: response.data.totals ?? { paid: 0, pending: 0 } };
  },
  create: async (data: { clubSubscriptionId: string; dueDateId?: string; amount: string; status: 'PENDING' | 'PAID'; method?: string; reference?: string; notes?: string }) =>
    (await api.post<Envelope<ClubPayment>>('/club-payments', data)).data.data,
  markPaid: async (id: string, data: { method?: string; reference?: string }) =>
    (await api.patch<Envelope<ClubPayment>>(`/club-payments/${id}/mark-paid`, data)).data.data,
};
