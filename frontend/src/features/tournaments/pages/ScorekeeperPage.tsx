import { WorkspacePageHeader } from '@/components/shared/WorkspacePageHeader';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useAuthStore } from '@/features/auth/store';
import { competitionApi, type ScoringGroup } from '../competition.api';
import { RequestState } from '../components/RegistrationTools';
import { ScoreSelection } from '../components/ScoreEditor';

function groupLabel(group: ScoringGroup) {
  const time = new Intl.DateTimeFormat('fr-MA', { timeZone: 'Africa/Casablanca', dateStyle: 'short', timeStyle: 'short' }).format(new Date(group.time));
  return `Tour ${group.round} · Départ ${group.hole} · ${time}`;
}

export default function ScorekeeperPage() {
  const identity = useAuthStore(state => state.user?.id);
  const [tournamentId, setTournament] = useState('');
  const [groupId, setGroup] = useState('');
  const assignments = useQuery({
    queryKey: ['scorekeeper', identity, 'assignments'],
    queryFn: ({ signal }) => competitionApi.scoringAssignments(signal), refetchInterval: 5000, retry: false,
  });
  const tournaments = assignments.isError ? [] : assignments.data ?? [];
  const tournament = tournaments.find(item => item.id === tournamentId) ?? tournaments[0];
  const workspace = useQuery({
    queryKey: ['scorekeeper', identity, tournament?.id],
    queryFn: ({ signal }) => competitionApi.scoringWorkspace(tournament!.id, signal),
    enabled: !!tournament, refetchInterval: 2000, retry: false,
  });
  const groups = workspace.isError ? [] : workspace.data?.groups ?? [];
  const group = groups.find(item => item.groupId === groupId) ?? groups[0];
  const cards = workspace.data?.cards.filter(card => 'round' in card && card.round === group?.round &&
    group.entryIds?.some(entry => String(entry) === card.competitionEntryId)) ?? [];

  return <div className="space-y-6">
    <WorkspacePageHeader title="Scoring en direct" description="Saisie officielle des scores par groupe et par trou en temps réel." />
    <RequestState loading={assignments.isPending} error={assignments.error} retry={assignments.refetch} />
    {assignments.isSuccess && tournaments.length === 0 && <Card className="page-panel p-6 text-center text-sm text-muted-foreground"><p>Aucun groupe ne vous est affecté.</p></Card>}
    {tournament && <Card className="page-panel space-y-5 p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-2"><Label htmlFor="scoring-tournament">Tournoi</Label>
          <NativeSelect id="scoring-tournament" className="w-full" value={tournament.id}
            onChange={event => { setTournament(event.target.value); setGroup(''); }}>
            {tournaments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </NativeSelect>
        </div>
        {group && <div className="min-w-0 space-y-2"><Label htmlFor="scoring-group">Groupe</Label>
          <NativeSelect id="scoring-group" className="w-full" value={group.groupId} onChange={event => setGroup(event.target.value)}>
            {groups.map(item => <option key={item.groupId} value={item.groupId}>{groupLabel(item)}</option>)}
          </NativeSelect>
        </div>}
      </div>
      <RequestState loading={workspace.isPending} error={workspace.error} retry={workspace.refetch} />
      {group && !workspace.data?.configuration && <p role="status" className="rounded-xl border border-warning/30 bg-warning-surface p-3 text-sm text-warning">Le parcours de scoring doit être configuré par un administrateur.</p>}
      {group && workspace.data?.configuration && <ScoreSelection key={tournament.id} scope={group.groupId} tournamentId={tournament.id}
        cards={cards} configuration={workspace.data.configuration} refresh={workspace.refetch} />}
    </Card>}
  </div>;
}
