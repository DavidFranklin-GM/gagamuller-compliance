<#
.SYNOPSIS
  Grant the compliance Function App's managed identity read access to the staff
  calendar CSVs.

.DESCRIPTION
  The /api/cal/* routes read the staff calendar CSV and JSON files from a private
  blob container. The grant is Storage Blob Data Reader scoped to that one
  container, so the identity cannot read anything else in the storage account and
  cannot write to the container. Idempotent: re-running does nothing if the
  assignment exists.

  ALREADY APPLIED on 26 Nov 2026 (principal 7a807bff-5db7-46f4-8f95-adb70b3f2e7b
  on rgitproda6c2/employee-calendar-data). This script records it so the grant can
  be reproduced.

.EXAMPLE
  .\grant-calendar-storage.ps1 -FunctionAppName func-gm-compliance-prod -ResourceGroup rg-it-prod `
    -StorageAccount rgitproda6c2 -Container employee-calendar-data
#>

[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $FunctionAppName,
  [Parameter(Mandatory)] [string] $ResourceGroup,
  [Parameter(Mandatory)] [string] $StorageAccount,
  [Parameter(Mandatory)] [string] $Container,
  [string] $StorageResourceGroup = $ResourceGroup,
  [switch] $WhatIfOnly
)

$ErrorActionPreference = 'Stop'

# The Function App may live in a different resource group from the storage account.
$principalId = az webapp identity show `
  --name $FunctionAppName --resource-group $ResourceGroup `
  --query principalId -o tsv
if ($LASTEXITCODE -ne 0) { throw "az webapp identity show failed for $FunctionAppName; check az login and the subscription." }
if (-not $principalId) { throw "No system-assigned identity found on $FunctionAppName." }

$subId = az account show --query id -o tsv
if ($LASTEXITCODE -ne 0 -or -not $subId) { throw 'az account show failed; run az login.' }
$scope = "/subscriptions/$subId/resourceGroups/$StorageResourceGroup/providers/Microsoft.Storage/storageAccounts/$StorageAccount/blobServices/default/containers/$Container"

$has = az role assignment list --assignee $principalId --scope $scope `
  --query "[?roleDefinitionName=='Storage Blob Data Reader'] | length(@)" -o tsv

if ($LASTEXITCODE -ne 0) { throw "az role assignment list failed for scope $scope; check az login and the subscription." }

# Only a count that parses to more than zero means the grant exists.
$count = 0
if ([int]::TryParse("$has", [ref]$count) -and $count -gt 0) {
  Write-Host "  already holds Storage Blob Data Reader on $scope" -ForegroundColor DarkGray
} elseif ($WhatIfOnly) {
  Write-Host "  would grant: Storage Blob Data Reader on $scope" -ForegroundColor Yellow
} else {
  az role assignment create --assignee-object-id $principalId --assignee-principal-type ServicePrincipal `
    --role 'Storage Blob Data Reader' --scope $scope | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "az role assignment create failed for scope $scope." }
  Write-Host "  granted: Storage Blob Data Reader on $scope" -ForegroundColor Green
}
