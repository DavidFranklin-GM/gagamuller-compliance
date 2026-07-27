# Asset Management Policy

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

How information assets, applications and cloud resources are inventoried, owned and dispositioned.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Inventory of information and other associated assets**  <span style="opacity:.6">(ISO 27001 A.5.9)</span>

An inventory of information assets, applications and cloud resources is maintained and owned. Azure resources are collected automatically.

**3.2 Secure disposal or re-use of equipment**  <span style="opacity:.6">(ISO 27001 A.7.14)</span>

Devices are wiped before disposal or reissue, with certificates of destruction retained where a third party disposes of them.

**3.3 Configuration management**  <span style="opacity:.6">(ISO 27001 A.8.9)</span>

Infrastructure is defined as code and application configuration is version controlled; drift is detectable by comparison with collected evidence.

**3.4 Resources**  <span style="opacity:.6">(ISO 9001 7.1)</span>

People, infrastructure and environment needed for consistent delivery are provided.

**3.5 Logical and Physical Access**  <span style="opacity:.6">(SOC 2 CC6.5)</span>

Data and software are rendered unreadable when physical assets are disposed of.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- An inventory of information and associated assets is to be maintained, owned and reviewed. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: IT Operations · Approver: Information Security Manager · Cadence: annual

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Managed device compliance state** — collected monthly, retained 1095 days
- **Azure resource inventory and public exposure** — collected monthly, retained 1095 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.5.9 | Inventory of information and other associated assets |
| ISO/IEC 27001:2022 | A.7.14 | Secure disposal or re-use of equipment |
| ISO/IEC 27001:2022 | A.8.9 | Configuration management |
| ISO 9001:2015 | Clause 7.1 | Resources |
| SOC 2 | CC6.5 | Logical and Physical Access |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the IT Operations, justified by business need, approved by the Information Security Manager, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 26 July 2026 | IT Operations | Information Security Manager | Initial issue |
