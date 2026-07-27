/**
 * GET /api/obligations — current state of every manual obligation.
 *
 * The read model behind the portal's obligations view, and the honest answer to
 * "are we actually audit-ready?" - which is not "do the documents exist" but
 * "is every claim in them still backed by a review that happened".
 */

const { OBLIGATIONS, statusOf, daysUntilDue, unsupportedClaims } = require('../shared/obligations');
const state = require('../shared/state');
const { requireCompliance } = require('../shared/authorise');

const RANK = { ESCALATED: 0, OVERDUE: 1, DUE_SOON: 2, BASELINE: 3, OK: 4 };

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const latest = await state.attestationDetail();
  const completions = {};
  for (const [k, v] of Object.entries(latest)) completions[k] = v.completedAt;

  const items = Object.values(OBLIGATIONS).map(o => {
    const last = latest[o.id] || null;
    return {
      id: o.id,
      title: o.title,
      cadence: o.cadence,
      owner: o.owner,
      approver: o.approver,
      documentClaim: o.documentClaim,
      whatIsRequired: o.whatIsRequired,
      evidenceRequired: o.evidenceRequired,
      supportedBy: o.supportedBy || [],
      controls: o.controls,
      leadDays: o.leadDays,
      escalateAfterDays: o.escalateAfterDays,
      status: statusOf(o, last && last.completedAt),
      lastCompleted: last,
      daysUntilDue: last ? daysUntilDue(o, last.completedAt) : null
    };
  });

  const counts = items.reduce((a, i) => ((a[i.status] = (a[i.status] || 0) + 1), a), {});

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      generatedAt: new Date().toISOString(),
      totals: {
        tracked: items.length,
        ok: counts.OK || 0,
        baseline: counts.BASELINE || 0,
        dueSoon: counts.DUE_SOON || 0,
        overdue: counts.OVERDUE || 0,
        escalated: counts.ESCALATED || 0
      },
      /* The number that matters: claims the document set makes which no
         completed review currently supports. Target is zero before audit. */
      unsupportedClaims: unsupportedClaims(completions),
      obligations: items.sort(
        (a, b) => RANK[a.status] - RANK[b.status] || a.title.localeCompare(b.title)
      )
    }
  };
};
