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

export function toLocalDateTime(value: string | null) {
  if (!value || Number.isNaN(new Date(value).getTime())) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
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
