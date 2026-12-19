import { useId } from 'react';
import { isAxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getApiErrorMessage, UserFacingError } from '@/lib/apiError';
import { RequestState } from '@/features/tournaments/components/RegistrationTools';
import { organizeScorecards } from '@/features/tournaments/competition-scorecards';
import { moroccoDateTime, type CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import type { Entry, Group, Scorecard, ScoringHole } from '@/features/tournaments/competition.api';
import { type useCompetitionScorecards, useSingleSubmit } from '@/features/tournaments/hooks';

function responseStatus(error: unknown) {
  return isAxiosError(error) ? error.response?.status : undefined;
}

function ScorecardDetails({ card, holes }: { card: Scorecard; holes: ReadonlyMap<string, ScoringHole> }) {
  const { t } = useTranslation('tournaments');
  const scores = card.scores.map(score => ({ score, hole: holes.get(score.tournamentScoringHoleId) }))
    .sort((a, b) => (a.hole?.holeNumber ?? Infinity) - (b.hole?.holeNumber ?? Infinity));

  return <details className="min-w-0 rounded-xl border border-border/80 bg-card shadow-xs">
    <summary className="cursor-pointer rounded-xl px-4 py-3 font-medium wrap-anywhere transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring">
      <span className="font-serif font-semibold text-brand-green">{card.name}</span> <span className="font-normal text-muted-foreground">· {card.category}</span>
    </summary>
    <div className="space-y-3 border-t border-border/70 px-4 py-3 text-sm wrap-anywhere">
      <dl className="grid gap-2 rounded-lg bg-background/60 p-3 sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">{t('scorecards.cardId')}</dt><dd className="font-medium tabular-nums">{card.id}</dd></div>
        {card.registrationId === null ? <>
          <div><dt className="text-xs text-muted-foreground">{t('scorecards.entryId')}</dt><dd className="font-medium tabular-nums">{card.competitionEntryId}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t('scorecards.roundLabel')}</dt><dd className="font-medium tabular-nums">{card.round}</dd></div>
        </> : <div><dt className="text-xs text-muted-foreground">{t('scorecards.registrationId')}</dt><dd className="font-medium tabular-nums">{card.registrationId}</dd></div>}
      </dl>
      {scores.length === 0 ? <p className="text-muted-foreground">{t('scorecards.noScores')}</p> :
        <div className="overflow-hidden rounded-xl border border-border">
          <table aria-label={t('scorecards.scoresFor', { name: card.name })} className="data-table w-full table-fixed text-left">
            <thead>
              <tr>
                <th scope="col">{t('scorecards.hole')}</th>
                <th scope="col">{t('scorecards.par')}</th>
                <th scope="col">{t('scorecards.strokes')}</th>
                <th scope="col">{t('scorecards.version')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">{scores.map(({ score, hole }) => <tr key={score.id} className="hover:bg-muted/35">
              <th scope="row" className="py-2 font-medium tabular-nums text-brand-green">{hole?.holeNumber ?? `#${score.tournamentScoringHoleId}`}</th>
              <td className="py-2 tabular-nums text-muted-foreground">{hole?.par ?? '—'}</td>
              <td className="py-2 font-semibold tabular-nums">{score.strokes}</td>
              <td className="py-2 tabular-nums text-muted-foreground">{score.version}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </div>
  </details>;
}

export function CompetitionScorecards({ scoring, programme, allowGeneration = false }: {
  scoring: ReturnType<typeof useCompetitionScorecards>;
  programme?: { groups: Group[]; participants: Entry[]; timeZone: CompetitionTimeZone };
  allowGeneration?: boolean;
}) {
  const { t } = useTranslation('tournaments');
  const heading = useId();
  const submit = useSingleSubmit();
  const { configuration, cards, generate } = scoring;
  const missingConfiguration = configuration.data === null;
  const data = configuration.data;
  const canGenerate = data?.state === 'DRAFT' || data?.state === 'LIVE';
  const hasCardsResponse = !!data && !!cards.data;
  const { rounds, historical } = organizeScorecards(hasCardsResponse ? cards.data : [], programme?.groups ?? [], programme?.participants ?? []);
  const holes = new Map(data?.holes.map(hole => [hole.id, hole]));
  const queryError = configuration.error ?? (data ? cards.error : undefined);
  const mutationStatus = responseStatus(generate.error);
  const mutationError = generate.error ? new UserFacingError(getApiErrorMessage(generate.error,
    t(mutationStatus === 409 ? 'scorecards.conflict' : mutationStatus === 422 ? 'scorecards.validation' : 'scorecards.generationError'),
  )) : undefined;

  return <section id="d9-scorecards" tabIndex={-1} aria-labelledby={heading}
    className="min-w-0 scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-ring sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 id={heading} className="section-title text-brand-green">{t('scorecards.title')}</h2>
        {hasCardsResponse && <p className="text-sm text-muted-foreground">{t('scorecards.count', { count: cards.data.length })}</p>}
      </div>
      {allowGeneration && <Button type="button" disabled={!configuration.isSuccess || !canGenerate || generate.isPending}
        aria-busy={generate.isPending} onClick={() => { void submit(() => generate.mutateAsync()); }}>
        {t(generate.isPending ? 'scorecards.generating' : 'scorecards.generate')}
      </Button>}
    </div>
    {missingConfiguration && <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">{t('scorecards.configurationMissing')}</p>}
    {allowGeneration && configuration.isSuccess && !canGenerate &&
      <p className="text-sm text-muted-foreground">{t('scorecards.generationClosed')}</p>}
    <RequestState loading={configuration.isPending || (!!data && cards.isPending)} error={queryError}
      retry={configuration.isError ? configuration.refetch : cards.refetch} />
    {allowGeneration && <RequestState error={mutationError} />}
    {allowGeneration && generate.isSuccess && <p role="status" className="rounded-lg border border-success/25 bg-success/10 p-3 text-sm text-foreground">
      {t(generate.data.created === 0 ? 'scorecards.noNewCards' : 'scorecards.generated', { count: generate.data.created })}
    </p>}
    {hasCardsResponse && cards.data.length === 0 && <p className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
      {t('scorecards.empty')}
    </p>}
    {rounds.map(round => <section key={round.number} className="space-y-2">
      <h3 className="font-serif text-lg font-semibold">{t('scorecards.round', { round: round.number })}</h3>
      {round.groups.map(({ group, members }) => <div key={`${group.time}:${group.hole}`} className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
        <h4 className="text-sm font-medium wrap-anywhere">
          {t('scorecards.group', { time: moroccoDateTime(group.time, false, programme?.timeZone), hole: group.hole })}
        </h4>
        <ul className="space-y-2">{members.map(member => <li key={member.id} className="min-w-0">
          {member.card ? <ScorecardDetails card={member.card} holes={holes} /> : <p className="px-3 py-2 text-sm wrap-anywhere">
            {member.name ?? t('scorecards.entryFallback', { id: member.id })}
            {hasCardsResponse && <span className="text-muted-foreground"> · {t('scorecards.noCard')}</span>}
          </p>}
        </li>)}</ul>
      </div>)}
      {round.otherCards.length > 0 && <div className="space-y-2 rounded-xl border border-border p-3">
        <p className="text-sm text-muted-foreground">{t('scorecards.groupUnavailable')}</p>
        {round.otherCards.map(card => <ScorecardDetails key={card.id} card={card} holes={holes} />)}
      </div>}
    </section>)}
    {historical.length > 0 && <section className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
      <h3 className="font-serif text-lg font-semibold">{t('scorecards.historical')} <Badge variant="outline">{historical.length}</Badge></h3>
      {historical.map(card => <ScorecardDetails key={card.id} card={card} holes={holes} />)}
    </section>}
  </section>;
}
