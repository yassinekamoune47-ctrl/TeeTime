import { api } from '@/api/apiConfig';

/** Stored values are historical: PENDING is the draft, PAID the validated (comptabilisé) payment. */
export type PaymentStatus = 'PENDING' | 'PAID';
export type PaymentMethod = 'ESPECES' | 'CARTE' | 'VIREMENT' | 'CHEQUE' | 'AUTRE';
/** How much of a subscription has actually been accounted for. */
export type SettlementStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'NONE';

export const PAYMENT_METHODS: PaymentMethod[] = ['ESPECES', 'CARTE', 'VIREMENT', 'CHEQUE', 'AUTRE'];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ESPECES: 'Espèces',
  CARTE: 'Carte bancaire',
  VIREMENT: 'Virement',
  CHEQUE: 'Chèque',
  AUTRE: 'Autre',
};
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = { PENDING: 'Brouillon', PAID: 'Comptabilisé' };
export const SETTLEMENT_LABELS: Record<SettlementStatus, string> = {
  UNPAID: 'Non payé',
  PARTIAL: 'Partiellement payé',
  PAID: 'Payé',
  NONE: 'Aucun abonnement',
};

export const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export interface PaymentAttachment { url: string; type: 'image' | 'pdf'; name: string }

export interface ClubPayment {
  id: string;
  clubId: string;
  clubName: string | null;
  clubSubscriptionId: string;
  memberName: string;
  subscriptionTitle: string | null;
  dueDateId: string | null;
  dueDate: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  method: PaymentMethod | null;
  methodDetail: string | null;
  reference: string | null;
  attachment: PaymentAttachment | null;
  paidAt: string | null;
  notes: string | null;
  createdAt: string | null;
  recordedBy: string | null;
}

/** A subscription seen from the payment side: what it costs and what is left on it. */
export interface PayableSubscription {
  id: string;
  membershipTitle: string | null;
  durationMonths: number | null;
  periodicity: 'MONTHLY' | 'YEARLY';
  startDate: string;
  endDate: string;
  status: 'UPCOMING' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';
  currency: string;
  totalPrice: number;
  paidAmount: number;
  pendingAmount: number;
  remainingAmount: number;
  paymentStatus: Exclude<SettlementStatus, 'NONE'>;
  dueDates: { id: string; dueDate: string; amount: number }[];
}

export interface PayableMember {
  id: string;
  fullName: string;
  cinNumber: string | null;
  status: string;
  subscriptions: PayableSubscription[];
}

export interface CreatePaymentInput {
  clubSubscriptionId: string;
  dueDateId?: string;
  amount: string;
  method?: PaymentMethod;
  methodDetail?: string;
  reference?: string;
  notes?: string;
  attachment?: File | null;
}

interface Envelope<T> {
  data: T;
  pagination?: { currentPage: number; perPage: number; total: number; lastPage: number };
  totals?: { paid: number; pending: number };
}

export const clubPaymentsApi = {
  list: async (params: { search: string; status: string; page: number; perPage: number }) => {
    const response = await api.get<Envelope<ClubPayment[]>>('/club-payments', { params });
    return {
      items: response.data.data,
      pagination: response.data.pagination ?? { currentPage: 1, perPage: 20, total: 0, lastPage: 1 },
      totals: response.data.totals ?? { paid: 0, pending: 0 },
    };
  },
  options: async (search: string) =>
    (await api.get<Envelope<PayableMember[]>>('/club-payments/options', { params: search ? { search } : {} })).data.data,
  /** The same payload narrowed to one adhérent, for the dialog opened from their fiche. */
  optionsForMember: async (memberId: string) =>
    (await api.get<Envelope<PayableMember[]>>('/club-payments/options', { params: { memberId } })).data.data,
  create: async (input: CreatePaymentInput) => {
    const body = new FormData();
    body.append('clubSubscriptionId', input.clubSubscriptionId);
    body.append('amount', input.amount);
    if (input.dueDateId) body.append('dueDateId', input.dueDateId);
    if (input.method) body.append('method', input.method);
    if (input.methodDetail) body.append('methodDetail', input.methodDetail);
    if (input.reference) body.append('reference', input.reference);
    if (input.notes) body.append('notes', input.notes);
    if (input.attachment) body.append('attachment', input.attachment);
    return (await api.post<Envelope<ClubPayment>>('/club-payments', body)).data.data;
  },
  validate: async (id: string, data: { method?: PaymentMethod; methodDetail?: string; reference?: string }) =>
    (await api.patch<Envelope<ClubPayment>>(`/club-payments/${id}/mark-paid`, data)).data.data,
  discard: async (id: string) => {
    await api.delete(`/club-payments/${id}`);
  },
  /** The attachment lives on a private disk, so it is fetched through the authenticated client. */
  attachmentBlob: async (id: string) =>
    (await api.get<Blob>(`/club-payments/${id}/attachment`, { responseType: 'blob' })).data,
};
