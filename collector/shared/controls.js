/**
 * Evidence definitions: what we collect, how often, and which controls each
 * artefact satisfies across all three frameworks.
 *
 * This mapping is the difference between a data dump and audit evidence. An
 * auditor does not ask "do you have a CSV of your users" - they ask "show me
 * that access is reviewed and privileged access is controlled, and prove it was
 * true on a date". Each collector below therefore declares:
 *
 *   - the controls it satisfies in ISO/IEC 27001:2022, ISO 9001:2015 and SOC 2
 *   - a cadence, so a missed collection is visibly overdue
 *   - a retention period
 *
 * One collection run can satisfy controls in several frameworks at once, which
 * is why multi-framework compliance is far cheaper than three separate efforts.
 */

const COLLECTORS = {
  entraUsers: {
    id: "entraUsers",
    title: "Entra ID user inventory and account status",
    description:
      "All member accounts with enabled/disabled state, creation date and last interactive sign-in. Evidences joiners/movers/leavers and dormant-account review.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.15", "5.16", "5.17", "5.18", "8.2"],
      iso9001: ["7.1.2"],
      soc2: ["CC6.1", "CC6.2", "CC6.3"]
    }
  },

  entraMfa: {
    id: "entraMfa",
    title: "Multifactor authentication registration state",
    description:
      "Per-user MFA and passwordless registration detail. Evidences that strong authentication is enforced, not merely configured.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.15", "5.16", "5.17", "8.5"],
      iso9001: [],
      soc2: ["CC6.1", "CC6.6"]
    }
  },

  entraPrivilegedRoles: {
    id: "entraPrivilegedRoles",
    title: "Privileged directory role membership",
    description:
      "Members of every active directory role. Evidences least privilege and periodic review of administrative access.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.15", "5.18", "8.2"],
      iso9001: ["5.3"],
      soc2: ["CC6.1", "CC6.3"]
    }
  },

  conditionalAccess: {
    id: "conditionalAccess",
    title: "Conditional Access policy configuration",
    description:
      "Full CA policy set including state, assignments, conditions, grant controls and exclusions. Evidences enforced access control and records standing exemptions.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.15", "5.16", "8.2", "8.3", "8.5"],
      iso9001: [],
      soc2: ["CC6.1", "CC6.6", "CC6.7"]
    }
  },

  intuneCompliance: {
    id: "intuneCompliance",
    title: "Managed device compliance state",
    description:
      "Enrolled devices with compliance state, OS version and last check-in. Evidences endpoint control and patch currency.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.9", "5.10", "8.1", "8.7", "8.8", "8.9"],
      iso9001: ["7.1.3"],
      soc2: ["CC6.7", "CC6.8", "CC7.1"]
    }
  },

  signInRisk: {
    id: "signInRisk",
    title: "Risky sign-in and authentication failure summary",
    description:
      "Aggregated risky sign-ins and failure patterns over the period. Evidences monitoring and detection of anomalous access.",
    cadence: "weekly",
    retentionDays: 365,
    controls: {
      iso27001: ["5.7", "8.15", "8.16"],
      iso9001: ["9.1"],
      soc2: ["CC7.2", "CC7.3"]
    }
  },

  azureResources: {
    id: "azureResources",
    title: "Azure resource inventory and public exposure",
    description:
      "Resources by type with public-access posture, TLS settings and custom domains. Evidences asset management and secure configuration.",
    cadence: "monthly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.9", "8.1", "8.9", "8.20", "8.21"],
      iso9001: ["7.1.3"],
      soc2: ["CC6.1", "CC6.6", "CC7.1"]
    }
  },

  secretExpiry: {
    id: "secretExpiry",
    title: "Application credential and certificate expiry",
    description:
      "App registration secrets and certificates with expiry dates. Evidences credential lifecycle management and prevents avoidable outages.",
    cadence: "weekly",
    retentionDays: 1095,
    controls: {
      iso27001: ["5.16", "5.17", "8.24"],
      iso9001: [],
      soc2: ["CC6.1"]
    }
  },

  documentRegister: {
    id: "documentRegister",
    title: "Controlled document register",
    description:
      "Every item in the ISMS Library with its version label, approval status, control level and clause mapping, as recorded at the time of collection. Evidences that documented information is identified, versioned, approved and current - the Clause 7.5 controls whose evidence is the register itself rather than any one document.",
    /* Daily. The library changes rarely, but the value is in being able to
       answer "what was approved on this date" for any date an auditor picks,
       and a weekly snapshot leaves six days of that question unanswerable. */
    cadence: "daily",
    retentionDays: 2555,
    controls: {
      iso27001: ["5.37", "7.5.1", "7.5.2", "7.5.3"],
      iso9001: ["7.5.1", "7.5.2", "7.5.3"],
      soc2: ["CC2.2", "CC5.3"]
    }
  }
};

/** Cadence in days, used to decide whether a control's evidence is overdue. */
const CADENCE_DAYS = { daily: 1, weekly: 7, monthly: 31, quarterly: 92, annual: 366 };

/** Every control referenced by any collector, per framework. */
function coveredControls(framework) {
  const set = new Set();
  for (const c of Object.values(COLLECTORS)) {
    for (const id of c.controls[framework] || []) set.add(id);
  }
  return [...set].sort();
}

/** Which collectors provide evidence for a given control. */
function collectorsForControl(framework, controlId) {
  return Object.values(COLLECTORS).filter(c =>
    (c.controls[framework] || []).includes(controlId)
  );
}

module.exports = { COLLECTORS, CADENCE_DAYS, coveredControls, collectorsForControl };
