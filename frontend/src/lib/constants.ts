import type { TournamentStatus } from '@/api/endpoints/tournament.api';

/** Six MVP statuses; legacy values remain renderable below. */
export const TOURNAMENT_STATUSES: TournamentStatus[] = [
  'BROUILLON',
  'A_VENIR',
  'INSCRIPTIONS_OUVERTES',
  'INSCRIPTIONS_FERMEES',
  'TERMINE',
  'ARCHIVE',
];

/** i18n key suffix, e.g. t(`status.${TOURNAMENT_STATUS_KEYS.BROUILLON}`) */
export const TOURNAMENT_STATUS_KEYS: Record<TournamentStatus, string> = {
  BROUILLON: 'brouillon',
  A_VENIR: 'a_venir',
  INSCRIPTIONS_OUVERTES: 'inscriptions_ouvertes',
  INSCRIPTIONS_FERMEES: 'inscriptions_fermees',
  AVANT_TOURNOI: 'avant_tournoi',
  EN_DIRECT: 'en_direct',
  TERMINE: 'termine',
  RESULTATS_PUBLIES: 'resultats_publies',
  ARCHIVE: 'archive',
};

export const STATUS_TONE = {
  success: 'bg-success-surface text-success border-success/30',
  warning: 'bg-warning-surface text-warning border-warning/30',
  danger: 'bg-danger-surface text-destructive border-destructive/30',
  info: 'bg-info-surface text-info border-info/30',
  neutral: 'bg-muted text-muted-foreground border-border',
};

export const TOURNAMENT_STATUS_BADGES: Record<TournamentStatus, string> = {
  BROUILLON: STATUS_TONE.warning,
  A_VENIR: STATUS_TONE.info,
  INSCRIPTIONS_OUVERTES: STATUS_TONE.success,
  INSCRIPTIONS_FERMEES: STATUS_TONE.neutral,
  AVANT_TOURNOI: STATUS_TONE.info,
  EN_DIRECT: STATUS_TONE.success,
  TERMINE: STATUS_TONE.info,
  RESULTATS_PUBLIES: STATUS_TONE.info,
  ARCHIVE: STATUS_TONE.neutral,
};
