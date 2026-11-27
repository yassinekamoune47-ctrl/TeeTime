import assert from 'node:assert/strict';
import test from 'node:test';
import { homeForRole, navigationForRole, publicNavigation } from '../src/routes/navigation.ts';
import { canAccessPage } from '../src/routes/page-access.ts';

const destinations = items => items.map(item => item.to);

test('each C1 role sees exactly its allowed navigation links in order', () => {
  assert.deepEqual(destinations(publicNavigation), ['/tournaments']);
  assert.deepEqual(destinations(navigationForRole()), ['/tournaments']);
  assert.deepEqual(destinations(navigationForRole('PLAYER')), ['/tournaments', '/my-registrations', '/profile']);
  assert.deepEqual(destinations(navigationForRole('ADMIN')), ['/manage-tournaments', '/users', '/audit', '/admin/settings']);
  assert.deepEqual(destinations(navigationForRole('SCOREKEEPER')), ['/scoring']);
  assert.deepEqual(destinations(navigationForRole('MANAGER')), ['/tournaments', '/profile']);
  assert.deepEqual(destinations(navigationForRole('UNKNOWN')), ['/tournaments']);
});

test('signed-in and rejected sessions have an accessible home destination', () => {
  assert.equal(homeForRole(), '/tournaments');
  assert.equal(homeForRole('PLAYER'), '/tournaments');
  assert.equal(homeForRole('ADMIN'), '/manage-tournaments');
  assert.equal(homeForRole('MANAGER'), '/profile');
  assert.equal(homeForRole('SCOREKEEPER'), '/scoring');
});

test('role guards reject visitors and unrelated roles for registered workspace pages', () => {
  const expectedRoles = {
    registrations: ['PLAYER'],
    profile: ['PLAYER', 'MANAGER'],
    tournamentsAdmin: ['ADMIN'],
    players: ['ADMIN'],
    users: ['ADMIN'],
    audit: ['ADMIN'],
    scoring: ['SCOREKEEPER'],
  };
  for (const [page, allowed] of Object.entries(expectedRoles)) {
    for (const role of [undefined, 'PLAYER', 'ADMIN', 'SCOREKEEPER', 'MANAGER', 'UNKNOWN']) {
      assert.equal(canAccessPage(page, role), allowed.includes(role), `${role ?? 'visitor'} -> ${page}`);
    }
  }
});
