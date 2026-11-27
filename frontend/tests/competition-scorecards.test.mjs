import assert from 'node:assert/strict';
import test from 'node:test';
import { organizeScorecards } from '../src/features/tournaments/competition-scorecards.ts';

const apex = (id, entry, round) => ({
  id, registrationId: null, competitionEntryId: entry, round, name: 'APEX', category: 'Série ouverte', scores: [],
});
const historical = {
  id: '40', registrationId: '10', name: 'Historique', category: 'FIRST_SERIES', scores: [],
};

test('matches APEX cards by entry and round while isolating historical registrations', () => {
  const first = apex('31', '10', 1);
  const second = apex('32', '10', 2);
  const groups = [
    { round: 2, time: '2026-12-11T09:00:00Z', hole: 1, size: 1, entryIds: [10] },
    { round: 1, time: '2026-12-10T09:00:00Z', hole: 3, size: 2, entryIds: [10, 13] },
  ];
  const result = organizeScorecards([historical, second, first], groups, [{ id: '13', name: 'Invité' }]);
  assert.deepEqual(result.historical, [historical]);
  assert.deepEqual(result.rounds.map(round => round.number), [1, 2]);
  assert.deepEqual(result.rounds[0].groups[0].members, [
    { id: '10', name: undefined, card: first },
    { id: '13', name: 'Invité', card: undefined },
  ]);
  assert.equal(result.rounds[1].groups[0].members[0].card, second);
});

test('retains an API card with a round even if the current schedule lacks its group', () => {
  const card = apex('33', '11', 3);
  const result = organizeScorecards([card], [{ round: 1, time: '2026-12-10T09:00:00Z', hole: 1, size: 1, entryIds: [11] }], []);
  assert.equal(result.rounds[0].groups[0].members[0].card, undefined);
  assert.deepEqual(result.rounds[1].otherCards, [card]);
});
