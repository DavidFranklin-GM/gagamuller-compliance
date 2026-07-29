#!/usr/bin/env node
/**
 * Cross-document consistency audit over the imported ISMS.
 *
 * A management system fails audit on contradiction as readily as on absence: a
 * procedure that says six-monthly against an obligation that says annual is a
 * nonconformity whichever one is right. This looks for the classes of
 * contradiction that are checkable mechanically, and prints what it finds for a
 * human to adjudicate. It deliberately does not "fix" anything - the resolution
 * is a decision about how the organisation actually operates.
 *
 * Usage: node tools/audit-consistency.js [--imported tools/imported]
 */

const fs = require('fs');
const path = require('path');

const dir = process.argv.includes('--imported')
  ? process.argv[process.argv.indexOf('--imported') + 1]
  : path.join(__dirname, 'imported');

const index = JSON.parse(fs.readFileSync(path.join(dir, '_index.json'), 'utf8'));
const docs = index.map(d => ({
  ...d,
  ...JSON.parse(fs.readFileSync(path.join(dir, d.slug + '.json'), 'utf8'))
}));

const fullText = d => [
  d.scopeStatement, d.references,
  ...d.sections.flatMap(s => [s.heading, ...s.paragraphs])
].filter(Boolean).join('\n');

const core = docs.filter(d => d.folder === '01-Policies' || d.folder === '02-Procedures');
const findings = [];
const add = (severity, kind, detail, where) => findings.push({ severity, kind, detail, where });

/* ── 1. superseded standard references ───────────────────────────────────── */
const SUPERSEDED = [
  [/ISO\s*19011:\s*2011/gi, 'ISO 19011:2011', 'ISO 19011:2018'],
  [/ISO\/?IEC\s*27001:\s*2013/gi, 'ISO 27001:2013', 'ISO 27001:2022'],
  [/ISO\/?IEC\s*27002:\s*2013/gi, 'ISO 27002:2013', 'ISO 27002:2022'],
  [/ISO\s*9001:\s*2008/gi, 'ISO 9001:2008', 'ISO 9001:2015'],
  [/ISO\/?IEC\s*27005:\s*2011/gi, 'ISO 27005:2011', 'ISO 27005:2022']
];
for (const d of docs) {
  const t = fullText(d);
  for (const [re, found, current] of SUPERSEDED) {
    if (re.test(t)) add('high', 'superseded-standard',
      `cites ${found}, superseded by ${current}`, `${d.folder}/${d.sourceFile}`);
  }
}

/* ── 2. organisation naming ──────────────────────────────────────────────── */
for (const d of docs) {
  const t = fullText(d);
  if (/Nalitec/i.test(t)) add('high', 'wrong-organisation',
    'still names Nalitec after normalisation - check for split runs in the XML',
    `${d.folder}/${d.sourceFile}`);
}

/* ── 3. unresolved cross-references to controlled forms ──────────────────────
   The form set must come from the filesystem, not from the imported documents:
   most forms are .xlsx and the importer only reads .docx, so deriving the set
   from imports reported every spreadsheet form as missing. */
const src = process.argv.includes('--src')
  ? process.argv[process.argv.indexOf('--src') + 1]
  : 'C:/ISO27001-ISMS';

const formIds = new Set();
(function scan(d) {
  let entries = [];
  try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) scan(p);
    else {
      const m = /ISMS-FRM-(\d+)/i.exec(e.name);
      if (m) formIds.add(`ISMS-FRM-${m[1].padStart(2, '0')}`);
    }
  }
})(src);

if (!formIds.size) {
  console.error(`WARNING: no ISMS-FRM-* files found under ${src}; skipping the cross-reference check ` +
                `rather than reporting every reference as dangling.`);
}
const refCount = {};
for (const d of docs) {
  for (const m of fullText(d).matchAll(/ISMS-FRM-(\d+)/gi)) {
    const id = `ISMS-FRM-${m[1].padStart(2, '0')}`;
    (refCount[id] = refCount[id] || []).push(`${d.folder}/${d.sourceFile}`);
  }
}
if (formIds.size) {
  for (const [id, where] of Object.entries(refCount)) {
    if (!formIds.has(id)) add('medium', 'dangling-reference',
      `${id} is referenced but no such form exists in the library`,
      [...new Set(where)].join(', '));
  }
}

/* ── 4. conflicting frequency claims on the same topic ───────────────────── */
const PERIODS = {
  daily: 1, weekly: 7, fortnightly: 14, monthly: 30, quarterly: 91,
  'six months': 182, 'six-monthly': 182, biannual: 182, 'half-yearly': 182,
  annual: 365, annually: 365, yearly: 365, 'twice a year': 182,
  'every six months': 182, 'every year': 365, 'every 12 months': 365,
  'two years': 730, biennial: 730
};
const TOPICS = {
  'internal audit': /internal audit/i,
  'management review': /management review/i,
  'risk assessment': /risk assessment/i,
  'access review': /access (rights )?(shall be |are )?review/i,
  'password change': /password (shall|must|should) (be )?(changed|expire)/i,
  'backup test': /(backup|back-up|back up).{0,40}(test|restor)/i,
  'awareness training': /(awareness|security) training/i
};
const claims = {};
for (const d of core) {
  const t = fullText(d);
  for (const [topic, topicRe] of Object.entries(TOPICS)) {
    for (const sentence of t.split(/(?<=[.!?])\s+/)) {
      if (!topicRe.test(sentence)) continue;
      for (const [word, days] of Object.entries(PERIODS)) {
        if (new RegExp(`\\b${word}\\b`, 'i').test(sentence)) {
          (claims[topic] = claims[topic] || []).push({
            days, word, doc: `${d.folder}/${d.sourceFile}`,
            sentence: sentence.trim().slice(0, 140)
          });
        }
      }
    }
  }
}
for (const [topic, list] of Object.entries(claims)) {
  const distinct = [...new Set(list.map(c => c.days))];
  if (distinct.length > 1) {
    add('high', 'conflicting-frequency',
      `${topic}: ${[...new Set(list.map(c => c.word))].join(' vs ')}`,
      list.map(c => `\n        ${c.doc}\n          "${c.sentence}"`).join(''));
  }
}

/* ── 5. document frequency vs the app's obligation cadence ───────────────── */
let OBLIGATIONS = null;
try { ({ OBLIGATIONS } = require('../collector/shared/obligations')); } catch { /* optional */ }
if (OBLIGATIONS) {
  const CADENCE_DAYS = { monthly: 30, quarterly: 91, 'six-monthly': 182, annual: 365, biennial: 730 };
  const MATCH = {
    internalAudit: 'internal audit',
    managementReview: 'management review',
    riskAssessmentReview: 'risk assessment',
    userAccessReview: 'access review',
    backupRestoreTest: 'backup test',
    securityAwarenessTraining: 'awareness training'
  };
  for (const [id, topic] of Object.entries(MATCH)) {
    const ob = OBLIGATIONS[id];
    if (!ob || !claims[topic]) continue;
    const appDays = CADENCE_DAYS[ob.cadence];
    if (!appDays) continue;
    for (const c of claims[topic]) {
      if (c.days !== appDays) {
        add('high', 'app-vs-document',
          `${id}: app says ${ob.cadence} (${appDays}d), document says ${c.word} (${c.days}d)`,
          `${c.doc}\n          "${c.sentence}"`);
      }
    }
  }
}

/* ── 6. role vocabulary ──────────────────────────────────────────────────── */
const ROLES = ['MR', 'Management Representative', 'IT Director', 'IT Manager',
  'Information Security Manager', 'Operations Manager', 'OM', 'Project Manager'];
const roleUse = {};
for (const d of core) {
  const t = fullText(d);
  for (const r of ROLES) {
    if (new RegExp(`\\b${r}\\b`).test(t)) (roleUse[r] = roleUse[r] || []).push(d.sourceFile);
  }
}

/* ── report ──────────────────────────────────────────────────────────────── */
const order = { high: 0, medium: 1, low: 2 };
findings.sort((a, b) => order[a.severity] - order[b.severity] || a.kind.localeCompare(b.kind));

console.log(`\nConsistency audit — ${docs.length} documents (${core.length} policies and procedures)\n`);
let lastKind = '';
for (const f of findings) {
  if (f.kind !== lastKind) { console.log(`\n── ${f.kind.toUpperCase()} ──`); lastKind = f.kind; }
  console.log(`  [${f.severity}] ${f.detail}`);
  console.log(`        ${f.where}`);
}
console.log(`\n\n── ROLE VOCABULARY (${Object.keys(roleUse).length} distinct terms in use) ──`);
for (const [r, files] of Object.entries(roleUse).sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${String(files.length).padStart(3)} docs  ${r}`);
}
console.log(`\n${findings.length} finding(s): ` +
  ['high', 'medium', 'low'].map(s => `${findings.filter(f => f.severity === s).length} ${s}`).join(', ') + '\n');
