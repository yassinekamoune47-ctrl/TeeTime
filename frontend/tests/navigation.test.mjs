import assert from 'node:assert/strict';
import test from 'node:test';
import { homeForRole, navigationForRole, publicNavigation, sidebarNavigationForRole } from '../src/routes/navigation.ts';
import { canAccessPage } from '../src/routes/page-access.ts';

const destinations = items => items.map(item => item.to);

test('each C1 role sees exactly its allowed navigation links in order', () => {
  assert.deepEqual(destinations(publicNavigation), ['/tournaments', '/shop']);
  assert.deepEqual(destinations(navigationForRole()), ['/tournaments', '/shop']);
  assert.deepEqual(destinations(navigationForRole('PLAYER')), ['/tournaments', '/shop', '/my-registrations', '/profile', '/orders']);
  assert.deepEqual(destinations(navigationForRole('ADMIN')), ['/manage-tournaments', '/manage-shop', '/admin/dashboard', '/admin/settings']);
  assert.deepEqual(navigationForRole('ADMIN').map(item => item.key), ['nav.tournaments', 'nav.shopManagement', 'nav.administration', 'nav.settings']);
  const adminNavigation = navigationForRole('ADMIN');
  const administration = adminNavigation.find(item => item.key === 'nav.administration');
  assert.deepEqual(destinations(administration.children), [
    '/admin/dashboard',
    '/admin/club-members',
    '/admin/club-subscriptions',
    '/admin/responsibles',
    '/users',
  ]);
  assert.equal(adminNavigation.filter(item => item.to === '/users').length, 0);
  const adminSidebar = sidebarNavigationForRole('ADMIN');
  assert.deepEqual(adminSidebar.map(item => item.key), ['nav.tournaments', 'nav.shopManagement', 'nav.administration', 'nav.settings']);
  assert.deepEqual(destinations(adminSidebar.find(item => item.key === 'nav.administration').children), destinations(administration.children));
  assert.equal(adminSidebar.filter(item => item.to === '/users').length, 0);
  assert.deepEqual(destinations(navigationForRole('SCOREKEEPER')), ['/tournaments', '/shop', '/scoring']);
  assert.deepEqual(destinations(navigationForRole('MANAGER')), ['/manager/dashboard', '/manager/members', '/manager/club-subscriptions', '/manager/membership-catalog', '/manager/payments', '/manager/shop', '/manager/tournaments', '/profile']);
  assert.deepEqual(destinations(navigationForRole('UNKNOWN')), ['/tournaments', '/shop']);
});

test('signed-in and rejected sessions have an accessible home destination', () => {
  assert.equal(homeForRole(), '/tournaments');
  assert.equal(homeForRole('PLAYER'), '/tournaments');
  assert.equal(homeForRole('ADMIN'), '/admin/dashboard');
  assert.equal(homeForRole('MANAGER'), '/manager/dashboard');
  assert.equal(homeForRole('SCOREKEEPER'), '/tournaments');
});

test('role guards reject visitors and unrelated roles for registered workspace pages', () => {
  const expectedRoles = {
    registrations: ['PLAYER'],
    members: ['MANAGER'],
    managerDashboard: ['MANAGER'],
    managerPayments: ['MANAGER'],
    managerShop: ['MANAGER'],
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
