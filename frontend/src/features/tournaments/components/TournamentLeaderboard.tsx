import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useTournamentLeaderboard } from '@/features/tournaments/hooks';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';

const series = ['FIRST_SERIES', 'SECOND_SERIES'] as const;

export function TournamentLeaderboard({ tournamentId, administrative = false, selection }: {
  tournamentId: string; administrative?: boolean;
  selection?: { rounds: number[]; round?: number; change: (round: number) => void };
}) {
  const { t, i18n } = useTranslation('tournaments');
  const headingId = useId();
  const [selectedRound, setRound] = useState<number>();
  const query = useTournamentLeaderboard(tournamentId, administrative, selection?.round);
  const board = query.data;
  if (board === null && !query.isError) return null;

  const publishedAt = board?.publishedAt && new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca',
  }).format(new Date(board.publishedAt));
  const number = new Intl.NumberFormat(i18n.language);
  const signed = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero' });
  const value = (score: number | null, format: Intl.NumberFormat) => score === null ? '—' : format.format(score);
  const rowsBySeries = series.flatMap(key => board?.series[key] ?? []);
  const rounds = selection?.rounds ?? [...new Set(rowsBySeries.flatMap(row => row.round == null ? [] : [row.round]))].sort((a, b) => a - b);
  const latestPlayedRound = rounds.findLast(candidate => rowsBySeries.some(row => row.round === candidate && row.holesPlayed > 0));
  const round = selection?.round ?? (selectedRound !== undefined && rounds.includes(selectedRound) ? selectedRound : latestPlayedRound ?? rounds[0]);

  return <section aria-labelledby={headingId} className="page-panel min-w-0 space-y-5 p-5 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 id={headingId} className="section-title text-brand-green">{t('leaderboard.title')}</h2>
        {publishedAt && !query.isError && <p className="text-sm text-muted-foreground">
          {t('leaderboard.publishedAt', { date: publishedAt })}
        </p>}
      </div>
      {board && !query.isError && <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" role="status">{t(`leaderboard.state.${board.state}`)}</Badge>
        {board.state === 'OFFICIAL' && <Button variant="outline" size="sm" disabled={query.isFetching}
          onClick={() => { void query.refetch(); }}>{t('leaderboard.refresh')}</Button>}
      </div>}
    </div>
    {rounds.length > 1 && <div className="max-w-48 space-y-2">
      <Label htmlFor={`${headingId}-round`}>{t('leaderboard.round')}</Label>
      <NativeSelect id={`${headingId}-round`} value={round} onChange={event => (selection?.change ?? setRound)(Number(event.target.value))}>
        {rounds.map(item => <option key={item} value={item}>{item}</option>)}
      </NativeSelect>
    </div>}
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} />
    {board && !query.isError && (board.state === 'DRAFT'
      ? <p className="text-sm text-muted-foreground">{t('leaderboard.draft')}</p>
      : <div className="space-y-5">
        {series.map(key => {
          const rows = board.series[key].filter(row => round === undefined || row.round === round);
          return <div key={key} className="min-w-0 overflow-hidden rounded-2xl border border-border shadow-xs">
          <h3 className="bg-forest px-4 py-3 font-serif text-base font-semibold tracking-wide text-on-forest">{t(`leaderboard.series.${key}`)}</h3>
          {rows.length === 0
            ? <p className="p-4 text-sm text-muted-foreground">{t('leaderboard.empty')}</p>
            : <table aria-label={t(`leaderboard.series.${key}`)} className="data-table w-full table-fixed text-sm">
              <thead>
                <tr>
                  <th scope="col" className="w-12 px-2 py-2.5 text-center sm:w-16">{t('leaderboard.rank')}</th>
                  <th scope="col" className="px-2 py-2.5 text-left">{t('leaderboard.player')}</th>
                  <th scope="col" className="w-14 px-2 py-2.5 text-center sm:w-24">{t('leaderboard.total')}</th>
                  <th scope="col" className="w-14 px-2 py-2.5 text-center sm:w-24">{t('leaderboard.par')}</th>
                  <th scope="col" className="w-16 px-2 py-2.5 text-center sm:w-24">{t('leaderboard.progress')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map(row => <tr key={row.scorecardId} className={row.isViewer ? 'bg-primary/15 font-medium' : 'hover:bg-muted/40'}>
                  <td className="px-2 py-3 text-center font-serif font-bold tabular-nums text-brand-ink">{row.rank ?? '—'}</td>
                  <th scope="row" className="px-2 py-3 text-left font-medium wrap-anywhere">
                    <span>{row.name}{row.isViewer && ` (${t('leaderboard.you')})`}</span>
                  </th>
                  <td className="px-2 py-3 text-center font-semibold wrap-anywhere tabular-nums">{value(row.totalStrokes, number)}</td>
                  <td className={`px-2 py-3 text-center font-semibold wrap-anywhere tabular-nums ${row.relativeToPar != null && row.relativeToPar < 0 ? 'text-success' : row.relativeToPar != null && row.relativeToPar > 0 ? 'text-warning' : 'text-foreground'}`}>{value(row.relativeToPar, signed)}</td>
                  <td className="px-2 py-3 text-center tabular-nums">
                    <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium" aria-label={row.finished ? t('leaderboard.complete') : t('leaderboard.holesPlayed', { count: row.holesPlayed })}>
                      {row.finished ? 'F' : `${row.holesPlayed}/18`}
                    </span>
                  </td>
                </tr>)}
              </tbody>
            </table>}
        </div>;
        })}
      </div>)}
  </section>;
}
