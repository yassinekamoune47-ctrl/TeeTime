import { createElement } from 'react';

interface StatusProps {
  state?: string;
  status: string;
  registrationOpen?: boolean;
  remainingPlaces?: number | null;
}

export function competitionStatusText({ state, status, registrationOpen, remainingPlaces }: StatusProps): string {
  if (state === 'CANCELLED') return 'Annulé';
  if (status === 'ARCHIVE') return 'Archivé';
  if (state === 'SUSPENDED') return 'Suspendu';
  if (status === 'EN_DIRECT') return 'En cours';
  if (status === 'RESULTATS_PUBLIES') return 'Classement publié';
  if (status === 'TERMINE') return 'Terminé';
  if (registrationOpen) return remainingPlaces === 0 ? 'Complet' : 'Inscriptions ouvertes';
  return 'À venir';
}

export function CompetitionStatus(props: StatusProps) {
  return createElement('span', null, competitionStatusText(props));
}
