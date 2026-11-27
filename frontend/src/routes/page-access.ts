import type { Role } from '../types/user.types.ts';

export const pageRoles = {
  registrations: ['PLAYER'],
  profile: ['PLAYER', 'MANAGER'],
  tournamentsAdmin: ['ADMIN'],
  players: ['ADMIN'],
  users: ['ADMIN'],
  audit: ['ADMIN'],
  scoring: ['SCOREKEEPER'],
} as const satisfies Record<string, readonly Role[]>;

export type RestrictedPage = keyof typeof pageRoles;

export function canAccessPage(page: RestrictedPage, role?: string): boolean {
  const roles: readonly string[] = pageRoles[page];
  return role !== undefined && roles.includes(role);
}
