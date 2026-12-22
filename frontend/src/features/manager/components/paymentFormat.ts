import { PAYMENT_METHOD_LABELS, type PaymentMethod } from '../api/clubPayments.api';

export const money = (value: number) =>
  `${value.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MAD`;

export const shortDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('fr-MA', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

/** "Espèces", or the free text the manager typed when the method is AUTRE. */
export const methodLabel = (method: PaymentMethod | null, detail?: string | null) => {
  if (!method) return 'Non précisé';
  if (method === 'AUTRE') return detail?.trim() || PAYMENT_METHOD_LABELS.AUTRE;
  return PAYMENT_METHOD_LABELS[method];
};
