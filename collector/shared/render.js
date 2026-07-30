/**
 * Document set generator.
 *
 * Produces the ISO 27001 / ISO 9001 documented management system, plus the
 * Statement of Applicability, from the same registries the platform uses to
 * track evidence. One source of truth, so the documents cannot drift from what
 * is actually monitored.
 *
 * THE RULE THAT MAKES THIS SAFE
 * A document may only assert a claim that is currently backed by a satisfied
 * obligation. Where the obligation has lapsed or never happened, the generator
 * does not delete the requirement - it changes the grammar from present tense
 * assertion to a scheduled commitment, and marks it. So:
 *
 *   satisfied  ->  "User access rights are formally reviewed on a quarterly basis."
 *   lapsed     ->  "User access rights are to be reviewed quarterly. The most
 *                   recent review is overdue; see the obligations register."
 *
 * This matters more than it looks. A polished policy asserting a review that is
 * not happening is a manufactured nonconformity: the auditor reads the claim,
 * asks for the last three, and writes it up. The second wording is honest, still
 * complete, and is a finding about operation rather than about a false statement.
 *
 * Content is not boilerplate. Policy statements are generated from the per-
 * control `intent` text in frameworks/iso27001.js - GagaMuller's own description
 * of what we actually do for each control - so every policy is specific to this
 * estate rather than a downloaded template with the name changed.
 *
 * Usage:
 *   node docs/generate.js --out ./output [--state state.json]
 */

const { DOCUMENTS, documentStatus } = require('./documents');
const { OBLIGATIONS, statusOf, daysUntilDue } = require('./obligations');
const { COLLECTORS } = require('./controls');
const iso27001 = require('./frameworks/iso27001');
const iso9001 = require('./frameworks/iso9001');
const soc2 = require('./frameworks/soc2');
const { coverage } = require('./coverage');

const ORG = process.env.ORG_NAME || 'GagaMuller';
const CLASSIFICATION = 'Internal';

/* ------------------------------------------------------------------ helpers */

const fmtDate = iso =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/**
 * Turn a claim into a sentence the document can honestly contain.
 * Returns { text, supported } so callers can mark unsupported ones.
 */
function claimSentence(obligationId, completions) {
  const o = OBLIGATIONS[obligationId];
  if (!o) return null;
  const status = statusOf(o, completions[obligationId]);
  const supported = status === 'OK' || status === 'DUE_SOON';

  if (supported) {
    return { obligationId, supported: true, status, text: o.documentClaim };
  }

  /* Downgrade from assertion to commitment. Same requirement, honest tense. */
  const qualifier =
    status === 'BASELINE'
      ? 'This review has not yet been performed; the first is scheduled and tracked in the obligations register.'
      : `The most recent review is ${Math.abs(daysUntilDue(o, completions[obligationId]) || 0)} days overdue; see the obligations register.`;

  /* Rewrite the assertion into a requirement. The substitutions below cover the
     common phrasings, but a claim that matches none of them must NOT fall
     through still asserting the present tense - that is the exact failure this
     whole mechanism exists to prevent. So an unmatched claim is wrapped in an
     explicit requirement framing instead. */
  const SUBS = [
    [/\bare formally reviewed\b/i, 'are to be formally reviewed'],
    [/\bis formally reviewed\b/i, 'is to be formally reviewed'],
    [/\bare reviewed\b/i, 'are to be reviewed'],
    [/\bis reviewed\b/i, 'is to be reviewed'],
    [/\bare conducted\b/i, 'are to be conducted'],
    [/\bare tested\b/i, 'are to be tested'],
    [/\bare exercised\b/i, 'are to be exercised'],
    [/\bis exercised\b/i, 'is to be exercised'],
    [/\bare assessed\b/i, 'are to be assessed'],
    [/\bare identified\b/i, 'are to be identified'],
    [/\bare recorded\b/i, 'are to be recorded'],
    [/\bis maintained\b/i, 'is to be maintained'],
    [/\breceive\b/i, 'are to receive'],
    [/\breviews\b/i, 'is to review']
  ];

  let commitment = null;
  for (const [re, to] of SUBS) {
    if (re.test(o.documentClaim)) { commitment = o.documentClaim.replace(re, to); break; }
  }
  if (!commitment) {
    const c = o.documentClaim.charAt(0).toLowerCase() + o.documentClaim.slice(1);
    commitment = `It is a requirement of this document that ${c}`;
  }

  return { obligationId, supported: false, status, text: `${commitment} ${qualifier}` };
}

/** Policy statements built from the intents of the controls this document covers. */
function statementsFor(doc) {
  const out = [];
  for (const ref of doc.controls.iso27001 || []) {
    const c = iso27001.resolveRef(ref).control;
    if (c) out.push({ ref: `ISO 27001 ${iso27001.refLabel(ref)}`, title: c.title, text: c.intent });
  }
  for (const id of doc.controls.iso9001 || []) {
    const c = iso9001.CLAUSES[id];
    /* Skip where the ISO 9001 clause simply mirrors a 27001 clause already
       listed - repeating it adds length without adding meaning. */
    if (c && !(c.sharedWith27001 && (doc.controls.iso27001 || []).includes(c.sharedWith27001))) {
      out.push({ ref: `ISO 9001 ${id}`, title: c.title, text: c.intent });
    }
  }
  for (const id of doc.controls.soc2 || []) {
    const c = soc2.CRITERIA[id];
    if (c) out.push({ ref: `SOC 2 ${id}`, title: c.group, text: c.intent });
  }
  return out;
}

function controlTable(doc) {
  const rows = [];
  const push = (fw, ids, lookup, label) => {
    for (const id of ids || []) {
      const c = lookup[id];
      if (c) rows.push(`| ${fw} | ${label(id)} | ${c.title || c.group} |`);
    }
  };
  /* Not a merged Annex A / clause lookup: fourteen ids exist in both and the
     merge silently resolved every one of them to whichever registry was spread
     second. resolveRef reads the reference as written instead. */
  for (const ref of doc.controls.iso27001 || []) {
    const c = iso27001.resolveRef(ref).control;
    if (c) rows.push(`| ISO/IEC 27001:2022 | ${iso27001.refLabel(ref)} | ${c.title} |`);
  }
  push('ISO 9001:2015', doc.controls.iso9001, iso9001.CLAUSES, id => `Clause ${id}`);
  push('SOC 2', doc.controls.soc2, soc2.CRITERIA, id => id);
  return rows;
}

/* ------------------------------------------------------------- one document */

function renderDocument(doc, state) {
  const { completions = {}, approvals = {}, documentRegister = {}, version = '1.0' } = state;
  const approval = approvals[doc.id];
  /* Referenced documents take their approval from the controlled library. */
  const registerEntry = doc.source ? documentRegister[doc.source.path] : null;
  const st = documentStatus(doc, approval, completions, registerEntry);
  /* From state, not the clock.
   *
   * The portal renders on demand, so "Generated <today>" is true and useful
   * there. docs/output is a committed artefact, and embedding today's date made
   * it differ from a fresh build on any later day - so the CI staleness check
   * passed on the day it was written and failed every day after. Passing
   * generatedAt in lets the CLI hold it fixed while the API keeps live dates. */
  const today = state.generatedAt || new Date().toISOString();

  const claims = (doc.claims || []).map(c => claimSentence(c, completions)).filter(Boolean);
  const unsupported = claims.filter(c => !c.supported);
  const statements = statementsFor(doc);

  const L = [];
  L.push(`# ${doc.title}`);
  L.push('');
  L.push(`| | |`);
  L.push(`|---|---|`);
  L.push(`| **Organisation** | ${ORG} |`);
  L.push(`| **Document type** | ${doc.type.charAt(0).toUpperCase() + doc.type.slice(1)} |`);
  L.push(`| **Version** | ${version} |`);
  L.push(`| **Classification** | ${CLASSIFICATION} |`);
  L.push(`| **Owner** | ${doc.owner} |`);
  L.push(`| **Approver** | ${doc.approver} |`);
  L.push(`| **Review cadence** | ${doc.reviewCadence} |`);
  L.push(`| **Status** | ${st.status} |`);
  L.push(`| **Approved** | ${approval && approval.approvedAt ? `${fmtDate(approval.approvedAt)} by ${approval.approvedBy || doc.approver}` : 'Not yet approved'} |`);
  L.push(`| **Generated** | ${fmtDate(today)} |`);
  L.push('');

  if (st.status !== 'CURRENT') {
    L.push(`> **This document is not currently valid as audit evidence.** ${st.reason}`);
    L.push('');
  }

  L.push('## 1. Purpose');
  L.push('');
  L.push(doc.purpose);
  L.push('');

  L.push('## 2. Scope');
  L.push('');
  L.push(`This document applies to all ${ORG} personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which ${ORG} operates.`);
  L.push('');

  if (statements.length) {
    L.push('## 3. Requirements');
    L.push('');
    L.push('The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.');
    L.push('');
    let n = 0;
    for (const s of statements) {
      n++;
      L.push(`**3.${n} ${s.title}** — ${s.ref}`);
      L.push('');
      L.push(s.text);
      L.push('');
    }
  }

  if (claims.length) {
    L.push('## 4. Operational commitments');
    L.push('');
    L.push('These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.');
    L.push('');
    for (const c of claims) {
      const o = OBLIGATIONS[c.obligationId];
      const mark = c.supported ? '' : '  *(not currently evidenced)*';
      L.push(`- ${c.text}${mark}`);
      L.push(`  - Owner: ${o.owner} · Approver: ${o.approver} · Cadence: ${o.cadence}`);
    }
    L.push('');
    if (unsupported.length) {
      L.push(`> **${unsupported.length} of ${claims.length} commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.`);
      L.push('');
    }
  }

  const auto = Object.values(COLLECTORS).filter(c =>
    (doc.controls.iso27001 || []).some(x => (c.controls.iso27001 || []).includes(x))
  );
  if (auto.length) {
    L.push('## 5. Automated evidence');
    L.push('');
    L.push('The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.');
    L.push('');
    for (const c of auto) L.push(`- **${c.title}** — collected ${c.cadence}, retained ${c.retentionDays} days`);
    L.push('');
  }

  const rows = controlTable(doc);
  if (rows.length) {
    L.push('## 6. Control mapping');
    L.push('');
    L.push('| Framework | Reference | Control |');
    L.push('|---|---|---|');
    L.push(...rows);
    L.push('');
  }

  L.push('## 7. Compliance and exceptions');
  L.push('');
  L.push(`Compliance with this document is mandatory. Exceptions must be requested from the ${doc.owner}, justified by business need, approved by the ${doc.approver}, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.`);
  L.push('');

  L.push('## 8. Review and document control');
  L.push('');
  L.push(`This document is reviewed ${doc.reviewCadence === 'annual' ? 'at least annually' : `every ${doc.reviewCadence.replace('-', ' ')} period`}, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.`);
  L.push('');
  L.push('| Version | Date | Author | Approver | Change |');
  L.push('|---|---|---|---|---|');
  if (approval && approval.history) {
    for (const h of approval.history) {
      L.push(`| ${h.version} | ${fmtDate(h.date)} | ${h.author || doc.owner} | ${h.approver || doc.approver} | ${h.change} |`);
    }
  } else {
    L.push(`| ${version} | ${fmtDate(today)} | ${doc.owner} | ${doc.approver} | Initial issue |`);
  }
  L.push('');

  return { markdown: L.join('\n'), status: st, unsupported: unsupported.length, claims: claims.length };
}

/* ------------------------------------------- Statement of Applicability */

function renderSoA(state) {
  const { completions = {}, approvals = {}, lastCollected = {}, documentRegister = {} } = state;
  const cov = coverage(completions, lastCollected, approvals, { documentRegister });
  const rows = cov.iso27001.annexA.rows;
  const s = cov.iso27001.annexA.summary;

  const L = [];
  L.push('# Statement of Applicability');
  L.push('');
  L.push(`**${ORG}** · ISO/IEC 27001:2022 Annex A · Generated ${fmtDate(state.generatedAt || new Date().toISOString())}`);
  L.push('');
  L.push('## Purpose');
  L.push('');
  L.push('This Statement of Applicability records, for each of the 93 Annex A controls, whether the control is applicable, how it is implemented, and what evidence demonstrates it operating. It is generated directly from the compliance platform rather than maintained by hand, so it cannot fall out of step with the evidence actually being collected.');
  L.push('');
  L.push('## Position');
  L.push('');
  L.push('| | Count |');
  L.push('|---|---|');
  L.push(`| Controls in Annex A | ${s.total} |`);
  L.push(`| Applicable | ${s.inScope} |`);
  L.push(`| Excluded (with justification) | ${s.excluded} |`);
  L.push(`| Applicable **and currently evidenced** | ${s.evidenced} |`);
  L.push(`| Applicable but not currently evidenced | ${s.unevidenced + s.uncovered} |`);
  L.push('');
  L.push(`**Evidenced: ${s.readinessPercent}% of applicable controls.**`);
  L.push('');
  L.push('This figure counts only controls with evidence that is current: a collector that has run recently, an obligation completed within its cadence, or an approved and in-date document. Controls that are merely *mapped* are excluded from it. That makes the number lower than most tools would report and considerably more useful — it is an estimate of what would survive sampling.');
  L.push('');

  for (const [themeKey, themeLabel] of Object.entries(iso27001.THEMES)) {
    const themeRows = rows.filter(r => r.theme === themeKey);
    L.push(`## ${themeLabel}`);
    L.push('');
    L.push('| Control | Title | Applicable | Status | Implementation | Evidence |');
    L.push('|---|---|---|---|---|---|');
    for (const r of themeRows) {
      const applicable = r.status === 'EXCLUDED' ? `No — ${r.justification || 'no justification recorded'}` : 'Yes';
      const ev = [];
      if (r.freshCollectors && r.freshCollectors.length) ev.push(`Automated: ${r.freshCollectors.join(', ')}`);
      if (r.currentObligations && r.currentObligations.length) ev.push(`Review: ${r.currentObligations.join(', ')}`);
      if (r.currentDocuments && r.currentDocuments.length) ev.push(`Document: ${r.currentDocuments.map(d => DOCUMENTS[d].title).join(', ')}`);
      L.push(`| A.${r.id} | ${r.title} | ${applicable} | ${r.status} | ${r.intent} | ${ev.length ? ev.join('; ') : '—'} |`);
    }
    L.push('');
  }

  return L.join('\n');
}

/* ------------------------------------------------------ readiness summary */

function renderReadiness(state) {
  const { completions = {}, approvals = {}, lastCollected = {}, documentRegister = {}, collectionStarted = null } = state;
  const cov = coverage(completions, lastCollected, approvals, { documentRegister });
  const plan = soc2.windowPlan(collectionStarted, 3);

  const L = [];
  L.push('# Certification Readiness Summary');
  L.push('');
  L.push(`**${ORG}** · Generated ${fmtDate(state.generatedAt || new Date().toISOString())}`);
  L.push('');
  L.push('## Position by framework');
  L.push('');
  L.push('| Framework | Scope | Evidenced | Not evidenced | Readiness |');
  L.push('|---|---|---|---|---|');
  const line = (name, sum) =>
    L.push(`| ${name} | ${sum.inScope} | ${sum.evidenced} | ${sum.unevidenced + sum.uncovered} | **${sum.readinessPercent}%** |`);
  line('ISO 27001 Annex A', cov.iso27001.annexA.summary);
  line('ISO 27001 clauses 4–10', cov.iso27001.clauses.summary);
  line('ISO 9001:2015', cov.iso9001.summary);
  line('SOC 2 (in-scope criteria)', cov.soc2.summary);
  L.push('');

  L.push('## SOC 2 observation window');
  L.push('');
  L.push(plan.note);
  L.push('');
  L.push('A SOC 2 Type II opinion covers whether controls *operated* across a period. That evidence cannot be produced retrospectively, which makes the start date of automated collection the binding constraint on the earliest possible report date — not the state of the documentation. A Type I opinion, which assesses design at a point in time, is not subject to this and is the usual first step.');
  L.push('');

  L.push('## Combined audit');
  L.push('');
  L.push(`${cov.iso9001.sharedWithIso27001} of ${cov.iso9001.summary.total} ISO 9001 clauses share their evidence with ISO 27001, because both standards use the same Annex SL structure for context, leadership, planning, competence, documented information, internal audit, management review and improvement. Auditing them together is materially cheaper than running two programmes, and the platform maintains one set of obligations serving both.`);
  L.push('');

  const gapRows = [
    ...cov.iso27001.annexA.rows.map(r => ({ ...r, fw: 'ISO 27001 A.' })),
    ...cov.iso27001.clauses.rows.map(r => ({ ...r, fw: 'ISO 27001 clause ' })),
    ...cov.soc2.rows.map(r => ({ ...r, fw: 'SOC 2 ' }))
  ].filter(r => r.status === 'UNEVIDENCED' || r.status === 'UNCOVERED');

  L.push('## What is not yet evidenced');
  L.push('');
  if (!gapRows.length) {
    L.push('Every applicable control currently has valid evidence.');
  } else {
    L.push(`${gapRows.length} control${gapRows.length === 1 ? '' : 's'} would not survive sampling today.`);
    L.push('');
    L.push('| Control | Title | Why |');
    L.push('|---|---|---|');
    for (const r of gapRows.slice(0, 60)) L.push(`| ${r.fw}${r.id} | ${r.title} | ${r.gap} |`);
    if (gapRows.length > 60) L.push(`| … | *${gapRows.length - 60} more* | |`);
  }
  L.push('');
  return L.join('\n');
}

module.exports = { renderDocument, renderSoA, renderReadiness, claimSentence, statementsFor, controlTable };
