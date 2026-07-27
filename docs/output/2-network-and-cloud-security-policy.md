# Network and Cloud Security Policy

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

How the cloud estate is secured. Segregation is by identity and tenancy rather than network zones, and this states that explicitly so an auditor is not left to assume otherwise.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Information security for use of cloud services**  <span style="opacity:.6">(ISO 27001 A.5.23)</span>

Cloud services are assessed before adoption; Azure configuration is collected as evidence on a schedule.

**3.2 Capacity management**  <span style="opacity:.6">(ISO 27001 A.8.6)</span>

Capacity is monitored; hosting scales on demand and is reviewed against usage.

**3.3 Redundancy of information processing facilities**  <span style="opacity:.6">(ISO 27001 A.8.14)</span>

Redundancy is provided by zone-redundant Azure services in line with availability requirements.

**3.4 Networks security**  <span style="opacity:.6">(ISO 27001 A.8.20)</span>

Network security is provided by platform controls: TLS enforcement, HTTPS-only, and identity-based rather than network-based access control.

**3.5 Security of network services**  <span style="opacity:.6">(ISO 27001 A.8.21)</span>

Security features of platform network services are identified and enabled.

**3.6 Segregation of networks**  <span style="opacity:.6">(ISO 27001 A.8.22)</span>

Segregation is achieved by tenancy and identity boundaries rather than network segmentation, appropriate to a fully cloud-hosted estate.

**3.7 Availability**  <span style="opacity:.6">(SOC 2 A1.1)</span>

Capacity is monitored and managed to meet availability commitments.

**3.8 Logical and Physical Access**  <span style="opacity:.6">(SOC 2 CC6.6)</span>

Security measures protect against threats from outside the system boundary, including MFA and TLS enforcement.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- Policies are to be reviewed at planned intervals and when significant changes occur, and are re-approved by management. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: IT Director · Cadence: annual

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 5. Automated evidence

The following evidence is collected automatically on a schedule and retained as immutable, hashed artefacts. It is available to assessors without manual preparation.

- **Azure resource inventory and public exposure** — collected monthly, retained 1095 days

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.5.23 | Information security for use of cloud services |
| ISO/IEC 27001:2022 | A.8.6 | Capacity management |
| ISO/IEC 27001:2022 | A.8.14 | Redundancy of information processing facilities |
| ISO/IEC 27001:2022 | A.8.20 | Networks security |
| ISO/IEC 27001:2022 | A.8.21 | Security of network services |
| ISO/IEC 27001:2022 | A.8.22 | Segregation of networks |
| SOC 2 | A1.1 | Availability |
| SOC 2 | CC6.6 | Logical and Physical Access |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the IT Operations, justified by business need, approved by the Information Security Manager, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 26 July 2026 | IT Operations | Information Security Manager | Initial issue |
