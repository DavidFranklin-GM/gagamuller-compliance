# Statement of Applicability

**GagaMuller** · ISO/IEC 27001:2022 Annex A · Generated 1 January 2026

## Purpose

This Statement of Applicability records, for each of the 93 Annex A controls, whether the control is applicable, how it is implemented, and what evidence demonstrates it operating. It is generated directly from the compliance platform rather than maintained by hand, so it cannot fall out of step with the evidence actually being collected.

## Position

| | Count |
|---|---|
| Controls in Annex A | 93 |
| Applicable | 93 |
| Excluded (with justification) | 0 |
| Applicable **and currently evidenced** | 91 |
| Applicable but not currently evidenced | 2 |

**Evidenced: 98% of applicable controls.**

This figure counts only controls with evidence that is current: a collector that has run recently, an obligation completed within its cadence, or an approved and in-date document. Controls that are merely *mapped* are excluded from it. That makes the number lower than most tools would report and considerably more useful — it is an estimate of what would survive sampling.

## A.5 Organizational controls

| Control | Title | Applicable | Status | Implementation | Evidence |
|---|---|---|---|---|---|
| A.5.1 | Policies for information security | Yes | EVIDENCED | A policy set is defined, approved by management, published and reviewed at planned intervals. | Review: policyReview; Document: Information Security Policy, Management Review Procedure |
| A.5.2 | Information security roles and responsibilities | Yes | EVIDENCED | Security responsibilities are allocated to named roles and recorded against every obligation in this platform. | Document: Information Security Policy, Security Roles, Responsibilities and Authorities |
| A.5.3 | Segregation of duties | Yes | EVIDENCED | Conflicting duties are separated; attestations require an approver distinct from the person performing the review. | Document: Security Roles, Responsibilities and Authorities |
| A.5.4 | Management responsibilities | Yes | EVIDENCED | Management requires all personnel to apply security in line with the policy set. | Document: Information Security Policy, Management Review Procedure |
| A.5.5 | Contact with authorities | Yes | EVIDENCED | Contacts with relevant authorities, including data protection supervisory authorities, are maintained. | Document: Security Roles, Responsibilities and Authorities |
| A.5.6 | Contact with special interest groups | Yes | EVIDENCED | Contact is maintained with security forums and vendor advisory channels. | Document: Security Roles, Responsibilities and Authorities |
| A.5.7 | Threat intelligence | Yes | EVIDENCED | Threat information is collected and analysed, including Microsoft Defender and Entra risk signals. | Automated: signInRisk; Document: Vulnerability and Patch Management Policy |
| A.5.8 | Information security in project management | Yes | EVIDENCED | Security requirements are addressed in project and change planning. | Document: Secure Development and Change Management Policy |
| A.5.9 | Inventory of information and other associated assets | Yes | EVIDENCED | An inventory of information assets, applications and cloud resources is maintained and owned. Azure resources are collected automatically. | Automated: intuneCompliance, azureResources; Review: assetInventoryReview; Document: Asset Management Policy |
| A.5.10 | Acceptable use of information and other associated assets | Yes | EVIDENCED | Acceptable use rules are documented and accepted by personnel. | Automated: intuneCompliance; Review: assetInventoryReview; Document: Acceptable Use and Remote Working Policy |
| A.5.11 | Return of assets | Yes | EVIDENCED | Assets are returned on termination or change of employment. | Review: assetInventoryReview; Document: Acceptable Use and Remote Working Policy |
| A.5.12 | Classification of information | Yes | EVIDENCED | Information is classified according to confidentiality, integrity and availability needs. | Review: assetInventoryReview; Document: Information Classification and Handling Policy |
| A.5.13 | Labelling of information | Yes | EVIDENCED | Labelling follows the classification scheme, applied through Microsoft Purview sensitivity labels. | Document: Information Classification and Handling Policy |
| A.5.14 | Information transfer | Yes | EVIDENCED | Transfer rules cover electronic, physical and verbal transfer, with encryption in transit enforced. | Document: Information Classification and Handling Policy |
| A.5.15 | Access control | Yes | EVIDENCED | Access is granted on business need and least privilege, enforced by Entra ID groups and Conditional Access. | Automated: entraUsers, entraMfa, entraPrivilegedRoles, conditionalAccess; Review: privilegedAccessReview, conditionalAccessExemptionReview |
| A.5.16 | Identity management | Yes | EVIDENCED | Identities are managed through their full lifecycle in Entra ID; the user inventory is collected automatically. | Automated: entraUsers, entraMfa, conditionalAccess, secretExpiry; Review: conditionalAccessExemptionReview |
| A.5.17 | Authentication information | Yes | EVIDENCED | Authentication uses phishing-resistant and multi-factor methods; registration state is collected automatically. | Automated: entraUsers, entraMfa, secretExpiry |
| A.5.18 | Access rights | Yes | EVIDENCED | Access rights are provisioned, reviewed quarterly and revoked on leaving. | Automated: entraUsers, entraPrivilegedRoles; Review: privilegedAccessReview |
| A.5.19 | Information security in supplier relationships | Yes | EVIDENCED | Security requirements are agreed with suppliers who process our information. | Review: supplierReview; Document: Supplier and Third-Party Security Policy |
| A.5.20 | Addressing information security within supplier agreements | Yes | EVIDENCED | Agreements state security, confidentiality and incident obligations. | Review: supplierReview; Document: Supplier and Third-Party Security Policy |
| A.5.21 | Managing information security in the ICT supply chain | Yes | EVIDENCED | ICT supply chain risk is assessed, including dependency and component provenance in our applications. | Review: supplierReview; Document: Supplier and Third-Party Security Policy |
| A.5.22 | Monitoring, review and change management of supplier services | Yes | EVIDENCED | Supplier service delivery is reviewed at least annually. | Review: supplierReview; Document: Supplier and Third-Party Security Policy |
| A.5.23 | Information security for use of cloud services | Yes | EVIDENCED | Cloud services are assessed before adoption; Azure configuration is collected as evidence on a schedule. | Review: supplierReview; Document: Network and Cloud Security Policy |
| A.5.24 | Information security incident management planning and preparation | Yes | EVIDENCED | Incident roles, processes and escalation paths are defined in advance. | Review: incidentReview; Document: Information Security Incident Response Plan |
| A.5.25 | Assessment and decision on information security events | Yes | EVIDENCED | Events are assessed and classified to decide whether they are incidents. | Review: incidentReview; Document: Information Security Incident Response Plan |
| A.5.26 | Response to information security incidents | Yes | EVIDENCED | Incidents are responded to according to documented procedures. | Review: incidentReview; Document: Information Security Incident Response Plan |
| A.5.27 | Learning from information security incidents | Yes | EVIDENCED | Incidents are reviewed quarterly and the knowledge used to strengthen controls. | Review: incidentReview; Document: Information Security Incident Response Plan |
| A.5.28 | Collection of evidence | Yes | EVIDENCED | Evidence is collected and preserved with integrity. This platform hashes every artefact and stores it under an immutability policy. | Review: incidentReview; Document: Logging and Monitoring Policy, Information Security Incident Response Plan |
| A.5.29 | Information security during disruption | Yes | EVIDENCED | Security is maintained during disruption, not suspended for expediency. | Review: backupRestoreTest, businessContinuityTest; Document: Business Continuity and Disaster Recovery Plan |
| A.5.30 | ICT readiness for business continuity | Yes | EVIDENCED | ICT continuity requirements are defined and exercised at least annually. | Review: backupRestoreTest, businessContinuityTest; Document: Business Continuity and Disaster Recovery Plan |
| A.5.31 | Legal, statutory, regulatory and contractual requirements | Yes | EVIDENCED | Applicable requirements, including GDPR across our operating countries, are identified and kept current. | Review: legalRegisterReview; Document: Legal, Regulatory and Contractual Requirements Register |
| A.5.32 | Intellectual property rights | Yes | EVIDENCED | IP and licensing obligations, including open-source licence obligations in our applications, are respected. | Review: legalRegisterReview; Document: Legal, Regulatory and Contractual Requirements Register |
| A.5.33 | Protection of records | Yes | EVIDENCED | Records are protected from loss, destruction and falsification through immutable, versioned storage. | Review: legalRegisterReview; Document: Information Classification and Handling Policy, Legal, Regulatory and Contractual Requirements Register |
| A.5.34 | Privacy and protection of PII | Yes | EVIDENCED | PII is identified and protected; data minimisation is applied to what applications publish. | Review: legalRegisterReview; Document: Data Protection and Privacy Policy |
| A.5.35 | Independent review of information security | Yes | EVIDENCED | Independent review is performed through internal audit and independent penetration testing. | Document: Internal Audit Procedure and Programme |
| A.5.36 | Compliance with policies, rules and standards for information security | Yes | EVIDENCED | Compliance is monitored, with automated configuration collection providing continuous checking. | Review: policyReview, legalRegisterReview; Document: Information Security Policy |
| A.5.37 | Documented operating procedures | Yes | EVIDENCED | Operating procedures are documented and available to those who need them. | Document: Document and Record Control Procedure |

## A.6 People controls

| Control | Title | Applicable | Status | Implementation | Evidence |
|---|---|---|---|---|---|
| A.6.1 | Screening | Yes | EVIDENCED | Background verification is carried out before employment, proportionate to the role and lawful in each jurisdiction. | Review: riskAssessmentReview; Document: Risk Assessment and Treatment Methodology, People Security Policy |
| A.6.2 | Terms and conditions of employment | Yes | EVIDENCED | Employment terms state information security responsibilities. | Document: Security and Quality Objectives, People Security Policy |
| A.6.3 | Information security awareness, education and training | Yes | EVIDENCED | Awareness training is delivered on induction and at least annually, with phishing simulation. | Review: securityAwarenessTraining; Document: Security and Quality Objectives, People Security Policy |
| A.6.4 | Disciplinary process | Yes | EVIDENCED | A disciplinary process exists for security policy violations and is communicated. | Document: People Security Policy |
| A.6.5 | Responsibilities after termination or change of employment | Yes | EVIDENCED | Ongoing obligations are defined and communicated on leaving or changing role. | Document: People Security Policy |
| A.6.6 | Confidentiality or non-disclosure agreements | Yes | EVIDENCED | Confidentiality agreements are in place and reviewed. | Document: People Security Policy |
| A.6.7 | Remote working | Yes | EVIDENCED | Remote working security is addressed through device compliance and Conditional Access rather than network location. | Document: Acceptable Use and Remote Working Policy |
| A.6.8 | Information security event reporting | Yes | EVIDENCED | Personnel have a defined, low-friction channel to report security events. | Review: incidentReview; Document: People Security Policy, Information Security Incident Response Plan |

## A.7 Physical controls

| Control | Title | Applicable | Status | Implementation | Evidence |
|---|---|---|---|---|---|
| A.7.1 | Physical security perimeters | Yes | EVIDENCED | Physical perimeters are provided by the serviced office operator and by Microsoft for Azure regions. Reliance is evidenced through their certifications. | Document: Security and Quality Objectives, Physical and Environmental Security Policy |
| A.7.2 | Physical entry | Yes | EVIDENCED | Entry controls are operated by the office provider; access lists are reviewed. | Review: securityAwarenessTraining; Document: People Security Policy, Physical and Environmental Security Policy |
| A.7.3 | Securing offices, rooms and facilities | Yes | EVIDENCED | Offices are secured by the building operator. No production systems are hosted on premises. | Review: securityAwarenessTraining; Document: People Security Policy, Physical and Environmental Security Policy |
| A.7.4 | Physical security monitoring | Yes | EVIDENCED | Monitoring is operated by the office provider and by Microsoft for data centres. | Document: Physical and Environmental Security Policy |
| A.7.5 | Protecting against physical and environmental threats | Yes | EVIDENCED | Environmental protection is inherited from the office provider and Azure region design. | Review: policyReview; Document: Physical and Environmental Security Policy, Document and Record Control Procedure |
| A.7.6 | Working in secure areas | Yes | EVIDENCED | No designated secure areas are operated by GagaMuller; the control is satisfied by the absence of on-premises production facilities and by provider controls. | Document: Physical and Environmental Security Policy |
| A.7.7 | Clear desk and clear screen | Yes | EVIDENCED | Clear desk and screen requirements apply to all locations including home working; screen lock is enforced by Intune policy. | Document: Acceptable Use and Remote Working Policy |
| A.7.8 | Equipment siting and protection | Yes | EVIDENCED | End-user equipment protection is addressed through the acceptable use and remote working policies. | Document: Acceptable Use and Remote Working Policy |
| A.7.9 | Security of assets off-premises | Yes | EVIDENCED | Laptops off-premises are protected by disk encryption, compliance policy and remote wipe. | Document: Acceptable Use and Remote Working Policy |
| A.7.10 | Storage media | Yes | EVIDENCED | Removable media use is restricted by endpoint policy; storage is cloud-based by default. | Document: Acceptable Use and Remote Working Policy |
| A.7.11 | Supporting utilities | Yes | EVIDENCED | Power and cooling resilience is inherited from the office provider and Azure. | Document: Physical and Environmental Security Policy |
| A.7.12 | Cabling security | Yes | EVIDENCED | Cabling is managed by the office provider. No GagaMuller-operated network infrastructure carries production data. | Document: Physical and Environmental Security Policy |
| A.7.13 | Equipment maintenance | Yes | EVIDENCED | End-user device maintenance follows vendor support; no owned production hardware exists. | Document: Physical and Environmental Security Policy |
| A.7.14 | Secure disposal or re-use of equipment | Yes | EVIDENCED | Devices are wiped before disposal or reissue, with certificates of destruction retained where a third party disposes of them. | Document: Asset Management Policy |

## A.8 Technological controls

| Control | Title | Applicable | Status | Implementation | Evidence |
|---|---|---|---|---|---|
| A.8.1 | User endpoint devices | Yes | EVIDENCED | Endpoints are enrolled in Intune with compliance policy; state is collected automatically. | Automated: intuneCompliance, azureResources; Document: Acceptable Use and Remote Working Policy |
| A.8.2 | Privileged access rights | Yes | EVIDENCED | Privileged roles are restricted, reviewed quarterly and collected automatically from Entra ID. | Automated: entraUsers, entraPrivilegedRoles, conditionalAccess; Review: privilegedAccessReview, conditionalAccessExemptionReview, riskAssessmentReview; Document: Risk Assessment and Treatment Methodology |
| A.8.3 | Information access restriction | Yes | EVIDENCED | Access to information is restricted per the access control policy and enforced at the application gateway. | Automated: conditionalAccess; Document: Risk Assessment and Treatment Methodology |
| A.8.4 | Access to source code | Yes | UNEVIDENCED | Repository access is restricted, with branch protection and review required before merge. | — |
| A.8.5 | Secure authentication | Yes | EVIDENCED | Authentication is centralised in Entra ID with MFA and phishing-resistant methods; registration state is collected automatically. | Automated: entraMfa, conditionalAccess; Review: conditionalAccessExemptionReview |
| A.8.6 | Capacity management | Yes | EVIDENCED | Capacity is monitored; hosting scales on demand and is reviewed against usage. | Document: Network and Cloud Security Policy |
| A.8.7 | Protection against malware | Yes | EVIDENCED | Defender for Endpoint is deployed and its state forms part of device compliance. | Automated: intuneCompliance; Document: Vulnerability and Patch Management Policy |
| A.8.8 | Management of technical vulnerabilities | Yes | EVIDENCED | Vulnerabilities are identified through dependency scanning, static analysis and periodic penetration testing, then remediated on a risk basis. | Automated: intuneCompliance; Review: vulnerabilityAssessment; Document: Vulnerability and Patch Management Policy |
| A.8.9 | Configuration management | Yes | EVIDENCED | Infrastructure is defined as code and application configuration is version controlled; drift is detectable by comparison with collected evidence. | Automated: intuneCompliance, azureResources; Document: Asset Management Policy |
| A.8.10 | Information deletion | Yes | EVIDENCED | Information is deleted when no longer required, subject to documented retention periods. | Review: assetInventoryReview; Document: Information Classification and Handling Policy |
| A.8.11 | Data masking | Yes | EVIDENCED | Personal data exposure is minimised in application interfaces and evidence artefacts. | Document: Information Classification and Handling Policy, Data Protection and Privacy Policy |
| A.8.12 | Data leakage prevention | Yes | EVIDENCED | DLP policies apply in Microsoft 365; applications are reviewed for unintended data exposure. | Document: Information Classification and Handling Policy |
| A.8.13 | Information backup | Yes | EVIDENCED | Backups are taken per the backup policy and restoration is tested quarterly. | Review: backupRestoreTest; Document: Backup and Availability Policy |
| A.8.14 | Redundancy of information processing facilities | Yes | EVIDENCED | Redundancy is provided by zone-redundant Azure services in line with availability requirements. | Review: businessContinuityTest; Document: Network and Cloud Security Policy, Backup and Availability Policy |
| A.8.15 | Logging | Yes | EVIDENCED | Security-relevant events are logged, including sign-in and audit logs retained in Entra ID and Application Insights. | Automated: signInRisk; Document: Logging and Monitoring Policy |
| A.8.16 | Monitoring activities | Yes | EVIDENCED | Anomalous activity is monitored through Entra ID Protection risk detections, collected automatically. | Automated: signInRisk; Document: Logging and Monitoring Policy |
| A.8.17 | Clock synchronization | Yes | EVIDENCED | Clocks are synchronised by the platform, ensuring log and evidence timestamps are comparable. | Document: Logging and Monitoring Policy |
| A.8.18 | Use of privileged utility programs | Yes | UNEVIDENCED | Privileged utilities are restricted by endpoint policy and administrative role. | — |
| A.8.19 | Installation of software on operational systems | Yes | EVIDENCED | Software installation is controlled through Intune; production deployment is via pipeline only. | Document: Acceptable Use and Remote Working Policy |
| A.8.20 | Networks security | Yes | EVIDENCED | Network security is provided by platform controls: TLS enforcement, HTTPS-only, and identity-based rather than network-based access control. | Automated: azureResources; Document: Network and Cloud Security Policy |
| A.8.21 | Security of network services | Yes | EVIDENCED | Security features of platform network services are identified and enabled. | Automated: azureResources; Document: Network and Cloud Security Policy |
| A.8.22 | Segregation of networks | Yes | EVIDENCED | Segregation is achieved by tenancy and identity boundaries rather than network segmentation, appropriate to a fully cloud-hosted estate. | Document: Network and Cloud Security Policy |
| A.8.23 | Web filtering | Yes | EVIDENCED | Access to malicious sites is restricted through Defender for Endpoint web protection. | Document: Vulnerability and Patch Management Policy |
| A.8.24 | Use of cryptography | Yes | EVIDENCED | A cryptography policy defines TLS 1.2 minimum in transit and platform encryption at rest; keys are managed by Azure. | Automated: secretExpiry; Document: Cryptography Policy |
| A.8.25 | Secure development life cycle | Yes | EVIDENCED | Secure development rules apply across the application estate, with review before merge. | Document: Secure Development and Change Management Policy |
| A.8.26 | Application security requirements | Yes | EVIDENCED | Security requirements are defined for applications, informed by OWASP ASVS. | Document: Secure Development and Change Management Policy |
| A.8.27 | Secure system architecture and engineering principles | Yes | EVIDENCED | Secure design principles are applied, including least privilege and no stored secrets where managed identity is available. | Document: Secure Development and Change Management Policy |
| A.8.28 | Secure coding | Yes | EVIDENCED | Secure coding practices are applied and verified by static analysis in the pipeline. | Document: Secure Development and Change Management Policy |
| A.8.29 | Security testing in development and acceptance | Yes | EVIDENCED | Security testing is performed before release, including dependency and secret scanning. | Review: vulnerabilityAssessment; Document: Secure Development and Change Management Policy |
| A.8.30 | Outsourced development | Yes | EVIDENCED | Where development is outsourced, the same security requirements and review gates apply. | Document: Secure Development and Change Management Policy |
| A.8.31 | Separation of development, test and production environments | Yes | EVIDENCED | Environments are separated, with production deployment gated by pipeline. | Review: vulnerabilityAssessment; Document: Secure Development and Change Management Policy |
| A.8.32 | Change management | Yes | EVIDENCED | Changes follow a documented process with review, approval and traceability to source control. | Document: Secure Development and Change Management Policy |
| A.8.33 | Test information | Yes | EVIDENCED | Production personal data is not used as test data; test data is synthetic or masked. | Document: Secure Development and Change Management Policy |
| A.8.34 | Protection of information systems during audit testing | Yes | EVIDENCED | Audit and assessment activity against live systems is agreed, scoped and authorised in advance. | Document: Document and Record Control Procedure |
