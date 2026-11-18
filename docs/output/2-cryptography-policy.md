# Cryptography Policy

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
| **Generated** | 25 July 2026 |

> **This document is not currently valid as audit evidence.** Held in the ISMS Library at 01-Policies/GML-IT-PO-00032 - Cryptographic Controls Policy.docx, but no document register snapshot has been collected yet.

## 1. Purpose

Approved algorithms, minimum TLS versions, and how keys and secrets are managed.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Use of cryptography** — ISO 27001 A.8.24

A cryptography policy defines TLS 1.2 minimum in transit and platform encryption at rest; keys are managed by Azure.

**3.2 Logical and Physical Access** — SOC 2 CC6.1

Logical access security protects against threats from outside the system boundary; enforced by Entra ID and Conditional Access, collected automatically.

**3.3 Logical and Physical Access** — SOC 2 CC6.7

Information transmission and removal is restricted to authorised users and protected in transit.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- Policies are to be reviewed at planned intervals and when significant changes occur, and are re-approved by management. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: Managing Director · Cadence: annual

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Application credential and certificate expiry** — collected weekly, retained 1095 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.8.24 | Use of cryptography |
| SOC 2 | CC6.1 | Logical and Physical Access |
| SOC 2 | CC6.7 | Logical and Physical Access |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the Information Security Manager, justified by business need, approved by the Managing Director, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 25 July 2026 | Information Security Manager | Managing Director | Initial issue |
