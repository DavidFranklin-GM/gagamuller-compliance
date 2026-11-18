# Secure Development and Change Management Policy

| | |
|---|---|
| **Organisation** | GagaMuller |
| **Document type** | Policy |
| **Version** | 1.0 |
| **Classification** | Internal |
| **Owner** | IT Manager |
| **Approver** | Managing Director |
| **Review cadence** | annual |
| **Status** | UNKNOWN |
| **Approved** | Not yet approved |
| **Generated** | 25 July 2026 |

> **This document is not currently valid as audit evidence.** Held in the ISMS Library at 02-Procedures/GML-IT-PR-00011 - Software Development Procedure.docx, but no document register snapshot has been collected yet.

## 1. Purpose

How software is designed, written, reviewed, tested and released — and how changes are authorised.

## 2. Scope

This document applies to all GagaMuller personnel, contractors and third parties acting on our behalf, and to all information and systems within the scope of the management system as defined in *ISMS Scope and Context*. It applies in every country in which GagaMuller operates.

## 3. Requirements

The following requirements apply. Each is traceable to the control it satisfies, so that an assessor can move between this document and the control framework without interpretation.

**3.1 Information security in project management** — ISO 27001 A.5.8

Security requirements are addressed in project and change planning.

**3.2 Secure development life cycle** — ISO 27001 A.8.25

Secure development rules apply across the application estate, with review before merge.

**3.3 Application security requirements** — ISO 27001 A.8.26

Security requirements are defined for applications, informed by OWASP ASVS.

**3.4 Secure system architecture and engineering principles** — ISO 27001 A.8.27

Secure design principles are applied, including least privilege and no stored secrets where managed identity is available.

**3.5 Secure coding** — ISO 27001 A.8.28

Secure coding practices are applied and verified by static analysis in the pipeline.

**3.6 Security testing in development and acceptance** — ISO 27001 A.8.29

Security testing is performed before release, including dependency and secret scanning.

**3.7 Outsourced development** — ISO 27001 A.8.30

Where development is outsourced, the same security requirements and review gates apply.

**3.8 Separation of development, test and production environments** — ISO 27001 A.8.31

Environments are separated, with production deployment gated by pipeline.

**3.9 Change management** — ISO 27001 A.8.32

Changes follow a documented process with review, approval and traceability to source control.

**3.10 Test information** — ISO 27001 A.8.33

Production personal data is not used as test data; test data is synthetic or masked.

**3.11 Operational planning and control** — ISO 9001 8.1

Processes needed to meet service requirements are planned and controlled.

**3.12 Requirements for products and services** — ISO 9001 8.2

Customer requirements are determined, reviewed and communicated before commitment.

**3.13 Design and development of products and services** — ISO 9001 8.3

Application design and development is planned, reviewed, verified and validated, with records retained through source control and review history.

**3.14 Production and service provision** — ISO 9001 8.5

Service delivery is controlled, with identification, traceability and change control.

**3.15 Release of products and services** — ISO 9001 8.6

Services are released only after planned verification, evidenced by pipeline gates and approvals.

**3.16 Change Management** — SOC 2 CC8.1

Changes to infrastructure, data, software and procedures are authorised, designed, tested and approved before implementation.

**3.17 Control Activities** — SOC 2 CC5.2

General technology controls are selected and developed to support objectives.

## 4. Operational commitments

These are the recurring activities this document depends on. Each is tracked as an obligation with a named owner, and completion is recorded as dated evidence.

- Technical vulnerabilities are to be identified through assessment at least annually, and findings are remediated on a risk basis. This review has not yet been performed; the first is scheduled and tracked in the obligations register.  *(not currently evidenced)*
  - Owner: Information Security Manager · Approver: Managing Director · Cadence: annual

> **1 of 1 commitments above are not currently evidenced.** They are written as scheduled commitments rather than statements of fact, because asserting a review that has not happened would be a nonconformity in itself. Completing them through the compliance portal upgrades the wording automatically on the next generation.

## 6. Control mapping

| Framework | Reference | Control |
|---|---|---|
| ISO/IEC 27001:2022 | A.5.8 | Information security in project management |
| ISO/IEC 27001:2022 | A.8.25 | Secure development life cycle |
| ISO/IEC 27001:2022 | A.8.26 | Application security requirements |
| ISO/IEC 27001:2022 | A.8.27 | Secure system architecture and engineering principles |
| ISO/IEC 27001:2022 | A.8.28 | Secure coding |
| ISO/IEC 27001:2022 | A.8.29 | Security testing in development and acceptance |
| ISO/IEC 27001:2022 | A.8.30 | Outsourced development |
| ISO/IEC 27001:2022 | A.8.31 | Separation of development, test and production environments |
| ISO/IEC 27001:2022 | A.8.32 | Change management |
| ISO/IEC 27001:2022 | A.8.33 | Test information |
| ISO 9001:2015 | Clause 8.1 | Operational planning and control |
| ISO 9001:2015 | Clause 8.2 | Requirements for products and services |
| ISO 9001:2015 | Clause 8.3 | Design and development of products and services |
| ISO 9001:2015 | Clause 8.5 | Production and service provision |
| ISO 9001:2015 | Clause 8.6 | Release of products and services |
| SOC 2 | CC8.1 | Change Management |
| SOC 2 | CC5.2 | Control Activities |

## 7. Compliance and exceptions

Compliance with this document is mandatory. Exceptions must be requested from the IT Manager, justified by business need, approved by the Managing Director, given an expiry date, and recorded in the exceptions register. An exception without an expiry date is not an exception; it is an undocumented change of policy.

## 8. Review and document control

This document is reviewed at least annually, and additionally whenever a significant change occurs to the business, the technology estate, or the applicable legal and regulatory requirements. Review and re-approval are tracked as obligations and reminders are issued automatically before the due date.

| Version | Date | Author | Approver | Change |
|---|---|---|---|---|
| 1.0 | 25 July 2026 | IT Manager | Managing Director | Initial issue |
