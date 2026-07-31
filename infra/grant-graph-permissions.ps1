<#
.SYNOPSIS
  Grant the compliance Function App's managed identity the Microsoft Graph
  application permissions it needs.

.DESCRIPTION
  Application role assignments to a managed identity cannot be expressed in
  Bicep, so this runs once after deployment. It requires Global Administrator or
  Privileged Role Administrator.

  Every permission except Mail.Send is READ-ONLY. The collector is architecturally
  incapable of changing the tenant, which is the property that makes it safe to
  run unattended on a schedule.

  Mail.Send is the one exception and the one to be careful with: as an
  application permission it can send as ANY mailbox in the tenant. Constrain it
  to the single compliance mailbox with an Exchange application access policy -
  the command is printed at the end and is NOT optional.

.EXAMPLE
  .\grant-graph-permissions.ps1 -FunctionAppName func-gm-compliance-prod -ResourceGroup rg-compliance
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $FunctionAppName,
  [Parameter(Mandatory)] [string] $ResourceGroup,
  [switch] $WhatIfOnly
)

$ErrorActionPreference = 'Stop'

# Microsoft Graph resource app ID - constant across all tenants
$graphAppId = '00000003-0000-0000-c000-000000000000'

$permissions = @(
  @{ Name = 'Directory.Read.All';                       Why = 'users, groups and directory role membership' }
  @{ Name = 'Policy.Read.All';                          Why = 'Conditional Access policy configuration' }
  @{ Name = 'DeviceManagementManagedDevices.Read.All';  Why = 'Intune device compliance state' }
  @{ Name = 'AuditLog.Read.All';                        Why = 'sign-in logs and risk detections' }
  @{ Name = 'Reports.Read.All';                         Why = 'authentication method registration report' }
  @{ Name = 'Application.Read.All';                     Why = 'app registration secret and certificate expiry' }
  @{ Name = 'ProfilePhoto.Read.All';                    Why = 'profile photos for the hub (migrated from managed functions)' }
  @{ Name = 'IdentityRiskyUser.Read.All';               Why = 'users flagged at risk by Identity Protection' }
  @{ Name = 'IdentityRiskEvent.Read.All';               Why = 'risk detections over the collection period' }
  @{ Name = 'Mail.Send';                                Why = 'obligation reminder emails (RESTRICT - see below)' }
)

# The two Identity Protection permissions need Entra ID P2 on the accounts being
# reported on. Without it the endpoints return nothing and sign-in records carry
# riskLevel "hidden" - which the collector records as hidden rather than as no
# risk, because a zero there would read as an all-clear nobody had earned.

Write-Host "Resolving managed identity for $FunctionAppName..." -ForegroundColor Cyan
$principalId = az webapp identity show `
  --name $FunctionAppName --resource-group $ResourceGroup `
  --query principalId -o tsv

if (-not $principalId) { throw "No system-assigned identity found on $FunctionAppName." }
Write-Host "  principalId: $principalId"

Write-Host "Resolving Microsoft Graph service principal..." -ForegroundColor Cyan
$graphSpId = az ad sp show --id $graphAppId --query id -o tsv
$appRoles  = az ad sp show --id $graphAppId --query "appRoles" -o json | ConvertFrom-Json

# Roles already assigned, so re-running is safe and idempotent
$existing = az rest --method GET `
  --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$principalId/appRoleAssignments" `
  --query "value[].appRoleId" -o json | ConvertFrom-Json

foreach ($p in $permissions) {
  $role = $appRoles | Where-Object { $_.value -eq $p.Name -and $_.allowedMemberTypes -contains 'Application' }
  if (-not $role) {
    Write-Warning "  Role not found in this tenant: $($p.Name)"
    continue
  }

  if ($existing -contains $role.id) {
    Write-Host "  already granted: $($p.Name)" -ForegroundColor DarkGray
    continue
  }

  if ($WhatIfOnly) {
    Write-Host "  WOULD GRANT: $($p.Name)  ($($p.Why))" -ForegroundColor Yellow
    continue
  }

  $body = @{
    principalId = $principalId
    resourceId  = $graphSpId
    appRoleId   = $role.id
  } | ConvertTo-Json -Compress

  $tmp = New-TemporaryFile
  Set-Content -Path $tmp -Value $body -Encoding utf8

  az rest --method POST `
    --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$principalId/appRoleAssignments" `
    --headers "Content-Type=application/json" `
    --body "@$tmp" | Out-Null

  Remove-Item $tmp -Force
  Write-Host "  granted: $($p.Name)  ($($p.Why))" -ForegroundColor Green
}

# Azure RBAC, not Graph: the resource inventory collector reads the control
# plane. Reader is the whole grant - it cannot change anything, and it cannot
# read a data plane, so no blob content, key vault secret or database row is
# reachable with it.
Write-Host ""
Write-Host "Granting Reader on the subscription (resource inventory)..." -ForegroundColor Cyan
$subId = az account show --query id -o tsv
$scope = "/subscriptions/$subId"
$hasReader = az role assignment list --assignee $principalId --scope $scope `
  --query "[?roleDefinitionName=='Reader'] | length(@)" -o tsv

if ($hasReader -eq '0') {
  if ($WhatIfOnly) {
    Write-Host "  would grant: Reader on $scope" -ForegroundColor Yellow
  } else {
    az role assignment create --assignee $principalId --role Reader --scope $scope | Out-Null
    Write-Host "  granted: Reader on $scope" -ForegroundColor Green
  }
} else {
  Write-Host "  already holds Reader on $scope" -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "REQUIRED FOLLOW-UP - restrict Mail.Send" -ForegroundColor Red
Write-Host @"
Mail.Send as an application permission currently allows this identity to send as
any mailbox in the tenant. Constrain it to the compliance mailbox only:

  # Exchange Online PowerShell, as an Exchange administrator
  New-DistributionGroup -Name "ComplianceSenderScope" -Type Security ``
    -Members compliance@gagamuller.com

  New-ApplicationAccessPolicy ``
    -AppId <the Function App's managed identity client/app ID> ``
    -PolicyScopeGroupId ComplianceSenderScope ``
    -AccessRight RestrictAccess ``
    -Description "Compliance reminder sender - single mailbox only"

  Test-ApplicationAccessPolicy -Identity someone.else@gagamuller.com -AppId <appId>
  # expect AccessCheckResult : Denied

Until that policy exists, treat Mail.Send as an open finding on this system.
"@ -ForegroundColor Yellow
