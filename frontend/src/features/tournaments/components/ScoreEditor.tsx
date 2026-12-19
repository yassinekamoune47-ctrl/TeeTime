import { useState } from 'react';
import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Button } from '@/components/ui/button';
import { competitionApi, type Scorecard, type ScoringConfiguration, type ScoringHole } from '../competition.api';
import { RequestState } from './RegistrationTools';

type Draft = { strokes: number; version?: number };

function ScoreEditor({ tournamentId, card, hole, enabled, refresh, draft, setDraft }: {
  draft?: Draft;
  setDraft: (draft?: Draft) => void;
  tournamentId: string;
  card: Scorecard;
  hole: ScoringHole;
  enabled: boolean;
  refresh: () => Promise<unknown>;
}) {
  const current = card.scores.find(score => score.tournamentScoringHoleId === hole.id);
  const mutationKey = ['score-entry', tournamentId, card.id, hole.id];
  const saving = useIsMutating({ mutationKey }) > 0;
  const strokes = draft?.strokes ?? current?.strokes ?? hole.par;
  const stale = !!draft && current?.version !== draft.version;
  const relative = strokes - hole.par;
  const save = useMutation({
    mutationKey,
    mutationFn: () => competitionApi.saveScore(tournamentId, card.id, hole.id, strokes, draft ? draft.version : current?.version),
    onSettled: () => refresh(),
    onSuccess: () => setDraft(undefined),
  });
  const disabled = !enabled || saving || save.isPending || stale;

  function adjust(delta: number) {
    save.reset();
    setDraft({ strokes: strokes + delta, version: current?.version });
  }

  return <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-background/70 p-4 sm:p-5" aria-label="Saisie du score">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
      <div>
        <p className="wrap-anywhere font-serif text-lg font-bold text-brand-green">{card.name}</p>
        <p className="text-xs text-muted-foreground">{current ? `Score enregistré : ${current.strokes} coups` : 'Aucun score enregistré pour ce trou'}</p>
      </div>
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-forest px-3 py-1 text-xs font-semibold text-on-forest">Trou {hole.holeNumber}</span>
        <span className="rounded-full bg-action-muted px-3 py-1 text-xs font-semibold text-action-ink">Par {hole.par}</span>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" size="icon-lg" variant="outline" className="size-12 rounded-xl"
        aria-label="Retirer un coup" disabled={disabled || strokes <= 1} onClick={() => adjust(-1)}><Minus /></Button>
      <output className={`min-w-24 rounded-xl border border-border bg-card px-4 py-2.5 text-center font-serif text-xl font-bold tabular-nums shadow-xs ${relative < 0 ? 'text-success' : relative > 0 ? 'text-warning' : 'text-brand-green'}`} aria-live="polite">
        {strokes} <span className="font-sans text-sm font-semibold">({relative > 0 ? '+' : ''}{relative})</span>
      </output>
      <Button type="button" size="icon-lg" variant="outline" className="size-12 rounded-xl"
        aria-label="Ajouter un coup" disabled={disabled || strokes >= 65535} onClick={() => adjust(1)}><Plus /></Button>
      <Button type="button" className="min-h-12 px-5" disabled={disabled || current?.strokes === strokes}
        onClick={() => save.mutate()}>{save.isPending ? 'Enregistrement…' : current ? 'Corriger le score' : 'Enregistrer le score'}</Button>
    </div>
    {stale && <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-surface p-3 text-sm" role="status">
      <p>Le score a été modifié. Reprenez la dernière valeur avant de corriger.</p>
      <Button type="button" variant="outline" onClick={() => { setDraft(undefined); save.reset(); }}>Reprendre le score actuel</Button>
    </div>}
    <RequestState error={save.error} />
    {save.isSuccess && <p role="status" className="text-sm font-medium text-success">Score enregistré.</p>}
  </section>;
}

export function ScoreSelection({ tournamentId, cards, configuration, refresh, scope = 0, loading = false }: {
  scope?: string | number;
  loading?: boolean;
  tournamentId: string;
  cards: Scorecard[];
  configuration: ScoringConfiguration;
  refresh: () => Promise<unknown>;
}) {
  const [choices, setChoices] = useState<Record<string, { cardId?: string; holeId?: string }>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft | undefined>>({});
  const { cardId, holeId } = choices[scope] ?? {};
  function select(change: { cardId?: string; holeId?: string }) {
    setChoices(previous => ({ ...previous, [scope]: { ...previous[scope], ...change } }));
  }
  const setHole = (value: string) => select({ holeId: value });
  if (loading) return null;
  const card = cards.find(item => item.id === cardId) ?? cards[0];
  const hole = configuration.holes.find(item => item.id === holeId) ?? configuration.holes[0];
  if (!card || !hole) return <p role="status">Aucune carte disponible. Vérifiez que le parcours est configuré et que des participants confirmés sont planifiés.</p>;

  const draftKey = card.id + ':' + hole.id;
  const scores = new Map(card.scores.map(score => [score.tournamentScoringHoleId, score.strokes]));
  const total = [...scores.values()].reduce((sum, score) => sum + score, 0);

  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="min-w-0 space-y-2"><Label htmlFor="scoring-player">Joueur ou invité</Label>
        <NativeSelect id="scoring-player" className="w-full" value={card.id} onChange={event => select({ cardId: event.target.value })}>
          {cards.map(item => <option key={item.id} value={item.id}>{item.name}{'round' in item ? ` · Tour ${item.round}` : ''}</option>)}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-2"><Label htmlFor="scoring-hole">Trou</Label>
        <NativeSelect id="scoring-hole" className="w-full" value={hole.id} onChange={event => setHole(event.target.value)}>
          {configuration.holes.map(item => <option key={item.id} value={item.id}>Trou {item.holeNumber} · Par {item.par}</option>)}
        </NativeSelect>
      </div>
    </div>
    {!configuration.canEnterScores && <p role="status">La saisie est fermée. Les scores enregistrés restent consultables.</p>}
    <ScoreEditor key={`${card.id}:${hole.id}`} tournamentId={tournamentId} card={card} hole={hole}
      draft={drafts[draftKey]} setDraft={value => setDrafts(previous => ({ ...previous, [draftKey]: value }))}
      enabled={configuration.canEnterScores} refresh={refresh} />
    <details className="rounded-2xl border border-border bg-card p-4 shadow-xs">
      <summary className="cursor-pointer rounded-sm font-serif text-base font-semibold text-brand-green focus-visible:outline-2 focus-visible:outline-ring">
        Carte de score · <span className="font-sans text-sm font-medium text-muted-foreground">{scores.size}/{configuration.holes.length} trous renseignés{scores.size > 0 ? ` · ${total} coups` : ''}</span>
      </summary>
      <div className="mt-3 overflow-x-auto rounded-xl border border-border">
        <table className="data-table w-full table-fixed text-center text-sm" aria-label="Carte de score par trou">
          <thead><tr><th scope="col">Trou</th><th scope="col">Par</th><th scope="col">Coups</th></tr></thead>
          <tbody>{configuration.holes.map(item => <tr key={item.id} className={`border-t border-border ${item.id === hole.id ? 'bg-primary/10' : 'hover:bg-muted/40'}`}>
            <th scope="row" className="py-1.5"><Button type="button" size="sm" variant={item.id === hole.id ? 'default' : 'ghost'} onClick={() => setHole(item.id)}
              aria-pressed={item.id === hole.id} aria-label={`Sélectionner le trou ${item.holeNumber}`}>{item.holeNumber}</Button></th>
            <td className="tabular-nums text-muted-foreground">{item.par}</td>
            <td className="font-semibold tabular-nums text-foreground">{scores.get(item.id) ?? '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>;
}
