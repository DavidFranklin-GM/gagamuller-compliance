/**
 * GET /api/controls/{framework}/{controlId}
 *
 * Everything supporting one control, in one place: the collector artefacts, the
 * obligations, the documents, and whether a person has confirmed any of it
 * actually satisfies the control.
 *
 * WHY THIS VIEW EXISTS
 * The rest of the portal is organised by evidence type - a list of artefacts, a
 * list of obligations, a list of documents. An assessor works the other way
 * round: they pick a control and ask what supports it. Without this, answering
 * that meant cross-referencing three tabs by hand, which is also why nobody had
 * ever confirmed the mapping was sound.
 *
 * Returns the artefact paths and hashes so the caller can attest against a
 * specific evidence state rather than a vague "I looked at it".
 */

const { requireCompliance } = require('../shared/authorise');
const { COLLECTORS, collectorsForControl } = require('../shared/controls');
const { OBLIGATIONS, statusOf } = require('../shared/obligations');
const { DOCUMENTS, documentStatus } = require('../shared/documents');
const { attestationStatus } = require('../shared/attestation');
const state = require('../shared/state');
const { listEvidence } = require('../shared/store');

const FRAMEWORKS = { iso27001: 1, iso9001: 1, soc2: 1 };

module.exports = async function (context, req) {
  if (!(await requireCompliance(context, req))) return;

  const framework = String(context.bindingData.framework || '').toLowerCase();
  const controlId = String(context.bindingData.controlId || '');

  if (!FRAMEWORKS[framework]) {
    context.res = { status: 400, body: { error: `Unknown framework: ${framework}` } };
    return;
  }

  const s = await state.full();

  /* --- collectors, with the actual artefacts they produced --- */
  const collectors = collectorsForControl(framework, controlId);
  const artefacts = [];
  for (const c of collectors) {
    const rows = await listEvidence({ collectorId: c.id }).catch(() => []);
    for (const r of rows.slice(0, 10)) {
      artefacts.push({
        collector: c.id,
        collectorTitle: c.title,
        path: r.artefactPath,
        sha256: r.sha256,
        collectedAt: r.collectedAt,
        sizeBytes: r.sizeBytes,
        summary: safeParse(r.summary)
      });
    }
  }

  /* --- obligations --- */
  const obligations = Object.values(OBLIGATIONS)
    .filter(o => (o.controls[framework] || []).includes(controlId))
    .map(o => ({
      id: o.id, title: o.title, cadence: o.cadence, owner: o.owner, approver: o.approver,
      status: statusOf(o, s.completions[o.id]),
      lastCompleted: s.completions[o.id] || null
    }));

  /* --- documents --- */
  const documents = Object.values(DOCUMENTS)
    .filter(d => (d.controls[framework] || []).includes(controlId))
    .map(d => {
      const entry = d.source ? (s.documentRegister || {})[d.source.path] : null;
      const st = documentStatus(d, s.approvals[d.id], s.completions, entry);
      return {
        id: d.id, title: d.title, type: d.type,
        source: d.source || null,
        status: st.status, reason: st.reason || null,
        approvedAt: st.approvedAt || null, approvedBy: st.approvedBy || null,
        dateIsProxy: Boolean(st.dateIsProxy)
      };
    });

  /* --- has anyone confirmed this actually satisfies the control? --- */
  const key = `${framework}:${controlId}`;
  const attestation = (s.controlAttestations || {})[key] || null;
  const currentEvidence = artefacts.map(a => ({ path: a.path, sha256: a.sha256 }));
  const attested = attestationStatus(attestation, currentEvidence, new Date());

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      framework,
      controlId,
      collectors: collectors.map(c => ({ id: c.id, title: c.title, cadence: c.cadence })),
      artefacts,
      obligations,
      documents,
      attestation: attested,
      /* Stated plainly so the UI does not have to infer it: evidence existing
         and evidence having been confirmed are different things, and the
         difference is the whole point of this endpoint. */
      hasEvidence: artefacts.length > 0 || obligations.some(o => o.status === 'OK') ||
                   documents.some(d => d.status === 'CURRENT')
    }
  };
};

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
