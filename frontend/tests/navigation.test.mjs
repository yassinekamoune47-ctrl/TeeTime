import assert from 'node:assert/strict';
import test from 'node:test';
import { homeForRole, navigationForRole, publicNavigation } from '../src/routes/navigation.ts';
import { canAccessPage } from '../src/routes/page-access.ts';

const destinations = items => items.map(item => item.to);

test('each C1 role sees exactly its allowed navigation links in order', () => {
  assert.deepEqual(destinations(publicNavigation), ['/tournaments', '/shop']);
  assert.deepEqual(destinations(navigationForRole()), ['/tournaments', '/shop']);
  assert.deepEqual(destinations(navigationForRole('PLAYER')), ['/tournaments', '/shop', '/my-registrations', '/profile', '/orders']);
  assert.deepEqual(destinations(navigationForRole('ADMIN')), ['/manage-tournaments', '/users', '/admin/responsibles', '/admin/club-members', '/admin/club-subscriptions', '/manage-shop', '/audit', '/admin/settings']);
  assert.deepEqual(navigationForRole('ADMIN').map(item => item.key), [
    'nav.tournaments', 'nav.users', 'nav.responsibles', 'nav.members', 'nav.clubSubscriptions', 'nav.shopManagement', 'nav.audit', 'nav.settings',
  ]);
  assert.deepEqual(destinations(navigationForRole('SCOREKEEPER')), ['/scoring']);
  assert.deepEqual(destinations(navigationForRole('MANAGER')), ['/tournaments', '/shop', '/profile', '/manager/dashboard', '/manager/members', '/manager/club-subscriptions', '/manager/payments', '/manager/tournaments']);
  assert.deepEqual(destinations(navigationForRole('UNKNOWN')), ['/tournaments', '/shop']);
});

test('signed-in and rejected sessions have an accessible home destination', () => {
  assert.equal(homeForRole(), '/tournaments');
  assert.equal(homeForRole('PLAYER'), '/tournaments');
  assert.equal(homeForRole('ADMIN'), '/manage-tournaments');
  assert.equal(homeForRole('MANAGER'), '/manager/dashboard');
  assert.equal(homeForRole('SCOREKEEPER'), '/scoring');
});

test('role guards reject visitors and unrelated roles for registered workspace pages', () => {
  const expectedRoles = {
    registrations: ['PLAYER'],
    members: ['MANAGER'],
    managerDashboard: ['MANAGER'],
    managerPayments: ['MANAGER'],
    managerTournaments: ['MANAGER'],
    adminMembers: ['ADMIN'],
    clubSubscriptions: ['ADMIN', 'MANAGER'],
    profile: ['PLAYER', 'MANAGER'],
    tournamentsAdmin: ['ADMIN'],
    players: ['ADMIN'],
    users: ['ADMIN'],
    responsibles: ['ADMIN'],
    audit: ['ADMIN'],
    scoring: ['SCOREKEEPER'],
  };
  for (const [page, allowed] of Object.entries(expectedRoles)) {
    for (const role of [undefined, 'PLAYER', 'ADMIN', 'SCOREKEEPER', 'MANAGER', 'UNKNOWN']) {
      assert.equal(canAccessPage(page, role), allowed.includes(role), `${role ?? 'visitor'} -> ${page}`);
    }
  }
});
