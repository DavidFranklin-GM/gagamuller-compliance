/**
 * GET /api/coverage — control coverage across all three frameworks.
 *
 * The read model behind the readiness dashboard. Returns per-control status and
 * the summary percentages, plus the SOC 2 observation-window position, which is
 * the number that actually constrains the programme timetable.
 */

const { coverage } = require('../shared/coverage');
const soc2 = require('../shared/frameworks/soc2');
const state = require('../shared/state');
const { requireCompliance } = require('../shared/authorise');

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const s = await state.full();
  const cov = coverage(s.completions, s.lastCollected, s.approvals, { documentRegister: s.documentRegister });

  const framework = (req.query && req.query.framework) || null;
  const months = Number((req.query && req.query.windowMonths) || 3);

  const body = {
    generatedAt: cov.generatedAt,
    observationWindow: soc2.windowPlan(s.collectionStarted, months),
    summary: {
      iso27001AnnexA: cov.iso27001.annexA.summary,
      iso27001Clauses: cov.iso27001.clauses.summary,
      iso9001: cov.iso9001.summary,
      soc2: cov.soc2.summary
    }
  };

  /* Full row detail is large. Return it only for the framework being viewed,
     so the dashboard stays fast and the detail views fetch what they need. */
  if (framework === 'iso27001') body.iso27001 = cov.iso27001;
  else if (framework === 'iso9001') body.iso9001 = cov.iso9001;
  else if (framework === 'soc2') body.soc2 = cov.soc2;

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body
  };
};
