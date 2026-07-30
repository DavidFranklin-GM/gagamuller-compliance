/**
 * ISO/IEC 27001:2022 — clauses 4-10 and the 93 Annex A controls.
 *
 * COPYRIGHT NOTE, AND WHY THIS FILE READS THE WAY IT DOES
 * The text of ISO/IEC 27001:2022 is copyrighted by ISO. Control *identifiers*
 * and *titles* are factual references and are used here as such. Everything in
 * `intent` is GagaMuller's own description of what we do, written from scratch.
 * Nothing in this file reproduces the standard's control text, guidance or
 * requirements, and the generated document set must not either. A certification
 * body wants to read how we implement a control, not the standard read back to
 * them - so this is also the more useful document.
 *
 * `applicable` and `justification` feed the Statement of Applicability directly.
 * An exclusion needs a reason an auditor will accept; "not applicable" on its
 * own is a finding.
 */

const THEMES = {
  organizational: 'A.5 Organizational controls',
  people: 'A.6 People controls',
  physical: 'A.7 Physical controls',
  technological: 'A.8 Technological controls'
};

/* Management system clauses. These are audited as requirements, not controls,
   and are the most common source of major nonconformities - a strong Annex A
   position does not compensate for a weak clause 9 or 10. */
const CLAUSES = {
  '4.1': { title: 'Understanding the organisation and its context', intent: 'Internal and external issues affecting the ISMS are identified and reviewed.' },
  '4.2': { title: 'Needs and expectations of interested parties', intent: 'Customers, regulators, employees and suppliers are identified with their information security requirements.' },
  '4.3': { title: 'Scope of the information security management system', intent: 'The ISMS scope is documented, covering the Azure-hosted application estate, the Microsoft 365 tenant and all employees across all operating countries.' },
  '4.4': { title: 'Information security management system', intent: 'The ISMS and its processes are established, maintained and continually improved.' },
  '5.1': { title: 'Leadership and commitment', intent: 'Top management demonstrates commitment through the management review, resourcing and the approved policy set.' },
  '5.2': { title: 'Policy', intent: 'An information security policy is established, approved by management and communicated.' },
  '5.3': { title: 'Roles, responsibilities and authorities', intent: 'ISMS roles are assigned and documented, including the owners recorded against each obligation in this platform.' },
  '6.1': { title: 'Actions to address risks and opportunities', intent: 'Risks and opportunities are determined, assessed and treated through the risk assessment process.' },
  '6.2': { title: 'Information security objectives and planning', intent: 'Measurable security objectives are set and monitored.' },
  '6.3': { title: 'Planning of changes', intent: 'Changes to the ISMS are planned rather than made ad hoc.' },
  '7.1': { title: 'Resources', intent: 'Resources needed for the ISMS are determined and provided.' },
  '7.2': { title: 'Competence', intent: 'Competence requirements are defined and met through training and records.' },
  '7.3': { title: 'Awareness', intent: 'Personnel are aware of the policy, their contribution and the implications of nonconformity.' },
  '7.4': { title: 'Communication', intent: 'Internal and external security communications are defined.' },
  '7.5': { title: 'Documented information', intent: 'Documented information is controlled, versioned and available where needed. This platform is the system of record for evidence.' },
  '8.1': { title: 'Operational planning and control', intent: 'Processes needed to meet security requirements are planned, implemented and controlled.' },
  '8.2': { title: 'Information security risk assessment', intent: 'Risk assessments are performed at planned intervals and on significant change.' },
  '8.3': { title: 'Information security risk treatment', intent: 'The risk treatment plan is implemented and its results retained.' },
  '9.1': { title: 'Monitoring, measurement, analysis and evaluation', intent: 'Control performance is monitored. Automated collection in this platform provides the measurement data.' },
  '9.2': { title: 'Internal audit', intent: 'Internal audits are conducted at planned intervals by auditors independent of the area audited.' },
  '9.3': { title: 'Management review', intent: 'Top management reviews the ISMS at planned intervals, at least annually.' },
  '10.1': { title: 'Continual improvement', intent: 'The ISMS is continually improved in suitability, adequacy and effectiveness.' },
  '10.2': { title: 'Nonconformity and corrective action', intent: 'Nonconformities are recorded, corrected and their root causes addressed.' }
};

/**
 * The 93 Annex A controls. `applicable: false` requires a `justification`.
 *
 * Physical controls are largely inherited: GagaMuller operates from serviced
 * offices with a distributed workforce, and all production systems run in Azure
 * regions. Inherited is NOT the same as excluded - the control still applies,
 * we simply rely on another party's implementation and must evidence that
 * reliance. Only genuinely irrelevant controls are marked inapplicable.
 */
const ANNEX_A = {
  /* ---------- A.5 Organizational (37) ---------- */
  '5.1':  { title: 'Policies for information security', theme: 'organizational', intent: 'A policy set is defined, approved by management, published and reviewed at planned intervals.' },
  '5.2':  { title: 'Information security roles and responsibilities', theme: 'organizational', intent: 'Security responsibilities are allocated to named roles and recorded against every obligation in this platform.' },
  '5.3':  { title: 'Segregation of duties', theme: 'organizational', intent: 'Conflicting duties are separated; attestations require an approver distinct from the person performing the review.' },
  '5.4':  { title: 'Management responsibilities', theme: 'organizational', intent: 'Management requires all personnel to apply security in line with the policy set.' },
  '5.5':  { title: 'Contact with authorities', theme: 'organizational', intent: 'Contacts with relevant authorities, including data protection supervisory authorities, are maintained.' },
  '5.6':  { title: 'Contact with special interest groups', theme: 'organizational', intent: 'Contact is maintained with security forums and vendor advisory channels.' },
  '5.7':  { title: 'Threat intelligence', theme: 'organizational', intent: 'Threat information is collected and analysed, including Microsoft Defender and Entra risk signals.' },
  '5.8':  { title: 'Information security in project management', theme: 'organizational', intent: 'Security requirements are addressed in project and change planning.' },
  '5.9':  { title: 'Inventory of information and other associated assets', theme: 'organizational', intent: 'An inventory of information assets, applications and cloud resources is maintained and owned. Azure resources are collected automatically.' },
  '5.10': { title: 'Acceptable use of information and other associated assets', theme: 'organizational', intent: 'Acceptable use rules are documented and accepted by personnel.' },
  '5.11': { title: 'Return of assets', theme: 'organizational', intent: 'Assets are returned on termination or change of employment.' },
  '5.12': { title: 'Classification of information', theme: 'organizational', intent: 'Information is classified according to confidentiality, integrity and availability needs.' },
  '5.13': { title: 'Labelling of information', theme: 'organizational', intent: 'Labelling follows the classification scheme, applied through Microsoft Purview sensitivity labels.' },
  '5.14': { title: 'Information transfer', theme: 'organizational', intent: 'Transfer rules cover electronic, physical and verbal transfer, with encryption in transit enforced.' },
  '5.15': { title: 'Access control', theme: 'organizational', intent: 'Access is granted on business need and least privilege, enforced by Entra ID groups and Conditional Access.' },
  '5.16': { title: 'Identity management', theme: 'organizational', intent: 'Identities are managed through their full lifecycle in Entra ID; the user inventory is collected automatically.' },
  '5.17': { title: 'Authentication information', theme: 'organizational', intent: 'Authentication uses phishing-resistant and multi-factor methods; registration state is collected automatically.' },
  '5.18': { title: 'Access rights', theme: 'organizational', intent: 'Access rights are provisioned, reviewed quarterly and revoked on leaving.' },
  '5.19': { title: 'Information security in supplier relationships', theme: 'organizational', intent: 'Security requirements are agreed with suppliers who process our information.' },
  '5.20': { title: 'Addressing information security within supplier agreements', theme: 'organizational', intent: 'Agreements state security, confidentiality and incident obligations.' },
  '5.21': { title: 'Managing information security in the ICT supply chain', theme: 'organizational', intent: 'ICT supply chain risk is assessed, including dependency and component provenance in our applications.' },
  '5.22': { title: 'Monitoring, review and change management of supplier services', theme: 'organizational', intent: 'Supplier service delivery is reviewed at least annually.' },
  '5.23': { title: 'Information security for use of cloud services', theme: 'organizational', intent: 'Cloud services are assessed before adoption; Azure configuration is collected as evidence on a schedule.' },
  '5.24': { title: 'Information security incident management planning and preparation', theme: 'organizational', intent: 'Incident roles, processes and escalation paths are defined in advance.' },
  '5.25': { title: 'Assessment and decision on information security events', theme: 'organizational', intent: 'Events are assessed and classified to decide whether they are incidents.' },
  '5.26': { title: 'Response to information security incidents', theme: 'organizational', intent: 'Incidents are responded to according to documented procedures.' },
  '5.27': { title: 'Learning from information security incidents', theme: 'organizational', intent: 'Incidents are reviewed quarterly and the knowledge used to strengthen controls.' },
  '5.28': { title: 'Collection of evidence', theme: 'organizational', intent: 'Evidence is collected and preserved with integrity. This platform hashes every artefact and stores it under an immutability policy.' },
  '5.29': { title: 'Information security during disruption', theme: 'organizational', intent: 'Security is maintained during disruption, not suspended for expediency.' },
  '5.30': { title: 'ICT readiness for business continuity', theme: 'organizational', intent: 'ICT continuity requirements are defined and exercised at least annually.' },
  '5.31': { title: 'Legal, statutory, regulatory and contractual requirements', theme: 'organizational', intent: 'Applicable requirements, including GDPR across our operating countries, are identified and kept current.' },
  '5.32': { title: 'Intellectual property rights', theme: 'organizational', intent: 'IP and licensing obligations, including open-source licence obligations in our applications, are respected.' },
  '5.33': { title: 'Protection of records', theme: 'organizational', intent: 'Records are protected from loss, destruction and falsification through immutable, versioned storage.' },
  '5.34': { title: 'Privacy and protection of PII', theme: 'organizational', intent: 'PII is identified and protected; data minimisation is applied to what applications publish.' },
  '5.35': { title: 'Independent review of information security', theme: 'organizational', intent: 'Independent review is performed through internal audit and independent penetration testing.' },
  '5.36': { title: 'Compliance with policies, rules and standards for information security', theme: 'organizational', intent: 'Compliance is monitored, with automated configuration collection providing continuous checking.' },
  '5.37': { title: 'Documented operating procedures', theme: 'organizational', intent: 'Operating procedures are documented and available to those who need them.' },

  /* ---------- A.6 People (8) ---------- */
  '6.1': { title: 'Screening', theme: 'people', intent: 'Background verification is carried out before employment, proportionate to the role and lawful in each jurisdiction.' },
  '6.2': { title: 'Terms and conditions of employment', theme: 'people', intent: 'Employment terms state information security responsibilities.' },
  '6.3': { title: 'Information security awareness, education and training', theme: 'people', intent: 'Awareness training is delivered on induction and at least annually, with phishing simulation.' },
  '6.4': { title: 'Disciplinary process', theme: 'people', intent: 'A disciplinary process exists for security policy violations and is communicated.' },
  '6.5': { title: 'Responsibilities after termination or change of employment', theme: 'people', intent: 'Ongoing obligations are defined and communicated on leaving or changing role.' },
  '6.6': { title: 'Confidentiality or non-disclosure agreements', theme: 'people', intent: 'Confidentiality agreements are in place and reviewed.' },
  '6.7': { title: 'Remote working', theme: 'people', intent: 'Remote working security is addressed through device compliance and Conditional Access rather than network location.' },
  '6.8': { title: 'Information security event reporting', theme: 'people', intent: 'Personnel have a defined, low-friction channel to report security events.' },

  /* ---------- A.7 Physical (14) ---------- */
  '7.1':  { title: 'Physical security perimeters', theme: 'physical', intent: 'Physical perimeters are provided by the serviced office operator and by Microsoft for Azure regions. Reliance is evidenced through their certifications.' },
  '7.2':  { title: 'Physical entry', theme: 'physical', intent: 'Entry controls are operated by the office provider; access lists are reviewed.' },
  '7.3':  { title: 'Securing offices, rooms and facilities', theme: 'physical', intent: 'Offices are secured by the building operator. No production systems are hosted on premises.' },
  '7.4':  { title: 'Physical security monitoring', theme: 'physical', intent: 'Monitoring is operated by the office provider and by Microsoft for data centres.' },
  '7.5':  { title: 'Protecting against physical and environmental threats', theme: 'physical', intent: 'Environmental protection is inherited from the office provider and Azure region design.' },
  '7.6':  { title: 'Working in secure areas', theme: 'physical', intent: 'No designated secure areas are operated by GagaMuller; the control is satisfied by the absence of on-premises production facilities and by provider controls.' },
  '7.7':  { title: 'Clear desk and clear screen', theme: 'physical', intent: 'Clear desk and screen requirements apply to all locations including home working; screen lock is enforced by Intune policy.' },
  '7.8':  { title: 'Equipment siting and protection', theme: 'physical', intent: 'End-user equipment protection is addressed through the acceptable use and remote working policies.' },
  '7.9':  { title: 'Security of assets off-premises', theme: 'physical', intent: 'Laptops off-premises are protected by disk encryption, compliance policy and remote wipe.' },
  '7.10': { title: 'Storage media', theme: 'physical', intent: 'Removable media use is restricted by endpoint policy; storage is cloud-based by default.' },
  '7.11': { title: 'Supporting utilities', theme: 'physical', intent: 'Power and cooling resilience is inherited from the office provider and Azure.' },
  '7.12': { title: 'Cabling security', theme: 'physical', intent: 'Cabling is managed by the office provider. No GagaMuller-operated network infrastructure carries production data.' },
  '7.13': { title: 'Equipment maintenance', theme: 'physical', intent: 'End-user device maintenance follows vendor support; no owned production hardware exists.' },
  '7.14': { title: 'Secure disposal or re-use of equipment', theme: 'physical', intent: 'Devices are wiped before disposal or reissue, with certificates of destruction retained where a third party disposes of them.' },

  /* ---------- A.8 Technological (34) ---------- */
  '8.1':  { title: 'User endpoint devices', theme: 'technological', intent: 'Endpoints are enrolled in Intune with compliance policy; state is collected automatically.' },
  '8.2':  { title: 'Privileged access rights', theme: 'technological', intent: 'Privileged roles are restricted, reviewed quarterly and collected automatically from Entra ID.' },
  '8.3':  { title: 'Information access restriction', theme: 'technological', intent: 'Access to information is restricted per the access control policy and enforced at the application gateway.' },
  '8.4':  { title: 'Access to source code', theme: 'technological', intent: 'Repository access is restricted, with branch protection and review required before merge.' },
  '8.5':  { title: 'Secure authentication', theme: 'technological', intent: 'Authentication is centralised in Entra ID with MFA and phishing-resistant methods; registration state is collected automatically.' },
  '8.6':  { title: 'Capacity management', theme: 'technological', intent: 'Capacity is monitored; hosting scales on demand and is reviewed against usage.' },
  '8.7':  { title: 'Protection against malware', theme: 'technological', intent: 'Defender for Endpoint is deployed and its state forms part of device compliance.' },
  '8.8':  { title: 'Management of technical vulnerabilities', theme: 'technological', intent: 'Vulnerabilities are identified through dependency scanning, static analysis and periodic penetration testing, then remediated on a risk basis.' },
  '8.9':  { title: 'Configuration management', theme: 'technological', intent: 'Infrastructure is defined as code and application configuration is version controlled; drift is detectable by comparison with collected evidence.' },
  '8.10': { title: 'Information deletion', theme: 'technological', intent: 'Information is deleted when no longer required, subject to documented retention periods.' },
  '8.11': { title: 'Data masking', theme: 'technological', intent: 'Personal data exposure is minimised in application interfaces and evidence artefacts.' },
  '8.12': { title: 'Data leakage prevention', theme: 'technological', intent: 'DLP policies apply in Microsoft 365; applications are reviewed for unintended data exposure.' },
  '8.13': { title: 'Information backup', theme: 'technological', intent: 'Backups are taken per the backup policy and restoration is tested quarterly.' },
  '8.14': { title: 'Redundancy of information processing facilities', theme: 'technological', intent: 'Redundancy is provided by zone-redundant Azure services in line with availability requirements.' },
  '8.15': { title: 'Logging', theme: 'technological', intent: 'Security-relevant events are logged, including sign-in and audit logs retained in Entra ID and Application Insights.' },
  '8.16': { title: 'Monitoring activities', theme: 'technological', intent: 'Anomalous activity is monitored through Entra ID Protection risk detections, collected automatically.' },
  '8.17': { title: 'Clock synchronization', theme: 'technological', intent: 'Clocks are synchronised by the platform, ensuring log and evidence timestamps are comparable.' },
  '8.18': { title: 'Use of privileged utility programs', theme: 'technological', intent: 'Privileged utilities are restricted by endpoint policy and administrative role.' },
  '8.19': { title: 'Installation of software on operational systems', theme: 'technological', intent: 'Software installation is controlled through Intune; production deployment is via pipeline only.' },
  '8.20': { title: 'Networks security', theme: 'technological', intent: 'Network security is provided by platform controls: TLS enforcement, HTTPS-only, and identity-based rather than network-based access control.' },
  '8.21': { title: 'Security of network services', theme: 'technological', intent: 'Security features of platform network services are identified and enabled.' },
  '8.22': { title: 'Segregation of networks', theme: 'technological', intent: 'Segregation is achieved by tenancy and identity boundaries rather than network segmentation, appropriate to a fully cloud-hosted estate.' },
  '8.23': { title: 'Web filtering', theme: 'technological', intent: 'Access to malicious sites is restricted through Defender for Endpoint web protection.' },
  '8.24': { title: 'Use of cryptography', theme: 'technological', intent: 'A cryptography policy defines TLS 1.2 minimum in transit and platform encryption at rest; keys are managed by Azure.' },
  '8.25': { title: 'Secure development life cycle', theme: 'technological', intent: 'Secure development rules apply across the application estate, with review before merge.' },
  '8.26': { title: 'Application security requirements', theme: 'technological', intent: 'Security requirements are defined for applications, informed by OWASP ASVS.' },
  '8.27': { title: 'Secure system architecture and engineering principles', theme: 'technological', intent: 'Secure design principles are applied, including least privilege and no stored secrets where managed identity is available.' },
  '8.28': { title: 'Secure coding', theme: 'technological', intent: 'Secure coding practices are applied and verified by static analysis in the pipeline.' },
  '8.29': { title: 'Security testing in development and acceptance', theme: 'technological', intent: 'Security testing is performed before release, including dependency and secret scanning.' },
  '8.30': { title: 'Outsourced development', theme: 'technological', intent: 'Where development is outsourced, the same security requirements and review gates apply.' },
  '8.31': { title: 'Separation of development, test and production environments', theme: 'technological', intent: 'Environments are separated, with production deployment gated by pipeline.' },
  '8.32': { title: 'Change management', theme: 'technological', intent: 'Changes follow a documented process with review, approval and traceability to source control.' },
  '8.33': { title: 'Test information', theme: 'technological', intent: 'Production personal data is not used as test data; test data is synthetic or masked.' },
  '8.34': { title: 'Protection of information systems during audit testing', theme: 'technological', intent: 'Audit and assessment activity against live systems is agreed, scoped and authorised in advance.' }
};

/* Default every control to applicable unless explicitly excluded above. An SoA
   that excludes controls needs a justification an auditor will accept; leaving
   the default at "applicable" means an exclusion has to be a deliberate act. */
for (const [id, c] of Object.entries(ANNEX_A)) {
  c.id = id;
  if (c.applicable === undefined) c.applicable = true;
}
for (const [id, c] of Object.entries(CLAUSES)) c.id = id;

const COUNTS = Object.values(ANNEX_A).reduce((a, c) => {
  a[c.theme] = (a[c.theme] || 0) + 1;
  return a;
}, {});

/* ── references ───────────────────────────────────────────────────────────────
 *
 * Fourteen ids exist in both registries and mean different things in each:
 * "7.5" is Annex A 7.5 "Protecting against physical and environmental threats"
 * and Clause 7.5 "Documented information"; "8.2" is "Privileged access rights"
 * and "Information security risk assessment". They are unrelated requirements.
 *
 * So a reference to an ISO 27001 requirement is written one of two ways, and
 * never ambiguously:
 *
 *   '8.2'          Annex A control 8.2
 *   'clause:8.2'   management system clause 8.2
 *
 * Before this existed, a bare id was resolved Annex-A-first in one place and
 * clause-first in another, so the same document reported two different control
 * titles depending on which screen it was read from, and a policy mapped to
 * Annex A 7.1 silently credited Clause 7.1 in the coverage figures. Both
 * readings were defensible, which is precisely why neither was safe.
 */

const CLAUSE_PREFIX = 'clause:';

const isClauseRef = ref => String(ref).startsWith(CLAUSE_PREFIX);

/** @returns {{kind: 'clause'|'annexA', id: string, control: object|null}} */
function resolveRef(ref) {
  const s = String(ref);
  if (isClauseRef(s)) {
    const id = s.slice(CLAUSE_PREFIX.length);
    return { kind: 'clause', id, control: CLAUSES[id] || null };
  }
  return { kind: 'annexA', id: s, control: ANNEX_A[s] || null };
}

/** How the reference is written in a document or a notification. */
const refLabel = ref => {
  const r = resolveRef(ref);
  return r.kind === 'clause' ? `Clause ${r.id}` : `A.${r.id}`;
};

module.exports = {
  standard: 'ISO/IEC 27001:2022',
  THEMES,
  CLAUSES,
  ANNEX_A,
  COUNTS,
  CLAUSE_PREFIX,
  isClauseRef,
  resolveRef,
  refLabel,
  total: Object.keys(ANNEX_A).length
};
