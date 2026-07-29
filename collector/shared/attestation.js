/**
 * Control attestation: a named person confirming that the evidence held for a
 * control actually satisfies it.
 *
 * WHY THIS EXISTS
 * Coverage until now was mechanical - a collector ran recently, so the control
 * counted as evidenced. Nobody had ever looked at entraMfa/2026-07-27.json and
 * confirmed it demonstrates the control it is mapped to. The question an
 * assessor asks is "who reviewed this and concluded it satisfies the control?",
 * and the honest answer was nobody.
 *
 * So coverage now has two numbers. COLLECTED is what the machinery can see.
 * ATTESTED is what a person has confirmed. The gap between them is the real
 * readiness position, and it is meant to be visible rather than averaged away.
 *
 * WHAT AN ATTESTATION IS BOUND TO
 * It records the evidence state it was made against - artefact paths and their
 * SHA-256 at the time. Later collection does NOT invalidate it: collectors run
 * weekly, and expiring every attestation on every run would make the whole
 * mechanism unusable. Instead the attestation stays valid for its cadence and
 * is marked `evidenceChanged` when what it covered has since moved. An assessor
 * can then see both facts - when it was confirmed, and whether the underlying
 * evidence has changed since - rather than a single number that hides one of
 * them.
 *
 * Pure: no I/O, `now` injected.
 */

/* How long a control attestation stands before it must be repeated. Annual
   matches the ISMS review cycle; a control whose evidence cadence is shorter
   is still re-attested annually, because what is being attested is the
   judgement that the evidence fits the control, not the freshness of the
   evidence itself - freshness is already tracked separately. */
const ATTESTATION_VALID_DAYS = 366;

/* Grace before an expiring attestation is worth surfacing. */
const DUE_SOON_DAYS = 30;

const STATUS = {
  NONE: 'NONE',            /* never attested */
  CURRENT: 'CURRENT',
  DUE_SOON: 'DUE_SOON',
  EXPIRED: 'EXPIRED'
};

/**
 * @param {object} attestation  { attestedAt, attestedBy, evidence: [{path, sha256}] }
 * @param {Array}  currentEvidence  [{path, sha256}] as it stands now
 * @param {Date}   now
 */
function attestationStatus(attestation, currentEvidence = [], now = new Date()) {
  if (!attestation || !attestation.attestedAt) {
    return { status: STATUS.NONE, reason: 'No one has confirmed that the evidence held for this control satisfies it.' };
  }

  const ageDays = Math.floor((now - new Date(attestation.attestedAt)) / 86400000);
  const remaining = ATTESTATION_VALID_DAYS - ageDays;

  const seen = new Map((attestation.evidence || []).map(e => [e.path, e.sha256]));
  const changed = [];
  for (const e of currentEvidence) {
    if (!seen.has(e.path)) changed.push({ path: e.path, change: 'added' });
    else if (seen.get(e.path) !== e.sha256) changed.push({ path: e.path, change: 'modified' });
  }
  for (const [path] of seen) {
    if (!currentEvidence.some(e => e.path === path)) changed.push({ path, change: 'removed' });
  }

  const base = {
    attestedAt: attestation.attestedAt,
    attestedBy: attestation.attestedBy,
    ageDays,
    evidenceChanged: changed.length > 0,
    changes: changed
  };

  if (remaining < 0) {
    return { ...base, status: STATUS.EXPIRED, reason: `Attested ${ageDays} days ago, beyond the ${ATTESTATION_VALID_DAYS}-day validity.` };
  }
  if (remaining <= DUE_SOON_DAYS) {
    return { ...base, status: STATUS.DUE_SOON, reason: `Attestation expires in ${remaining} days.` };
  }
  return { ...base, status: STATUS.CURRENT };
}

/**
 * Split a coverage row set into collected vs attested.
 *
 * `collected` is the existing mechanical number. `attested` counts only
 * controls where BOTH the evidence exists and someone has confirmed it fits -
 * an attestation over a control with no evidence is not readiness, it is
 * someone signing off an empty folder.
 */
function summariseAttestation(rows, attestationsByControl = {}, evidenceByControl = {}, now = new Date()) {
  let attested = 0, expired = 0, dueSoon = 0, unattested = 0;

  const inScope = rows.filter(r => r.status !== 'EXCLUDED');
  for (const row of inScope) {
    const st = attestationStatus(attestationsByControl[row.id], evidenceByControl[row.id] || [], now);
    const hasEvidence = row.status === 'EVIDENCED' || row.status === 'CURRENT';

    if (st.status === STATUS.CURRENT && hasEvidence) attested++;
    else if (st.status === STATUS.DUE_SOON && hasEvidence) { attested++; dueSoon++; }
    else if (st.status === STATUS.EXPIRED) expired++;
    else unattested++;
  }

  return {
    inScope: inScope.length,
    attested,
    dueSoon,
    expired,
    unattested,
    attestedPercent: inScope.length ? Math.round((attested / inScope.length) * 100) : 0
  };
}

module.exports = {
  attestationStatus, summariseAttestation,
  STATUS, ATTESTATION_VALID_DAYS, DUE_SOON_DAYS
};
