import type { AuditEvent } from '@/api/endpoints/audit.api';

export const AUDIT_PAGE_SIZE = 25;

export const actionKinds = {
  addition: { label: 'Ajout', style: 'border-emerald-600/20 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' },
  update: { label: 'Modification', style: 'border-blue-600/20 bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200' },
  deletion: { label: 'Suppression', style: 'border-red-600/20 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200' },
  login: { label: 'Connexion', style: 'border-violet-600/20 bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200' },
  other: { label: 'Autre', style: 'border-border bg-muted text-foreground' },
} as const;

export type ActionKind = keyof typeof actionKinds;
export const modules: Record<string, string> = {
  tournament: 'Tournois',
  competition: 'Compétitions',
  registration: 'Inscriptions',
  participant: 'Participants',
  player: 'Joueurs',
  guest: 'Invités',
  auth: 'Authentification',
  user: 'Utilisateurs',
  test_data: 'Données de test',
  scoring: 'Scoring',
};

const actionLabels: Record<string, string> = {
  accept: 'Acceptation', archive: 'Archivage', cancel: 'Annulation', create: 'Création',
  decision: 'Décision sur une inscription', delete: 'Suppression', deleted: 'Suppression', delete_blocked: 'Suppression bloquée',
  entry_cancelled: 'Annulation d’une inscription', export: 'Export', fee_waived: 'Exonération des frais',
  finish: 'Clôture du tournoi', groups: 'Mise à jour des groupes', handicap: 'Mise à jour du handicap',
  invite: 'Invitation', late_add: 'Ajout tardif', login: 'Connexion', manual_add: 'Ajout administratif', marked: 'Marquage comme donnée de test',
  merge: 'Rattachement d’un invité à un joueur', payment_changed: 'Mise à jour du paiement', profile: 'Mise à jour du profil', publish: 'Publication',
  register: 'Inscription', results: 'Publication du classement', results_saved: 'Enregistrement des résultats',
  resume: 'Reprise', start: 'Démarrage', suspend: 'Suspension', update: 'Modification',
  waitlist_promoted: 'Promotion depuis la liste d’attente',
  configured: 'Configuration des pars', frozen: 'Ouverture de la saisie',
  locked: 'Verrouillage de la saisie', published: 'Publication des scores', reopened: 'Réouverture de la saisie',
  scorekeeper_assigned: 'Affectation d’un marqueur', scorekeeper_created: 'Création d’un compte marqueur',
  scorekeeper_promoted: 'Attribution du rôle marqueur',
  score_entered: 'Saisie d’un score',
  score_corrected: 'Correction d’un score',
};

const updateActions = new Set([
  'configured', 'frozen', 'locked', 'published', 'reopened', 'scorekeeper_assigned', 'scorekeeper_promoted', 'score_corrected',
  'accept', 'archive', 'cancel', 'decision', 'entry_cancelled', 'fee_waived', 'finish', 'groups', 'handicap',
  'merge', 'payment_changed', 'profile', 'publish', 'results', 'results_saved', 'resume', 'start', 'suspend', 'update', 'waitlist_promoted',
]);

const dayFormat = new Intl.DateTimeFormat('fr-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Africa/Casablanca',
});

export const auditDateFormat = new Intl.DateTimeFormat('fr-MA', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Casablanca',
});

export type AuditFilters = {
  search: string;
  from: string;
  to: string;
  actor: string;
  kind: ActionKind | '';
  module: string;
};

export const emptyAuditFilters: AuditFilters = { search: '', from: '', to: '', actor: '', kind: '', module: '' };

export function auditEventView(event: AuditEvent) {
  const separator = event.action.indexOf('.');
  const moduleKey = separator < 0 ? '' : event.action.slice(0, separator);
  const verb = separator < 0 ? event.action : event.action.slice(separator + 1);
  const label = actionLabels[verb] ?? event.action;
  const subject = event.subject_type.split('\\').at(-1) || event.subject_type;
  const module = modules[moduleKey] ?? (moduleKey || subject);
  const actor = event.actor_id === null ? 'Auteur inconnu' : `Utilisateur nº ${event.actor_id}`;
  let kind: ActionKind = 'other';
  if (['create', 'register', 'invite', 'late_add', 'manual_add', 'marked', 'scorekeeper_created', 'score_entered'].includes(verb)) kind = 'addition';
  else if (updateActions.has(verb)) kind = 'update';
  else if (verb === 'delete' || verb === 'deleted') kind = 'deletion';
  else if (verb === 'login') kind = 'login';
  return { actor, kind, label, module, moduleKey, subject };
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr').trim();
}

export function matchesAuditEvent(event: AuditEvent, filters: AuditFilters) {
  const view = auditEventView(event);
  const localDate = dayFormat.format(new Date(event.created_at));
  if (filters.from && localDate < filters.from || filters.to && localDate > filters.to) return false;
  if (filters.actor && String(event.actor_id ?? '') !== filters.actor) return false;
  if (filters.kind && view.kind !== filters.kind) return false;
  if (filters.module && ![view.moduleKey, view.module].some(value => normalize(value) === normalize(filters.module))) return false;

  const searchable = normalize([view.actor, view.module, view.label, actionKinds[view.kind].label, event.action].join(' '));
  return normalize(filters.search).split(/\s+/).every(term => searchable.includes(term));
}
