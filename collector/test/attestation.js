/**
 * Tests for control attestation.
 *
 * The two decisions worth pinning down: that later collection does not silently
 * expire an attestation (collectors run weekly - that would make the mechanism
 * unusable), and that attesting a control with no evidence does not count as
 * readiness.
 *
 * Run: node collector/test/attestation.js
 */

const assert = require('assert');
const { attestationStatus, summariseAttestation, STATUS } = require('../shared/attestation');

const NOW = new Date('2026-08-15T00:00:00Z');
const daysAgo = n => new Date(NOW.getTime() - n * 86400000).toISOString();

const ev = (path, sha) => ({ path, sha256: sha });
const att = (whenDays, evidence) => ({
  attestedAt: daysAgo(whenDays), attestedBy: 'david.franklin@gagamuller.com', evidence
});

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };

console.log('\ncontrol attestation\n');

it('reports NONE when nobody has attested', () => {
  const s = attestationStatus(null, [ev('a.json', 'h1')], NOW);
  assert.strictEqual(s.status, STATUS.NONE);
});

it('is CURRENT within its validity', () => {
  const s = attestationStatus(att(30, [ev('a.json', 'h1')]), [ev('a.json', 'h1')], NOW);
  assert.strictEqual(s.status, STATUS.CURRENT);
  assert.strictEqual(s.evidenceChanged, false);
});

it('is DUE_SOON in the last 30 days', () => {
  const s = attestationStatus(att(340, [ev('a.json', 'h1')]), [ev('a.json', 'h1')], NOW);
  assert.strictEqual(s.status, STATUS.DUE_SOON);
});

it('is EXPIRED past its validity', () => {
  const s = attestationStatus(att(400, [ev('a.json', 'h1')]), [ev('a.json', 'h1')], NOW);
  assert.strictEqual(s.status, STATUS.EXPIRED);
});

it('stays CURRENT when new evidence arrives, but flags the change', () => {
  /* The important one. Collectors run weekly; expiring on every run would make
     attestation pointless. */
  const s = attestationStatus(att(30, [ev('a.json', 'h1')]), [ev('a.json', 'h1'), ev('b.json', 'h2')], NOW);
  assert.strictEqual(s.status, STATUS.CURRENT, 'must not expire on new evidence');
  assert.strictEqual(s.evidenceChanged, true);
  assert.deepStrictEqual(s.changes, [{ path: 'b.json', change: 'added' }]);
});

it('flags evidence that was modified under the attestation', () => {
  const s = attestationStatus(att(30, [ev('a.json', 'h1')]), [ev('a.json', 'CHANGED')], NOW);
  assert.strictEqual(s.evidenceChanged, true);
  assert.strictEqual(s.changes[0].change, 'modified');
});

it('flags evidence that has disappeared', () => {
  const s = attestationStatus(att(30, [ev('a.json', 'h1')]), [], NOW);
  assert.strictEqual(s.changes[0].change, 'removed');
});

it('does not count an attestation over a control with no evidence', () => {
  const rows = [{ id: 'A.5.1', status: 'UNEVIDENCED' }];
  const sum = summariseAttestation(rows, { 'A.5.1': att(10, []) }, {}, NOW);
  assert.strictEqual(sum.attested, 0, 'signing off an empty folder is not readiness');
  assert.strictEqual(sum.unattested, 1);
});

it('counts an attested control that does have evidence', () => {
  const rows = [{ id: 'A.5.1', status: 'EVIDENCED' }];
  const sum = summariseAttestation(rows, { 'A.5.1': att(10, [ev('a.json', 'h1')]) },
    { 'A.5.1': [ev('a.json', 'h1')] }, NOW);
  assert.strictEqual(sum.attested, 1);
  assert.strictEqual(sum.attestedPercent, 100);
});

it('ignores excluded controls in the denominator', () => {
  const rows = [{ id: 'A.5.1', status: 'EVIDENCED' }, { id: 'A.5.2', status: 'EXCLUDED' }];
  const sum = summariseAttestation(rows, {}, {}, NOW);
  assert.strictEqual(sum.inScope, 1, 'an excluded control is not an unattested one');
});

console.log(`\n${passed} passed\n`);
