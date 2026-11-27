import assert from 'node:assert/strict';
import test from 'node:test';
import { moroccoDateTime, moroccoInputTimestamp } from '../src/features/tournaments/competition-rules.ts';
import { tournamentDateIssues } from '../src/features/tournaments/date-validation.ts';

test('creation checks both future deadlines and allows closing at the start', () => {
  assert.equal(tournamentDateIssues(5, 0, 4, 5).start, 'mvpForm.futureTournamentDate');
  assert.equal(tournamentDateIssues(8, 0, 5, 5).closes, 'mvpForm.futureClosingDate');
  assert.equal(tournamentDateIssues(8, 0, 4, 5).closes, 'mvpForm.futureClosingDate');
  assert.deepEqual(tournamentDateIssues(8, 0, 8, 5), { start: undefined, closes: undefined });
});

test('updates preserve historical dates and still validate registration order', () => {
  assert.deepEqual(tournamentDateIssues(5, 0, 4, null), { start: undefined, closes: undefined });
  assert.equal(tournamentDateIssues(5, 4, 4, null).closes, 'mvpForm.closingAfterOpening');
  assert.equal(tournamentDateIssues(5, 4, 6, null).closes, 'mvpForm.closingByStart');
});

test('Moroccan input uses the correct offset and handles clock changes', () => {
  const zone = { until: Date.parse('2028-01-01'), transitions: [
    [Date.parse('2026-01-01'), 3_600_000],
    [Date.parse('2027-02-07T02:00Z'), 0],
    [Date.parse('2027-03-14T02:00Z'), 3_600_000],
  ] };
  assert.equal(moroccoDateTime('2026-11-20T10:00Z', true, zone), '2026-11-20T11:00');
  assert.equal(moroccoInputTimestamp('2026-11-20T11:00', zone), Date.parse('2026-11-20T10:00Z'));
  assert.equal(moroccoInputTimestamp('2027-02-07T02:30', zone), Date.parse('2027-02-07T02:30Z'));
  assert.ok(Number.isNaN(moroccoInputTimestamp('2027-03-14T02:30', zone)));
});

test('APEX form dates use Casablanca time without device timezone settings', () => {
  const zone = { until: Date.parse('2028-01-01'), transitions: [
    [0, 3_600_000], [Date.parse('2027-02-07T02:00Z'), 0], [Date.parse('2027-03-14T02:00Z'), 3_600_000],
  ] };
  const opens = moroccoInputTimestamp('2026-12-04T12:00', zone);
  const closes = moroccoInputTimestamp('2027-01-15T18:00', zone);
  assert.equal(new Date(opens).toISOString(), '2026-12-04T11:00:00.000Z');
  assert.equal(new Date(closes).toISOString(), '2027-01-15T17:00:00.000Z');
  assert.equal(moroccoDateTime(new Date(opens).toISOString(), true, zone), '2026-12-04T12:00');
  assert.equal(moroccoDateTime(new Date(closes).toISOString(), true, zone), '2027-01-15T18:00');
  assert.equal(moroccoInputTimestamp('2027-02-07T02:30', zone), Date.parse('2027-02-07T02:30Z'));
  assert.ok(Number.isNaN(moroccoInputTimestamp('2027-03-14T02:30', zone)));
});
