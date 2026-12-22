import type { Role } from '../types/user.types.ts';

export const pageRoles = {
  adminDashboard: ['ADMIN'],
  registrations: ['PLAYER'],
  members: ['MANAGER'],
  managerDashboard: ['MANAGER'],
  managerPayments: ['MANAGER'],
  managerTournaments: ['MANAGER'],
  adminMembers: ['ADMIN'],
  clubSubscriptions: ['ADMIN', 'MANAGER'],
  membershipCatalog: ['ADMIN', 'MANAGER'],
  profile: ['PLAYER', 'MANAGER'],
  tournamentsAdmin: ['ADMIN'],
  players: ['ADMIN'],
  users: ['ADMIN'],
  responsibles: ['ADMIN'],
  clubsManagement: ['ADMIN'],
  audit: ['ADMIN'],
  scoring: ['SCOREKEEPER'],
} as const satisfies Record<string, readonly Role[]>;

export type RestrictedPage = keyof typeof pageRoles;

export function canAccessPage(page: RestrictedPage, role?: string): boolean {
  const roles: readonly string[] = pageRoles[page];
  return role !== undefined && roles.includes(role);
}
