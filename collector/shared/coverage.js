/**
 * Control coverage — the honest answer to "how ready are we?".
 *
 * Joins three things that are usually kept apart, which is why compliance
 * programmes drift:
 *
 *   frameworks/*.js   what the standards require
 *   controls.js       what we collect automatically
 *   obligations.js    what people must do, and whether they did it
 *
 * The distinction that matters is between a control being ADDRESSED and being
 * EVIDENCED. Most tools count the first and report a reassuring percentage. A
 * control mapped to a quarterly review that nobody has performed is addressed
 * on paper and worthless at audit, so it is reported here as UNEVIDENCED rather
 * than folded into a green number.
 *
 * Readiness therefore counts evidenced controls only. It will start low. That is
 * the point - a number that starts at 85% because the mappings exist tells you
 * nothing about whether you will pass.
 */

const iso27001 = require('./frameworks/iso27001');
const iso9001 = require('./frameworks/iso9001');
const soc2 = require('./frameworks/soc2');
const { COLLECTORS } = require('./controls');
const { OBLIGATIONS, statusOf } = require('./obligations');
const { DOCUMENTS, documentStatus } = require('./documents');

/* Status of a single control, worst-case across its sources. */
const STATUS = {
  EVIDENCED: 'EVIDENCED',       /* automated collection, or a current attestation */
  UNEVIDENCED: 'UNEVIDENCED',   /* mapped to something, but that something has lapsed or never ran */
  UNCOVERED: 'UNCOVERED',       /* nothing maps to it at all */
  EXCLUDED: 'EXCLUDED'          /* deliberately out of scope, with justification */
};

/** Reverse index: control id -> the collectors and obligations that touch it. */
function buildIndex(frameworkKey) {
  const idx = {};
  const add = (ctrl, kind, id) => {
    if (!idx[ctrl]) idx[ctrl] = { collectors: [], obligations: [], documents: [] };
    idx[ctrl][kind].push(id);
  };

  for (const c of Object.values(COLLECTORS)) {
    for (const ctrl of (c.controls && c.controls[frameworkKey]) || []) add(ctrl, 'collectors', c.id);
  }
  for (const o of Object.values(OBLIGATIONS)) {
    for (const ctrl of (o.controls && o.controls[frameworkKey]) || []) add(ctrl, 'obligations', o.id);
  }
  for (const d of Object.values(DOCUMENTS)) {
    for (const ctrl of (d.controls && d.controls[frameworkKey]) || []) add(ctrl, 'documents', d.id);
  }
  return idx;
}

/**
 * @param {object} completions  obligationId -> ISO date of last completion
 * @param {object} lastCollected  collectorId -> ISO date of last successful run
 */
function assess(control, sources, completions, lastCollected, approvals, opts = {}) {
  if (control.applicable === false || control.inScope === false) {
    return { status: STATUS.EXCLUDED, justification: control.justification || null, collectors: [], obligations: [], documents: [] };
  }
  if (!sources) {
    return { status: STATUS.UNCOVERED, collectors: [], obligations: [], documents: [] };
  }

  const maxAgeDays = opts.maxAgeDays || 45;
  const now = opts.now || Date.now();
  const freshCollectors = sources.collectors.filter(id => {
    const last = lastCollected[id];
    if (!last) return false;
    return (now - Date.parse(last)) / 86400000 <= maxAgeDays;
  });

  const currentObligations = sources.obligations.filter(id => {
    const o = OBLIGATIONS[id];
    if (!o) return false;
    const s = statusOf(o, completions[id], now);
    return s === 'OK' || s === 'DUE_SOON';
  });

  /* A document only counts once it is approved, in date, and its claims hold.
     A drafted-but-unapproved policy is the most common way a coverage number
     gets inflated, so CURRENT is the only state that counts here. */
  const currentDocuments = sources.documents.filter(id => {
    const d = DOCUMENTS[id];
    if (!d) return false;
    /* Referenced documents are approved in the controlled library, not here. */
    const registerEntry = d.source ? (opts.documentRegister || {})[d.source.path] : null;
    return documentStatus(d, approvals[id], completions, registerEntry, now).status === 'CURRENT';
  });

  const evidenced = freshCollectors.length > 0 || currentObligations.length > 0 || currentDocuments.length > 0;
  const mapped = sources.collectors.length || sources.obligations.length || sources.documents.length;

  return {
    status: evidenced ? STATUS.EVIDENCED : STATUS.UNEVIDENCED,
    collectors: sources.collectors,
    obligations: sources.obligations,
    documents: sources.documents,
    freshCollectors,
    currentObligations,
    currentDocuments,
    /* Why it is not evidenced, in words a person can act on. */
    gap: evidenced
      ? null
      : mapped
        ? 'Mapped, but no collector has run recently, no obligation is currently satisfied, and no supporting document is approved and in date.'
        : 'Nothing maps to this control.'
  };
}

function summarise(rows) {
  const counts = rows.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
  const inScope = rows.filter(r => r.status !== STATUS.EXCLUDED).length;
  const evidenced = counts[STATUS.EVIDENCED] || 0;
  return {
    total: rows.length,
    inScope,
    excluded: counts[STATUS.EXCLUDED] || 0,
    evidenced,
    unevidenced: counts[STATUS.UNEVIDENCED] || 0,
    uncovered: counts[STATUS.UNCOVERED] || 0,
    /* Deliberately counts EVIDENCED only. Mapped-but-unproven is not readiness. */
    readinessPercent: inScope ? Math.round((evidenced / inScope) * 100) : 0
  };
}

function coverage(completions = {}, lastCollected = {}, approvals = {}, opts = {}) {
  /* ISO 27001 — Annex A controls plus management clauses */
  const idx27 = buildIndex('iso27001');
  const annexRows = Object.values(iso27001.ANNEX_A).map(c => ({
    id: c.id,
    title: c.title,
    theme: c.theme,
    themeLabel: iso27001.THEMES[c.theme],
    intent: c.intent,
    ...assess(c, idx27[c.id], completions, lastCollected, approvals, opts)
  }));
  /* Clause rows are indexed under the `clause:` reference, not the bare id.
     Sharing the key with Annex A credited Clause 7.1 "Resources" to whatever
     was mapped to Annex A 7.1 "Physical security perimeters", and so on for
     fourteen pairs - inflating clause coverage with physical security work. */
  const clauseRows = Object.values(iso27001.CLAUSES).map(c => ({
    id: c.id,
    title: c.title,
    intent: c.intent,
    ...assess(c, idx27[iso27001.CLAUSE_PREFIX + c.id], completions, lastCollected, approvals, opts)
  }));

  /* ISO 9001 */
  const idx9 = buildIndex('iso9001');
  const qualityRows = Object.values(iso9001.CLAUSES).map(c => ({
    id: c.id,
    title: c.title,
    intent: c.intent,
    sharedWith27001: c.sharedWith27001 || null,
    ...assess(c, idx9[c.id], completions, lastCollected, approvals, opts)
  }));

  /* SOC 2 */
  const idxS = buildIndex('soc2');
  const soc2Rows = Object.values(soc2.CRITERIA).map(c => {
    const cat = soc2.CATEGORIES[c.category];
    return {
      id: c.id,
      title: c.group,
      category: c.category,
      categoryName: cat.name,
      intent: c.intent,
      ...assess(
        { ...c, inScope: cat.inScope, justification: cat.justification },
        idxS[c.id], completions, lastCollected, approvals, opts
      )
    };
  });

  return {
    generatedAt: new Date(opts.now || Date.now()).toISOString(),
    iso27001: {
      standard: iso27001.standard,
      annexA: { rows: annexRows, summary: summarise(annexRows) },
      clauses: { rows: clauseRows, summary: summarise(clauseRows) }
    },
    iso9001: {
      standard: iso9001.standard,
      rows: qualityRows,
      summary: summarise(qualityRows),
      /* The combined-audit saving, quantified. */
      sharedWithIso27001: qualityRows.filter(r => r.sharedWith27001).length
    },
    soc2: {
      standard: soc2.standard,
      rows: soc2Rows,
      summary: summarise(soc2Rows),
      categories: soc2.CATEGORIES
    }
  };
}

/** Controls with nothing mapped to them — the real backlog, worst first. */
function gaps(cov) {
  const out = [];
  const push = (framework, rows) => {
    for (const r of rows) {
      if (r.status === STATUS.UNCOVERED || r.status === STATUS.UNEVIDENCED) {
        out.push({ framework, id: r.id, title: r.title, status: r.status, gap: r.gap });
      }
    }
  };
  push('ISO 27001 Annex A', cov.iso27001.annexA.rows);
  push('ISO 27001 clause', cov.iso27001.clauses.rows);
  push('ISO 9001', cov.iso9001.rows);
  push('SOC 2', cov.soc2.rows);
  return out.sort((a, b) => (a.status === STATUS.UNCOVERED ? -1 : 1) - (b.status === STATUS.UNCOVERED ? -1 : 1));
}

module.exports = { coverage, gaps, buildIndex, STATUS };
