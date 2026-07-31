/**
 * The generated document set must be a pure function of the state it is given.
 *
 * WHY THIS TEST EXISTS
 * docs/output is a committed artefact and CI fails the build when regenerating
 * it produces a diff. That check is only as good as the generator's
 * determinism, and this is the third time a clock read has leaked into it:
 * first the per-document "Generated" date, then the per-document approval
 * dates, and then two day-counts that nobody spotted because they only differ
 * when the build runs on a different day from the last regeneration.
 *
 * Every previous fix was verified by regenerating and seeing no diff, on the
 * same day, which cannot detect this class of bug at all. So the test moves
 * the clock instead: render the same state with Date.now() a year apart and
 * require the output to be identical, byte for byte.
 *
 * Run: node collector/test/determinism.js
 */

const assert = require('assert');
const { renderDocument, renderSoA, renderReadiness } = require('../shared/render');
const { DOCUMENTS } = require('../shared/documents');

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };

/** Render with the process clock pinned to a given instant. */
function at(iso, fn) {
  const real = Date.now;
  Date.now = () => Date.parse(iso);
  try { return fn(); } finally { Date.now = real; }
}

/* A state with dates in the past and the future, so that anything computed as
   "days until" or "days since" moves when the clock does. */
const STATE = {
  generatedAt: '2026-03-01T00:00:00.000Z',
  collectionStarted: '2026-02-01T00:00:00.000Z',
  version: '1.0',
  completions: {
    userAccessReview: '2025-11-15T00:00:00.000Z',
    privilegedAccessReview: '2026-02-20T00:00:00.000Z',
    managementReview: '2026-01-05T00:00:00.000Z',
    internalAudit: '2025-08-01T00:00:00.000Z'
  },
  lastCollected: {
    entraUsers: '2026-02-25T00:00:00.000Z',
    conditionalAccess: '2026-01-02T00:00:00.000Z'
  },
  approvals: {
    accessControlPolicy: { approvedAt: '2026-01-10T00:00:00.000Z', approvedBy: 'Managing Director' }
  },
  documentRegister: {}
};

const EARLY = '2026-03-01T09:00:00.000Z';
const LATE = '2027-03-01T09:00:00.000Z';

it('a document renders identically a year apart', () => {
  const doc = DOCUMENTS.accessControlPolicy;
  const a = at(EARLY, () => renderDocument(doc, STATE).markdown);
  const b = at(LATE, () => renderDocument(doc, STATE).markdown);
  assert.strictEqual(a, b, 'the clock leaked into a rendered document');
});

it('every document in the set renders identically a year apart', () => {
  const drift = [];
  for (const doc of Object.values(DOCUMENTS)) {
    const a = at(EARLY, () => renderDocument(doc, STATE).markdown);
    const b = at(LATE, () => renderDocument(doc, STATE).markdown);
    if (a !== b) drift.push(doc.id);
  }
  assert.deepStrictEqual(drift, [], `documents that move with the clock: ${drift.join(', ')}`);
});

it('the Statement of Applicability renders identically a year apart', () => {
  assert.strictEqual(at(EARLY, () => renderSoA(STATE)), at(LATE, () => renderSoA(STATE)));
});

it('the readiness summary renders identically a year apart', () => {
  /* This is the one that broke: the SOC 2 observation window counted down in
     real time inside a committed file. */
  assert.strictEqual(at(EARLY, () => renderReadiness(STATE)), at(LATE, () => renderReadiness(STATE)));
});

it('the day counts are still computed, not merely frozen', () => {
  /* A generator that ignored its state entirely would also pass the tests
     above. Moving generatedAt must move the numbers. */
  const later = { ...STATE, generatedAt: '2026-09-01T00:00:00.000Z' };
  assert.notStrictEqual(
    at(EARLY, () => renderReadiness(STATE)),
    at(EARLY, () => renderReadiness(later)),
    'output did not respond to generatedAt, so the figures are not being computed'
  );
});

it('a document status responds to the state it is given', () => {
  const doc = DOCUMENTS.accessControlPolicy;
  const fresh = { ...STATE, completions: { ...STATE.completions, userAccessReview: '2026-02-25T00:00:00.000Z' } };
  assert.notStrictEqual(
    at(EARLY, () => renderDocument(doc, STATE).markdown),
    at(EARLY, () => renderDocument(doc, fresh).markdown),
    'a completed obligation did not change the document'
  );
});

it('falls back to the clock when no generatedAt is given', () => {
  /* The portal renders on demand and should show live dates. Only the CLI
     pins the date, so the fallback has to stay. */
  const live = { ...STATE };
  delete live.generatedAt;
  const a = at(EARLY, () => renderReadiness(live));
  const b = at(LATE, () => renderReadiness(live));
  assert.notStrictEqual(a, b, 'without generatedAt the output should track the clock');
});

it('the pinned generation date is not earlier than the sample state it renders', () => {
  /* The sample describes a position at a moment. Rendering it as at an earlier
     moment reports reviews that had not happened yet and an observation window
     that opens in the future, which is how the committed sample came to show a
     three-month window closing in 254 days. */
  const fs = require('fs');
  const path = require('path');
  const genSrc = fs.readFileSync(path.join(__dirname, '../../docs/generate.js'), 'utf8');
  const pinned = (genSrc.match(/FIXED_GENERATED_AT = '([^']+)'/) || [])[1];
  assert.ok(pinned, 'FIXED_GENERATED_AT not found in docs/generate.js');

  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '../../docs/state.sample.json'), 'utf8'));
  const dates = [];
  const walk = v => {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) dates.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(sample);

  const newest = dates.sort().pop();
  assert.ok(Date.parse(pinned) >= Date.parse(newest),
    `FIXED_GENERATED_AT (${pinned}) is earlier than the newest date in state.sample.json (${newest})`);
});

console.log(`\n${passed} passed\n`);
