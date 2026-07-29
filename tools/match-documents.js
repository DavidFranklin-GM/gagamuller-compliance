#!/usr/bin/env node
/**
 * Propose a mapping from the app's document model to the controlled ISMS
 * library, so documents.js can reference what already exists instead of
 * generating a second version of it.
 *
 * This PROPOSES; it does not apply. Matching document titles across two
 * vocabularies is a judgement call - "Acceptable Use and Remote Working Policy"
 * against "11 - Remote Access Policy" is a partial overlap, not an equivalence -
 * and quietly binding a policy to the wrong controlled document would be worse
 * than leaving it unbound. Everything below the confidence threshold is printed
 * for a human to decide.
 *
 * Usage: node tools/match-documents.js [--imported tools/imported]
 */

const fs = require('fs');
const path = require('path');
const { DOCUMENTS } = require('../collector/shared/documents');

const dir = process.argv.includes('--imported')
  ? process.argv[process.argv.indexOf('--imported') + 1]
  : path.join(__dirname, 'imported');

const index = JSON.parse(fs.readFileSync(path.join(dir, '_index.json'), 'utf8'));

/* Governing documents: the policy and procedure folders, plus the clause
   sections 4-11, which hold the scope statement, the roles record, the
   objectives and the risk methodology.
 *
 * An earlier version looked only at 01-Policies and 02-Procedures, which made
 * "ISMS Scope and Context", "Security Roles, Responsibilities and Authorities",
 * "Security and Quality Objectives" and "Risk Assessment and Treatment
 * Methodology" appear to have no controlled counterpart when all four exist.
 *
 * Still excluded: 03-Report (blank forms - records, not governing documents),
 * the recert submission pack (a compiled copy of things already counted), and
 * the *_Temp templates. */
const EXCLUDED_PATHS = /^(03-Report|04-ISO27001_2022_Recert_SubmissionPack|General)/;

const CANDIDATES = index.filter(d =>
  !EXCLUDED_PATHS.test(d.path || d.folder) &&
  !/temp\.docx$/i.test(d.file) &&
  /* Records and evidence carry no governing statements, so binding a document
     claim to one would misrepresent what is being evidenced. */
  !/^(ISMS|MSS)_REC_/i.test(d.file)
);

/* Structural words only. An earlier version also dropped "policy", "security",
   "information" and "management" as too common to be informative - which left
   "Information Security Policy" with no tokens at all, so it failed to match
   "07 - Information Security Policy.docx", an exact title match. In a corpus
   where every document is about information security, the discriminating words
   ARE the common ones. */
const STOP = new Set(['and', 'of', 'the', 'for', 'a', 'to', 'in', 'on', 'its']);

/* "Back Up Policy" and "Backup and Availability Policy" describe the same
   control; the space is a typographic accident, not a distinction. */
const normalise = s => s
  .toLowerCase()
  .replace(/\.docx$/, '')
  .replace(/^\d+\s*[-–]\s*/, '')
  .replace(/\bback\s+up\b/g, 'backup')
  .replace(/\bnon[-\s]?conformity\b/g, 'nonconformity')
  .replace(/\bnc\b/g, 'nonconformity')
  .replace(/\bca\b/g, 'corrective');

const tokens = s => new Set(
  normalise(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w))
);

/**
 * Jaccard over content words, with an exact-title shortcut.
 *
 * Deliberately crude beyond that: a cleverer scorer would be more confident
 * without being more correct, and misplaced confidence is the thing that does
 * damage here - binding a policy to the wrong controlled document is worse
 * than leaving it unbound.
 */
function score(a, b) {
  if (normalise(a) === normalise(b)) return 1;
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  return shared / new Set([...A, ...B]).size;
}

/* 0.65, not 0.5. At 0.5 this bound "Asset Management Policy" to "Change
   Management Policy" and "People Security Policy" to "Information Security
   Policy" - both scored on shared words like "management" and "security" that
   every document in this corpus contains. A lexical scorer cannot tell those
   apart, so the threshold has to sit above where it starts guessing. */
const STRONG = 0.65;
const WEAK = 0.2;

/* If the runner-up is nearly as good, the winner is not a winner. Two
   candidates within this distance means the title alone does not decide it. */
const AMBIGUITY_MARGIN = 0.15;

const results = [];
for (const [id, doc] of Object.entries(DOCUMENTS)) {
  const ranked = CANDIDATES
    .map(c => ({ c, s: Math.max(score(doc.title, c.title), score(doc.title, c.file)) }))
    .sort((x, y) => y.s - x.s);

  const best = ranked[0];
  const runnerUp = ranked[1];

  let confidence = 'none';
  if (best && best.s >= STRONG) confidence = 'strong';
  else if (best && best.s >= WEAK) confidence = 'weak';

  const ambiguous = confidence === 'strong' && runnerUp && (best.s - runnerUp.s) < AMBIGUITY_MARGIN;
  if (ambiguous) confidence = 'weak';

  results.push({
    id, title: doc.title, tier: doc.tier,
    best: best && best.s > 0 ? best : null,
    runnerUp: runnerUp && runnerUp.s > 0 ? runnerUp : null,
    confidence, ambiguous
  });
}

const strong = results.filter(r => r.confidence === 'strong');
const weak = results.filter(r => r.confidence === 'weak');
const none = results.filter(r => r.confidence === 'none');

const show = r => {
  const b = r.best;
  console.log(`  ${r.title}`);
  console.log(`      -> ${b.c.folder}/${b.c.file}  (${b.s.toFixed(2)})`);
  if (r.runnerUp && r.runnerUp.s > WEAK / 2) {
    console.log(`         next: ${r.runnerUp.c.file} (${r.runnerUp.s.toFixed(2)})`);
  }
};

console.log(`\nMapping ${results.length} app documents against ${CANDIDATES.length} controlled documents\n`);
console.log(`── STRONG (${strong.length}) — bind these ──`);
strong.forEach(show);
console.log(`\n── WEAK (${weak.length}) — needs a human ──`);
weak.forEach(show);
console.log(`\n── NO MATCH (${none.length}) — the app must generate these ──`);
none.forEach(r => console.log(`  ${r.title}`));

/* Controlled documents the app does not model at all - the reverse gap, and
   the more interesting one: these are approved policies with no obligation or
   claim wired to them, so nothing tracks whether they stay current. */
const matched = new Set([...strong, ...weak].map(r => r.best.c.slug));
const unmodelled = CANDIDATES.filter(c => !matched.has(c.slug));
console.log(`\n── IN THE LIBRARY BUT NOT MODELLED (${unmodelled.length}) ──`);
for (const c of unmodelled) console.log(`  ${c.folder}/${c.file}`);

fs.writeFileSync(
  path.join(dir, '_mapping-proposal.json'),
  JSON.stringify({ strong: strong.map(r => ({ id: r.id, path: `${r.best.c.folder}/${r.best.c.file}`, score: r.best.s })),
                   weak: weak.map(r => ({ id: r.id, path: `${r.best.c.folder}/${r.best.c.file}`, score: r.best.s })),
                   generate: none.map(r => r.id),
                   unmodelled: unmodelled.map(c => `${c.folder}/${c.file}`) }, null, 2)
);
console.log(`\nproposal written to ${path.join(dir, '_mapping-proposal.json')}\n`);
