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
function claimSentence(obligationId, completions, now) {
  const o = OBLIGATIONS[obligationId];
  if (!o) return null;
  const status = statusOf(o, completions[obligationId], now);
  const supported = status === 'OK' || status === 'DUE_SOON';

  if (supported) {
    return { obligationId, supported: true, status, text: o.documentClaim };
  }

  /* Downgrade from assertion to commitment. Same requirement, honest tense. */
  const qualifier =
    status === 'BASELINE'
      ? 'This review has not yet been performed; the first is scheduled and tracked in the obligations register.'
      : `The most recent review is ${Math.abs(daysUntilDue(o, completions[obligationId], now) || 0)} days overdue; see the obligations register.`;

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
  const st = documentStatus(doc, approval, completions, registerEntry,
    state.generatedAt ? Date.parse(state.generatedAt) : Date.now());
  /* From state, not the clock.
   *
   * The portal renders on demand, so "Generated <today>" is true and useful
   * there. docs/output is a committed artefact, and embedding today's date made
   * it differ from a fresh build on any later day - so the CI staleness check
   * passed on the day it was written and failed every day after. Passing
   * generatedAt in lets the CLI hold it fixed while the API keeps live dates. */
  const today = state.generatedAt || new Date().toISOString();

  const claims = (doc.claims || []).map(c => claimSentence(c, completions, Date.parse(today))).filter(Boolean);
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

  /* A referenced document shows the controlled library's OWN text, in this
     format, rather than a generated substitute.

     Generating prose alongside an approved policy that says something different
     is the duplicate document set this platform exists to remove. What the app
     adds is the live status header above and the control traceability below,
     both computed from evidence rather than typed. The words in between stay
     the organisation's. */
  if (doc.source && registerEntry && registerEntry.content) {
    appendReferencedBody(L, doc, registerEntry);
    return { markdown: L.join('\n'), status: st, unsupported: unsupported.length, claims: claims.length };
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


/**
 * The body of a document held in the controlled library, rendered in this
 * format.
 *
 * The text is reproduced, not rewritten. Headings are inferred from the two
 * house templates - numbered capitals in procedures, short unpunctuated lines
 * in policies - and anything not recognised is emitted as a paragraph rather
 * than dropped. Losing a clause would be worse than an untidy heading.
 */
function appendReferencedBody(L, doc, entry) {
  const content = entry.content || {};
  const blocks = content.blocks || [];

  L.push('## Source');
  L.push('');
  L.push(`This is the controlled document held at \`${doc.source.path}\` in the ${doc.source.library}`
    + (entry.versionLabel ? `, version ${entry.versionLabel}` : '')
    + `. Its text is reproduced below as collected`
    + (content.capturedAt ? ` on ${fmtDate(content.capturedAt)}` : '')
    + `; the library remains the record of issue. The status above, and the control mapping below, are `
    + `computed from the evidence this platform holds rather than stated in the document.`);
  L.push('');

  if (content.images) {
    L.push(`> The source contains ${content.images} diagram${content.images === 1 ? '' : 's'}, `
      + `which ${content.images === 1 ? 'is' : 'are'} not reproduced here. `
      + `Refer to the controlled document for ${content.images === 1 ? 'it' : 'them'}.`);
    L.push('');
  }

  if (!blocks.length) {
    L.push('_No content has been captured for this document yet. It is collected on the next run of the document register collector._');
    L.push('');
  }

  let lastHeading = '';
  let inContents = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const next = blocks[i + 1];

    /* The one thing dropped rather than reproduced: the table of contents. Its
       entries are headings with page numbers attached, and there are no pages
       here - so they would render as a second, subtly different copy of every
       heading in the document ("8.1 Incident Reporting 7" above "8.1 Incident
       Reporting"). The headings themselves are all still below. */
    if (b.type === 'p' && /^(table of )?contents$/i.test(b.text)) { inContents = true; continue; }
    if (inContents) {
      if (b.type === 'p' && (/^\d+(\.\d+)*\.?\s+\S.*\s\d{1,3}$/.test(b.text) || /\.{3,}\s*\d{1,3}$/.test(b.text))) continue;
      inContents = false;
    }

    if (b.type === 'table') {
      const kind = classifyTable(b.rows);
      /* The control block states a version, date and classification of its own.
         Reproducing it here would put a hand-typed version next to the live one
         from the register, and when they disagree - which they do - the reader
         has no way to tell which is current. The header above is the answer. */
      if (kind === 'control') continue;
      /* The caption is dropped where the document already headed the table
         itself, which both templates do for the change register. */
      const captioned = kind === 'approval' ? !/approv|sign/i.test(lastHeading)
        : kind === 'changes' ? !/change|revision|version/i.test(lastHeading)
        : false;
      if (captioned) {
        L.push(kind === 'approval'
          ? '_Approval as signed in the source document:_'
          : "_The document's own change register:_");
        L.push('');
      }
      appendTable(L, b.rows);
      lastHeading = '';
      continue;
    }

    /* The document repeats its own title as the first line; the heading above
       already carries it. Anything else stays, even if it looks redundant. */
    if (i === 0 && sameTitle(b.text, doc.title)) continue;

    if (isHeading(b.text, next)) {
      L.push(`### ${b.text.replace(/^(\d+(?:\.\d+)*)\.?\s+/, '$1 ')}`);
      L.push('');
      lastHeading = b.text;
    } else if (/^[•▪◦‣·-]\s*/.test(b.text)) {
      L.push(`- ${b.text.replace(/^[•▪◦‣·-]\s*/, '')}`);
      /* No blank line: consecutive bullets must stay one list. */
      if (!next || next.type !== 'p' || !/^[•▪◦‣·-]\s*/.test(next.text)) L.push('');
    } else {
      L.push(b.text);
      L.push('');
    }
  }

  const rows = controlTable(doc);
  if (rows.length) {
    L.push('## Controls satisfied');
    L.push('');
    L.push('Mapped by this platform rather than stated in the document above, so that an assessor can move between the document and the control framework without interpretation.');
    L.push('');
    L.push('| Framework | Reference | Control |');
    L.push('|---|---|---|');
    L.push(...rows);
    L.push('');
  }
}

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sameTitle = (a, b) => norm(a) === norm(b);

/**
 * What a table in the source is for.
 *
 * The library uses two house templates whose front matter differs, so this
 * matches on the header row rather than on position. An unrecognised table is
 * `content` and is reproduced - the procedure template carries RACI matrices,
 * KPI targets and severity definitions as tables, and dropping one because it
 * did not match a pattern would silently remove a requirement.
 */
function classifyTable(rows) {
  const head = (rows[0] || []).map(c => String(c).toLowerCase().trim());
  const joined = head.join(' | ');

  /* The policy template heads this table "Approval"; the procedure template
     heads it "Activity | Role | Date | Signature". Both are the sign-off. */
  if (head[0] === 'approval' || head[0] === 'prepared by' || head.includes('signature')) return 'approval';
  if (head.includes('description of change') || head.includes('change reason') ||
      (head[0] === 'version' && head.includes('issue date'))) return 'changes';

  const CONTROL_KEY = /^(reference number|version|version date|issue date|classification|document (ref(erence)?|code|number|title|owner)|owner|author)$/;
  if (rows.every(r => r.length <= 2) &&
      rows.filter(r => CONTROL_KEY.test(String(r[0] || '').toLowerCase().trim())).length >= 2) {
    return 'control';
  }
  return 'content';
}

/** A source table as markdown, ragged rows padded and cell content escaped. */
function appendTable(L, rows) {
  if (!rows.length) return;
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const cell = c => String(c == null ? '' : c).replace(/\|/g, '\\|').replace(/\n+/g, '<br>').trim();

  /* A first row of short non-empty labels is a header. Where it is not - a
     merged title row, or a key/value block - the table gets an empty header,
     because promoting the first row would hide it behind the divider. */
  const first = rows[0].map(cell);
  const isHeader = first.length === width && first.every(c => c && c.length <= 60);

  const pad = r => { const a = r.map(cell); while (a.length < width) a.push(''); return `| ${a.join(' | ')} |`; };

  L.push(isHeader ? pad(rows[0]) : `|${' |'.repeat(width)}`);
  L.push(`|${'---|'.repeat(width)}`);
  for (const r of rows.slice(isHeader ? 1 : 0)) L.push(pad(r));
  L.push('');
}

/**
 * A heading, or a line of body text.
 *
 * Neither template uses Word heading styles consistently, so this reads the
 * shape instead: numbered, capitalised, or a short unpunctuated line
 * introducing something longer. When it is wrong the line renders as a
 * paragraph, which is untidy; nothing is ever dropped.
 */
function isHeading(t, next) {
  if (t.length > 110 || /^[•▪◦‣·-]\s/.test(t)) return false;
  if (/^\d+(\.\d+)*\.?\s+\S/.test(t)) return true;
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t) && t.length < 80) return true;
  if (/[.;:,?!]$/.test(t) || t.length > 80) return false;
  if (!next) return false;
  if (next.type === 'table') return true;
  return next.text.length > t.length * 2;
}

/* ------------------------------------------- Statement of Applicability */

function renderSoA(state) {
  const { completions = {}, approvals = {}, lastCollected = {}, documentRegister = {} } = state;
  const now = state.generatedAt ? Date.parse(state.generatedAt) : Date.now();
  const cov = coverage(completions, lastCollected, approvals, { documentRegister, now });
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
  /* Every figure below is computed from this, not from the clock, so a
     committed artefact regenerates byte-identically on any later day. */
  const now = state.generatedAt ? Date.parse(state.generatedAt) : Date.now();
  const cov = coverage(completions, lastCollected, approvals, { documentRegister, now });
  const plan = soc2.windowPlan(collectionStarted, 3, now);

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
