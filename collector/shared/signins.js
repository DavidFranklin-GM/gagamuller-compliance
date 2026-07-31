/**
 * Sign-in log aggregation.
 *
 * WHY AGGREGATE RATHER THAN STORE THE RECORDS
 * A week of sign-ins for this tenant is tens of thousands of records naming
 * individual people, their locations and their devices. Keeping that for 365
 * days would make the evidence store a surveillance archive, and the control
 * being evidenced - A.8.15 logging, A.8.16 monitoring, CC7.2 - is about whether
 * anomalous access is detected and acted on, not about where each person
 * happened to log in from. So the artefact holds counts, failure patterns and
 * the accounts actually generating failures, which is what an auditor samples
 * and what an analyst would act on.
 *
 * A NOTE ON WHAT "FAILURE" MEANS
 * Counting every non-zero error code as a failed sign-in overstates the problem
 * by a wide margin: an MFA challenge is recorded as an error on the first leg
 * and a success on the second. Those codes are counted separately as
 * interruptions, so the failure figure means what a reader assumes it means.
 */

/* Legacy authentication protocols. They cannot present a modern auth prompt, so
   conditional access and MFA do not apply to them - which is why an attacker
   reaches for them first, and why a count above zero is worth surfacing. */
const LEGACY_CLIENT_APPS = new Set([
  'Other clients', 'Exchange ActiveSync', 'IMAP4', 'POP3', 'SMTP',
  'Authenticated SMTP', 'MAPI Over HTTP', 'Offline Address Book',
  'Exchange Web Services', 'Autodiscover', 'Exchange Online PowerShell',
  'Reporting Web Services', 'Exchange ActiveSync (Deprecated)'
]);

/* Codes that mean "the sign-in was interrupted to ask for something", not
   "the sign-in failed". Mostly MFA and terms-of-use challenges. */
const INTERRUPT_CODES = new Set([
  50058,  /* silent sign-in attempt, user not signed in */
  50074,  /* strong authentication required */
  50076,  /* MFA required from a new location or device */
  50079,  /* MFA enrolment required */
  50097,  /* device authentication required */
  50125,  /* sign-in interrupted, password reset or registration */
  50129,  /* device must be domain joined */
  50140,  /* keep me signed in interrupt */
  16000,  /* account selection required */
  16001,  /* user account selection */
  81010   /* seamless SSO failed, falls back to a prompt */
]);

/** Risk levels Entra returns when the tenant is not licensed to see the real one. */
const RISK_HIDDEN = new Set(['hidden', 'unknownFutureValue']);
const RISK_NONE = new Set(['none', '', 'null']);

const topN = (counts, n) =>
  Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));

/**
 * @param {Array} records   Graph /auditLogs/signIns objects
 * @param {object} window   { start, end } ISO strings, for the record
 * @returns {{summary: object, detail: object}}
 */
function summarise(records = [], window = {}) {
  const bump = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; };

  let success = 0, interrupted = 0, failure = 0, legacy = 0, riskyCount = 0, riskHidden = 0;
  const byErrorCode = {}, failureReasons = {}, byFailingAccount = {}, byCountry = {},
        byClientApp = {}, byCaStatus = {}, byAuthRequirement = {}, byApp = {};

  for (const r of records) {
    const st = r.status || {};
    const code = Number(st.errorCode || 0);

    if (code === 0) success++;
    else if (INTERRUPT_CODES.has(code)) interrupted++;
    else {
      failure++;
      bump(byErrorCode, code);
      if (st.failureReason) failureReasons[code] = st.failureReason;
      bump(byFailingAccount, r.userPrincipalName);
    }

    if (LEGACY_CLIENT_APPS.has(r.clientAppUsed)) legacy++;
    bump(byClientApp, r.clientAppUsed);
    bump(byCaStatus, r.conditionalAccessStatus);
    bump(byAuthRequirement, r.authenticationRequirement);
    bump(byApp, r.appDisplayName);
    bump(byCountry, (r.location || {}).countryOrRegion);

    const risk = String(r.riskLevelDuringSignIn || '');
    if (RISK_HIDDEN.has(risk)) riskHidden++;
    else if (!RISK_NONE.has(risk)) riskyCount++;
  }

  return {
    summary: {
      window,
      total: records.length,
      success,
      interrupted,
      failure,
      failureRatePercent: records.length ? Math.round((failure / records.length) * 1000) / 10 : 0,
      legacyAuthAttempts: legacy,
      riskySignIns: riskyCount,
      /* Said out loud rather than reported as zero risk: without Entra ID P2 on
         the accounts involved, the risk level comes back as "hidden", and a
         reader would otherwise take a zero here as an all-clear. */
      riskLevelHiddenByLicensing: riskHidden,
      distinctFailingAccounts: Object.keys(byFailingAccount).length
    },
    detail: {
      byErrorCode: topN(byErrorCode, 15).map(e => ({
        errorCode: Number(e.key), count: e.count, reason: failureReasons[e.key] || null
      })),
      topFailingAccounts: topN(byFailingAccount, 10).map(e => ({ upn: e.key, failures: e.count })),
      byClientApp, byConditionalAccessStatus: byCaStatus,
      byAuthenticationRequirement: byAuthRequirement,
      topApplications: topN(byApp, 10),
      byCountry
    }
  };
}

module.exports = { summarise, LEGACY_CLIENT_APPS, INTERRUPT_CODES };
