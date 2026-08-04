/**
 * Build a standalone preview of the portal with no Azure dependency.
 *
 * Generates the API responses from the REAL backend modules (coverage,
 * obligations, documents, renderer) against a simulated evidence state, stubs
 * fetch with them, and bundles the actual portal components. So what renders is
 * the real UI showing real generated content — not a mock-up that could diverge
 * from what ships.
 *
 *   node preview/build-preview.js && open preview/index.html
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const S = p => require(path.join(ROOT, 'collector', 'shared', p));

const { OBLIGATIONS, statusOf, daysUntilDue, unsupportedClaims } = S('obligations');
const { DOCUMENTS, documentStatus } = S('documents');
const { COLLECTORS } = S('controls');
const { coverage } = S('coverage');
const { renderDocument, renderSoA, renderReadiness } = S('render');
const soc2 = S('frameworks/soc2');

/* ---- simulated state: a programme roughly six weeks in ---- */
const ago = d => new Date(Date.now() - d * 86400000).toISOString();

const completions = {};
Object.keys(OBLIGATIONS).forEach((k, i) => {
  if (i % 5 === 0) return;                        /* some never done       */
  completions[k] = ago(i % 4 === 0 ? 400 : 20);   /* one in four is lapsed */
});

const approvals = {};
Object.keys(DOCUMENTS).forEach((k, i) => {
  if (i % 6 !== 0) approvals[k] = { approvedAt: ago(40), approvedBy: 'david.franklin@gagamuller.com', version: '1.0' };
});

const lastCollected = {};
Object.keys(COLLECTORS).forEach((k, i) => { lastCollected[k] = ago(i === 1 ? 90 : 3); });

const state = { completions, approvals, lastCollected, collectionStarted: ago(42) };
const cov = coverage(completions, lastCollected, approvals);

/* ---- build the API fixtures ---- */
const attestationDetail = {};
for (const [k, v] of Object.entries(completions)) {
  attestationDetail[k] = { completedAt: v, attestedBy: 'david.franklin@gagamuller.com', approvedBy: null };
}

const obligationsBody = (() => {
  const items = Object.values(OBLIGATIONS).map(o => {
    const last = attestationDetail[o.id] || null;
    return {
      id: o.id, title: o.title, cadence: o.cadence, owner: o.owner, approver: o.approver,
      documentClaim: o.documentClaim, whatIsRequired: o.whatIsRequired,
      evidenceRequired: o.evidenceRequired, supportedBy: o.supportedBy || [], controls: o.controls,
      status: statusOf(o, last && last.completedAt),
      lastCompleted: last,
      daysUntilDue: last ? daysUntilDue(o, last.completedAt) : null
    };
  });
  const counts = items.reduce((a, i) => ((a[i.status] = (a[i.status] || 0) + 1), a), {});
  const RANK = { ESCALATED: 0, OVERDUE: 1, DUE_SOON: 2, BASELINE: 3, OK: 4 };
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      tracked: items.length, ok: counts.OK || 0, baseline: counts.BASELINE || 0,
      dueSoon: counts.DUE_SOON || 0, overdue: counts.OVERDUE || 0, escalated: counts.ESCALATED || 0
    },
    unsupportedClaims: unsupportedClaims(completions),
    obligations: items.sort((a, b) => RANK[a.status] - RANK[b.status] || a.title.localeCompare(b.title))
  };
})();

const documentsIndex = (() => {
  const items = Object.values(DOCUMENTS).map(d => ({
    id: d.id, title: d.title, type: d.type, tier: d.tier, purpose: d.purpose,
    owner: d.owner, approver: d.approver, reviewCadence: d.reviewCadence,
    controlCount: (d.controls.iso27001 || []).length + (d.controls.iso9001 || []).length + (d.controls.soc2 || []).length,
    ...documentStatus(d, approvals[d.id], completions)
  })).sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title));
  const counts = items.reduce((a, i) => ((a[i.status] = (a[i.status] || 0) + 1), a), {});
  /* Mirrors GetDocuments. Restating the response shape here rather than calling
     the handler is why the fixture kept a status the API had stopped returning
     the same way - if this drifts again, the smoke test's totals check is what
     catches it. */
  return {
    totals: {
      documents: items.length, current: counts.CURRENT || 0, draft: counts.DRAFT || 0,
      expired: counts.EXPIRED || 0, unsupported: counts.UNSUPPORTED || 0,
      unknown: counts.UNKNOWN || 0
    },
    documents: items
  };
})();

const documentBodies = { soa: { id: 'soa', title: 'Statement of Applicability', markdown: renderSoA(state) },
                         readiness: { id: 'readiness', title: 'Certification Readiness Summary', markdown: renderReadiness(state) } };
for (const d of Object.values(DOCUMENTS)) {
  const r = renderDocument(d, state);
  documentBodies[d.id] = {
    id: d.id, title: d.title, type: d.type, tier: d.tier, owner: d.owner, approver: d.approver,
    reviewCadence: d.reviewCadence, status: r.status, source: d.source || null, claims: r.claims,
    unsupportedClaims: r.unsupported, markdown: r.markdown
  };
}

const evidenceBody = (() => {
  const entries = [];
  Object.values(COLLECTORS).forEach((c, ci) => {
    for (let w = 0; w < 6; w++) {
      const failed = ci === 1 && w === 0;
      entries.push({
        collector: c.id, title: c.title, collectedAt: ago(3 + w * 7),
        status: failed ? 'Failed' : 'Collected', cadence: c.cadence, retentionDays: c.retentionDays,
        artefactPath: failed ? null : `${c.id}/${ago(3 + w * 7).slice(0, 10)}/run.json`,
        sha256: failed ? null : require('crypto').createHash('sha256').update(`${c.id}${w}`).digest('hex'),
        sizeBytes: failed ? null : 8000 + w * 137,
        error: failed ? 'Graph 403 for /deviceManagement/managedDevices: insufficient privileges' : null,
        controls: c.controls
      });
    }
  });
  entries.sort((a, b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt));
  const failures = entries.filter(e => e.status === 'Failed');
  return {
    totals: { returned: entries.length, collected: entries.length - failures.length,
              failed: failures.length, collectorsConfigured: Object.keys(COLLECTORS).length },
    recentFailures: failures, entries
  };
})();

const coverageBody = fw => {
  const b = {
    generatedAt: cov.generatedAt,
    observationWindow: soc2.windowPlan(state.collectionStarted, 3),
    summary: {
      iso27001AnnexA: cov.iso27001.annexA.summary,
      iso27001Clauses: cov.iso27001.clauses.summary,
      iso9001: cov.iso9001.summary,
      soc2: cov.soc2.summary
    }
  };
  if (fw === 'iso27001') b.iso27001 = cov.iso27001;
  if (fw === 'iso9001') b.iso9001 = cov.iso9001;
  if (fw === 'soc2') b.soc2 = cov.soc2;
  return b;
};

const FIXTURES = {
  obligations: obligationsBody,
  documentsIndex,
  documentBodies,
  evidence: evidenceBody,
  coverage: { none: coverageBody(null), iso27001: coverageBody('iso27001'), iso9001: coverageBody('iso9001'), soc2: coverageBody('soc2') }
};

/* ---- bundle the real components ---- */
const outDir = __dirname;
/* --jsx=automatic is not optional. The components do not import React, because
   the hub builds them with @vitejs/plugin-react and its automatic runtime.
   Without it esbuild emits React.createElement calls against a React that was
   never imported, and the bundle throws "React is not defined" on first render
   - which is what the committed preview bundle had been doing, silently, since
   nothing checked that the preview rendered anything. */
execFileSync('npx', ['esbuild', path.join(__dirname, 'entry.jsx'),
  '--bundle', '--format=iife', '--loader:.js=jsx', '--jsx=automatic',
  `--outfile=${path.join(outDir, 'bundle.js')}`], { stdio: 'inherit', shell: true });

fs.writeFileSync(path.join(outDir, 'fixtures.json'), JSON.stringify(FIXTURES));
console.log('preview built:', path.join(outDir, 'index.html'));
console.log(`  ${obligationsBody.totals.tracked} obligations, ${documentsIndex.totals.documents} documents, ${evidenceBody.entries.length} evidence rows`);
console.log(`  unsupported claims: ${obligationsBody.unsupportedClaims.length}`);
