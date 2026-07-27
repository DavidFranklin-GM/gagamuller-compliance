<#
.SYNOPSIS
  Verify the Function App is correctly linked to the gm-hub static web app, then
  enable attestation recording.

.DESCRIPTION
  This REPLACES the earlier enable-easy-auth.ps1 approach, which configured an
  Entra identity provider directly on the Function App. That would now be wrong,
  and actively harmful: linking a Functions app to a Static Web App creates its
  own identity provider named "Azure Static Web Apps (Linked)" which permits
  ONLY traffic proxied through the static web app. Adding a competing provider
  would break the proxy.

  The linked provider is what makes the attestation guard sound. RecordAttestation
  trusts x-ms-client-principal to identify who performed a review; that header is
  only trustworthy if the request cannot arrive from anywhere except the hub. The
  linked provider enforces exactly that - direct calls to
  <functionapp>.azurewebsites.net are rejected by the platform before any code
  runs.

  So this script verifies the link exists before setting PLATFORM_AUTH_ENFORCED,
  and refuses if it does not. An attestation that could be forged is worse than
  no attestation, because it is a false claim sitting in the evidence register.

.NOTES
  The Function App must NOT have IP restrictions or private endpoints. Static Web
  Apps proxies from outside your virtual network, so a network-isolated backend
  is unreachable and unsupported. Access control here is identity-based, not
  network-based.

.EXAMPLE
  .\verify-linked-auth.ps1 -FunctionAppName func-gm-compliance-prod -ResourceGroup rg-compliance -StaticWebAppName gm-hub
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $FunctionAppName,
  [Parameter(Mandatory)] [string] $ResourceGroup,
  [Parameter(Mandatory)] [string] $StaticWebAppName
)

$ErrorActionPreference = 'Stop'
$fail = @()

Write-Host "1. Checking the static web app is on the Standard plan..." -ForegroundColor Cyan
$swaSku = az staticwebapp show --name $StaticWebAppName --query "sku.name" -o tsv
Write-Host "   sku: $swaSku"
if ($swaSku -ne 'Standard') { $fail += "Static web app '$StaticWebAppName' is '$swaSku'. Bring-your-own-functions requires Standard." }

Write-Host "2. Checking the function app is linked as the backend..." -ForegroundColor Cyan
$linked = az staticwebapp backends show --name $StaticWebAppName --environment-name default 2>$null | ConvertFrom-Json
$linkedId = $linked.backendResourceId
if ($linkedId) { Write-Host "   linked backend: $linkedId" } else { Write-Host "   linked backend: NONE" -ForegroundColor Yellow }
if (-not $linkedId -or $linkedId -notlike "*/$FunctionAppName") {
  $fail += "Function app '$FunctionAppName' is not the linked backend of '$StaticWebAppName'."
}

Write-Host "3. Checking the linked identity provider blocks direct access..." -ForegroundColor Cyan

# Read authsettingsV2 directly. `az webapp auth show` reports the v1 settings and
# returns nulls for everything here even when auth is fully enabled - which reads
# as "authentication is off" and would fail this check on a correctly configured
# app. The linked provider only exists in v2.
$sub = az account show --query id -o tsv
$uri = "https://management.azure.com/subscriptions/$sub/resourceGroups/$ResourceGroup/providers/Microsoft.Web/sites/$FunctionAppName/config/authsettingsV2?api-version=2023-12-01"
$auth = az rest --method GET --uri $uri | ConvertFrom-Json

$authEnabled  = $auth.properties.platform.enabled
$requireAuth  = $auth.properties.globalValidation.requireAuthentication
$unauthAction = $auth.properties.globalValidation.unauthenticatedClientAction
$swaProvider  = $auth.properties.identityProviders.azureStaticWebApps

Write-Host "   platform.enabled            : $authEnabled"
Write-Host "   requireAuthentication       : $requireAuth"
Write-Host "   unauthenticatedClientAction : $unauthAction"
Write-Host "   azureStaticWebApps provider : $(if ($swaProvider.enabled) { "enabled, pinned to $($swaProvider.registration.clientId)" } else { 'ABSENT' })"

if (-not $authEnabled) {
  $fail += "App Service Authentication is OFF on '$FunctionAppName'. Direct requests would bypass the hub and x-ms-client-principal could be forged."
}
if (-not $requireAuth) {
  $fail += "requireAuthentication is false. Unauthenticated callers could reach the API directly."
}
if (-not $swaProvider.enabled) {
  $fail += "The 'azureStaticWebApps' identity provider is missing. This is what restricts the API to traffic proxied through the static web app - without it, direct calls are possible and an attestation could be forged."
}

Write-Host "4. Checking no network restrictions (unsupported with a linked backend)..." -ForegroundColor Cyan
$restrictions = az webapp config access-restriction show --name $FunctionAppName --resource-group $ResourceGroup | ConvertFrom-Json
$rules = @($restrictions.ipSecurityRestrictions | Where-Object { $_.name -ne 'Allow all' })
if ($rules.Count -gt 0) {
  Write-Warning "   $($rules.Count) access restriction rule(s) present. Static Web Apps proxies from outside your VNet and will be blocked."
  $fail += "Remove IP access restrictions from '$FunctionAppName'."
} else {
  Write-Host "   none"
}

Write-Host ""
if ($fail.Count -gt 0) {
  Write-Host "NOT enabling attestation recording. Resolve these first:" -ForegroundColor Red
  $fail | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}

Write-Host "All checks passed. Enabling attestation recording..." -ForegroundColor Cyan
az webapp config appsettings set `
  --name $FunctionAppName --resource-group $ResourceGroup `
  --settings PLATFORM_AUTH_ENFORCED=true | Out-Null

Write-Host "Done. Attestations are now recordable and attributable to a named person." -ForegroundColor Green
Write-Host ""
Write-Host "Confirm direct access is refused (expect 401/403, never 200):" -ForegroundColor Yellow
Write-Host "  curl -i https://$FunctionAppName.azurewebsites.net/api/obligations"
Write-Host "And that it works through the hub (expect 200 when signed in):" -ForegroundColor Yellow
Write-Host "  https://my.gagamuller.com/api/obligations"
