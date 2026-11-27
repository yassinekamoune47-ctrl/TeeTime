import { z } from 'zod';
import { moroccoInputTimestamp, type CompetitionTimeZone } from '@/features/tournaments/competition-rules';
import { tournamentDateIssues } from '@/features/tournaments/date-validation';

export interface TournamentFormValues {
  testData?: boolean;
  name: string;
  description: string;
  date: string;
  location: string;
  clubId: string;
  courseId: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  entryFee: string;
  maxParticipants: string;
}

export type TournamentFormErrors = Partial<Record<keyof TournamentFormValues, string>>;

export interface TournamentFormImage {
  imageUrl?: string;
  imageFile?: File;
}

export const EMPTY_TOURNAMENT_FORM_VALUES: TournamentFormValues = {
  name: '', description: '', date: '', location: '', clubId: '', courseId: '',
  registrationOpensAt: '', registrationClosesAt: '', entryFee: '0', maxParticipants: '',
};

const dateField = z.string().min(1, 'mvpForm.required');
export const tournamentFormSchema = z.object({
  name: z.string().trim().min(1, 'mvpForm.required'),
  description: z.string(),
  location: z.string().trim().min(1, 'mvpForm.required'),
  clubId: z.string().min(1, 'mvpForm.required'),
  courseId: z.string().min(1, 'mvpForm.required'),
  date: dateField,
  registrationOpensAt: dateField,
  registrationClosesAt: dateField,
  entryFee: z.string().refine(value => value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0, 'mvpForm.fee'),
  maxParticipants: z.string().refine(value => !value.trim() || (Number.isInteger(Number(value)) && Number(value) >= 1), 'mvpForm.capacity'),
});

export function validateTournamentForm(values: TournamentFormValues, creating: boolean, zone: CompetitionTimeZone): TournamentFormErrors {
  const result = tournamentFormSchema.safeParse(values);
  const errors: TournamentFormErrors = {};
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] as keyof TournamentFormValues;
    errors[field] ??= issue.message;
  }
  const start = moroccoInputTimestamp(values.date, zone);
  const opens = moroccoInputTimestamp(values.registrationOpensAt, zone);
  const closes = moroccoInputTimestamp(values.registrationClosesAt, zone);
  const dates = tournamentDateIssues(start, opens, closes, creating ? undefined : null);
  if (!Number.isFinite(start)) errors.date ??= 'mvpForm.invalidDate';
  if (!Number.isFinite(opens)) errors.registrationOpensAt ??= 'mvpForm.invalidDate';
  if (!Number.isFinite(closes)) errors.registrationClosesAt ??= 'mvpForm.invalidDate';
  if (dates.start) errors.date ??= dates.start;
  if (dates.closes) errors.registrationClosesAt ??= dates.closes;
  return errors;
}
