import { NativeSelect } from '@/components/ui/native-select';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { competitionApi, type AdminCompetition, type Entry } from '../competition.api';
import { moroccoDateTime } from '../competition-rules';

type Run = (task: () => Promise<AdminCompetition>) => void;
const field = 'grid min-w-0 gap-1.5 text-sm font-medium';

function ConfirmedPlayers({ players, max }: { players: Entry[]; max: number }) {
  return <label className={field}>Joueurs confirmés ({max === 1 ? 'un joueur' : `jusqu’à ${max}`})
    <NativeSelect name="players" multiple required>
      {players.map(player => <option value={player.id} key={player.id}>{player.name} · {player.category}</option>)}
    </NativeSelect>
  </label>;
}

export function CompetitionProgramme({ event, holes, run, busy }: {
  event: AdminCompetition; holes: number; run: Run; busy: boolean;
}) {
  const players = event.participants.filter(entry => entry.status === 'CONFIRMED');
  const groupData = event.adminGroups.map(group => ({ ...group, time: moroccoDateTime(group.time, true) }));
  const resultData = event.adminResults.map(({ rank, score, entryIds }) => ({ rank, score, entryIds }));
  const canSchedule = event.competitionState !== 'CANCELLED' && !['TERMINE', 'RESULTATS_PUBLIES', 'ARCHIVE'].includes(event.status);
  const canScore = event.competitionState === 'PUBLISHED' && ['EN_DIRECT', 'TERMINE'].includes(event.status);

  function addGroup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const entryIds = data.getAll('players').map(Number);
    run(() => competitionApi.groups(event.id, [...groupData.map(({ round, time, hole, entryIds }) => ({ round, time, hole, entryIds })), {
      round: Number(data.get('round')), time: String(data.get('time')), hole: Number(data.get('hole')), entryIds,
    }]));
  }

  function addResult(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const entryIds = data.getAll('players').map(Number);
    run(() => competitionApi.results(event.id, [...resultData, {
      rank: Number(data.get('rank')), score: String(data.get('score')), entryIds,
    }]));
  }

  return <div className="grid gap-4 xl:grid-cols-2">
    <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
      <h2 className="font-serif text-xl font-semibold text-brand-green">Groupes et départs</h2>
      {!groupData.length && <p className="rounded-xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">Aucun groupe de départ.</p>}
      <ul className="space-y-2">
        {event.adminGroups.map((group, index) => <li key={`${group.time}-${group.hole}`} className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm wrap-anywhere">
          <p>Tour {group.round} · {moroccoDateTime(group.time)} · Trou {group.hole}</p>
          <p>{group.entryIds?.map(id => players.find(player => Number(player.id) === id)?.name).join(', ')}</p>
          {canSchedule && <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => competitionApi.groups(event.id,
            groupData.filter((_, i) => index !== i).map(({ round, time, hole, entryIds }) => ({ round, time, hole, entryIds }))))}>Retirer le groupe</Button>}
        </li>)}
      </ul>
      {canSchedule && <form onSubmit={addGroup} className="grid min-w-0 gap-3 rounded-xl border border-border bg-background p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={field}>Tour<Input name="round" type="number" min={1} max={20} defaultValue={1} required /></label>
          <label className={field}>Trou de départ<Input name="hole" type="number" min={1} max={holes || 36} defaultValue={1} required /></label>
        </div>
        <label className={field}>Heure de départ au Maroc<Input name="time" type="datetime-local" required /></label>
        <ConfirmedPlayers players={players} max={event.format === 'MATCH_PLAY' ? 4 : 8} />
        <Button type="submit" className="w-full sm:w-auto sm:justify-self-start" disabled={busy || !players.length}>Ajouter le groupe</Button>
      </form>}
    </section>
    <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
      <h2 className="font-serif text-xl font-semibold text-brand-green">Résultats et classement</h2>
      {!resultData.length && <p className="rounded-xl border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">Aucun résultat saisi.</p>}
      <ul className="space-y-2">
        {event.adminResults.map((result, index) => <li key={result.entryIds.join('-')} className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm wrap-anywhere">
          <p>{result.category} · Rang {result.rank} · {result.players.join(', ')} · {result.score}</p>
          {canScore && <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => competitionApi.results(event.id,
            resultData.filter((_, i) => index !== i)))}>Retirer le résultat</Button>}
        </li>)}
      </ul>
      {canScore && <form onSubmit={addResult} className="grid min-w-0 gap-3 rounded-xl border border-border bg-background p-3 sm:p-4">
        <label className={field}>Rang validé par le comité<Input name="rank" type="number" min={1} max={1000} required /></label>
        <label className={field}>{event.format === 'MATCH_PLAY' ? 'Résultat du match' : event.format === 'STABLEFORD' ? 'Total de points' : 'Total de coups'}
          <Input name="score" required maxLength={80} pattern={event.format === 'MATCH_PLAY' ? undefined : '[0-9]+'} />
        </label>
        <ConfirmedPlayers players={players} max={event.format === 'SCRAMBLE' ? 8 : event.format === 'MATCH_PLAY' ? 2 : 1} />
        <Button type="submit" className="w-full sm:w-auto sm:justify-self-start" disabled={busy || !players.length}>Enregistrer le résultat</Button>
      </form>}
    </section>
  </div>;
}
