# Manual obligations, notifications and attestations

This is the half of compliance that no API can produce, and the reason a polished
document set is safe to generate.

## The problem it solves

A generated ISO 27001 policy that states *"user access rights are reviewed
quarterly"* is an asset while the review happens and a **manufactured
nonconformity** the moment it stops. Auditors sample exactly these statements.
Producing beautiful documents without a mechanism behind them creates audit risk
rather than reducing it.

So every such sentence is bound to a tracked obligation:

```
document claim  ->  obligation  ->  reminder  ->  attestation  ->  evidence
```

## Components

| File | Role |
|---|---|
| `shared/obligations.js` | 15 obligations. Each carries the exact `documentClaim` it backs, what is required, evidence to retain, owner, approver, cadence and control mappings for ISO 27001 / ISO 9001 / SOC 2. |
| `shared/notify.js` | Delivery via Graph `sendMail` (managed identity) plus an optional webhook. Renders a specific, actionable reminder rather than "review due". |
| `CheckObligations/` | Timer, 08:00 weekdays. Computes status, sends reminders, logs unsupported claims. |
| `RecordAttestation/` | `POST /api/attestations`. Turns a completed review into hashed, immutable evidence. |
| `GetObligations/` | `GET /api/obligations`. Read model for the dashboard. |

## Status bands

| Status | Meaning |
|---|---|
| `OK` | Completed within cadence. The claim is supported. |
| `DUE_SOON` | Within `leadDays` of the due date. Claim still supported. |
| `OVERDUE` | Past due. **Claim unsupported.** |
| `ESCALATED` | Past due by more than `escalateAfterDays`. **Claim unsupported.** |
| `BASELINE` | Never recorded. **Claim unsupported.** |

`BASELINE` is deliberately separate from `ESCALATED`. On day one nothing has been
recorded; describing fifteen never-yet-performed reviews as "escalated" is untrue
and is the fastest way to teach people these emails mean nothing.

## Design decisions worth knowing

**Notifications are capped per run** (`NOTIFY_MAX_PER_RUN`, default 3), highest
urgency first. A fifteen-email dump on day one gets filtered; a short daily queue
gets worked through.

**Repeats are suppressed** to one per obligation per status band per 7 days, so a
reminder still means something when it arrives.

**Attestations cannot be forged.** `RecordAttestation` refuses to run unless
`PLATFORM_AUTH_ENFORCED=true`, because `x-ms-client-principal` is only
trustworthy when App Service Authentication is enabled — the platform then strips
any client-supplied copy. An attestation is the sole proof a human review
happened, so it is the one thing that must never be spoofable.

**A bare "done" tick is rejected.** The endpoint requires a description and at
least one evidence reference. Accepting a tick would make the register look
complete while proving nothing — worse than an obvious gap.

**Nothing can be edited.** A mistaken attestation is superseded by a later one and
both remain visible. Silent correction is precisely what auditors look for.

## Configuration

| Setting | Purpose |
|---|---|
| `EVIDENCE_STORAGE_ACCOUNT` | Storage account name (managed identity, no keys) |
| `NOTIFY_SENDER` | Mailbox Graph sends from, e.g. `compliance@gagamuller.com` |
| `OBLIGATION_OWNERS` | `id:email` pairs, comma separated |
| `NOTIFY_FALLBACK` | Backstop recipient when no mapping exists |
| `NOTIFY_MAX_PER_RUN` | Reminder cap per run (default 3) |
| `NOTIFY_WEBHOOK_URL` | Optional Teams / Power Automate endpoint |
| `NOTIFY_DRY_RUN` | `true` logs instead of sending |
| `COMPLIANCE_PORTAL_URL` | Base URL for the "Record completion" button |
| `PLATFORM_AUTH_ENFORCED` | Must be `true`; confirms Easy Auth is on |

`Mail.Send` is an application permission. Restrict it to the single sending
mailbox with an Exchange application access policy — otherwise the identity can
send as anyone in the tenant.

## Local preview

```
node test/preview-notifications.js
```

Prints today's position and writes `test/preview.html` so wording can be reviewed
before it reaches a colleague. Set `SIM_COMPLETIONS` to a JSON map of
`obligationId -> ISO date` to simulate history.
