/**
 * SOC 2 — AICPA Trust Services Criteria (2017, with 2022 points of focus).
 *
 * Criteria references and short titles are factual identifiers; every `intent`
 * is GagaMuller's own wording. No AICPA text is reproduced.
 *
 * WHAT MAKES SOC 2 DIFFERENT FROM ISO 27001 HERE
 * ISO 27001 certifies that a management system exists and works. SOC 2 Type II
 * requires an auditor to test that each control OPERATED THROUGHOUT a defined
 * observation window - typically 3 to 12 months. That evidence cannot be created
 * retrospectively.
 *
 * This is the single most important scheduling fact in the whole programme: the
 * date automated collection starts is the earliest date a Type II window can
 * open. Documents can be written in a week; an observation window cannot be
 * compressed at all.
 *
 * Type I, by contrast, is a point-in-time opinion on design and can be obtained
 * much sooner - which is why it is usually the right first step.
 *
 * Only the Security category (Common Criteria) is required. Availability and
 * Confidentiality are included here because they are commonly requested by
 * enterprise customers and are cheap to add given the controls already in place.
 * Processing Integrity and Privacy are out of scope by default.
 */

const CATEGORIES = {
  CC: { name: 'Common Criteria (Security)', required: true, inScope: true },
  A: { name: 'Availability', required: false, inScope: true },
  C: { name: 'Confidentiality', required: false, inScope: true },
  PI: { name: 'Processing Integrity', required: false, inScope: false, justification: 'GagaMuller does not process transactions on behalf of customers where completeness and accuracy of processing is the service commitment.' },
  P: { name: 'Privacy', required: false, inScope: false, justification: 'Personal data obligations are addressed under GDPR through the ISO 27001 management system rather than a SOC 2 Privacy opinion. Reassess if a customer contractually requires it.' }
};

const CRITERIA = {
  /* CC1 — Control Environment */
  'CC1.1': { category: 'CC', group: 'Control Environment', intent: 'Commitment to integrity and ethical values is demonstrated through the code of conduct and disciplinary process.' },
  'CC1.2': { category: 'CC', group: 'Control Environment', intent: 'Management oversight is exercised independently through the management review.' },
  'CC1.3': { category: 'CC', group: 'Control Environment', intent: 'Reporting lines, authorities and responsibilities are established and documented.' },
  'CC1.4': { category: 'CC', group: 'Control Environment', intent: 'Competent individuals are attracted, developed and retained; competence is evidenced by training records.' },
  'CC1.5': { category: 'CC', group: 'Control Environment', intent: 'Individuals are held accountable for their control responsibilities, with named owners on every obligation.' },

  /* CC2 — Communication and Information */
  'CC2.1': { category: 'CC', group: 'Communication and Information', intent: 'Relevant, quality information is obtained and used to support control operation. Automated evidence collection provides it.' },
  'CC2.2': { category: 'CC', group: 'Communication and Information', intent: 'Internal control information, including policies and responsibilities, is communicated to personnel.' },
  'CC2.3': { category: 'CC', group: 'Communication and Information', intent: 'Relevant information is communicated to external parties including customers and suppliers.' },

  /* CC3 — Risk Assessment */
  'CC3.1': { category: 'CC', group: 'Risk Assessment', intent: 'Objectives are specified with sufficient clarity to identify risks against them.' },
  'CC3.2': { category: 'CC', group: 'Risk Assessment', intent: 'Risks to objectives are identified and analysed as a basis for treatment.' },
  'CC3.3': { category: 'CC', group: 'Risk Assessment', intent: 'The potential for fraud is considered in assessing risk.' },
  'CC3.4': { category: 'CC', group: 'Risk Assessment', intent: 'Changes that could significantly affect the control system are identified and assessed.' },

  /* CC4 — Monitoring Activities */
  'CC4.1': { category: 'CC', group: 'Monitoring Activities', intent: 'Ongoing and separate evaluations confirm controls are present and functioning. Scheduled collection is the ongoing evaluation; internal audit is the separate one.' },
  'CC4.2': { category: 'CC', group: 'Monitoring Activities', intent: 'Control deficiencies are evaluated and communicated to those responsible for corrective action.' },

  /* CC5 — Control Activities */
  'CC5.1': { category: 'CC', group: 'Control Activities', intent: 'Control activities are selected and developed to mitigate risks to acceptable levels.' },
  'CC5.2': { category: 'CC', group: 'Control Activities', intent: 'General technology controls are selected and developed to support objectives.' },
  'CC5.3': { category: 'CC', group: 'Control Activities', intent: 'Control activities are deployed through documented policies and procedures.' },

  /* CC6 — Logical and Physical Access */
  'CC6.1': { category: 'CC', group: 'Logical and Physical Access', intent: 'Logical access security protects against threats from outside the system boundary; enforced by Entra ID and Conditional Access, collected automatically.' },
  'CC6.2': { category: 'CC', group: 'Logical and Physical Access', intent: 'Registration and authorisation of new users occurs before access is granted, and access is removed on leaving.' },
  'CC6.3': { category: 'CC', group: 'Logical and Physical Access', intent: 'Access to data and functions is authorised, modified and removed based on roles and least privilege, and reviewed quarterly.' },
  'CC6.4': { category: 'CC', group: 'Logical and Physical Access', intent: 'Physical access to facilities is restricted; inherited from the office provider and Microsoft data centres.' },
  'CC6.5': { category: 'CC', group: 'Logical and Physical Access', intent: 'Data and software are rendered unreadable when physical assets are disposed of.' },
  'CC6.6': { category: 'CC', group: 'Logical and Physical Access', intent: 'Security measures protect against threats from outside the system boundary, including MFA and TLS enforcement.' },
  'CC6.7': { category: 'CC', group: 'Logical and Physical Access', intent: 'Information transmission and removal is restricted to authorised users and protected in transit.' },
  'CC6.8': { category: 'CC', group: 'Logical and Physical Access', intent: 'Controls prevent or detect unauthorised or malicious software.' },

  /* CC7 — System Operations */
  'CC7.1': { category: 'CC', group: 'System Operations', intent: 'Configuration standards are defined and deviations are detected, supported by infrastructure as code and scheduled configuration collection.' },
  'CC7.2': { category: 'CC', group: 'System Operations', intent: 'System components are monitored for anomalies indicating malicious acts or errors.' },
  'CC7.3': { category: 'CC', group: 'System Operations', intent: 'Security events are evaluated to determine whether they represent an incident.' },
  'CC7.4': { category: 'CC', group: 'System Operations', intent: 'Identified incidents are responded to, contained, remediated and communicated.' },
  'CC7.5': { category: 'CC', group: 'System Operations', intent: 'Recovery from identified incidents is performed and lessons applied.' },

  /* CC8 — Change Management */
  'CC8.1': { category: 'CC', group: 'Change Management', intent: 'Changes to infrastructure, data, software and procedures are authorised, designed, tested and approved before implementation.' },

  /* CC9 — Risk Mitigation */
  'CC9.1': { category: 'CC', group: 'Risk Mitigation', intent: 'Risk mitigation activities, including business disruption planning, are identified and implemented.' },
  'CC9.2': { category: 'CC', group: 'Risk Mitigation', intent: 'Risks arising from vendors and business partners are assessed and managed.' },

  /* A — Availability */
  'A1.1': { category: 'A', group: 'Availability', intent: 'Capacity is monitored and managed to meet availability commitments.' },
  'A1.2': { category: 'A', group: 'Availability', intent: 'Backup, recovery and environmental protections are implemented and tested.' },
  'A1.3': { category: 'A', group: 'Availability', intent: 'Recovery procedures are tested to confirm they meet the availability commitment.' },

  /* C — Confidentiality */
  'C1.1': { category: 'C', group: 'Confidentiality', intent: 'Information designated confidential is identified and protected through classification and access control.' },
  'C1.2': { category: 'C', group: 'Confidentiality', intent: 'Confidential information is disposed of securely when no longer required.' }
};

for (const [id, c] of Object.entries(CRITERIA)) c.id = id;

const inScopeCriteria = Object.values(CRITERIA).filter(c => CATEGORIES[c.category].inScope);

/**
 * Observation-window planning. `earliestTypeII` is the date a Type II report
 * could first cover, given when collection actually started - not when the
 * documents were written.
 */
function windowPlan(collectionStartedIso, months = 3, now = Date.now()) {
  if (!collectionStartedIso) {
    return { started: null, earliestTypeII: null, note: 'Automated collection has not started. No Type II window is open.' };
  }
  const start = new Date(collectionStartedIso);
  const end = new Date(start);
  end.setMonth(end.getMonth() + months);
  const daysRemaining = Math.ceil((end - now) / 86400000);
  return {
    started: start.toISOString().slice(0, 10),
    windowMonths: months,
    earliestTypeII: end.toISOString().slice(0, 10),
    daysRemaining: Math.max(0, daysRemaining),
    complete: daysRemaining <= 0,
    note: daysRemaining > 0
      ? `A ${months}-month Type II window closes in ${daysRemaining} days. It cannot be shortened or backdated.`
      : `A ${months}-month observation window is complete. Type II fieldwork can be scheduled.`
  };
}

module.exports = {
  standard: 'SOC 2 (AICPA Trust Services Criteria)',
  CATEGORIES,
  CRITERIA,
  total: Object.keys(CRITERIA).length,
  inScopeTotal: inScopeCriteria.length,
  windowPlan
};
