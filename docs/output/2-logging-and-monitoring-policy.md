# Logging and Monitoring Policy

| | |
|---|---|
| **Organisation** | GagaMuller |
| **Document type** | Policy |
| **Version** | 1.0 |
| **Classification** | Internal |
| **Owner** | IT Operations |
| **Approver** | Information Security Manager |
| **Review cadence** | annual |
| **Status** | DRAFT |
| **Approved** | Not yet approved |
| **Generated** | 26 July 2026 |

> **This document is not currently valid as audit evidence.** Not yet approved. A draft evidences nothing.

## 1. Purpose

What is logged, for how long, who reviews it, and how anomalies are escalated.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Logging**  <span style="opacity:.6">(ISO 27001 A.8.15)</span>

Security-relevant events are logged, including sign-in and audit logs retained in Entra ID and Application Insights.

**3.2 Monitoring activities**  <span style="opacity:.6">(ISO 27001 A.8.16)</span>

Anomalous activity is monitored through Entra ID Protection risk detections, collected automatically.

**3.3 Clock synchronization**  <span style="opacity:.6">(ISO 27001 A.8.17)</span>

Clocks are synchronised by the platform, ensuring log and evidence timestamps are comparable.

**3.4 Collection of evidence**  <span style="opacity:.6">(ISO 27001 A.5.28)</span>

Evidence is collected and preserved with integrity. This platform hashes every artefact and stores it under an immutability policy.

**3.5 Monitoring, measurement, analysis and evaluation**  <span style="opacity:.6">(ISO 9001 9.1)</span>

Performance and customer satisfaction are monitored and analysed.

**3.6 System Operations**  <span style="opacity:.6">(SOC 2 CC7.2)</span>

System components are monitored for anomalies indicating malicious acts or errors.

**3.7 Monitoring Activities**  <span style="opacity:.6">(SOC 2 CC4.1)</span>

Ongoing and separate evaluations confirm controls are present and functioning. Scheduled collection is the ongoing evaluation; internal audit is the separate one.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- Information security incidents are to be recorded, investigated, and the knowledge gained is used to strengthen controls. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: IT Director · Cadence: quarterly

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Risky sign-in and authentication failure summary** — collected weekly, retained 365 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.8.15 | Logging |
| ISO/IEC 27001:2022 | A.8.16 | Monitoring activities |
| ISO/IEC 27001:2022 | A.8.17 | Clock synchronization |
| ISO/IEC 27001:2022 | A.5.28 | Collection of evidence |
| ISO 9001:2015 | Clause 9.1 | Monitoring, measurement, analysis and evaluation |
| SOC 2 | CC7.2 | System Operations |
| SOC 2 | CC4.1 | Monitoring Activities |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the IT Operations, justified by business need, approved by the Information Security Manager, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 26 July 2026 | IT Operations | Information Security Manager | Initial issue |
