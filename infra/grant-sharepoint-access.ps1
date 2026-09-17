<#
.SYNOPSIS
  Grant the collector read access to the ISMS Library, and nothing else.

.DESCRIPTION
  The document register collector reads the controlled ISMS library so that
  version, approval status and Annex A mapping come from the library itself
  rather than a copy that drifts.

  This uses Sites.Selected rather than Sites.Read.All deliberately.
  Sites.Read.All would grant read over every SharePoint site in the tenant -
  HR, finance, everything - to a compliance collector that needs one library.
  Sites.Selected grants NOTHING on its own: it is inert until step 2 names a
  specific site, and the grant there is 'read', so the collector still cannot
  change what it measures.

  Two steps, two different admin roles, deliberately separate:
    1. Application permission on the managed identity  - Global Administrator
                                                          or Privileged Role Administrator
    2. Site-level grant on one site                    - SharePoint Administrator

.NOTES
  Run with -WhatIfOnly first to see what would be granted.

.EXAMPLE
  pwsh ./infra/grant-sharepoint-access.ps1 -WhatIfOnly
  pwsh ./infra/grant-sharepoint-access.ps1
#>

[CmdletBinding()]
param(
  [string] $FunctionAppName    = 'func-gm-compliance-prod',
  [string] $ResourceGroup      = 'rg-compliance',
  [string] $SiteHostname       = 'gagamullerltd.sharepoint.com',
  [string] $SitePath           = '/sites/ISMS-ISO270012022',
  [switch] $WhatIfOnly
)

$ErrorActionPreference = 'Stop'

foreach ($m in 'Microsoft.Graph.Authentication','Microsoft.Graph.Applications') {
  if (-not (Get-Module -ListAvailable -Name $m)) {
    throw "Missing module $m. Install with: Install-Module Microsoft.Graph -Scope CurrentUser"
  }
}

Write-Host '1. Resolving the function app managed identity...' -ForegroundColor Cyan
$miObjectId = ([string](az functionapp identity show `
  --name $FunctionAppName --resource-group $ResourceGroup --query principalId -o tsv)).Trim()
if (-not $miObjectId) { throw "No system-assigned identity on $FunctionAppName." }
$miAppId = ([string](az ad sp show --id $miObjectId --query appId -o tsv)).Trim()
Write-Host "   object id : $miObjectId"
Write-Host "   app id    : $miAppId"

Connect-MgGraph -Scopes 'AppRoleAssignment.ReadWrite.All','Application.Read.All','Sites.FullControl.All' -NoWelcome

Write-Host '2. Checking the Sites.Selected application permission...' -ForegroundColor Cyan
$graphSp = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"
$role = $graphSp.AppRoles | Where-Object {
  $_.Value -eq 'Sites.Selected' -and $_.AllowedMemberTypes -contains 'Application'
}
$existing = Get-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $miObjectId -ErrorAction SilentlyContinue |
  Where-Object { $_.AppRoleId -eq $role.Id }

if ($existing) {
  Write-Host '   already granted' -ForegroundColor Green
} elseif ($WhatIfOnly) {
  Write-Host '   WOULD GRANT Sites.Selected (grants no access on its own)' -ForegroundColor Yellow
} else {
  New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $miObjectId `
    -PrincipalId $miObjectId -ResourceId $graphSp.Id -AppRoleId $role.Id | Out-Null
  Write-Host '   granted' -ForegroundColor Green
}

Write-Host "3. Granting read on $SitePath only..." -ForegroundColor Cyan
$site = Invoke-MgGraphRequest -Method GET `
  -Uri "https://graph.microsoft.com/v1.0/sites/$($SiteHostname):$($SitePath)"
Write-Host "   site: $($site.displayName)  [$($site.id)]"

$current = Invoke-MgGraphRequest -Method GET `
  -Uri "https://graph.microsoft.com/v1.0/sites/$($site.id)/permissions"
$already = $current.value | Where-Object {
  $_.grantedToIdentities.application.id -contains $miAppId
}

if ($already) {
  Write-Host "   already granted: $($already.roles -join ', ')" -ForegroundColor Green
} elseif ($WhatIfOnly) {
  Write-Host "   WOULD GRANT 'read' on this site to $miAppId" -ForegroundColor Yellow
} else {
  <#
    The body is serialised here rather than handed over as a hashtable.

    Invoke-MgGraphRequest serialises a hashtable itself, and on the values az
    returns it walks into the string's own .Chars indexer instead of treating
    the string as a primitive, then fails with

      Self referencing loop detected for property 'Value' ...
      Path 'grantedToIdentities[0].application.id.Chars'

    which reads like a Graph problem and is not one. Converting to JSON first,
    with the ids cast to plain strings, gives the cmdlet nothing to recurse into.
  #>
  $body = @{
    roles = @('read')
    grantedToIdentities = @(@{
      application = @{ id = [string]$miAppId; displayName = [string]$FunctionAppName }
    })
  } | ConvertTo-Json -Depth 6 -Compress

  Invoke-MgGraphRequest -Method POST `
    -Uri "https://graph.microsoft.com/v1.0/sites/$($site.id)/permissions" `
    -Body $body -ContentType 'application/json' | Out-Null
  Write-Host '   granted read' -ForegroundColor Green
}

Write-Host ''
Write-Host 'Verify with:' -ForegroundColor Yellow
Write-Host "  Invoke-MgGraphRequest -Method GET -Uri `"https://graph.microsoft.com/v1.0/sites/$($site.id)/permissions`""
Write-Host ''
Write-Host 'The collector can now read this one site, and write nothing anywhere.' -ForegroundColor Green
