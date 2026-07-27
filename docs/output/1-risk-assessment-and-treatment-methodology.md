# Risk Assessment and Treatment Methodology

| | |
|---|---|
| **Organisation** | GagaMuller |
| **Document type** | Procedure |
| **Version** | 1.0 |
| **Classification** | Internal |
| **Owner** | Information Security Manager |
| **Approver** | IT Director |
| **Review cadence** | annual |
| **Status** | DRAFT |
| **Approved** | Not yet approved |
| **Generated** | 26 July 2026 |

> **This document is not currently valid as audit evidence.** Not yet approved. A draft evidences nothing.

## 1. Purpose

How risks are identified, analysed, evaluated and treated, including the criteria for accepting risk. Without documented criteria, risk acceptance decisions are unauditable.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Screening**  <span style="opacity:.6">(ISO 27001 A.6.1)</span>

Background verification is carried out before employment, proportionate to the role and lawful in each jurisdiction.

**3.2 Privileged access rights**  <span style="opacity:.6">(ISO 27001 A.8.2)</span>

Privileged roles are restricted, reviewed quarterly and collected automatically from Entra ID.

**3.3 Information access restriction**  <span style="opacity:.6">(ISO 27001 A.8.3)</span>

Access to information is restricted per the access control policy and enforced at the application gateway.

**3.4 Risk Assessment**  <span style="opacity:.6">(SOC 2 CC3.1)</span>

Objectives are specified with sufficient clarity to identify risks against them.

**3.5 Risk Assessment**  <span style="opacity:.6">(SOC 2 CC3.2)</span>

Risks to objectives are identified and analysed as a basis for treatment.

**3.6 Risk Assessment**  <span style="opacity:.6">(SOC 2 CC3.3)</span>

The potential for fraud is considered in assessing risk.

**3.7 Risk Assessment**  <span style="opacity:.6">(SOC 2 CC3.4)</span>

Changes that could significantly affect the control system are identified and assessed.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- The risk assessment is to be reviewed at planned intervals and when significant changes occur. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: IT Director · Cadence: annual

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Entra ID user inventory and account status** — collected monthly, retained 1095 days
- **Privileged directory role membership** — collected monthly, retained 1095 days
- **Conditional Access policy configuration** — collected monthly, retained 1095 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.6.1 | Actions to address risks and opportunities |
| ISO/IEC 27001:2022 | A.8.2 | Information security risk assessment |
| ISO/IEC 27001:2022 | A.8.3 | Information security risk treatment |
| ISO 9001:2015 | Clause 6.1 | Actions to address risks and opportunities |
| SOC 2 | CC3.1 | Risk Assessment |
| SOC 2 | CC3.2 | Risk Assessment |
| SOC 2 | CC3.3 | Risk Assessment |
| SOC 2 | CC3.4 | Risk Assessment |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the Information Security Manager, justified by business need, approved by the IT Director, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 26 July 2026 | Information Security Manager | IT Director | Initial issue |
