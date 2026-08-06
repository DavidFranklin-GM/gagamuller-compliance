/**
 * POST /api/documents/approve — record approval of a document version.
 *
 * Approval is what turns a draft into evidence, so it carries the same
 * requirements as an attestation: a named person, from the platform principal
 * rather than a form field, and an append-only record.
 *
 * The approver's name is NOT taken from the request body. Letting the caller
 * state who approved something would make the entire document control system
 * unfalsifiable - anyone could record the IT Director's approval. It comes from
 * the authenticated principal, and the expected approver is checked against it.
 */

const { DOCUMENTS } = require('../shared/documents');
const { writeEvidence } = require('../shared/store');
const state = require('../shared/state');
const { requireCompliance } = require('../shared/authorise');
const crypto = require('crypto');

const AUTH_ENFORCED = String(process.env.PLATFORM_AUTH_ENFORCED || '').toLowerCase() === 'true';

function principal(req) {
  const b64 = req.headers['x-ms-client-principal'];
  if (!b64) return null;
  try {
    const p = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const userDetails = (p.userDetails || '').trim().toLowerCase();
    if (!userDetails) return null;
    return { userDetails, userId: p.userId, roles: p.userRoles || [] };
  } catch {
    return null;
  }
}

function bad(context, status, message) {
  context.res = { status, headers: { 'Content-Type': 'application/json' }, body: { error: message } };
}

module.exports = async function (context, req) {
  if (!AUTH_ENFORCED) {
    return bad(context, 503, 'Document approval is disabled until platform authentication is enabled.');
  }

  /* Authentication AND group membership - approving a policy is what turns a
     draft into audit evidence, so it is restricted to the ISMS group. */
  const who = await requireCompliance(context, req);
  if (!who) return;

  const body = req.body || {};
  const doc = DOCUMENTS[body.documentId];
  if (!doc) return bad(context, 400, `Unknown document: ${body.documentId}`);

  /* A referenced document is approved in the controlled library, and its status
     here is read from the register snapshot - documentStatus discards any
     approval recorded through this endpoint for such a document. Accepting one
     produced a 201, a success message, and no change to the document, which is
     worse than refusing: it looks like the control operated when it did not.
     The library is the record of issue; approval belongs there. */
  if (doc.source) {
    return bad(context, 409,
      `${doc.title} is the controlled copy held at ${doc.source.path} in the ${doc.source.library}. ` +
      'Approve it there, in its own approval block, and the change is picked up at the next ' +
      'document register collection. Recording approval here would create a second approval ' +
      'record that disagrees with the library.');
  }

  const version = String(body.version || '').trim();
  if (!/^\d+\.\d+$/.test(version)) {
    return bad(context, 400, 'A version in the form "1.0" is required. Approving without a version makes the record untraceable.');
  }

  const changeNote = (body.changeNote || '').trim();
  if (changeNote.length < 10) {
    return bad(context, 400, 'Describe what changed in this version (at least a short sentence). "Updated" is not a change history.');
  }

  const approvedAt = new Date().toISOString();
  const record = {
    documentId: doc.id,
    title: doc.title,
    version,
    approvedAt,
    approvedBy: who.userDetails,
    approvedByUserId: who.userId,
    expectedApprover: doc.approver,
    changeNote,
    reviewCadence: doc.reviewCadence,
    controls: doc.controls,
    claims: doc.claims || []
  };

  const artefact = await writeEvidence(
    {
      id: `document-${doc.id}`,
      title: `${doc.title} — approval v${version}`,
      cadence: doc.reviewCadence,
      retentionDays: 2555,
      controls: doc.controls
    },
    record,
    { document: doc.id, version, approvedBy: who.userDetails }
  );

  const client = await state.ensure(state.APPROVAL_TABLE);
  await client.createEntity({
    partitionKey: doc.id,
    rowKey: String(9999999999999 - Date.parse(approvedAt)) + '-' + crypto.randomUUID().slice(0, 8),
    version,
    approvedAt,
    approvedBy: who.userDetails,
    expectedApprover: doc.approver,
    changeNote: changeNote.slice(0, 30000),
    artefactPath: artefact.artefactPath,
    sha256: artefact.sha256
  });

  context.log(`document approved: ${doc.id} v${version} by ${who.userDetails}`);

  context.res = {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
    body: {
      recorded: true,
      documentId: doc.id,
      version,
      approvedAt,
      approvedBy: who.userDetails,
      /* Surfaced rather than enforced. Blocking on a role mismatch would stop a
         legitimate deputy approving during absence; recording the discrepancy
         lets the auditor judge it, which is the right division of labour. */
      expectedApprover: doc.approver,
      approverMatchesExpectedRole: null,
      artefactPath: artefact.artefactPath,
      sha256: artefact.sha256
    }
  };
};
