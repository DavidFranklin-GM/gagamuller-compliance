/**
 * Current platform state, read from the evidence tables.
 *
 * Three functions (CheckObligations, GetObligations, GetCoverage) all need the
 * same joins - latest attestation per obligation, latest successful collection
 * per collector, latest approval per document - so they live here once rather
 * than drifting apart in three places.
 *
 * Everything is derived from append-only tables by taking the most recent row,
 * never by reading a mutable "current status" field. That is deliberate: the
 * register has to be a history of what was true and when, because that is what
 * "evidence of operation over a period" means to an assessor. A current-state
 * field would be quicker to read and worthless to audit.
 */

const { TableClient } = require('@azure/data-tables');
const { DefaultAzureCredential } = require('@azure/identity');

const ACCOUNT = process.env.EVIDENCE_STORAGE_ACCOUNT;
const EVIDENCE_TABLE = process.env.EVIDENCE_TABLE || 'EvidenceRegister';
const ATTEST_TABLE = process.env.ATTESTATION_TABLE || 'Attestations';
const APPROVAL_TABLE = process.env.APPROVAL_TABLE || 'DocumentApprovals';

const credential = new DefaultAzureCredential();
const clients = {};

function table(name) {
  if (!clients[name]) {
    clients[name] = new TableClient(`https://${ACCOUNT}.table.core.windows.net`, name, credential);
  }
  return clients[name];
}

async function ensure(name) {
  const c = table(name);
  await c.createTable().catch(() => {});
  return c;
}

/** obligationId -> ISO date of most recent completed attestation. */
async function completions() {
  const c = await ensure(ATTEST_TABLE);
  const out = {};
  for await (const e of c.listEntities()) {
    if (e.status !== 'Completed') continue;
    if (!out[e.partitionKey] || Date.parse(e.completedAt) > Date.parse(out[e.partitionKey])) {
      out[e.partitionKey] = e.completedAt;
    }
  }
  return out;
}

/** obligationId -> full detail of the most recent completed attestation. */
async function attestationDetail() {
  const c = await ensure(ATTEST_TABLE);
  const out = {};
  for await (const e of c.listEntities()) {
    if (e.status !== 'Completed') continue;
    const cur = out[e.partitionKey];
    if (!cur || Date.parse(e.completedAt) > Date.parse(cur.completedAt)) {
      out[e.partitionKey] = {
        completedAt: e.completedAt,
        attestedBy: e.attestedBy,
        approvedBy: e.approvedBy,
        notes: e.notes,
        evidenceRefs: safeParse(e.evidenceRefs, []),
        exceptionsRaised: e.exceptionsRaised,
        artefactPath: e.artefactPath,
        sha256: e.sha256
      };
    }
  }
  return out;
}

/** collectorId -> ISO date of most recent SUCCESSFUL run. */
async function lastCollected() {
  const c = await ensure(EVIDENCE_TABLE);
  const out = {};
  for await (const e of c.listEntities()) {
    /* Failed runs are recorded so gaps are visible, but they are not evidence -
       counting them would report coverage the assessor cannot sample. */
    if (e.status !== 'Collected') continue;
    if (!out[e.partitionKey] || Date.parse(e.collectedAt) > Date.parse(out[e.partitionKey])) {
      out[e.partitionKey] = e.collectedAt;
    }
  }
  return out;
}

/** documentId -> latest approval record. */
async function approvals() {
  const c = await ensure(APPROVAL_TABLE);
  const out = {};
  for await (const e of c.listEntities()) {
    const cur = out[e.partitionKey];
    if (!cur || Date.parse(e.approvedAt) > Date.parse(cur.approvedAt)) {
      out[e.partitionKey] = {
        approvedAt: e.approvedAt,
        approvedBy: e.approvedBy,
        version: e.version,
        changeNote: e.changeNote
      };
    }
  }
  return out;
}

/** The date automated collection first produced evidence — the SOC 2 window origin. */
async function collectionStarted() {
  const c = await ensure(EVIDENCE_TABLE);
  let earliest = null;
  for await (const e of c.listEntities()) {
    if (e.status !== 'Collected') continue;
    if (!earliest || Date.parse(e.collectedAt) < Date.parse(earliest)) earliest = e.collectedAt;
  }
  return earliest;
}

function safeParse(s, fallback) {
  try { return JSON.parse(s); } catch { return fallback; }
}


/**
 * "framework:controlId" -> the current control attestation.
 *
 * Shares the Attestations table with obligation completions but is selected by
 * status, never by partition shape - see AttestControl for why that is
 * explicit rather than incidental.
 */
async function controlAttestations() {
  const c = await ensure(ATTEST_TABLE);
  const out = {};
  for await (const e of c.listEntities()) {
    if (e.status !== 'ControlAttestation') continue;
    out[e.rowKey] = {
      framework: e.framework,
      controlId: e.controlId,
      attestedAt: e.attestedAt,
      attestedBy: e.attestedBy,
      note: e.note || '',
      evidence: safeParse(e.evidence, [])
    };
  }
  return out;
}

/**
 * The controlled document register, keyed by library path.
 *
 * Read from the most recent CollectDocumentRegister snapshot rather than from
 * SharePoint directly. Two reasons: the portal should not need Graph to be
 * reachable in order to render a page, and the snapshot is what the evidence
 * position is actually based on - so what the portal shows and what the
 * register holds cannot disagree.
 *
 * Returns {} when no snapshot exists, which documentStatus reports as UNKNOWN
 * rather than as "not approved".
 */
async function documentRegister() {
  const { readLatestEvidence } = require('./store');
  const latest = await readLatestEvidence('documentRegister').catch(() => null);
  if (!latest || !latest.payload) return {};

  const byPath = {};
  for (const d of latest.payload.documents || []) {
    if (!d.isFolder && d.path) byPath[d.path] = d;
  }
  return byPath;
}

/** Everything at once, in parallel. */
async function full() {
  const [comp, last, appr, started, register, controlAtt] = await Promise.all([
    completions(), lastCollected(), approvals(), collectionStarted(),
    documentRegister(), controlAttestations()
  ]);
  return {
    completions: comp, lastCollected: last, approvals: appr,
    collectionStarted: started, documentRegister: register,
    controlAttestations: controlAtt
  };
}

module.exports = {
  table, ensure, full,
  completions, attestationDetail, lastCollected, approvals, collectionStarted,
  documentRegister, controlAttestations,
  EVIDENCE_TABLE, ATTEST_TABLE, APPROVAL_TABLE
};
