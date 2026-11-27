import type { ApexScorecard, Entry, Group, HistoricalScorecard, Scorecard } from './competition.api';

interface ScheduledGroup {
  group: Group;
  members: { id: string; name?: string; card?: ApexScorecard }[];
}

interface ScoringRound {
  number: number;
  groups: ScheduledGroup[];
  otherCards: ApexScorecard[];
}

export function organizeScorecards(cards: Scorecard[], groups: Group[], participants: Entry[]) {
  const rounds = new Map<number, ScoringRound>();
  const historical: HistoricalScorecard[] = [];
  const unmatchedCards = new Map<string, ApexScorecard>();
  const names = new Map(participants.map(entry => [entry.id, entry.name]));

  function getRound(number: number): ScoringRound {
    const existing = rounds.get(number);
    if (existing) return existing;
    const round = { number, groups: [], otherCards: [] };
    rounds.set(number, round);
    return round;
  }

  for (const card of cards) {
    if (card.registrationId === null) {
      unmatchedCards.set(`${card.round}:${card.competitionEntryId}`, card);
    } else {
      historical.push(card);
    }
  }

  for (const group of groups) {
    const members = (group.entryIds ?? []).map(entryId => {
      const id = String(entryId);
      const key = `${group.round}:${id}`;
      const card = unmatchedCards.get(key);
      unmatchedCards.delete(key);
      return { id, name: names.get(id), card };
    });
    getRound(group.round).groups.push({ group, members });
  }

  for (const card of unmatchedCards.values()) {
    getRound(card.round).otherCards.push(card);
  }

  return { rounds: [...rounds.values()].sort((a, b) => a.number - b.number), historical };
}
