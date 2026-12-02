import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import type { AdminRecentReservation } from '../types';

function formatDate(iso: string, locale: string) {
  if (!iso) return '—';
  return new Date(`${iso}T00:00:00`).toLocaleDateString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const STATUS_STYLES: Record<string, string> = {
  ACCEPTED: 'bg-emerald-500/10 text-emerald-700',
  CONFIRMED: 'bg-emerald-500/10 text-emerald-700',
  PENDING: 'bg-amber-500/10 text-amber-700',
  REJECTED: 'bg-red-500/10 text-red-700',
  CANCELLED: 'bg-muted text-muted-foreground',
  COMPLETED: 'bg-primary/10 text-primary',
};

export default function AdminReservationsTable({ reservations, showCreatedAt = false }: {
  reservations: (AdminRecentReservation & { createdAt?: string | null })[]; showCreatedAt?: boolean;
}) {
  const { t, i18n } = useTranslation('app');
  const createdDate = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'Africa/Casablanca' });
  return (
      <Card className="border-0 bg-white p-5 dark:bg-card dark:ring-border shadow-[0_12px_35px_rgba(21,59,43,0.07)] ring-1 ring-black/5 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-xs font-medium tracking-widest text-primary">
            {t('dashboard.admin.recentReservations.title')}
          </h3>
          <span className="text-xs text-muted-foreground">
            {t('dashboard.admin.recentReservations.count', { count: reservations.length })}
          </span>
        </div>

        {reservations.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('dashboard.admin.recentReservations.empty')}
          </p>
        ) : (
          <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring" tabIndex={0} role="region" aria-label={t('dashboard.admin.recentReservations.title')}>
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase tracking-wide text-muted-foreground">
                  {showCreatedAt && <th className="py-2 pr-4 font-medium">{t('dashboard.admin.details.createdAt')}</th>}
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.date')}</th>
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.time')}</th>
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.player')}</th>
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.club')}</th>
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.course')}</th>
                  <th className="py-2 pr-4 font-medium">{t('dashboard.admin.recentReservations.players')}</th>
                  <th className="py-2 font-medium">{t('dashboard.admin.recentReservations.status')}</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((reservation) => (
                  <tr key={reservation.id} className="border-b border-border/60 last:border-0">
                    {showCreatedAt && <td className="whitespace-nowrap py-2.5 pr-4 text-muted-foreground">{reservation.createdAt ? createdDate.format(new Date(reservation.createdAt)) : '—'}</td>}
                    <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-foreground">
                      {formatDate(reservation.reservationDate, i18n.language)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-muted-foreground">
                      {reservation.time || '—'}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-foreground">{reservation.playerName}</td>
                    <td className="py-2.5 pr-4 text-muted-foreground">{reservation.clubName || '—'}</td>
                    <td className="py-2.5 pr-4 text-muted-foreground">{reservation.courseName || '—'}</td>
                    <td className="py-2.5 pr-4 text-muted-foreground">{reservation.numberOfPlayers}</td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          STATUS_STYLES[reservation.status] ?? 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {t(`dashboard.admin.recentReservations.statuses.${reservation.status}`, {
                          defaultValue: reservation.status,
                        })}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
  );
}
