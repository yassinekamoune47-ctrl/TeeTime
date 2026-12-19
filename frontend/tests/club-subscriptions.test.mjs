import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync(new URL('../src/features/manager/pages/ClubSubscriptionsPage.tsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../src/features/manager/api/clubSubscriptions.api.ts', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../src/routes/router.ts', import.meta.url), 'utf8');

test('member subscription screen provides loading, error, empty and planned-due states', () => {
  assert.match(page, /role="status"[^>]*>[\s\S]*?Chargement des abonnements/);
  assert.match(page, /role="alert"[^>]*>[\s\S]*?Impossible de charger les abonnements/);
  assert.match(page, /Aucun abonnement pour le moment/);
  assert.match(page, /Aucun résultat/);
  assert.match(page, /Échéances prévues/);
  assert.match(page, /ne sont pas des paiements encaissés/);
  assert.match(page, /aria-label="Rechercher par nom d’adhérent"/);
});

test('ADMIN and MANAGER have separate guarded subscription routes using one shared page', () => {
  assert.match(routes, /path: 'admin\/club-subscriptions', \.\.\.L\.clubSubscriptions/);
  assert.match(routes, /path: 'manager\/club-subscriptions', \.\.\.L\.clubSubscriptions/);
  assert.match(routes, /guardPage\('clubSubscriptions'\)/);
  assert.match(api, /'\/club-subscriptions'/);
  assert.match(api, /'\/club-subscriptions\/members'/);
});
