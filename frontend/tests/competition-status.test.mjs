import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CompetitionStatus } from '../src/features/tournaments/components/CompetitionStatus.ts';

function badge(overrides = {}) {
  return renderToStaticMarkup(createElement(CompetitionStatus, {
    state: 'PUBLISHED', status: 'INSCRIPTIONS_OUVERTES', registrationOpen: true, remainingPlaces: 4, ...overrides,
  }));
}

test('renders the current registration window and full capacity', () => {
  assert.match(badge(), /Inscriptions ouvertes/);
  assert.match(badge({ remainingPlaces: 0 }), /Complet/);
  assert.match(badge({ registrationOpen: false }), /À venir/);
});

test('suspension and cancellation take precedence over the booking window', () => {
  assert.match(badge({ state: 'SUSPENDED' }), /Suspendu/);
  assert.match(badge({ state: 'CANCELLED' }), /Annulé/);
});

test('shows play and publication as distinct statuses', () => {
  assert.match(badge({ status: 'EN_DIRECT' }), /En cours/);
  assert.match(badge({ status: 'TERMINE' }), /Terminé/);
  assert.match(badge({ status: 'RESULTATS_PUBLIES' }), /Classement publié/);
});
