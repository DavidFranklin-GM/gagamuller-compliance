/**
 * The documented management system — the third evidence source.
 *
 * Automated collection proves technical controls. Obligations prove human
 * processes. Neither covers the ~43 Annex A controls whose evidence IS a
 * document: a policy that exists, is approved, is current, and says something
 * specific enough to be audited against.
 *
 * WHAT MAKES A DOCUMENT COUNT AS EVIDENCE HERE
 * Three things, all required:
 *   1. It is approved by a named person on a known date.
 *   2. It is within its review cadence (a policy last approved in 2021 evidences
 *      nothing except a lapsed process).
 *   3. Every claim it makes is backed by a satisfied obligation.
 *
 * That third condition is the important one and the reason `claims` exists. A
 * generated policy is a liability the moment it asserts something nobody does.
 * The generator reads obligation status and will NOT emit an unsupported claim -
 * it degrades the wording or omits the clause instead. The document set can
 * therefore be polished without becoming fiction.
 *
 * `sections` is the outline the generator fills. Body text lives in
 * docs/content.js so this file stays a readable map of what exists and why.
 */

const DOCUMENTS = {
  /* ---------- Tier 1: management system core ---------- */
  informationSecurityPolicy: {
    id: 'informationSecurityPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00018 - Information Security Policy.docx' },
    title: 'Information Security Policy',
    type: 'policy',
    tier: 1,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'The top-level statement of intent, approved by management, from which every other security document derives.',
    claims: ['policyReview', 'managementReview'],
    sections: ['Purpose', 'Scope', 'Policy statements', 'Roles and responsibilities', 'Compliance and exceptions', 'Review'],
    controls: { iso27001: ['5.1', '5.4', '5.36', 'clause:5.2'], iso9001: ['5.2'], soc2: ['CC1.1', 'CC5.1', 'CC5.3'] }
  },

  ismsScope: {
    id: 'ismsScope',
    source: { library: 'ISMS Library', path: '05-Section 4-Context of the Organisation/GML-IT-MN-00002 - ISMS Scope Statement.docx' },
    title: 'ISMS Scope and Context',
    type: 'record',
    tier: 1,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Defines what the management system covers, the internal and external issues affecting it, and the interested parties whose requirements it must meet.',
    claims: ['managementReview', 'riskAssessmentReview'],
    sections: ['Organisational context', 'Internal and external issues', 'Interested parties and their requirements', 'Scope statement', 'Boundaries and interfaces', 'Exclusions'],
    controls: { iso27001: ['clause:4.1', 'clause:4.2', 'clause:4.3', 'clause:4.4'], iso9001: ['4.1', '4.2', '4.3', '4.4'], soc2: ['CC3.1'] }
  },

  rolesAndResponsibilities: {
    id: 'rolesAndResponsibilities',
    source: { library: 'ISMS Library', path: '06-Section 5- Leadership/ISMS_REC_5.3.xlsx' },
    title: 'Security Roles, Responsibilities and Authorities',
    type: 'record',
    tier: 1,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Names who is accountable for what, including segregation of conflicting duties. Auditors test this by interview, so it must reflect reality.',
    claims: ['managementReview'],
    sections: ['Governance structure', 'Role definitions', 'Segregation of duties', 'Delegation and deputies', 'Contact with authorities and special interest groups'],
    controls: { iso27001: ['5.2', '5.3', '5.5', '5.6', 'clause:5.3'], iso9001: ['5.3'], soc2: ['CC1.3', 'CC1.5'] }
  },

  riskMethodology: {
    id: 'riskMethodology',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00012 - Risk Management Procedure.docx' },
    title: 'Risk Assessment and Treatment Methodology',
    type: 'procedure',
    tier: 1,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How risks are identified, analysed, evaluated and treated, including the criteria for accepting risk. Without documented criteria, risk acceptance decisions are unauditable.',
    claims: ['riskAssessmentReview'],
    sections: ['Methodology', 'Risk criteria and appetite', 'Likelihood and impact scales', 'Treatment options', 'Acceptance and residual risk', 'Fraud risk consideration', 'Review triggers'],
    controls: { iso27001: ['clause:6.1', 'clause:8.2', 'clause:8.3'], iso9001: ['6.1'], soc2: ['CC3.1', 'CC3.2', 'CC3.3', 'CC3.4'] }
  },

  objectivesAndPlanning: {
    id: 'objectivesAndPlanning',
    source: { library: 'ISMS Library', path: '07-Section 6-Planning/ISMS_REC_6.2-Objectives.docx' },
    title: 'Security and Quality Objectives',
    type: 'record',
    tier: 1,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Measurable objectives with owners and target dates. "Improve security" is not an objective; a measurable target with a date is.',
    claims: ['managementReview'],
    sections: ['Objectives', 'Measures and targets', 'Owners and timescales', 'Resources', 'Progress against objectives'],
    controls: { iso27001: ['clause:6.2', 'clause:6.3', 'clause:7.1', 'clause:9.1'], iso9001: ['6.2', '6.3', '7.1'], soc2: ['CC2.1', 'CC4.2'] }
  },

  /* ---------- Tier 2: operational policies ---------- */
  accessControlPolicy: {
    id: 'accessControlPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00019 - Access Control Policy.docx' },
    title: 'Access Control Policy',
    type: 'policy',
    tier: 2,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Rules for granting, reviewing and revoking access, including privileged access and source code.',
    claims: ['userAccessReview', 'privilegedAccessReview', 'conditionalAccessExemptionReview'],
    sections: ['Access principles', 'Joiners, movers and leavers', 'Privileged access', 'Authentication requirements', 'Source code access', 'Privileged utilities', 'Access review', 'Exceptions'],
    controls: { iso27001: ['5.15', '5.16', '5.17', '5.18', '8.2', '8.3', '8.4', '8.5', '8.18'], iso9001: [], soc2: ['CC6.1', 'CC6.2', 'CC6.3'] }
  },

  acceptableUsePolicy: {
    id: 'acceptableUsePolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00028 - Acceptable Use Policy.docx' },
    title: 'Acceptable Use and Remote Working Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'What people may and may not do with company information and equipment, including working away from the office.',
    claims: ['securityAwarenessTraining'],
    sections: ['Acceptable use', 'Unacceptable use', 'Remote and home working', 'Clear desk and clear screen', 'Equipment care and off-premises assets', 'Removable media', 'Return of assets', 'Software installation'],
    controls: { iso27001: ['5.10', '5.11', '6.7', '7.7', '7.8', '7.9', '7.10', '8.1', '8.19'], iso9001: [], soc2: ['CC6.7', 'CC6.8'] }
  },

  classificationPolicy: {
    id: 'classificationPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00022 - Information Classification and Handling Policy.docx' },
    title: 'Information Classification and Handling Policy',
    type: 'policy',
    tier: 2,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'The classification scheme and the handling rules that follow from it, including labelling, transfer, masking and deletion.',
    claims: ['assetInventoryReview'],
    sections: ['Classification levels', 'Labelling', 'Handling by classification', 'Information transfer', 'Data masking and minimisation', 'Data leakage prevention', 'Retention and deletion', 'Secure disposal'],
    controls: { iso27001: ['5.12', '5.13', '5.14', '5.33', '8.10', '8.11', '8.12'], iso9001: ['7.5'], soc2: ['C1.1', 'C1.2', 'CC6.5'] }
  },

  assetManagementPolicy: {
    id: 'assetManagementPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00035 - Asset Management Policy.docx' },
    title: 'Asset Management Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How information assets, applications and cloud resources are inventoried, owned and dispositioned.',
    claims: ['assetInventoryReview'],
    sections: ['Asset types and register', 'Ownership', 'Acceptable use reference', 'Lifecycle and disposal', 'Cloud resources'],
    controls: { iso27001: ['5.9', '7.14', '8.9'], iso9001: ['7.1'], soc2: ['CC6.5'] }
  },

  cryptographyPolicy: {
    id: 'cryptographyPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00032 - Cryptographic Controls Policy.docx' },
    title: 'Cryptography Policy',
    type: 'policy',
    tier: 2,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Approved algorithms, minimum TLS versions, and how keys and secrets are managed.',
    claims: ['policyReview'],
    sections: ['Approved algorithms and protocols', 'Encryption in transit', 'Encryption at rest', 'Key and secret management', 'Certificate lifecycle'],
    controls: { iso27001: ['8.24'], iso9001: [], soc2: ['CC6.1', 'CC6.7'] }
  },

  secureDevelopmentPolicy: {
    id: 'secureDevelopmentPolicy',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00011 - Software Development Procedure.docx' },
    title: 'Secure Development and Change Management Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How software is designed, written, reviewed, tested and released — and how changes are authorised.',
    claims: ['vulnerabilityAssessment'],
    sections: ['Secure development lifecycle', 'Security requirements', 'Architecture and design principles', 'Secure coding standards', 'Code review and branch protection', 'Security testing', 'Environment separation', 'Test data', 'Outsourced development', 'Change authorisation and release'],
    controls: { iso27001: ['5.8', '8.25', '8.26', '8.27', '8.28', '8.29', '8.30', '8.31', '8.32', '8.33'], iso9001: ['8.1', '8.2', '8.3', '8.5', '8.6'], soc2: ['CC8.1', 'CC5.2'] }
  },

  vulnerabilityManagementPolicy: {
    id: 'vulnerabilityManagementPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00031 - Technical Vulnerability Management Policy.docx' },
    title: 'Vulnerability and Patch Management Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How vulnerabilities are found, prioritised by risk, and fixed within defined timescales.',
    claims: ['vulnerabilityAssessment'],
    sections: ['Identification sources', 'Risk-based prioritisation', 'Remediation timescales', 'Patching', 'Malware protection', 'Web filtering', 'Exceptions and compensating controls'],
    controls: { iso27001: ['8.7', '8.8', '8.23', '5.7'], iso9001: [], soc2: ['CC6.8', 'CC7.1'] }
  },

  loggingMonitoringPolicy: {
    id: 'loggingMonitoringPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00030 - Logging and Monitoring Policy.docx' },
    title: 'Logging and Monitoring Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'What is logged, for how long, who reviews it, and how anomalies are escalated.',
    claims: ['incidentReview'],
    sections: ['Events logged', 'Retention', 'Clock synchronisation', 'Monitoring and alerting', 'Log protection and access', 'Review responsibilities'],
    controls: { iso27001: ['8.15', '8.16', '8.17', '5.28'], iso9001: ['9.1'], soc2: ['CC7.2', 'CC4.1'] }
  },

  networkSecurityPolicy: {
    id: 'networkSecurityPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00023 - Cloud Security Policy.docx' },
    title: 'Network and Cloud Security Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How the cloud estate is secured. Segregation is by identity and tenancy rather than network zones, and this states that explicitly so an auditor is not left to assume otherwise.',
    claims: ['policyReview'],
    sections: ['Network security principles', 'Identity-based segregation', 'Network services', 'Cloud service adoption and assessment', 'Capacity and redundancy'],
    controls: { iso27001: ['5.23', '8.6', '8.14', '8.20', '8.21', '8.22'], iso9001: [], soc2: ['A1.1', 'CC6.6'] }
  },

  backupPolicy: {
    id: 'backupPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00015 - Backup and Recovery Policy.docx' },
    title: 'Backup and Availability Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'What is backed up, how often, how long it is kept, and how restoration is proven to work.',
    claims: ['backupRestoreTest'],
    sections: ['Scope of backups', 'Frequency and retention', 'Storage and protection', 'Restoration testing', 'Recovery objectives'],
    controls: { iso27001: ['8.13', '8.14'], iso9001: [], soc2: ['A1.2', 'A1.3'] }
  },

  supplierSecurityPolicy: {
    id: 'supplierSecurityPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00020 - Supplier Security Policy.docx' },
    title: 'Supplier and Third-Party Security Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How suppliers are assessed before use and monitored afterwards, including the ICT supply chain.',
    claims: ['supplierReview'],
    sections: ['Supplier categorisation', 'Pre-engagement assessment', 'Contractual security requirements', 'ICT supply chain', 'Ongoing monitoring and review', 'Exit and offboarding'],
    controls: { iso27001: ['5.19', '5.20', '5.21', '5.22'], iso9001: ['8.4'], soc2: ['CC9.2'] }
  },

  hrSecurityPolicy: {
    id: 'hrSecurityPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00034 - People Security Policy.docx' },
    title: 'People Security Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Security through the employment lifecycle: screening, terms, training, discipline and departure.',
    claims: ['securityAwarenessTraining'],
    sections: ['Screening', 'Terms and conditions', 'Confidentiality agreements', 'Awareness and training', 'Competence', 'Disciplinary process', 'Termination and change of role', 'Event reporting'],
    controls: { iso27001: ['6.1', '6.2', '6.3', '6.4', '6.5', '6.6', '6.8', 'clause:7.2', 'clause:7.3'], iso9001: ['7.2', '7.3'], soc2: ['CC1.4', 'CC1.1'] }
  },

  physicalSecurityPolicy: {
    id: 'physicalSecurityPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00029 - Physical Security Policy.docx' },
    title: 'Physical and Environmental Security Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Operations',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Physical security for a distributed workforce with no on-premises production systems. States clearly which controls are inherited from providers and how that reliance is evidenced.',
    claims: ['supplierReview'],
    sections: ['Approach and inherited controls', 'Office perimeter and entry', 'Secure areas', 'Physical monitoring', 'Environmental threats and utilities', 'Cabling', 'Equipment maintenance and disposal', 'Evidence of provider assurance'],
    controls: { iso27001: ['7.1', '7.2', '7.3', '7.4', '7.5', '7.6', '7.11', '7.12', '7.13'], iso9001: ['7.1'], soc2: ['CC6.4'] }
  },

  incidentResponsePlan: {
    id: 'incidentResponsePlan',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00002 - Incident Management Procedure.docx' },
    title: 'Information Security Incident Response Plan',
    type: 'procedure',
    tier: 2,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Who does what when something goes wrong, including regulatory notification deadlines.',
    claims: ['incidentReview'],
    sections: ['Definitions and severity', 'Reporting channels', 'Assessment and classification', 'Response and containment', 'Regulatory notification', 'Evidence handling', 'Post-incident review', 'Contacts'],
    controls: { iso27001: ['5.24', '5.25', '5.26', '5.27', '5.28', '6.8'], iso9001: ['8.7', '10.2'], soc2: ['CC7.3', 'CC7.4', 'CC7.5'] }
  },

  businessContinuityPlan: {
    id: 'businessContinuityPlan',
    source: { library: 'ISMS Library', path: '02-Procedures/BCMC Testing and plan/GML-IT-MN-00005 - Business Continuity Plan.docx' },
    title: 'Business Continuity and Disaster Recovery Plan',
    type: 'procedure',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How the business keeps operating through disruption, with tested recovery procedures.',
    claims: ['businessContinuityTest', 'backupRestoreTest'],
    sections: ['Scope and assumptions', 'Business impact analysis', 'Recovery objectives', 'Continuity strategies', 'ICT readiness', 'Security during disruption', 'Exercise programme', 'Invocation and contacts'],
    controls: { iso27001: ['5.29', '5.30'], iso9001: ['6.1'], soc2: ['CC9.1', 'A1.2', 'A1.3'] }
  },

  privacyPolicy: {
    id: 'privacyPolicy',
    source: { library: 'ISMS Library', path: '01-Policies/GML-IT-PO-00024 - Privacy Policy.docx' },
    title: 'Data Protection and Privacy Policy',
    type: 'policy',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How personal data is handled across all operating countries, including data subject rights and breach notification.',
    claims: ['legalRegisterReview', 'incidentReview'],
    sections: ['Principles', 'Lawful basis and records of processing', 'Data subject rights', 'Data minimisation', 'International transfers', 'Breach notification', 'Retention'],
    controls: { iso27001: ['5.34', '8.11'], iso9001: [], soc2: ['C1.1'] }
  },

  legalRegister: {
    id: 'legalRegister',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00013 - Legal and Regulatory Compliance Procedure.docx' },
    title: 'Legal, Regulatory and Contractual Requirements Register',
    type: 'register',
    tier: 2,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Every legal, regulatory and contractual obligation that applies, with the control that satisfies it.',
    claims: ['legalRegisterReview'],
    sections: ['Requirements by jurisdiction', 'Contractual commitments', 'Intellectual property and licensing', 'Records retention', 'How each is satisfied'],
    controls: { iso27001: ['5.31', '5.32', '5.33'], iso9001: ['4.2'], soc2: ['CC2.3'] }
  },

  /* ---------- Tier 3: management system procedures ---------- */
  documentControlProcedure: {
    id: 'documentControlProcedure',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00016 - Control of Documented Information Procedure.docx' },
    title: 'Document and Record Control Procedure',
    type: 'procedure',
    tier: 3,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How documented information is created, approved, versioned, distributed and retained. This platform is the system of record.',
    claims: ['policyReview'],
    sections: ['Document types and naming', 'Approval and version control', 'Distribution and access', 'Retention and disposal', 'Records and evidence integrity'],
    controls: { iso27001: ['clause:7.5', '5.37', '8.34'], iso9001: ['7.5'], soc2: ['CC2.2', 'CC5.3'] }
  },

  internalAuditProcedure: {
    id: 'internalAuditProcedure',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00003 - Internal Audit Procedure.docx' },
    title: 'Internal Audit Procedure and Programme',
    type: 'procedure',
    tier: 3,
    owner: 'Internal Auditor',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How internal audits are planned, conducted independently, and reported.',
    claims: ['internalAudit'],
    sections: ['Audit programme', 'Auditor independence and competence', 'Planning and criteria', 'Conduct and sampling', 'Reporting findings', 'Follow-up'],
    controls: { iso27001: ['clause:9.2', '5.35'], iso9001: ['9.2'], soc2: ['CC4.1', 'CC4.2'] }
  },

  managementReviewProcedure: {
    id: 'managementReviewProcedure',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00004 - Management Review Procedure.docx' },
    title: 'Management Review Procedure',
    type: 'procedure',
    tier: 3,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'The agenda, inputs and outputs of the management review. Auditors check the required inputs were actually considered, so the agenda is prescriptive.',
    claims: ['managementReview'],
    sections: ['Frequency and attendees', 'Required inputs', 'Required outputs and decisions', 'Communication', 'Records'],
    controls: { iso27001: ['clause:9.3', 'clause:5.1', '5.4'], iso9001: ['9.3', '5.1'], soc2: ['CC1.2', 'CC2.2'] }
  },

  improvementProcedure: {
    id: 'improvementProcedure',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00005 - Nonconformity and Corrective Action Procedure.docx' },
    title: 'Nonconformity, Corrective Action and Improvement Procedure',
    type: 'procedure',
    tier: 3,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How nonconformities are recorded, root-caused and corrected, and how improvements are captured.',
    claims: ['internalAudit', 'incidentReview'],
    sections: ['Raising a nonconformity', 'Immediate correction', 'Root cause analysis', 'Corrective action and verification', 'Continual improvement', 'Records'],
    controls: { iso27001: ['clause:10.1', 'clause:10.2'], iso9001: ['10.1', '10.2', '10.3', '8.7'], soc2: ['CC4.2'] }
  },

  communicationPlan: {
    id: 'communicationPlan',
    source: { library: 'ISMS Library', path: '02-Procedures/GML-IT-PR-00017 - Communication Procedure.docx' },
    title: 'Communication Plan',
    type: 'record',
    tier: 3,
    owner: 'Information Security Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'What is communicated about security and quality, to whom, when and by whom — internally and externally.',
    claims: ['securityAwarenessTraining'],
    sections: ['Internal communication', 'External communication', 'Customer assurance', 'Responsibilities and timing'],
    controls: { iso27001: ['clause:7.4'], iso9001: ['7.4'], soc2: ['CC2.2', 'CC2.3'] }
  },

  qualityManual: {
    id: 'qualityManual',
    title: 'Quality Manual',
    type: 'policy',
    tier: 1,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'The ISO 9001 counterpart to the Information Security Policy, sharing the same clause 4-10 processes rather than duplicating them.',
    claims: ['managementReview', 'internalAudit'],
    sections: ['Quality policy', 'Scope of the QMS', 'Process map and interactions', 'Customer requirements', 'Service delivery and release', 'Control of nonconforming outputs', 'Performance evaluation', 'Improvement'],
    controls: { iso27001: [], iso9001: ['4.1', '4.3', '4.4', '5.1', '5.2', '8.1', '8.5', '8.6', '8.7', '9.1', '10.1', '10.3'], soc2: [] }
  },
  /* ---------- SOC 2: no ISO counterpart, and absent from the library ---------- */
  socSystemDescription: {
    id: 'socSystemDescription',
    title: 'SOC 2 System Description',
    type: 'record',
    tier: 1,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'The description of the system that a Type II report attaches its opinion to. ISO 27001 has no equivalent - certification asserts that a management system works, whereas a SOC 2 report describes a specific system and the auditor opines on whether that description is fairly stated. Without it there is nothing for the opinion to be about.',
    claims: ['managementReview', 'riskAssessmentReview'],
    sections: [
      'Services provided',
      'Principal service commitments and system requirements',
      'Components: infrastructure, software, people, procedures, data',
      'Relevant aspects of the control environment',
      'Complementary user entity controls',
      'Subservice organisations and carve-out treatment',
      'Changes to the system during the period',
      'Incidents during the period'
    ],
    /* CUECs and the subservice treatment are sections here rather than separate
       documents: an assessor reads them as part of the description, and
       splitting them out would create three artefacts to keep in step. */
    controls: { iso27001: [], iso9001: [], soc2: ['CC2.1', 'CC2.2', 'CC2.3', 'CC3.1', 'CC9.2'] }
  },

  /* ---------- ISO 9001: quality-management processes the ISMS does not cover ----------
     Only what the controlled library genuinely lacks. Service delivery,
     internal development, release, change, problem and configuration
     management are all already covered by procedures 09-15, so nothing is
     generated for them. */
  customerRequirementsProcedure: {
    id: 'customerRequirementsProcedure',
    title: 'Customer Requirements and Service Review Procedure',
    type: 'procedure',
    tier: 3,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How customer and interested-party requirements are captured, reviewed for deliverability before commitment, and re-reviewed when they change. Clause 8.2 asks whether requirements were agreed and whether the organisation confirmed it could meet them before saying yes.',
    claims: ['managementReview'],
    sections: ['Capturing requirements', 'Review before commitment', 'Confirming capability to deliver', 'Recording agreed requirements', 'Handling changes to requirements'],
    controls: { iso27001: [], iso9001: ['8.2'], soc2: [] }
  },

  customerSatisfactionProcedure: {
    id: 'customerSatisfactionProcedure',
    title: 'Customer Satisfaction and Feedback Procedure',
    type: 'procedure',
    tier: 3,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'How perception of whether requirements have been met is obtained, analysed and fed into management review. This is the ISO 9001 obligation with no ISO 27001 analogue at all, and the most common gap when a security-led management system is extended to quality.',
    claims: ['managementReview'],
    sections: ['Sources of feedback', 'Measurement and frequency', 'Analysis and trends', 'Escalation of dissatisfaction', 'Input to management review'],
    controls: { iso27001: [], iso9001: ['9.1'], soc2: [] }
  },

  designControlProcedure: {
    id: 'designControlProcedure',
    title: 'Design and Development Control (Internal Applications)',
    type: 'procedure',
    tier: 3,
    owner: 'IT Manager',
    approver: 'Managing Director',
    reviewCadence: 'annual',
    purpose: 'Clause 8.3 scoped explicitly to internally built applications - the hub, the portals and the compliance platform itself - and not to products designed for customers, which GagaMuller does not do. Stating the scope in the document is what makes the limit auditable rather than an unexplained gap.',
    claims: ['managementReview'],
    sections: ['Scope and applicability of clause 8.3', 'Design planning', 'Inputs', 'Controls and review points', 'Outputs and acceptance', 'Design changes', 'Relationship to the change and release procedures'],
    controls: { iso27001: ['8.25', '8.27', '8.31'], iso9001: ['8.3'], soc2: [] }
  }
};

for (const [id, d] of Object.entries(DOCUMENTS)) d.id = id;

const CADENCE_DAYS = { quarterly: 92, 'semi-annual': 183, annual: 366, biennial: 731 };

/**
 * Where a document's approval record comes from.
 *
 * A document with `source` lives in the controlled SharePoint library, and that
 * library IS the approval record. Approving it again here would create a second
 * one and put us back at the problem this whole change exists to remove.
 * Documents without `source` are generated by this app and approved through
 * DocumentApprovals as before.
 *
 * CAVEAT ON THE DATE
 * SharePoint records THAT a document is approved but not WHEN - there is no
 * approval date column, only Modified. Modified is therefore the proxy for the
 * review clock, which is imperfect: fixing a typo restarts it. Adding an
 * "Approved Date" column to the library is the real fix and is on the
 * remediation list; inventing a date here would be worse than using an honest
 * approximation and flagging it, which is what dateIsProxy does.
 */
function approvalFromRegister(entry) {
  if (!entry) return null;
  if (!/^approved$/i.test(entry.documentStatus || '')) return null;
  return {
    approvedAt: entry.lastModified || null,
    approvedBy: entry.lastModifiedBy || '',
    version: entry.versionLabel || '',
    fromRegister: true,
    dateIsProxy: true
  };
}

/**
 * Is a document currently valid as evidence? Approved, in date, and not making
 * claims that have lapsed.
 *
 * @param {object} doc              entry from DOCUMENTS
 * @param {object} approval         DocumentApprovals row - generated documents
 * @param {object} completionsById  obligation completions
 * @param {object} registerEntry    document register row - referenced documents
 */
function documentStatus(doc, approval, completionsById = {}, registerEntry = null, now = Date.now()) {
  if (doc.source) {
    /* Referenced, but no register snapshot has been collected yet. Deliberately
       not DRAFT: the document may well be approved in SharePoint and we simply
       have not looked. Reporting "not approved" would be a claim about the
       document; UNKNOWN is a claim about our own state of knowledge, which is
       the only one we can support. */
    if (!registerEntry) {
      return {
        status: 'UNKNOWN',
        reason: `Held in the ISMS Library at ${doc.source.path}, but no document register snapshot has been collected yet.`,
        source: doc.source
      };
    }
    approval = approvalFromRegister(registerEntry);
    if (!approval) {
      return {
        status: 'DRAFT',
        reason: `The ISMS Library records this as "${registerEntry.documentStatus || 'no status'}" rather than Approved. A draft evidences nothing.`,
        source: doc.source
      };
    }
  }

  if (!approval || !approval.approvedAt) {
    return { status: 'DRAFT', reason: 'Not yet approved. A draft evidences nothing.' };
  }
  const period = CADENCE_DAYS[doc.reviewCadence] || 366;
  const ageDays = (Date.now() - Date.parse(approval.approvedAt)) / 86400000;
  if (ageDays > period) {
    return {
      status: 'EXPIRED',
      reason: `Approved ${Math.round(ageDays)} days ago, exceeding its ${doc.reviewCadence} review cadence.`,
      approvedAt: approval.approvedAt
    };
  }

  const { statusOf, OBLIGATIONS } = require('./obligations');
  const lapsed = (doc.claims || []).filter(cid => {
    const o = OBLIGATIONS[cid];
    if (!o) return false;
    const s = statusOf(o, completionsById[cid], now);
    return s !== 'OK' && s !== 'DUE_SOON';
  });

  if (lapsed.length) {
    return {
      status: 'UNSUPPORTED',
      reason: `Approved and in date, but ${lapsed.length} claim(s) it makes are not currently backed by a completed review.`,
      lapsedClaims: lapsed,
      approvedAt: approval.approvedAt
    };
  }

  return { status: 'CURRENT', approvedAt: approval.approvedAt, approvedBy: approval.approvedBy };
}

module.exports = { DOCUMENTS, CADENCE_DAYS, documentStatus, approvalFromRegister, total: Object.keys(DOCUMENTS).length };
