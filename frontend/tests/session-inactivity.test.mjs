import assert from 'node:assert/strict';
import test from 'node:test';
import { createExpiryGate, expiredSessionPath, localDeadline, sessionPhase } from '../src/features/auth/sessionTiming.ts';

const minute = 60_000;

test('a thirty-minute session warns at exactly one minute remaining and expires at the deadline', () => {
  const serverTime = 2_000_000;
  const start = 5_000;
  const deadline = localDeadline({ serverTime, expiresAt: serverTime + 30 * minute }, start);
  assert.equal(sessionPhase(deadline, start + 29 * minute - 1), 'active');
  assert.equal(sessionPhase(deadline, start + 29 * minute), 'warning');
  assert.equal(sessionPhase(deadline, start + 30 * minute - 1), 'warning');
  assert.equal(sessionPhase(deadline, start + 30 * minute), 'expired');
});

test('a successful activity update moves both the warning and the expiration', () => {
  const activityAt = 29 * minute;
  const deadline = localDeadline({ expiresAt: 59 * minute, serverTime: activityAt }, activityAt);
  assert.equal(sessionPhase(deadline, 30 * minute), 'active');
  assert.equal(sessionPhase(deadline, 58 * minute), 'warning');
  assert.equal(sessionPhase(deadline, 59 * minute), 'expired');
});

test('expiration shows a message before redirecting to login after all pending writes settle', () => {
  const events = [];
  const gate = createExpiryGate(() => events.push('warning'), () => events.push(expiredSessionPath));
  const first = {};
  const second = {};
  assert.equal(gate.track(first), true);
  assert.equal(gate.track(second), true);
  gate.expire();
  assert.equal(gate.track({}), false);
  gate.finish(second);
  assert.deepEqual(events, ['warning']);
  gate.finish(first);
  gate.finish(first);
  gate.expire();
  assert.deepEqual(events, ['warning', '/login?reason=session-expired']);
});

test('expiration with no business writes redirects immediately', () => {
  const events = [];
  const gate = createExpiryGate(() => events.push('warning'), () => events.push(expiredSessionPath));
  gate.expire();
  assert.deepEqual(events, ['/login?reason=session-expired']);
});
