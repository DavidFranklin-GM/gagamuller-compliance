/**
 * GET /api/export?from=YYYY-MM-DD&to=YYYY-MM-DD[&collector=id]
 *
 * The evidence pack handed to an assessor: every artefact collected in a
 * period, with the hash recorded at collection, the controls each one
 * evidences, and the attestations covering them.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 * It does not bundle the artefact bodies. Two reasons, and the second is the
 * important one:
 *
 *   - the artefacts hold staff names, UPNs, authentication methods and device
 *     state, and a single download of the lot is a far larger disclosure than
 *     reading one artefact at a time through GetArtefact, which is logged
 *   - a manifest of hashes is a stronger artefact than a zip. The assessor
 *     picks what to sample, requests those, and re-hashes them. A pack that
 *     contains everything invites nobody to verify anything.
 *
 * So the export is the index and the integrity claim; GetArtefact serves what
 * the assessor chooses to sample.
 */

const { requireCompliance } = require('../shared/authorise');
const { listEvidence } = require('../shared/store');
const { COLLECTORS } = require('../shared/controls');
const state = require('../shared/state');

const ORG = process.env.ORG_NAME || 'GagaMuller';

module.exports = async function (context, req) {
  const who = await requireCompliance(context, req);
  if (!who) return;

  const q = req.query || {};
  const from = q.from ? `${q.from}T00:00:00.000Z` : null;
  const to = q.to ? `${q.to}T23:59:59.999Z` : null;

  if ((q.from && isNaN(Date.parse(q.from))) || (q.to && isNaN(Date.parse(q.to)))) {
    context.res = { status: 400, body: { error: 'from and to must be YYYY-MM-DD.' } };
    return;
  }

  const rows = await listEvidence({ from, to, collectorId: q.collector || null });
  const s = await state.full();

  const artefacts = rows.map(r => {
    const c = COLLECTORS[r.partitionKey] || {};
    return {
      collector: r.partitionKey,
      title: r.title,
      collectedAt: r.collectedAt,
      path: r.artefactPath,
      sha256: r.sha256,
      sizeBytes: r.sizeBytes,
      controls: {
        iso27001: (r.iso27001 || '').split(' ').filter(Boolean),
        iso9001: (r.iso9001 || '').split(' ').filter(Boolean),
        soc2: (r.soc2 || '').split(' ').filter(Boolean)
      },
      cadence: c.cadence || r.cadence || null
    };
  });

  /* Gaps matter more than presence in a Type II pack: a period with no artefact
     for a control is the thing an assessor is looking for, and burying it in a
     list of successes would be the wrong way round. */
  const byCollector = {};
  for (const a of artefacts) (byCollector[a.collector] = byCollector[a.collector] || []).push(a);

  const coverage = Object.values(COLLECTORS).map(c => {
    const runs = byCollector[c.id] || [];
    return {
      collector: c.id,
      title: c.title,
      cadence: c.cadence,
      runs: runs.length,
      firstRun: runs.length ? runs[runs.length - 1].collectedAt : null,
      lastRun: runs.length ? runs[0].collectedAt : null,
      gap: runs.length === 0
    };
  });

  const generatedAt = new Date().toISOString();

  context.log(`evidence export: ${artefacts.length} artefact(s) ${q.from || 'start'}..${q.to || 'now'} by ${who.userDetails}`);

  context.res = {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="evidence-pack-${(q.from || 'start')}-to-${(q.to || 'now')}.json"`
    },
    body: {
      organisation: ORG,
      generatedAt,
      generatedBy: who.userDetails,
      period: { from: q.from || null, to: q.to || null },
      observationWindowStarted: s.collectionStarted || null,
      artefactCount: artefacts.length,
      collectorsWithNoRuns: coverage.filter(c => c.gap).map(c => c.collector),
      coverage,
      artefacts,
      /* How to check the pack rather than take it on trust. */
      verification: {
        method: 'SHA-256 recorded at collection time, re-computed on read.',
        howTo: 'GET /api/artefact?path=<path>&sha256=<sha256> returns the artefact with an `intact` flag comparing the stored hash against a freshly computed one.',
        note: 'Artefact bodies are served individually and access is logged, because they contain personal data.'
      }
    }
  };
};
