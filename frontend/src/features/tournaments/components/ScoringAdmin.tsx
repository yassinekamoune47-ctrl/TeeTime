import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { competitionApi, type ScoringAction, type ScoringConfiguration } from '../competition.api';
import { useCompetitionScorecards } from '../hooks';
import { CourseConfiguration } from './CourseConfiguration';
import { RequestState } from './RegistrationTools';
import { CompetitionScorecards } from './CompetitionScorecards';
import { TournamentLeaderboard } from './TournamentLeaderboard';
import { ScoreSelection } from './ScoreEditor';

const stateLabels = { DRAFT: 'Brouillon', LIVE: 'En direct', LOCKED: 'Verrouillé', OFFICIAL: 'Officiel' };
const actionLabels: Record<ScoringAction, string> = {
  freeze: 'Ouvrir la saisie', lock: 'Verrouiller la saisie', publish: 'Publier les résultats officiels', reopen: 'Rouvrir la saisie',
};
const actionsByState: Record<ScoringConfiguration['state'], ScoringAction[]> = {
  DRAFT: ['freeze'], LIVE: ['lock'], LOCKED: ['publish', 'reopen'], OFFICIAL: ['reopen'],
};

export function ScorekeeperAccounts() {
  const prefix = useId();
  const client = useQueryClient();
  const { register, handleSubmit, reset } = useForm<{ firstName: string; lastName: string; email: string; password: string }>();
  const create = useMutation({
    mutationFn: competitionApi.createScorekeeper,
    onSuccess: async () => {
      reset();
      await client.invalidateQueries({ queryKey: ['scorekeeper-accounts'] });
    },
  });
  return <form className="space-y-3" onSubmit={handleSubmit(data => create.mutate(data))}>
    <fieldset className="space-y-3" disabled={create.isPending}>
      <legend className="font-semibold">Créer un compte marqueur</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor={`${prefix}-first`}>Prénom</Label><Input id={`${prefix}-first`} required maxLength={100} {...register('firstName')} /></div>
        <div className="space-y-2"><Label htmlFor={`${prefix}-last`}>Nom</Label><Input id={`${prefix}-last`} required maxLength={100} {...register('lastName')} /></div>
        <div className="space-y-2"><Label htmlFor={`${prefix}-email`}>Adresse e-mail</Label><Input id={`${prefix}-email`} required type="email" maxLength={255} {...register('email')} /></div>
        <div className="space-y-2"><Label htmlFor={`${prefix}-password`}>Mot de passe initial (12 caractères minimum)</Label>
          <Input id={`${prefix}-password`} required type="password" autoComplete="new-password" minLength={12} maxLength={72} {...register('password')} /></div>
      </div>
      <Button type="submit">{create.isPending ? 'Création…' : 'Créer le compte'}</Button>
    </fieldset>
    <RequestState error={create.error} />
    {create.isSuccess && <p role="status" className="wrap-anywhere text-sm text-brand-green">Compte créé pour {create.data.name}.</p>}
  </form>;
}

function Assignments({ tournamentId, readOnly, round }: { round?: number; tournamentId: string; readOnly: boolean }) {
  const client = useQueryClient();
  const [selection, setSelection] = useState<Record<string, string>>({});
  const key = ['d9-scoring', tournamentId, 'groups'];
  const groups = useQuery({ queryKey: key, queryFn: ({ signal }) => competitionApi.scoringGroups(tournamentId, signal) });
  const keepers = useQuery({ queryKey: ['scorekeeper-accounts'], queryFn: ({ signal }) => competitionApi.scorekeepers(signal) });
  const save = useMutation({
    mutationFn: ({ group, keeper }: { group: string; keeper: string }) => competitionApi.assignScorekeeper(tournamentId, group, keeper ? Number(keeper) : null),
    onSuccess: (data, variables) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ['competition-admin-detail', tournamentId] });
      setSelection(previous => {
        const next = { ...previous };
        delete next[variables.group];
        return next;
      });
    },
  });
  return <section className="space-y-3">
    <h3 className="font-semibold">Affectation des marqueurs</h3>
    <RequestState loading={groups.isPending || keepers.isPending} error={groups.error ?? keepers.error} retry={() => { void groups.refetch(); void keepers.refetch(); }} />
    {groups.isSuccess && groups.data.length === 0 && <p role="status">Ajoutez des groupes dans le programme pour affecter un marqueur.</p>}
    {groups.isSuccess && keepers.isSuccess && groups.data.filter(group => round == null || group.round === round).map(group => {
      const current = group.scorekeeperUserId == null ? '' : String(group.scorekeeperUserId);
      const selected = selection[group.groupId] ?? current;
      return <div key={group.groupId} className="grid items-end gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={`keeper-${group.groupId}`}>Tour {group.round} · Trou {group.hole} · {new Date(group.time).toLocaleString('fr-MA', { timeZone: 'Africa/Casablanca' })}</Label>
          <NativeSelect id={`keeper-${group.groupId}`} value={selected} disabled={readOnly || save.isPending}
            onChange={event => setSelection(previous => ({ ...previous, [group.groupId]: event.target.value }))}>
            <option value="">Aucun marqueur</option>
            {keepers.data.filter(keeper => keeper.status === 'ACTIVE' || String(keeper.id) === current).map(keeper =>
              <option key={keeper.id} value={keeper.id} disabled={keeper.status !== 'ACTIVE'}>{keeper.name}{keeper.status !== 'ACTIVE' ? ' (compte suspendu)' : ''}</option>)}
          </NativeSelect>
        </div>
        <Button variant="outline" disabled={readOnly || save.isPending || selected === current}
          onClick={() => save.mutate({ group: group.groupId, keeper: selected })}>Enregistrer l’affectation</Button>
      </div>;
    })}
    <RequestState error={save.error} />
    {save.isSuccess && <p role="status" className="text-sm text-brand-green">Affectation enregistrée.</p>}
  </section>;
}

export function ScoringAdmin({ tournamentId, clubId, programme, readOnly = false }: {
  tournamentId: string; clubId?: string; programme?: React.ComponentProps<typeof CompetitionScorecards>['programme']; readOnly?: boolean;
}) {
  const client = useQueryClient();
  const [selected, setSelected] = useState<number>();
  const rounds = [...new Set(programme?.groups.map(group => group.round))].sort((a, b) => a - b);
  const round = selected && rounds.includes(selected) ? selected : rounds[0];
  const scoring = useCompetitionScorecards(tournamentId, round);
  const { configuration, cards, generate } = scoring;
  const roundId = useId();
  const data = configuration.data;
  const task = useMutation({
    mutationFn: (action: ScoringAction) => competitionApi.scoringAction(tournamentId, action),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['d9-scoring', tournamentId] });
      await client.invalidateQueries({ queryKey: ['tournaments', 'leaderboard'] });
    },
  });

  return <>
  <Card className="min-w-0 space-y-5 p-4 sm:p-6">
    <h2 className="section-title text-brand-green">Scoring en direct</h2>
    {rounds.length > 1 && <div className="max-w-56 space-y-2">
      <Label htmlFor={roundId}>Tour de scoring</Label>
      <NativeSelect id={roundId} value={round} onChange={event => setSelected(Number(event.target.value))}>
        {rounds.map(item => <option key={item} value={item}>Tour {item}</option>)}
      </NativeSelect>
    </div>}
    <RequestState loading={configuration.isPending} error={configuration.error} retry={configuration.refetch} />
    {data && <p role="status">État : {stateLabels[data.state]}</p>}
    {!readOnly && (data === null || data?.canEditPars) &&
      <CourseConfiguration tournamentId={tournamentId} clubId={clubId} configuration={data ?? undefined} disabled={task.isPending || generate.isPending} onSaved={scoring.configurationSaved} />}
    {data && !readOnly && <div className="flex flex-wrap gap-2">
      {programme && ['DRAFT', 'LIVE'].includes(data.state) && <p className="w-full text-sm text-muted-foreground">
        La génération ajoute les cartes manquantes de tous les tours sans modifier les scores.
      </p>}
      {['DRAFT', 'LIVE'].includes(data.state) && <Button type="button" variant="outline" disabled={generate.isPending || task.isPending} onClick={() => generate.mutate()}>
        {generate.isPending ? 'Génération…' : 'Générer les cartes'}
      </Button>}
      {actionsByState[data.state].map(action => <Button type="button" key={action} disabled={task.isPending || generate.isPending} onClick={() => task.mutate(action)}>{actionLabels[action]}</Button>)}
    </div>}
    <RequestState error={task.error ?? generate.error} />
    {generate.isSuccess && <p role="status">{generate.data.created} carte(s) créée(s).</p>}
    {data && <RequestState loading={cards.isPending} error={cards.error} retry={cards.refetch} />}
    {data && <ScoreSelection tournamentId={tournamentId} scope={round} loading={!cards.data} cards={cards.data ?? []}
      configuration={readOnly ? { ...data, canEnterScores: false } : data} refresh={scoring.refreshCards} />}
    {programme && <>
      {!readOnly && <ScorekeeperAccounts />}
      <Assignments round={round} tournamentId={tournamentId} readOnly={readOnly} />
    </>}
  </Card>
  <CompetitionScorecards scoring={scoring} programme={programme && { ...programme, groups: programme.groups.filter(group => group.round === round) }} />
  {programme && data && <TournamentLeaderboard tournamentId={tournamentId} administrative selection={{ rounds, round, change: setSelected }} />}
  </>;
}
