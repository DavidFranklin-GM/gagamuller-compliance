/**
 * Tests for collector staleness detection.
 *
 * The boundaries are the whole point of this module - too tight and the alert
 * fires every Monday morning before the weekly collector has run, which teaches
 * people to ignore it; too loose and a gap in the register goes unreported for
 * longer than the gap itself. `now` is injected so these assert the boundary
 * rather than whatever today happens to be.
 *
 * Run: node collector/test/freshness.js
 */

const assert = require('assert');
const { staleCollectors, describe, toleranceDays } = require('../shared/freshness');

const NOW = new Date('2026-08-15T09:00:00Z');
const daysAgo = n => new Date(NOW.getTime() - n * 86400000).toISOString();

/* Every collector fresh, so a test can make exactly one thing stale. */
const { COLLECTORS } = require('../shared/controls');
const allFresh = () =>
  Object.fromEntries(Object.keys(COLLECTORS).map(id => [id, daysAgo(0)]));

let passed = 0;
const it = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

console.log('\ncollection freshness\n');

it('tolerance scales with cadence and never drops below the floor', () => {
  assert.strictEqual(toleranceDays('daily'), 2, 'floor applies to daily');
  assert.strictEqual(toleranceDays('weekly'), 11);
  assert.strictEqual(toleranceDays('monthly'), 47);
  assert.strictEqual(toleranceDays('annual'), 549);
});

it('reports nothing when every collector is current', () => {
  assert.deepStrictEqual(staleCollectors(allFresh(), NOW, { started: daysAgo(200) }), []);
});

it('does not flag a weekly collector the morning before it runs again', () => {
  /* entraUsers is monthly; secretExpiry is the weekly one. 7 days is exactly
     one cadence and must not alert - that is every Monday. */
  const last = { ...allFresh(), secretExpiry: daysAgo(7) };
  const stale = staleCollectors(last, NOW, { started: daysAgo(200) });
  assert.strictEqual(stale.find(s => s.id === 'secretExpiry'), undefined);
});

it('flags a weekly collector once past 1.5x its cadence', () => {
  const last = { ...allFresh(), secretExpiry: daysAgo(12) };
  const stale = staleCollectors(last, NOW, { started: daysAgo(200) });
  const s = stale.find(x => x.id === 'secretExpiry');
  assert.ok(s, 'should be stale at 12 days against an 11 day tolerance');
  assert.strictEqual(s.daysSince, 12);
});

it('does not flag a never-run collector before collection has started', () => {
  const stale = staleCollectors({}, NOW, {});
  assert.deepStrictEqual(stale, [], 'a fresh deployment is not a fault');
});

it('does not flag a never-run collector still inside its first cadence', () => {
  /* Collection started 3 days ago; nothing monthly is overdue yet. */
  const stale = staleCollectors({}, NOW, { started: daysAgo(3) });
  assert.strictEqual(stale.find(s => s.cadence === 'monthly'), undefined);
});

it('flags a never-run collector once its first window has passed', () => {
  const stale = staleCollectors({}, NOW, { started: daysAgo(400) });
  assert.ok(stale.length > 0);
  assert.ok(stale.every(s => s.neverRun));
});

it('sorts the worst offender first', () => {
  const last = { ...allFresh(), secretExpiry: daysAgo(30), entraUsers: daysAgo(90) };
  const stale = staleCollectors(last, NOW, { started: daysAgo(200) });
  assert.ok(stale.length >= 2);
  assert.ok(stale[0].daysSince >= stale[1].daysSince);
});

it('emits the token the alert rule matches on', () => {
  const [s] = staleCollectors({ ...allFresh(), secretExpiry: daysAgo(40) }, NOW, { started: daysAgo(200) });
  assert.ok(describe(s).startsWith('COLLECTION STALE:'),
    'infra/main.bicep alert-compliance-collection-stale matches this literal');
});

console.log(`\n${passed} passed\n`);
