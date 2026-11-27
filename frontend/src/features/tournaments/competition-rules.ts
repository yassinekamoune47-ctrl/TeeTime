export const COMPETITION_FORMATS = {
  STROKE_PLAY: 'Jeu au nombre de coups',
  MATCH_PLAY: 'Jeu par trous',
  STABLEFORD: 'Stableford',
  SCRAMBLE: 'Scramble',
} as const;

export const OFFICIAL_RULES = {
  STROKE_PLAY: 'https://www.randa.org/rog/the-rules-of-golf/rule-3',
  MATCH_PLAY: 'https://www.randa.org/rog/the-rules-of-golf/rule-3',
  STABLEFORD: 'https://www.randa.org/en/rog/the-rules-of-golf/rule-21',
  SCRAMBLE: 'https://www.randa.org/en/rog/committee-procedures/9',
};

export const ENTRY_LABELS = {
  CONFIRMED: 'Confirmée', PENDING: 'En attente de validation',
  WAITLISTED: 'Liste d’attente', REJECTED: 'Refusée', CANCELLED: 'Annulée',
  PENDING_PAYMENT: 'En attente de paiement', PAYMENT_FAILED: 'Paiement échoué', INVITED: 'Invité',
} as const;

export function moroccoDateTime(value?: string | null, input = false, zone?: CompetitionTimeZone) {
  if (!value) return '';
  const timestamp = Date.parse(value);
  const offset = zone && serverOffset(timestamp, zone);
  const date = new Date(timestamp + (offset ?? 0));
  const parts = new Intl.DateTimeFormat('fr-MA', {
    timeZone: offset === undefined ? 'Africa/Casablanca' : 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value;
  return input
    ? `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
    : `${part('day')}/${part('month')}/${part('year')} à ${part('hour')}:${part('minute')}`;
}

export interface CompetitionTimeZone {
  until: number;
  transitions: [start: number, offset: number][];
}

function serverOffset(timestamp: number, zone: CompetitionTimeZone) {
  if (timestamp >= zone.until) return undefined;
  return zone.transitions.findLast(([start]) => timestamp >= start)?.[1];
}

export function moroccoInputTimestamp(value: string, zone: CompetitionTimeZone): number {
  const wallTime = Date.parse(`${value}Z`);
  if (!Number.isFinite(wallTime)) return NaN;

  const offsets = new Set(zone.transitions.map(([, offset]) => offset));
  // Browser rules only apply beyond the server's published transition horizon.
  if (wallTime + 86_400_000 >= zone.until) {
    for (const instant of [wallTime - 86_400_000, wallTime, wallTime + 86_400_000]) {
      const localTime = moroccoDateTime(new Date(instant).toISOString(), true);
      offsets.add(Date.parse(localTime + 'Z') - instant);
    }
  }
  const candidates = [...offsets].map(offset => wallTime - offset)
    .filter(candidate => moroccoDateTime(new Date(candidate).toISOString(), true, zone) === value);

  // Laravel's Moroccan timezone parser chooses the later occurrence of a repeated hour.
  return candidates.length ? Math.max(...candidates) : NaN;
}
