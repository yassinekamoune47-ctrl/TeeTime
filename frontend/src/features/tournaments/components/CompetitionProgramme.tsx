import { NativeSelect } from '@/components/ui/native-select';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { competitionApi, type AdminCompetition, type Entry, type Group } from '../competition.api';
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
  const [editing, setEditing] = useState<string>();
  const membersId = useId();
  const players = event.participants.filter(entry => entry.status === 'CONFIRMED');
  const groupData = event.adminGroups.map(({ round, time, hole, entryIds }) => ({ round, time, hole, entryIds }));
  const resultData = event.adminResults.map(({ rank, score, entryIds }) => ({ rank, score, entryIds }));
  const canSchedule = ['DRAFT', 'PUBLISHED', 'SUSPENDED'].includes(event.competitionState)
    && !['TERMINE', 'RESULTATS_PUBLIES', 'ARCHIVE'].includes(event.status);
  const canScore = event.competitionState === 'PUBLISHED' && ['EN_DIRECT', 'TERMINE'].includes(event.status);

  function saveGroups(groups: Pick<Group, 'round' | 'time' | 'hole' | 'entryIds'>[]) {
    run(() => competitionApi.groups(event.id, groups, event.groupsRevision));
  }

  function addGroup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const entryIds = data.getAll('players').map(Number);
    saveGroups([...groupData, {
      round: Number(data.get('round')), time: String(data.get('time')), hole: Number(data.get('hole')), entryIds,
    }]);
  }

  function saveMembers(e: FormEvent<HTMLFormElement>, index: number) {
    e.preventDefault();
    const entryIds = new FormData(e.currentTarget).getAll('players').map(Number);
    const round = groupData[index].round;
    saveGroups(groupData.map((group, position) => {
      if (position === index) return { ...group, entryIds };
      if (group.round !== round) return group;
      return { ...group, entryIds: group.entryIds?.filter(id => !entryIds.includes(id)) };
    }).filter(group => group.entryIds?.length));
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
        {event.adminGroups.map((group, index) => {
          const key = `${group.time}-${group.hole}`;
          return <li key={key} className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm wrap-anywhere">
          <p>Tour {group.round} · {moroccoDateTime(group.time)} · Trou {group.hole}</p>
          <p>{group.entryIds?.map(id => players.find(player => Number(player.id) === id)?.name).join(', ')}</p>
          {canSchedule && <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setEditing(editing === key ? undefined : key)}
              aria-expanded={editing === key}>{editing === key ? 'Fermer la modification' : 'Modifier les participants'}</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => {
              setEditing(undefined);
              saveGroups(groupData.filter((_, i) => index !== i));
            }}>Retirer le groupe</Button>
          </div>}
          {canSchedule && editing === key && <form key={event.groupsRevision} onSubmit={e => saveMembers(e, index)} className="space-y-3">
            <label className={field} htmlFor={membersId}>Participants du groupe</label>
            <NativeSelect id={membersId} name="players" multiple required disabled={busy} defaultValue={group.entryIds?.map(String)}>
              {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
            </NativeSelect>
            <p className="text-muted-foreground">Un participant sélectionné est transféré de son ancien groupe sur ce tour. Un groupe vidé est retiré.</p>
            <Button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer les participants'}</Button>
          </form>}
        </li>;
        })}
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
