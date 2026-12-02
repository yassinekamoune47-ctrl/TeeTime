import assert from 'node:assert/strict';
import test from 'node:test';
import { getApiErrorMessage, getValidationFieldError } from '../src/lib/apiError.ts';

const response = (status, data) => ({ isAxiosError: true, response: { status, data } });
const fallback = 'Impossible de terminer cette demande.';

test('refuses raw exceptions and technical messages in client error responses', () => {
  assert.equal(getApiErrorMessage(new Error('C:\\private\\file.php'), fallback), fallback);
  assert.equal(getApiErrorMessage(response(400, { message: 'token=secret' }), fallback), fallback);
  assert.equal(getApiErrorMessage(response(422, { publicError: true, message: 'SQLSTATE[23000]' }), fallback), fallback);
  assert.equal(getValidationFieldError(response(422, { publicError: true, errors: { email: ['token=secret'] } }), 'email'), undefined);
});

test('keeps trusted validation and authentication messages', () => {
  const error = response(422, { publicError: true, message: 'Vérifiez votre saisie.', errors: { email: ['Saisissez votre adresse e-mail.'] } });
  assert.equal(getApiErrorMessage(error), 'Vérifiez votre saisie.');
  assert.equal(getValidationFieldError(error, 'email'), 'Saisissez votre adresse e-mail.');
  assert.equal(getApiErrorMessage(response(401, { message: 'Unreadable' })), 'Veuillez vous reconnecter.');
});

test('server failures show a generic message and only accept a formatted reference', () => {
  const reference = '6be7b280-a986-43de-bb00-23dd5a5e4784';
  assert.equal(getApiErrorMessage(response(500, { publicError: true, reference, message: 'SQLSTATE[23000]' }), fallback),
    `${fallback} Référence : ${reference}.`);
  assert.equal(getApiErrorMessage(response(500, { publicError: true, reference: 'token=secret' }), fallback), fallback);
});
