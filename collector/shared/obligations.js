/**
 * Manual evidence obligations - the things no API can produce.
 *
 * WHY THIS EXISTS
 * Automated collection covers roughly half an ISO 27001 audit: the technical
 * half. The other half is human process - reviews convening, audits happening,
 * training delivered, tests run. An auditor tests those by interview and
 * sampling, and no tool can fake them.
 *
 * This registry is what makes polished documents SAFE. A generated policy that
 * claims "user access rights are reviewed quarterly" is a manufactured
 * non-conformity unless the review actually happens. So every such claim is
 * bound here to an obligation with an owner, a cadence and a notification. The
 * platform then chases it, and completing it records dated, attributable
 * evidence.
 *
 *   document claim  ->  obligation  ->  reminder  ->  attestation  ->  evidence
 *
 * `documentClaim` is the sentence in the document set that this obligation
 * backs. If an obligation lapses, any document making that claim is flagged as
 * UNSUPPORTED - so the document set can never quietly drift into fiction.
 */

const OBLIGATIONS = {
  /* ---------- access governance: the most commonly sampled evidence ---------- */
  userAccessReview: {
    id: "userAccessReview",
    title: "User access rights review",
    cadence: "quarterly",
    leadDays: 14,
    escalateAfterDays: 14,
    owner: "IT Operations",
    approver: "Information Security Manager",
    documentClaim: "User access rights are formally reviewed on a quarterly basis.",
    whatIsRequired:
      "Review the current user inventory and confirm each account is still required, correctly privileged, and belongs to a current employee. Record exceptions and the resulting removals or changes.",
    evidenceRequired: [
      "Reviewed user list with reviewer initials or sign-off",
      "List of accounts removed, disabled or re-scoped as a result",
      "Date and name of reviewer and approver"
    ],
    supportedBy: ["entraUsers", "entraPrivilegedRoles"],
    controls: {
      iso27001: ["5.15", "5.16", "5.18", "8.2"],
      iso9001: [],
      soc2: ["CC6.1", "CC6.2", "CC6.3"]
    }
  },

  privilegedAccessReview: {
    id: "privilegedAccessReview",
    title: "Privileged and administrative access review",
    cadence: "quarterly",
    leadDays: 14,
    escalateAfterDays: 7,
    owner: "Information Security Manager",
    approver: "Managing Director",
    documentClaim:
      "Administrative and privileged access is reviewed quarterly and granted on a least-privilege basis.",
    whatIsRequired:
      "Confirm every directory role assignment is still justified by the holder's role. Remove standing privilege that is no longer needed and record the justification for what remains.",
    evidenceRequired: [
      "Role membership list with per-assignment justification",
      "Removals actioned, with dates",
      "Confirmation that break-glass accounts remain necessary and monitored"
    ],
    supportedBy: ["entraPrivilegedRoles", "conditionalAccess"],
    controls: {
      iso27001: ["5.15", "5.18", "8.2"],
      iso9001: [],
      soc2: ["CC6.1", "CC6.3"]
    }
  },

  conditionalAccessExemptionReview: {
    id: "conditionalAccessExemptionReview",
    title: "Conditional Access exemption and break-glass review",
    cadence: "quarterly",
    leadDays: 14,
    escalateAfterDays: 7,
    owner: "Identity Administrator",
    approver: "Information Security Manager",
    documentClaim:
      "Exemptions from Conditional Access policies are individually justified, owned, and reviewed quarterly with a defined expiry.",
    whatIsRequired:
      "Review every account and group excluded from a Conditional Access policy. Each exemption needs a named owner, a business justification and an expiry date. Remove those that have lapsed.",
    evidenceRequired: [
      "Exemption list with owner, justification and expiry per entry",
      "Exemptions removed this period",
      "Confirmation that break-glass accounts are monitored and their credentials controlled"
    ],
    supportedBy: ["conditionalAccess"],
    controls: {
      iso27001: ["5.15", "5.16", "8.2", "8.5"],
      iso9001: [],
      soc2: ["CC6.1", "CC6.6"]
    }
  },

  /* ---------- clause-level management system obligations ---------- */
  managementReview: {
    id: "managementReview",
    title: "Management review of the ISMS",
    /* Six-monthly, not annual. "04 - Management Review.docx" in the controlled
       library states the review "shall be performed every six months". The
       approved procedure is the commitment an auditor tests against, so the
       tracker follows it - chasing annually would have let the organisation
       silently miss its own documented interval. */
    cadence: "semi-annual",
    leadDays: 30,
    escalateAfterDays: 14,
    owner: "IT Manager",
    approver: "Managing Director",
    documentClaim:
      "Top management reviews the management system at planned intervals, at least every six months.",
    whatIsRequired:
      "Convene the review covering the full Clause 9.3 input list: audit results, nonconformities, performance against objectives, risk treatment status, interested-party feedback, and opportunities for improvement. Record decisions and actions with owners.",
    evidenceRequired: [
      "Minutes covering every required Clause 9.3 input",
      "Attendance record showing top management participation",
      "Decisions and actions with named owners and dates"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["clause:9.3"],
      iso9001: ["9.3"],
      soc2: ["CC1.2", "CC4.1"]
    }
  },

  internalAudit: {
    id: "internalAudit",
    title: "Internal audit programme",
    /* Six-monthly, per "02 - Internal Audit.docx": "The frequency of internal
       audit shall be once every six months." See managementReview above for why
       the controlled procedure wins over the app's original assumption. */
    cadence: "semi-annual",
    leadDays: 45,
    escalateAfterDays: 14,
    owner: "Internal Auditor",
    approver: "Managing Director",
    documentClaim:
      "Internal audits are conducted at planned intervals by auditors independent of the area audited.",
    whatIsRequired:
      "Execute the audit programme against the ISMS scope. The auditor must be independent of the activity audited. Raise nonconformities and track them to closure.",
    evidenceRequired: [
      "Audit plan and scope",
      "Audit report with findings and evidence sampled",
      "Auditor independence confirmation",
      "Nonconformities raised, with corrective actions and closure"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["clause:9.2"],
      iso9001: ["9.2"],
      soc2: ["CC4.1"]
    }
  },

  riskAssessmentReview: {
    id: "riskAssessmentReview",
    title: "Information security risk assessment and treatment review",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 14,
    owner: "Information Security Manager",
    approver: "Managing Director",
    documentClaim:
      "The risk assessment is reviewed at planned intervals and when significant changes occur.",
    whatIsRequired:
      "Re-evaluate the risk register against the current environment - including new systems, new jurisdictions and changes in the threat landscape. Update likelihood, impact and treatment decisions, and refresh the Statement of Applicability where control applicability has changed.",
    evidenceRequired: [
      "Updated risk register with revised scoring and rationale",
      "Risk treatment plan with owners and target dates",
      "Statement of Applicability reviewed and re-approved",
      "Risk acceptance decisions signed by the risk owner"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["clause:6.1", "clause:8.2", "clause:8.3"],
      iso9001: ["6.1"],
      soc2: ["CC3.1", "CC3.2", "CC3.4"]
    }
  },

  /* ---------- operational obligations auditors reliably sample ---------- */
  backupRestoreTest: {
    id: "backupRestoreTest",
    title: "Backup restoration test",
    cadence: "quarterly",
    leadDays: 14,
    escalateAfterDays: 14,
    owner: "IT Operations",
    approver: "Information Security Manager",
    documentClaim:
      "Backups are tested by performing restorations at planned intervals to confirm they are usable.",
    whatIsRequired:
      "Restore a real backup and verify the data is complete and usable. A backup job reporting success is NOT evidence of a working backup - only a restoration is.",
    evidenceRequired: [
      "Restoration record: what was restored, when, by whom",
      "Verification that restored data was complete and usable",
      "Any issues found and remediation"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["8.13", "5.29", "5.30"],
      iso9001: ["7.5"],
      soc2: ["A1.2", "A1.3"]
    }
  },

  businessContinuityTest: {
    id: "businessContinuityTest",
    title: "Business continuity and disaster recovery exercise",
    cadence: "annual",
    leadDays: 45,
    escalateAfterDays: 21,
    owner: "IT Manager",
    approver: "Managing Director",
    documentClaim:
      "Business continuity arrangements are exercised at least annually and the plans updated with the lessons learned.",
    whatIsRequired:
      "Run the continuity exercise against a realistic scenario. Record what worked, what did not, and update the plans accordingly.",
    evidenceRequired: [
      "Exercise scenario and scope",
      "Participants and date",
      "Findings, including failures and gaps",
      "Plan updates made as a result"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["5.29", "5.30", "8.14"],
      iso9001: ["6.1"],
      soc2: ["A1.2", "A1.3", "CC7.5"]
    }
  },

  securityAwarenessTraining: {
    id: "securityAwarenessTraining",
    title: "Security awareness training and phishing simulation",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 21,
    owner: "IT Operations",
    approver: "Information Security Manager",
    documentClaim:
      "All personnel receive information security awareness training on induction and at least annually thereafter.",
    whatIsRequired:
      "Deliver training to all staff, including new joiners in the period, and record completion. Note that competence must be demonstrable, not merely offered.",
    evidenceRequired: [
      "Completion records per individual, with dates",
      "Training content or syllabus",
      "Follow-up for non-completers",
      "Phishing simulation results, if run"
    ],
    supportedBy: ["entraUsers"],
    controls: {
      iso27001: ["6.3", "clause:7.2", "clause:7.3"],
      iso9001: ["7.2", "7.3"],
      soc2: ["CC1.4", "CC2.2"]
    }
  },

  supplierReview: {
    id: "supplierReview",
    title: "Supplier and third-party security review",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 21,
    owner: "IT Manager",
    approver: "Information Security Manager",
    documentClaim:
      "Suppliers with access to information or systems are assessed on onboarding and reviewed at least annually.",
    whatIsRequired:
      "Review each supplier's security posture, contractual protections and data processing terms. For SOC 2, obtain and review each critical supplier's own SOC report and record any complementary user entity controls you must operate.",
    evidenceRequired: [
      "Supplier register with criticality and last review date",
      "Evidence of assessment: questionnaire, certification or SOC report",
      "Data processing agreements in place where personal data is involved",
      "Actions raised for suppliers falling short"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["5.19", "5.20", "5.21", "5.22", "5.23"],
      iso9001: ["8.4"],
      soc2: ["CC9.2"]
    }
  },

  vulnerabilityAssessment: {
    id: "vulnerabilityAssessment",
    title: "Technical vulnerability assessment / penetration test",
    cadence: "annual",
    leadDays: 45,
    escalateAfterDays: 21,
    owner: "Information Security Manager",
    approver: "Managing Director",
    documentClaim:
      "Technical vulnerabilities are identified through assessment at least annually, and findings are remediated on a risk basis.",
    whatIsRequired:
      "Commission or perform an assessment of the in-scope estate. Track findings to closure with risk-based target dates, and formally accept anything not being fixed.",
    evidenceRequired: [
      "Assessment report with scope and methodology",
      "Findings register with severity and remediation status",
      "Evidence of retest for closed findings",
      "Formal risk acceptance for anything not remediated"
    ],
    supportedBy: ["azureResources"],
    controls: {
      iso27001: ["8.8", "8.29", "8.31"],
      iso9001: [],
      soc2: ["CC4.1", "CC7.1"]
    }
  },

  policyReview: {
    id: "policyReview",
    title: "Policy set review and re-approval",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 21,
    owner: "Information Security Manager",
    approver: "Managing Director",
    documentClaim:
      "Policies are reviewed at planned intervals and when significant changes occur, and are re-approved by management.",
    whatIsRequired:
      "Review every policy for continued accuracy against how the organisation actually operates. Re-approve, version and communicate. A policy describing controls you no longer operate is a nonconformity, not a formality.",
    evidenceRequired: [
      "Review record per policy with reviewer and date",
      "Approval record",
      "Version history",
      "Evidence the current versions were communicated to staff"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["5.1", "5.36", "clause:7.5"],
      iso9001: ["7.5"],
      soc2: ["CC1.1", "CC2.2", "CC5.3"]
    }
  },

  incidentReview: {
    id: "incidentReview",
    title: "Security incident review and lessons learned",
    cadence: "quarterly",
    leadDays: 7,
    escalateAfterDays: 14,
    owner: "Information Security Manager",
    approver: "Managing Director",
    documentClaim:
      "Information security incidents are recorded, investigated, and the knowledge gained is used to strengthen controls.",
    whatIsRequired:
      "Review incidents raised in the period, including near misses. Confirm each was handled per the procedure and record the lessons applied. If there were no incidents, record that as the finding - an empty log with no review is a gap.",
    evidenceRequired: [
      "Incident log for the period",
      "Investigation records for significant incidents",
      "Lessons learned and control changes made",
      "Confirmation of any regulatory notification decisions"
    ],
    supportedBy: ["signInRisk"],
    controls: {
      iso27001: ["5.24", "5.25", "5.26", "5.27", "5.28", "6.8"],
      iso9001: ["10.2"],
      soc2: ["CC7.3", "CC7.4", "CC7.5"]
    }
  },

  assetInventoryReview: {
    id: "assetInventoryReview",
    title: "Information asset inventory review",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 21,
    owner: "IT Operations",
    approver: "Information Security Manager",
    documentClaim:
      "An inventory of information and associated assets is maintained, owned and reviewed.",
    whatIsRequired:
      "Reconcile the asset register against reality, including cloud resources and SaaS. Confirm every asset has a named owner and a classification.",
    evidenceRequired: [
      "Updated asset register with owners and classification",
      "Reconciliation notes: additions, disposals, changes",
      "Evidence that disposed assets were securely handled"
    ],
    supportedBy: ["azureResources", "intuneCompliance"],
    controls: {
      iso27001: ["5.9", "5.10", "5.11", "5.12", "8.10"],
      iso9001: ["7.1", "8.5"],
      soc2: ["CC6.1", "CC6.5"]
    }
  },

  legalRegisterReview: {
    id: "legalRegisterReview",
    title: "Legal, regulatory and contractual requirements review",
    cadence: "annual",
    leadDays: 30,
    escalateAfterDays: 21,
    owner: "IT Manager",
    approver: "Managing Director",
    documentClaim:
      "Applicable legal, statutory, regulatory and contractual requirements are identified, documented and kept current.",
    whatIsRequired:
      "Review the legal register against the current operating footprint. Expansion into new countries changes applicable privacy law and must be reflected here.",
    evidenceRequired: [
      "Updated legal and regulatory register",
      "Assessment of new obligations arising from changes in operating territory",
      "Evidence of compliance for each obligation, or an action to achieve it"
    ],
    supportedBy: [],
    controls: {
      iso27001: ["5.31", "5.32", "5.33", "5.34", "5.36"],
      iso9001: ["4.2"],
      soc2: ["CC2.3", "CC9.1"]
    }
  }
};

const CADENCE_DAYS = { weekly: 7, monthly: 31, quarterly: 92, "semi-annual": 183, annual: 366 };

/**
 * Days until (positive) or since (negative) the next due date.
 * Returns null when nothing has ever been recorded, because "days overdue" is
 * not a meaningful quantity for a review that has no baseline.
 */
function daysUntilDue(obligation, lastCompletedIso, now = Date.now()) {
  if (!lastCompletedIso) return null;
  const period = CADENCE_DAYS[obligation.cadence] || 366;
  const due = Date.parse(lastCompletedIso) + period * 86400000;
  return Math.round((due - now) / 86400000);
}

/**
 * BASELINE | DUE_SOON | OVERDUE | ESCALATED | OK
 *
 * BASELINE is deliberately distinct from ESCALATED. On day one nothing has been
 * recorded, and calling fifteen never-yet-performed reviews "escalated" is both
 * untrue and the fastest way to teach people that these emails mean nothing.
 * BASELINE says what is actually true: this needs doing once to start the cycle.
 */
function statusOf(obligation, lastCompletedIso, now = Date.now()) {
  if (!lastCompletedIso) return "BASELINE";
  const d = daysUntilDue(obligation, lastCompletedIso, now);
  if (d < -(obligation.escalateAfterDays || 14)) return "ESCALATED";
  if (d < 0) return "OVERDUE";
  if (d <= (obligation.leadDays || 14)) return "DUE_SOON";
  return "OK";
}

const NEEDS_ACTION = ["BASELINE", "DUE_SOON", "OVERDUE", "ESCALATED"];

/**
 * Documents making a claim that is not currently supported by a completed
 * obligation. This is the guard that keeps a polished document set honest: a
 * claim with no baseline is just as unsupported as one that has lapsed, and an
 * auditor will treat it the same way.
 */
function unsupportedClaims(completionsById) {
  return Object.values(OBLIGATIONS)
    .map(o => ({ o, status: statusOf(o, completionsById[o.id]) }))
    .filter(x => x.status === "BASELINE" || x.status === "OVERDUE" || x.status === "ESCALATED")
    .map(x => ({
      obligation: x.o.id,
      claim: x.o.documentClaim,
      status: x.status,
      owner: x.o.owner
    }));
}

module.exports = {
  OBLIGATIONS,
  CADENCE_DAYS,
  NEEDS_ACTION,
  daysUntilDue,
  statusOf,
  unsupportedClaims
};
