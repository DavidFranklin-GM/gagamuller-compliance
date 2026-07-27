/**
 * Record a completed manual obligation as audit evidence.
 *
 * This is the point where a human action becomes something an auditor can
 * sample. The endpoint is deliberately strict about attribution: an attestation
 * with no identifiable person behind it is worth nothing at audit, so an
 * unauthenticated call is rejected rather than recorded anonymously.
 *
 * The record is append-only and hashed, exactly like automated evidence, so the
 * two sit in one register with the same integrity properties. Nothing here can
 * be edited afterwards - a mistaken attestation is superseded by a later one,
 * and both remain visible. That is the behaviour an auditor expects; silent
 * correction is what they look for.
 */

const { OBLIGATIONS } = require("../shared/obligations");
const { writeEvidence } = require("../shared/store");
const { TableClient } = require("@azure/data-tables");
const { DefaultAzureCredential } = require("@azure/identity");
const { requireCompliance } = require("../shared/authorise");
const crypto = require("crypto");

const ACCOUNT = process.env.EVIDENCE_STORAGE_ACCOUNT;
const ATTEST_TABLE = process.env.ATTESTATION_TABLE || "Attestations";

const credential = new DefaultAzureCredential();

/**
 * Identify the attesting user from the Static Web Apps / App Service platform
 * principal. Note this header carries userDetails and userId but NOT a claims
 * array - reading claims from it silently yields undefined.
 *
 * SECURITY: x-ms-client-principal is only trustworthy when App Service
 * Authentication (Easy Auth) is enabled on the Function App, because the
 * platform then strips any client-supplied copy and injects its own. Without it,
 * a caller who can reach the Function directly could forge an attestation - the
 * one thing in this system that must never be forgeable, since it is the sole
 * proof a human review happened. So we fail closed unless deployment has
 * explicitly confirmed Easy Auth is on.
 */
const AUTH_ENFORCED = String(process.env.PLATFORM_AUTH_ENFORCED || "").toLowerCase() === "true";

function principal(req) {
  const b64 = req.headers["x-ms-client-principal"];
  if (!b64) return null;
  try {
    const p = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    const userDetails = (p.userDetails || "").trim().toLowerCase();
    if (!userDetails) return null;
    return { userDetails, userId: p.userId, roles: p.userRoles || [] };
  } catch {
    return null;
  }
}

function bad(context, status, message) {
  context.res = { status, headers: { "Content-Type": "application/json" }, body: { error: message } };
}

module.exports = async function (context, req) {
  if (!AUTH_ENFORCED) {
    context.log.error(
      "PLATFORM_AUTH_ENFORCED is not true - refusing to record attestations. " +
      "Enable App Service Authentication on the Function App, then set the setting."
    );
    return bad(context, 503, "Attestation recording is disabled until platform authentication is enabled.");
  }

  /* Authentication AND group membership. Being signed in is not enough: an
     attestation is the sole proof a human review happened, so it must come from
     someone actually responsible for the management system. */
  const who = await requireCompliance(context, req);
  if (!who) return;

  const body = req.body || {};
  const obligation = OBLIGATIONS[body.obligationId];
  if (!obligation) return bad(context, 400, `Unknown obligation: ${body.obligationId}`);

  /* The reviewer must state what they actually did and what evidence exists.
     A bare "done" tick is not evidence, and accepting one would make the
     register look complete while proving nothing. */
  const notes = (body.notes || "").trim();
  if (notes.length < 20) {
    return bad(context, 400, "Please describe what was reviewed and what was found (at least a sentence).");
  }

  const evidenceRefs = Array.isArray(body.evidenceRefs) ? body.evidenceRefs.filter(Boolean) : [];
  if (!evidenceRefs.length) {
    return bad(
      context,
      400,
      `At least one evidence reference is required. Expected: ${obligation.evidenceRequired.join("; ")}`
    );
  }

  const completedAt = new Date().toISOString();
  const record = {
    obligationId: obligation.id,
    title: obligation.title,
    cadence: obligation.cadence,
    documentClaim: obligation.documentClaim,
    controls: obligation.controls,
    completedAt,
    attestedBy: who.userDetails,
    attestedByUserId: who.userId,
    approvedBy: (body.approvedBy || "").trim() || null,
    notes,
    evidenceRefs,
    exceptionsRaised: Array.isArray(body.exceptionsRaised) ? body.exceptionsRaised : [],
    periodCovered: body.periodCovered || null
  };

  /* Store the full record as an immutable artefact, then index it. */
  const artefact = await writeEvidence(
    {
      id: `attestation-${obligation.id}`,
      title: `${obligation.title} - attestation`,
      cadence: obligation.cadence,
      retentionDays: 2555,                       /* 7 years */
      controls: obligation.controls
    },
    record,
    {
      obligation: obligation.id,
      attestedBy: who.userDetails,
      evidenceRefs: evidenceRefs.length,
      exceptions: record.exceptionsRaised.length
    }
  );

  const client = new TableClient(`https://${ACCOUNT}.table.core.windows.net`, ATTEST_TABLE, credential);
  await client.createTable().catch(() => {});
  await client.createEntity({
    partitionKey: obligation.id,
    /* reverse timestamp so the newest attestation sorts first */
    rowKey: String(9999999999999 - Date.parse(completedAt)) + "-" + crypto.randomUUID().slice(0, 8),
    status: "Completed",
    completedAt,
    attestedBy: who.userDetails,
    approvedBy: record.approvedBy,
    notes: notes.slice(0, 30000),
    evidenceRefs: JSON.stringify(evidenceRefs),
    exceptionsRaised: record.exceptionsRaised.length,
    artefactPath: artefact.artefactPath,
    sha256: artefact.sha256
  });

  context.log(`attestation recorded: ${obligation.id} by ${who.userDetails} -> ${artefact.artefactPath}`);

  context.res = {
    status: 201,
    headers: { "Content-Type": "application/json" },
    body: {
      recorded: true,
      obligationId: obligation.id,
      completedAt,
      attestedBy: who.userDetails,
      artefactPath: artefact.artefactPath,
      sha256: artefact.sha256,
      nextDueApproximately: new Date(
        Date.parse(completedAt) +
          ({ weekly: 7, monthly: 31, quarterly: 92, "semi-annual": 183, annual: 366 }[obligation.cadence] || 366) *
            86400000
      ).toISOString()
    }
  };
};
