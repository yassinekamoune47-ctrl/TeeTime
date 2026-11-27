import { z } from 'zod';
import type { TournamentResponse } from '@/api/endpoints/tournament.api';
import type { Tournament } from '@/features/tournaments/types';
import { resolveFileUrl } from '@/lib/fileUrl';

export function mapTournament(tournament: TournamentResponse): Tournament {
  return { ...tournament, image: resolveFileUrl(tournament.imageUrl) || '/section1.png' };
}

export function tournamentDate(value: string | null | undefined, language: string) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '—';
  return new Intl.DateTimeFormat(language.startsWith('en') ? 'en-GB' : 'fr-MA', {
    dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

export function tournamentScheduleDate(value: string | null, language: string, local?: string | null) {
  if (!local) return tournamentDate(value, language);
  const wallTime = new Date(local.slice(0, 19) + 'Z');
  return new Intl.DateTimeFormat(language.startsWith('en') ? 'en-GB' : 'fr-MA', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }).format(wallTime);
}

export const handicapSchema = z.string().trim().min(1).refine(value => {
  const number = Number(value);
  return /^\d+(\.\d)?$/.test(value) && Number.isFinite(number) && number >= 0 && number <= 18;
});

export const guestSchema = z.object({
  firstName: z.string().trim().min(1, 'registration.required'),
  lastName: z.string().trim().min(1, 'registration.required'),
  gender: z.enum(['MALE', 'FEMALE'], { error: 'registration.required' }),
  currentHandicap: handicapSchema,
  email: z.union([z.literal(''), z.email({ error: 'registration.invalidEmail' })]),
  phoneNumber: z.string().trim(),
});
