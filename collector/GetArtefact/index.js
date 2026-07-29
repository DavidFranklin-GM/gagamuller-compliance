/**
 * GET /api/artefact?path=<blobPath>
 *
 * Serves the content of one evidence artefact, with its hash re-checked.
 *
 * WHY THIS NOW EXISTS WHEN IT DELIBERATELY DID NOT
 * GetEvidence serves the register but not artefact content, on the reasoning
 * that the artefacts hold user inventories and sign-in data and the dashboard
 * should not become a personal-data browser. That reasoning was sound but it
 * left no supported way for any human to read the evidence at all - the blobs
 * need a Storage Blob Data Reader role nobody holds.
 *
 * Attestation makes that untenable: you cannot confirm that an artefact
 * satisfies a control without reading it. So content is served, but only:
 *
 *   - to a member of the ISMS group, checked per request
 *   - one artefact at a time, by explicit path, never listed in bulk
 *   - with the hash re-verified, so what is read is provably what was collected
 *   - logged, so access to personal data in the evidence is itself auditable
 *
 * The original concern is addressed by the access log rather than by making the
 * data unreachable. An evidence store nobody can read is not tamper-proof, it
 * is just unusable.
 */

const { requireCompliance } = require('../shared/authorise');
const { readArtefact } = require('../shared/store');

module.exports = async function (context, req) {
  const who = await requireCompliance(context, req);
  if (!who) return;

  const path = (req.query && req.query.path) || '';
  const expected = (req.query && req.query.sha256) || null;

  if (!path) {
    context.res = { status: 400, body: { error: 'path is required.' } };
    return;
  }

  /* The path comes from the register, but it arrives via the browser, so it is
     untrusted input addressing a blob store. Anchor it to the collector/date/
     file shape the writer produces; anything else is not an artefact path. */
  if (!/^[A-Za-z0-9_-]+\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9_.:-]+\.json$/.test(path)) {
    context.res = { status: 400, body: { error: 'Not a valid artefact path.' } };
    return;
  }

  let artefact;
  try {
    artefact = await readArtefact(path, expected);
  } catch (e) {
    context.res = { status: 404, body: { error: 'Artefact not found.', detail: String(e && e.message).slice(0, 200) } };
    return;
  }

  /* Reading evidence means reading staff data. Who did so, and when, is itself
     a control - and one an assessor may well ask about. */
  context.log(`artefact read: ${path} by ${who.userDetails} (intact=${artefact.intact})`);

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: artefact
  };
};
