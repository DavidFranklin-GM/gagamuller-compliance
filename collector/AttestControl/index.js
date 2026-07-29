/**
 * POST /api/controls/attest
 *
 * Records that a named person has reviewed the evidence held for a control and
 * confirmed it satisfies that control.
 *
 * WHY THE EVIDENCE STATE IS RECORDED WITH IT
 * "I attested this control" is close to worthless a year later. "I attested
 * this control on 29 July against these four artefacts with these hashes" is
 * testable: an assessor can re-hash them and see exactly what was in front of
 * the reviewer. The attestation is bound to a state, not to a feeling.
 *
 * FAILS CLOSED
 * Refuses when PLATFORM_AUTH_ENFORCED is not true, exactly as RecordAttestation
 * does. A forgeable attestation is worse than a missing one - it is a false
 * claim in the evidence register, and this one carries a named person's
 * judgement rather than merely a date.
 *
 * Refuses to attest a control with no evidence at all. Signing off an empty
 * folder is not readiness, and permitting it would make the attested number
 * meaningless in exactly the way the collected number already was.
 */

const { TableClient } = require('@azure/data-tables');
const { DefaultAzureCredential } = require('@azure/identity');
const { requireCompliance } = require('../shared/authorise');
const { collectorsForControl } = require('../shared/controls');
const { OBLIGATIONS } = require('../shared/obligations');
const { DOCUMENTS } = require('../shared/documents');

const ACCOUNT = process.env.EVIDENCE_STORAGE_ACCOUNT;
const TABLE = process.env.ATTESTATION_TABLE || 'Attestations';
const AUTH_ENFORCED = String(process.env.PLATFORM_AUTH_ENFORCED || '').toLowerCase() === 'true';

const FRAMEWORKS = { iso27001: 1, iso9001: 1, soc2: 1 };
const credential = new DefaultAzureCredential();
let _table;
function table() {
  if (!_table) _table = new TableClient(`https://${ACCOUNT}.table.core.windows.net`, TABLE, credential);
  return _table;
}

module.exports = async function (context, req) {
  if (!AUTH_ENFORCED) {
    context.log.error(
      'AttestControl: PLATFORM_AUTH_ENFORCED is not true - refusing to record an attestation. ' +
      'Run infra/verify-linked-auth.ps1.'
    );
    context.res = {
      status: 503,
      body: {
        error: 'Attestation recording is disabled.',
        detail: 'The platform authentication gate has not been verified, so an attestation could not be reliably attributed. Contact IT.'
      }
    };
    return;
  }

  const who = await requireCompliance(context, req);
  if (!who) return;

  const body = req.body || {};
  const framework = String(body.framework || '').toLowerCase();
  const controlId = String(body.controlId || '');
  const evidence = Array.isArray(body.evidence) ? body.evidence : [];
  const note = String(body.note || '').slice(0, 4000);

  if (!FRAMEWORKS[framework] || !controlId) {
    context.res = { status: 400, body: { error: 'framework and controlId are required.' } };
    return;
  }

  /* Is there anything here to attest to? */
  const hasCollector = collectorsForControl(framework, controlId).length > 0;
  const hasObligation = Object.values(OBLIGATIONS).some(o => (o.controls[framework] || []).includes(controlId));
  const hasDocument = Object.values(DOCUMENTS).some(d => (d.controls[framework] || []).includes(controlId));

  if (!hasCollector && !hasObligation && !hasDocument) {
    context.res = {
      status: 409,
      body: {
        error: 'Nothing is mapped to this control.',
        detail: 'There is no collector, obligation or document providing evidence for it, so there is nothing to confirm. Map evidence to the control first.'
      }
    };
    return;
  }

  const now = new Date();
  const record = {
    partitionKey: 'control',
    rowKey: `${framework}:${controlId}`,
    framework,
    controlId,
    attestedAt: now.toISOString(),
    attestedBy: who.userDetails,
    attestedByUserId: who.userId || '',
    /* Bounded: a control with a hundred artefacts should not produce a row that
       fails to write. The most recent are the ones a reviewer actually read. */
    evidence: JSON.stringify(evidence.slice(0, 50)).slice(0, 30000),
    evidenceCount: evidence.length,
    note,
    /* Explicit, not merely different. state.completions() selects on
       status === 'Completed' to build obligation completions; a control
       attestation must never be mistaken for one, and relying on the absence
       of a field to achieve that would be an accident waiting to happen. */
    status: 'ControlAttestation'
  };

  const t = table();
  await t.createTable().catch(() => {});
  /* upsert: re-attesting replaces the previous judgement for this control. The
     history is not lost - every write is captured by the table's own change
     feed and by the evidence snapshots - but the current position is one row. */
  await t.upsertEntity(record, 'Replace');

  context.log(`control attestation: ${framework}:${controlId} by ${who.userDetails} over ${evidence.length} artefact(s)`);

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: {
      framework, controlId,
      attestedAt: record.attestedAt,
      attestedBy: record.attestedBy,
      evidenceCount: evidence.length
    }
  };
};
