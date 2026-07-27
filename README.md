# GagaMuller Compliance Platform

Continuous evidence collection, obligation tracking and document generation for
**ISO/IEC 27001:2022**, **ISO 9001:2015** and **SOC 2**, surfacing at
`my.gagamuller.com/compliance`.

## The problem it solves

Most compliance tooling reports a reassuring percentage derived from *mappings* —
controls someone has claimed are addressed. That number is high on day one and
tells you nothing about whether you will pass, because auditors do not sample
mappings. They sample evidence.

This platform only counts a control as covered when the evidence is **current**:
a collector that has run recently, a review completed within its cadence, or an
approved and in-date document. The number starts at 0% and is worth reading.

The same principle governs the generated documents. A policy asserting *"user
access rights are reviewed quarterly"* is an asset while the reviews happen and a
manufactured nonconformity the moment they stop — the assessor reads the claim,
asks for the last three, and writes it up. So every claim is bound to a tracked
obligation, and the generator will not assert one that has lapsed. It rewrites it
as a scheduled commitment instead.

```
document claim  ->  obligation  ->  reminder  ->  attestation  ->  evidence
```

## Structure

| Path | What it is |
|---|---|
| `collector/` | Azure Functions app: timer collectors, obligation checks, HTTP API |
| `collector/shared/frameworks/` | ISO 27001 (93 Annex A controls + clauses 4–10), ISO 9001, SOC 2 TSC |
| `collector/shared/controls.js` | 8 automated collectors and their control mappings |
| `collector/shared/obligations.js` | 15 manual obligations — the reviews no API can produce |
| `collector/shared/documents.js` | 28-document management system and its control mappings |
| `collector/shared/coverage.js` | Joins all three evidence sources against the frameworks |
| `collector/shared/render.js` | Document and Statement of Applicability renderer |
| `docs/generate.js` | CLI wrapper for offline generation |
| `portal/` | React views mounted at `/compliance` inside the hub SPA |
| `infra/` | Bicep, Graph permission grants, link verification |

## Coverage

All 93 Annex A controls, all 23 management clauses, 28 ISO 9001 clauses and 38
in-scope SOC 2 criteria are mapped to at least one evidence source. 24 of the 28
ISO 9001 clauses share evidence with ISO 27001 — both use the Annex SL structure —
which is what makes a combined audit materially cheaper than two programmes.

| Evidence source | Count | Covers |
|---|---|---|
| Automated collectors | 8 | Identity, MFA, privileged roles, Conditional Access, device compliance, sign-in risk, Azure resources, secret expiry |
| Manual obligations | 15 | Access reviews, management review, internal audit, BC exercise, backup restore, training, supplier review, pen test |
| Documents | 28 | Policies, procedures and registers across three tiers |

## Running it

```bash
node docs/generate.js --out docs/output
```

Generates the full document set, Statement of Applicability and readiness summary
at the day-one position — no approvals, no completed reviews, no collection. That
default is deliberate: it shows what the documents honestly say before evidence
exists.

```bash
cd collector && node test/preview-notifications.js
```

Shows what the reminder engine would send today and writes a light/dark preview of
the emails.

```bash
cd portal && npm run build-preview && npm run smoke
```

Builds the portal against generated fixtures and runs the smoke test.

## Deployment

See `infra/README.md` for the full sequence and `ARCHITECTURE.md` for why the
portal lives inside the hub rather than beside it.

The ordering matters: **deploy and prove the collectors before touching the hub.**
SOC 2 Type II evidence cannot be created retrospectively, so the date collection
starts is the earliest date an observation window can open. Every week not
collecting is a week missing from that window. The backend link, the photo
migration and the portal UI are all reversible and can follow at a normal pace.

## Design decisions worth knowing

**No secrets anywhere.** Managed identity throughout, and `allowSharedKeyAccess`
is disabled on the evidence storage account so Entra identity is the only way in —
which is what makes "who touched the evidence" an answerable question. Two app
registration secrets in this estate previously expired unnoticed for over a year.

**Read-only against the tenant.** Every Graph permission except `Mail.Send` is
read-only, so the collector cannot change what it measures.

**Attestations cannot be forged.** `RecordAttestation` and `ApproveDocument` both
refuse to run unless `PLATFORM_AUTH_ENFORCED=true`, and take the acting person
from the platform principal rather than a form field. An attestation is the sole
proof a human review happened; if it were forgeable the whole management system
claim would collapse.

**A bare "done" tick is rejected.** Attestation requires a description and at
least one evidence reference. Accepting a tick would make the register look
complete while proving nothing — worse than an obvious gap, because nobody goes
looking for it until the auditor does.

**Nothing can be edited.** Every record is append-only and hashed. A mistaken
attestation is superseded by a later one and both remain visible; silent
correction is exactly what assessors look for.

**Reminders are rate-limited.** Three per run, highest urgency first, one per
obligation per status band per week. On day one all 15 obligations need a
baseline; mailing them at once guarantees they are all filtered.

**No copyrighted standard text.** Control identifiers and titles are factual
references. Every implementation description is GagaMuller's own wording. A
certification body wants to read how we implement a control, not the standard
read back to them.
