/**
 * Every framework reference in the registries must resolve to a real control.
 *
 * WHY THIS TEST EXISTS
 * Fourteen ISO 27001 ids exist both as an Annex A control and as a management
 * system clause, meaning entirely different things - Annex A 7.5 is protection
 * against physical and environmental threats, Clause 7.5 is documented
 * information. They were written the same way, and resolved Annex-A-first in
 * one module and clause-first in another, so a document's control table and the
 * coverage figures disagreed about what it covered, and physical security work
 * silently credited clause coverage.
 *
 * References are now written as '7.5' for Annex A and 'clause:7.5' for the
 * clause. A typo, a subclause the registry does not carry ('7.5.3'), or a
 * clause written without its prefix now fails here rather than becoming a
 * silently uncovered control in an audit-facing report.
 *
 * Run: node collector/test/references.js
 */

const assert = require('assert');
const iso27001 = require('../shared/frameworks/iso27001');
const iso9001 = require('../shared/frameworks/iso9001');
const soc2 = require('../shared/frameworks/soc2');
const { DOCUMENTS } = require('../shared/documents');
const { OBLIGATIONS } = require('../shared/obligations');
const { COLLECTORS } = require('../shared/controls');

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };

console.log('\nframework references\n');

const SOURCES = [
  ['document', DOCUMENTS],
  ['obligation', OBLIGATIONS],
  ['collector', COLLECTORS]
];

/** [kind, ownerId, framework, reference] for everything in the registries. */
function allRefs() {
  const out = [];
  for (const [kind, set] of SOURCES) {
    for (const o of Object.values(set)) {
      for (const fw of ['iso27001', 'iso9001', 'soc2']) {
        for (const ref of ((o.controls || {})[fw] || [])) out.push([kind, o.id, fw, ref]);
      }
    }
  }
  return out;
}

it('every ISO 27001 reference resolves to an Annex A control or a clause', () => {
  const bad = allRefs()
    .filter(([, , fw]) => fw === 'iso27001')
    .filter(([, , , ref]) => !iso27001.resolveRef(ref).control)
    .map(([kind, id, , ref]) => `${kind} ${id} -> ${ref}`);
  assert.deepStrictEqual(bad, [], `unresolvable ISO 27001 references:\n  ${bad.join('\n  ')}`);
});

it('every ISO 9001 reference resolves to a clause', () => {
  const bad = allRefs()
    .filter(([, , fw]) => fw === 'iso9001')
    .filter(([, , , ref]) => !iso9001.CLAUSES[ref])
    .map(([kind, id, , ref]) => `${kind} ${id} -> ${ref}`);
  assert.deepStrictEqual(bad, [], `unresolvable ISO 9001 references:\n  ${bad.join('\n  ')}`);
});

it('every SOC 2 reference resolves to a criterion', () => {
  const bad = allRefs()
    .filter(([, , fw]) => fw === 'soc2')
    .filter(([, , , ref]) => !soc2.CRITERIA[ref])
    .map(([kind, id, , ref]) => `${kind} ${id} -> ${ref}`);
  assert.deepStrictEqual(bad, [], `unresolvable SOC 2 references:\n  ${bad.join('\n  ')}`);
});

it('a bare id is Annex A and a prefixed id is the clause, for a colliding id', () => {
  /* 7.5 collides. If this ever stops holding, every mapping in the platform
     needs re-reading, so it is asserted rather than assumed. */
  assert.strictEqual(iso27001.resolveRef('7.5').kind, 'annexA');
  assert.strictEqual(iso27001.resolveRef('7.5').control.title,
    'Protecting against physical and environmental threats');
  assert.strictEqual(iso27001.resolveRef('clause:7.5').kind, 'clause');
  assert.strictEqual(iso27001.resolveRef('clause:7.5').control.title, 'Documented information');
  assert.strictEqual(iso27001.refLabel('7.5'), 'A.7.5');
  assert.strictEqual(iso27001.refLabel('clause:7.5'), 'Clause 7.5');
});

it('an unknown reference resolves to no control rather than throwing', () => {
  assert.strictEqual(iso27001.resolveRef('9.9.9').control, null);
  assert.strictEqual(iso27001.resolveRef('clause:9.9.9').control, null);
});

it('every management system clause has something mapped to it', () => {
  /* A clause with nothing mapped is a major nonconformity waiting to happen -
     clauses 4 to 10 are audited on every visit, unlike Annex A which is sampled. */
  const mapped = new Set(
    allRefs().filter(([, , fw]) => fw === 'iso27001')
      .map(([, , , ref]) => ref)
      .filter(iso27001.isClauseRef)
      .map(ref => iso27001.resolveRef(ref).id)
  );
  const uncovered = Object.keys(iso27001.CLAUSES).filter(id => !mapped.has(id));
  assert.deepStrictEqual(uncovered, [], `clauses with nothing mapped: ${uncovered.join(', ')}`);
});

it('every Annex A control that is applicable has something mapped to it', () => {
  const mapped = new Set(
    allRefs().filter(([, , fw]) => fw === 'iso27001')
      .map(([, , , ref]) => ref)
      .filter(ref => !iso27001.isClauseRef(ref))
  );
  const uncovered = Object.values(iso27001.ANNEX_A)
    .filter(c => c.applicable !== false && !mapped.has(c.id))
    .map(c => `${c.id} ${c.title}`);
  assert.deepStrictEqual(uncovered, [], `applicable Annex A controls with nothing mapped:\n  ${uncovered.join('\n  ')}`);
});

console.log(`\n${passed} passed\n`);
