/**
 * GET /api/documents         — the document set with live status
 * GET /api/documents?id=xxx  — one document, rendered from current state
 * GET /api/documents?id=soa  — the Statement of Applicability
 * GET /api/documents?id=readiness — the readiness summary
 *
 * Documents are rendered on demand rather than stored as files. That means the
 * policy you read always reflects the evidence position at the moment you read
 * it - a claim cannot be asserted in a document while the review behind it is
 * overdue, because there is no stale copy to go out of date.
 */

const { DOCUMENTS, documentStatus } = require('../shared/documents');
const { renderDocument, renderSoA, renderReadiness } = require('../shared/render');
const state = require('../shared/state');
const { requireCompliance } = require('../shared/authorise');

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const s = await state.full();
  const id = req.query && req.query.id;

  if (id === 'soa') {
    return respond(context, { id: 'soa', title: 'Statement of Applicability', markdown: renderSoA(s) });
  }
  if (id === 'readiness') {
    return respond(context, { id: 'readiness', title: 'Certification Readiness Summary', markdown: renderReadiness(s) });
  }

  if (id) {
    const doc = DOCUMENTS[id];
    if (!doc) {
      context.res = { status: 404, body: { error: `Unknown document: ${id}` } };
      return;
    }
    const r = renderDocument(doc, s);
    return respond(context, {
      id: doc.id,
      title: doc.title,
      type: doc.type,
      tier: doc.tier,
      owner: doc.owner,
      approver: doc.approver,
      reviewCadence: doc.reviewCadence,
      status: r.status,
      source: doc.source || null,
      claims: r.claims,
      unsupportedClaims: r.unsupported,
      markdown: r.markdown
    });
  }

  /* Index view */
  const items = Object.values(DOCUMENTS)
    .map(d => {
      const registerEntry = d.source ? (s.documentRegister || {})[d.source.path] : null;
      const st = documentStatus(d, s.approvals[d.id], s.completions, registerEntry);
      return {
        id: d.id,
        title: d.title,
        type: d.type,
        tier: d.tier,
        purpose: d.purpose,
        owner: d.owner,
        approver: d.approver,
        reviewCadence: d.reviewCadence,
        controlCount:
          (d.controls.iso27001 || []).length +
          (d.controls.iso9001 || []).length +
          (d.controls.soc2 || []).length,
        ...st
      };
    })
    .sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title));

  const counts = items.reduce((a, i) => ((a[i.status] = (a[i.status] || 0) + 1), a), {});

  respond(context, {
    generatedAt: new Date().toISOString(),
    totals: {
      documents: items.length,
      current: counts.CURRENT || 0,
      draft: counts.DRAFT || 0,
      expired: counts.EXPIRED || 0,
      /* Approved and in date, but asserting something no longer true. The most
         dangerous state of the four, because it looks healthy in a file share. */
      unsupported: counts.UNSUPPORTED || 0,
      /* Referenced in the controlled library, but no register snapshot has been
         collected for it yet. Leaving it out made the totals stop adding up to
         the document count: eighteen of thirty-two were simply absent from the
         figures, which is worse than reporting an uncomfortable number. */
      unknown: counts.UNKNOWN || 0
    },
    documents: items
  });
};

function respond(context, body) {
  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body
  };
}
