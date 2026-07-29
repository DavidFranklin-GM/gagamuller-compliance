/**
 * Tests for the document register diff.
 *
 * The diff is the part of CollectDocumentRegister with judgement in it - what
 * counts as a change, and which changes are significant enough to warn on. It
 * needs no Azure and no SharePoint, so there is no excuse for not testing it.
 *
 * Run: node collector/test/document-register-diff.js
 */

const assert = require('assert');
const { diff } = require('../shared/register-diff');

const doc = (path, over = {}) => ({
  path, name: path.split('/').pop(), isFolder: false,
  versionLabel: 'V1.0', documentStatus: 'Approved', controlLevel: 'Controlled',
  isoClauseReference: '8.1', annexAControlReference: 'A.5.15',
  documentType: 'Policy-POL', auditCycle: '2026 Recertification',
  ...over
});

let passed = 0;
const it = (name, fn) => { fn(); passed++; console.log(`  ok  ${name}`); };

console.log('\ndocument register diff\n');

it('reports nothing when nothing changed', () => {
  const before = [doc('01-Policies/01 - Access Control Policy.docx')];
  assert.deepStrictEqual(diff(before, before.map(d => ({ ...d }))), []);
});

it('reports every document as added when there is no previous snapshot', () => {
  /* The collector suppresses these from the log on a first run - see the
     !previous branch - but they are still recorded in the artefact, so the
     first snapshot carries a complete inventory rather than an empty diff. */
  const now = [doc('01-Policies/01 - Access Control Policy.docx')];
  const changes = diff(undefined, now);
  assert.strictEqual(changes.length, 1);
  assert.strictEqual(changes[0].kind, 'added');
});

it('detects a version label change', () => {
  const before = [doc('a.docx')];
  const after = [doc('a.docx', { versionLabel: 'V1.1' })];
  const [c] = diff(before, after);
  assert.strictEqual(c.kind, 'changed');
  assert.strictEqual(c.field, 'versionLabel');
  assert.strictEqual(c.from, 'V1.0');
  assert.strictEqual(c.to, 'V1.1');
  assert.ok(!c.significant, 'a version bump alone is not significant');
});

it('flags Approved -> Draft as significant', () => {
  const before = [doc('a.docx')];
  const after = [doc('a.docx', { documentStatus: 'Draft' })];
  const [c] = diff(before, after);
  assert.strictEqual(c.field, 'documentStatus');
  assert.ok(c.significant, 'losing approval invalidates whatever it evidenced');
});

it('flags a cleared field as significant', () => {
  const before = [doc('a.docx')];
  const after = [doc('a.docx', { annexAControlReference: '' })];
  const [c] = diff(before, after);
  assert.strictEqual(c.kind, 'cleared');
  assert.strictEqual(c.from, 'A.5.15');
  assert.ok(c.significant);
});

it('flags a removed document as significant', () => {
  const changes = diff([doc('a.docx'), doc('b.docx')], [doc('a.docx')]);
  assert.strictEqual(changes.length, 1);
  assert.strictEqual(changes[0].kind, 'removed');
  assert.ok(changes[0].significant);
});

it('ignores folders on both sides', () => {
  const before = [{ path: '01-Policies', name: '01-Policies', isFolder: true }];
  const after = [];
  assert.deepStrictEqual(diff(before, after), []);
});

it('reports several field changes on one document separately', () => {
  const before = [doc('a.docx')];
  const after = [doc('a.docx', { documentStatus: 'Draft', versionLabel: 'V2.0' })];
  const changes = diff(before, after);
  assert.strictEqual(changes.length, 2);
  assert.deepStrictEqual(changes.map(c => c.field).sort(), ['documentStatus', 'versionLabel']);
});

it('does not report churn in untracked fields', () => {
  const before = [doc('a.docx', { lastModified: '2026-01-01', sizeBytes: 100 })];
  const after = [doc('a.docx', { lastModified: '2026-07-29', sizeBytes: 4096 })];
  assert.deepStrictEqual(diff(before, after), []);
});

console.log(`\n${passed} passed\n`);
