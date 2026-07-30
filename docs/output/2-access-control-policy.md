# Access Control Policy

| | |
|---|---|
| **Organisation** | GagaMuller |
| **Document type** | Policy |
| **Version** | 1.0 |
| **Classification** | Internal |
| **Owner** | Information Security Manager |
| **Approver** | Managing Director |
| **Review cadence** | annual |
| **Status** | UNKNOWN |
| **Approved** | Not yet approved |
| **Generated** | 1 January 2026 |

> **This document is not currently valid as audit evidence.** Held in the ISMS Library at 01-Policies/01 - Access Control Policy.docx, but no document register snapshot has been collected yet.

## 1. Purpose

Rules for granting, reviewing and revoking access, including privileged access and source code.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Access control** — ISO 27001 A.5.15

Access is granted on business need and least privilege, enforced by Entra ID groups and Conditional Access.

**3.2 Identity management** — ISO 27001 A.5.16

Identities are managed through their full lifecycle in Entra ID; the user inventory is collected automatically.

**3.3 Authentication information** — ISO 27001 A.5.17

Authentication uses phishing-resistant and multi-factor methods; registration state is collected automatically.

**3.4 Access rights** — ISO 27001 A.5.18

Access rights are provisioned, reviewed quarterly and revoked on leaving.

**3.5 Privileged access rights** — ISO 27001 A.8.2

Privileged roles are restricted, reviewed quarterly and collected automatically from Entra ID.

**3.6 Information access restriction** — ISO 27001 A.8.3

Access to information is restricted per the access control policy and enforced at the application gateway.

**3.7 Access to source code** — ISO 27001 A.8.4

Repository access is restricted, with branch protection and review required before merge.

**3.8 Secure authentication** — ISO 27001 A.8.5

Authentication is centralised in Entra ID with MFA and phishing-resistant methods; registration state is collected automatically.

**3.9 Use of privileged utility programs** — ISO 27001 A.8.18

Privileged utilities are restricted by endpoint policy and administrative role.

**3.10 Logical and Physical Access** — SOC 2 CC6.1

Logical access security protects against threats from outside the system boundary; enforced by Entra ID and Conditional Access, collected automatically.

**3.11 Logical and Physical Access** — SOC 2 CC6.2

Registration and authorisation of new users occurs before access is granted, and access is removed on leaving.

**3.12 Logical and Physical Access** — SOC 2 CC6.3

Access to data and functions is authorised, modified and removed based on roles and least privilege, and reviewed quarterly.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- User access rights are to be formally reviewed on a quarterly basis. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: IT Operations · Approver: Information Security Manager · Cadence: quarterly
- Administrative and privileged access is to be reviewed quarterly and granted on a least-privilege basis. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: Managing Director · Cadence: quarterly
- It is a requirement of this document that exemptions from Conditional Access policies are individually justified, owned, and reviewed quarterly with a defined expiry. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Identity Administrator · Approver: Information Security Manager · Cadence: quarterly

> **3 of 3 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Entra ID user inventory and account status** — collected monthly, retained 1095 days
- **Multifactor authentication registration state** — collected monthly, retained 1095 days
- **Privileged directory role membership** — collected monthly, retained 1095 days
- **Conditional Access policy configuration** — collected monthly, retained 1095 days
- **Application credential and certificate expiry** — collected weekly, retained 1095 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.5.15 | Access control |
| ISO/IEC 27001:2022 | A.5.16 | Identity management |
| ISO/IEC 27001:2022 | A.5.17 | Authentication information |
| ISO/IEC 27001:2022 | A.5.18 | Access rights |
| ISO/IEC 27001:2022 | A.8.2 | Information security risk assessment |
| ISO/IEC 27001:2022 | A.8.3 | Information security risk treatment |
| ISO/IEC 27001:2022 | A.8.4 | Access to source code |
| ISO/IEC 27001:2022 | A.8.5 | Secure authentication |
| ISO/IEC 27001:2022 | A.8.18 | Use of privileged utility programs |
| SOC 2 | CC6.1 | Logical and Physical Access |
| SOC 2 | CC6.2 | Logical and Physical Access |
| SOC 2 | CC6.3 | Logical and Physical Access |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the Information Security Manager, justified by business need, approved by the Managing Director, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 1 January 2026 | Information Security Manager | Managing Director | Initial issue |
