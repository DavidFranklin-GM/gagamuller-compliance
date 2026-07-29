/**
 * GET /api/coverage — control coverage across all three frameworks.
 *
 * The read model behind the readiness dashboard. Returns per-control status and
 * the summary percentages, plus the SOC 2 observation-window position, which is
 * the number that actually constrains the programme timetable.
 */

const { coverage } = require('../shared/coverage');
const { summariseAttestation } = require('../shared/attestation');
const soc2 = require('../shared/frameworks/soc2');
const state = require('../shared/state');
const { requireCompliance } = require('../shared/authorise');

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const s = await state.full();
  const cov = coverage(s.completions, s.lastCollected, s.approvals, { documentRegister: s.documentRegister });

  const framework = (req.query && req.query.framework) || null;
  const months = Number((req.query && req.query.windowMonths) || 3);

  /* Two numbers, not one.
   *
   * COLLECTED is mechanical: a collector ran, a review is in date, a document is
   * approved. ATTESTED is a person having confirmed that what is held actually
   * satisfies the control. Until now only the first existed, and it was being
   * read as readiness - which it is not, because nobody had checked that any
   * artefact demonstrates the control it is mapped to.
   *
   * They are reported side by side rather than combined. The gap between them
   * IS the finding, and averaging it away would hide exactly what an assessor
   * turns up to test. */
  const attestations = s.controlAttestations || {};
  const attestedFor = (rows, fw) => summariseAttestation(
    rows,
    Object.fromEntries(rows.map(r => [r.id, attestations[`${fw}:${r.id}`]]).filter(([, v]) => v)),
    {},
    new Date()
  );

  const body = {
    generatedAt: cov.generatedAt,
    observationWindow: soc2.windowPlan(s.collectionStarted, months),
    summary: {
      iso27001AnnexA: cov.iso27001.annexA.summary,
      iso27001Clauses: cov.iso27001.clauses.summary,
      iso9001: cov.iso9001.summary,
      soc2: cov.soc2.summary
    },
    attested: {
      iso27001AnnexA: attestedFor(cov.iso27001.annexA.rows, 'iso27001'),
      iso27001Clauses: attestedFor(cov.iso27001.clauses.rows, 'iso27001'),
      iso9001: attestedFor(cov.iso9001.rows, 'iso9001'),
      soc2: attestedFor(cov.soc2.rows, 'soc2')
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
