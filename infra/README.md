# Deployment

## Why the order matters

SOC 2 Type II and ISO surveillance both assess whether controls **operated over a
period**. That evidence cannot be created retrospectively. Every week this is not
running is a week that will be missing from the observation window, so deployment
order is chosen to start collection as early as possible and defer everything
that can be tightened later.

## Prerequisites

- `az login` against the GagaMuller tenant
- Global Administrator or Privileged Role Administrator (for the Graph grants)
- Exchange administrator (to restrict `Mail.Send`)
- An Entra app registration for the portal sign-in (Easy Auth), with a redirect
  URI of `https://<functionapp>.azurewebsites.net/.auth/login/aad/callback`

## Steps

### 1. Deploy infrastructure

```bash
az deployment group create --resource-group rg-compliance --template-file infra/main.bicep --parameters notifySender=compliance@gagamuller.com notifyFallback=david.franklin@gagamuller.com env=prod
```

Note the `functionAppName` and `functionAppPrincipalId` outputs.

### 2. Grant Graph permissions

```bash
pwsh ./infra/grant-graph-permissions.ps1 -FunctionAppName func-gm-compliance-prod -ResourceGroup rg-compliance
```

Run with `-WhatIfOnly` first to see what will be granted. All permissions are
read-only except `Mail.Send`.

### 3. Restrict `Mail.Send` — do not skip

As an application permission, `Mail.Send` allows sending as **any** mailbox in
the tenant. The script prints the Exchange commands to bind it to the compliance
mailbox alone. Until that application access policy exists, this is an open
finding on the compliance system itself, which is not a good look during an
audit of the compliance system.

### 4. Deploy the collector

```bash
cd collector && npm install --omit=dev && func azure functionapp publish func-gm-compliance-prod
```

### 5. Verify collection before anything else

Trigger `CollectIdentityEvidence` manually and confirm rows appear in the
`EvidenceRegister` table. **At this point the observation clock is running** —
everything below can follow at a normal pace.

### 6. Move the photo function, then link the backend

See `ARCHITECTURE.md` for why this is forced rather than chosen: a static web app
supports **one** API backend, so linking this Functions app replaces the hub's
managed API, and `/api/photo` comes across with it.

1. Copy `api/photo` from the hub repo into this Functions app and switch it from
   `AZURE_CLIENT_SECRET` to the managed identity. Test it on the Functions app's
   own hostname first.
2. Link it, and set `api_location: ""` in the hub's workflow:

```bash
az staticwebapp backends link --name gm-hub --environment-name default --backend-resource-id /subscriptions/<sub>/resourceGroups/rg-compliance/providers/Microsoft.Web/sites/func-gm-compliance-prod --backend-region <region>
```

3. Confirm sign-in and the profile photo still work on `my.gagamuller.com` before
   removing the old managed `api/` directory.

Linking cannot be rehearsed in a pull-request environment, so this is done
against the live hub — sequence it so the photo function is proven working in the
linked app before the managed one is deleted.

### 7. Verify the link, then enable attestations

```bash
pwsh ./infra/verify-linked-auth.ps1 -FunctionAppName func-gm-compliance-prod -ResourceGroup rg-compliance -StaticWebAppName gm-hub
```

`RecordAttestation` fails closed until this passes. Linking creates an identity
provider on the Functions app that permits only SWA-proxied traffic; the script
confirms it is present and that no network restrictions have been added, *before*
setting the flag. A forgeable attestation is worse than no attestation — it is a
false claim in the evidence register.

Do **not** configure your own Entra provider on the Functions app. It would
compete with the linked provider and break the proxy.

### 8. Start reminders in dry run

Set `NOTIFY_DRY_RUN=true` and let `CheckObligations` run for a few days. Review
the logged subjects and `collector/test/preview.html`, confirm the owner mapping
in `OBLIGATION_OWNERS` is right, then remove the setting. Reminders that reach
the wrong person once get filtered forever.

### 9. Lock immutability — before the audit window, not before that

```bash
az storage container immutability-policy lock --account-name <storage> --container-name evidence --if-match <etag>
```

**Locking is irreversible.** The retention period can afterwards be extended but
never shortened, and the container cannot be deleted until every blob's retention
expires (7 years by default). Leave it unlocked through rollout so configuration
mistakes remain fixable; lock it once the register is known-good and before the
period an auditor will sample.

## What is deliberately not here

- **No secrets, anywhere.** Managed identity throughout, and `allowSharedKeyAccess`
  is disabled so Entra identity is the only way into storage — which is what makes
  "who touched the evidence" an answerable question.
- **No write permissions to the tenant.** The collector cannot change what it
  measures.
- **No VNet or private endpoints.** Consumption plan, public endpoint, Entra-only
  data-plane auth. Appropriate at this scale; revisit if the evidence set later
  carries customer data rather than configuration state.
