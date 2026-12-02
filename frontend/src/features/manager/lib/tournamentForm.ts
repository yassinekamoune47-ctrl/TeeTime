import { z } from 'zod';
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

const dateField = z.string().min(1, 'mvpForm.required').refine(value => !Number.isNaN(new Date(value).getTime()), 'mvpForm.invalidDate');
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

export function validateTournamentForm(values: TournamentFormValues, creating: boolean): TournamentFormErrors {
  const result = tournamentFormSchema.safeParse(values);
  const errors: TournamentFormErrors = {};
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] as keyof TournamentFormValues;
    errors[field] ??= issue.message;
  }
  const dates = tournamentDateIssues(Date.parse(values.date), Date.parse(values.registrationOpensAt),
    Date.parse(values.registrationClosesAt), creating ? undefined : null);
  if (dates.start) errors.date ??= dates.start;
  if (dates.closes) errors.registrationClosesAt ??= dates.closes;
  return errors;
}
