/**
 * GET /api/evidence — the evidence register.
 *
 * Every collection run and every attestation, newest first, with the SHA-256
 * recorded at the time it was written. `?verify=<path>` re-hashes the stored
 * artefact and compares, which is the property that makes this register worth
 * more than a folder of exports: an assessor can check that what they are
 * reading is what was collected.
 *
 * Artefact CONTENT is deliberately not served here. The evidence includes user
 * inventories and sign-in data; the register tells you it exists, when, and that
 * it is intact, without turning the dashboard into a personal-data browser.
 */

const { verifyArtefact } = require('../shared/store');
const state = require('../shared/state');
const { COLLECTORS } = require('../shared/controls');
const { requireCompliance } = require('../shared/authorise');

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const q = (req.query || {});

  if (q.verify) {
    if (!q.sha256) {
      context.res = { status: 400, body: { error: 'sha256 is required to verify an artefact.' } };
      return;
    }
    const result = await verifyArtefact(q.verify, q.sha256);
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: {
        artefactPath: q.verify,
        ...result,
        interpretation: result.match
          ? 'The stored artefact matches the hash recorded at collection time. It has not been altered.'
          : 'MISMATCH. The stored artefact does not match the hash recorded at collection. Treat as a potential integrity incident.'
      }
    };
    return;
  }

  const limit = Math.min(Number(q.limit || 200), 1000);
  const collectorFilter = q.collector || null;

  const client = await state.ensure(state.EVIDENCE_TABLE);
  const rows = [];
  for await (const e of client.listEntities()) {
    if (collectorFilter && e.partitionKey !== collectorFilter) continue;
    rows.push({
      collector: e.partitionKey,
      title: e.title,
      collectedAt: e.collectedAt,
      status: e.status,
      cadence: e.cadence,
      retentionDays: e.retentionDays,
      artefactPath: e.artefactPath || null,
      sha256: e.sha256 || null,
      sizeBytes: e.sizeBytes || null,
      summary: e.summary ? safeParse(e.summary) : null,
      error: e.error || null,
      controls: {
        iso27001: (e.iso27001 || '').split(' ').filter(Boolean),
        iso9001: (e.iso9001 || '').split(' ').filter(Boolean),
        soc2: (e.soc2 || '').split(' ').filter(Boolean)
      }
    });
    if (rows.length >= limit * 3) break;   /* rows arrive per-partition, so over-read then sort */
  }

  rows.sort((a, b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt));

  const failures = rows.filter(r => r.status === 'Failed');

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      generatedAt: new Date().toISOString(),
      totals: {
        returned: Math.min(rows.length, limit),
        collected: rows.filter(r => r.status === 'Collected').length,
        failed: failures.length,
        collectorsConfigured: Object.keys(COLLECTORS).length
      },
      /* Surfaced separately because a failed run is a gap in the observation
         window, and a gap is what an assessor will find if we do not. */
      recentFailures: failures.slice(0, 20),
      entries: rows.slice(0, limit)
    }
  };
};

function safeParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
