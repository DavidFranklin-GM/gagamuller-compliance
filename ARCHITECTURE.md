# Architecture — surfacing on my.gagamuller.com

The compliance portal is a section of the existing hub, not a separate app. That
decision is settled by a platform constraint rather than preference: a static web
app can have **one** API backend, so the compliance API and the hub's API must be
the same Functions app.

```
                    my.gagamuller.com  (gm-hub, SWA Standard)
                    ├── SPA  ──────────  /compliance  (portal UI)
                    └── /api/*  proxied
                              │
                              ▼
              func-gm-compliance-prod  (Functions, consumption)
              ├── HTTP   GetObligations      /api/obligations
              ├── HTTP   RecordAttestation   /api/attestations
              ├── HTTP   Photo               /api/photo      (moved from the hub)
              ├── TIMER  CollectIdentityEvidence   02:00 Mondays
              └── TIMER  CheckObligations          08:00 weekdays
                              │  managed identity, read-only
                              ▼
              Microsoft Graph        Evidence storage (immutable blobs + tables)
```

## Why one Functions app rather than two

Static Web Apps managed functions cannot do two things this system needs: they are
HTTP-trigger only, and they have **no managed identity**. The collectors need
timer triggers and the evidence store now refuses shared-key access, so the work
cannot live in managed functions at all.

Linking a bring-your-own Functions app solves both — and it is all-or-nothing.
Linking replaces the hub's managed API entirely, so `/api/photo` moves across
with it.

## What the move fixes

The photo function currently authenticates to Graph with a client secret
(`api/photo/index.js`, `AZURE_CLIENT_SECRET`). In the linked Functions app it uses
the same managed identity as the collectors, and that secret goes away.

This estate has already had two app-registration secrets expire unnoticed for over
a year. Removing one more expiry-driven outage from the critical path of a
user-visible feature is worth having.

## How direct access is prevented

Linking creates an identity provider on the Functions app named
**"Azure Static Web Apps (Linked)"** which permits only traffic proxied through the
static web app. Requests to `func-gm-compliance-prod.azurewebsites.net` directly
are rejected by the platform before any code runs.

This is what makes the attestation guard sound. `RecordAttestation` identifies the
attesting person from `x-ms-client-principal`; that header is trustworthy only
because a request cannot arrive from anywhere except the hub, where the user has
already authenticated against the tenant-pinned Entra provider.

`PLATFORM_AUTH_ENFORCED` stays `false` until `infra/verify-linked-auth.ps1`
confirms the link and the provider. A forgeable attestation is worse than a
missing one — it is a false claim in the evidence register.

## Constraints this imposes

| Constraint | Consequence |
|---|---|
| One backend per static web app | `/api/photo` must move into the Functions app; nothing else can be linked later |
| `api_location` must be `""` | The hub's GitHub workflow currently sets `api_location: "api"` — this changes |
| No IP restrictions or private endpoints on the backend | SWA proxies from outside your VNet. Access control is identity-based, not network-based |
| Not supported in pull-request environments | The link cannot be rehearsed in a preview environment before going live |
| 45-second maximum request duration | Fine for these endpoints; relevant if evidence export is added later |

The pull-request limitation is the one to plan around: this change is made against
the live hub and cannot be fully tested in staging first. Sequence it so the photo
function is proven working in the linked app before the old managed API is
removed.

## Theme

Because the portal is a route inside the hub SPA rather than a separate app, it
uses the hub's `src/theme.js` and `src/styles/theme.css` directly. The
`#theme=light|dark` fragment convention does **not** apply here — that exists for
links out to separately hosted apps (world clock, org chart, calendar). Same
palette, same tokens, one less moving part.

See `UI-CONVENTIONS.md` for the palette and the status-colour mapping.

## Sequencing

Deploy and prove the collectors **before** touching the hub. Collection is the
time-critical piece — SOC 2 Type II evidence cannot be created retrospectively, so
every week not collecting is a week missing from the observation window. The link,
the photo migration and the portal UI are all reversible and can follow.

1. Deploy the Functions app; verify timer collection writes evidence rows
2. Move `api/photo` into the Functions app; test against its own hostname
3. Link the backend, set `api_location: ""`, confirm photo and sign-in still work
4. Run `verify-linked-auth.ps1` to enable attestation recording
5. Build the portal UI at `/compliance` in the hub
