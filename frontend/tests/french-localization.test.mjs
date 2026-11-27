import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createInstance } from 'i18next';

function locale(language, namespace) {
  return JSON.parse(readFileSync(new URL(`../src/i18n/locales/${language}/${namespace}.json`, import.meta.url), 'utf8'));
}

test('French navigation and carousel controls have localized accessible names', async () => {
  const i18n = createInstance();
  await i18n.init({
    lng: 'fr',
    defaultNS: 'landing',
    resources: {
      fr: { landing: locale('fr', 'landing'), common: locale('fr', 'common') },
      en: { landing: locale('en', 'landing'), common: locale('en', 'common') },
    },
  });

  assert.equal(i18n.t('nav.Reservations'), 'Réservations');
  assert.equal(i18n.t('menuOpen'), 'Ouvrir le menu');
  assert.equal(i18n.t('menuClose'), 'Fermer le menu');
  assert.equal(i18n.t('common:previousImage'), 'Image précédente');
  assert.equal(i18n.t('common:nextImage'), 'Image suivante');

  await i18n.changeLanguage('en');
  assert.equal(i18n.t('nav.Reservations'), 'Reservations');
  assert.equal(i18n.t('menuOpen'), 'Open menu');
  assert.equal(i18n.t('menuClose'), 'Close menu');
});
