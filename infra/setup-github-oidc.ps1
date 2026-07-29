<#
.SYNOPSIS
  Give the GitHub deploy workflow permission to publish the collector, without
  creating a secret.

.DESCRIPTION
  Creates an Entra app registration whose only capability is to be assumed by
  one workflow, in one repository, on one branch - and grants it rights over one
  Function App.

  WHY FEDERATED CREDENTIALS RATHER THAN A PUBLISH PROFILE
  A publish profile is a long-lived credential pasted into GitHub Secrets. This
  estate has already had two app-registration secrets expire unnoticed for over
  a year, and the entire design is built on not having secrets: managed identity
  to Graph, managed identity to storage, shared key access disabled outright.
  Putting the one long-lived credential in the system on the deployment path
  would undo that.

  A federated credential has nothing to expire and nothing to leak. GitHub
  presents a signed token describing the repo, branch and workflow; Entra trusts
  it only if all three match the subject recorded below.

  SCOPE
  Website Contributor on the Function App alone - not the resource group. The
  workflow can deploy code and read configuration. It cannot touch the evidence
  storage account, the immutability policy, or the alert rules.

.EXAMPLE
  pwsh ./infra/setup-github-oidc.ps1 -WhatIfOnly
  pwsh ./infra/setup-github-oidc.ps1
#>

[CmdletBinding()]
param(
  [string] $Repository      = 'DavidFranklin-GM/gagamuller-compliance',
  [string] $Branch          = 'main',
  [string] $AppName         = 'github-gagamuller-compliance-deploy',
  [string] $FunctionAppName = 'func-gm-compliance-prod',
  [string] $ResourceGroup   = 'rg-compliance',
  [switch] $WhatIfOnly
)

$ErrorActionPreference = 'Stop'

$subscriptionId = az account show --query id -o tsv
$tenantId       = az account show --query tenantId -o tsv
Write-Host "subscription : $subscriptionId"
Write-Host "tenant       : $tenantId`n"

Write-Host '1. App registration...' -ForegroundColor Cyan
$appId = az ad app list --display-name $AppName --query "[0].appId" -o tsv
if ($appId) {
  Write-Host "   exists: $appId" -ForegroundColor Green
} elseif ($WhatIfOnly) {
  Write-Host "   WOULD CREATE $AppName" -ForegroundColor Yellow
} else {
  $appId = az ad app create --display-name $AppName --query appId -o tsv
  az ad sp create --id $appId | Out-Null
  Write-Host "   created: $appId" -ForegroundColor Green
}

Write-Host '2. Federated credentials...' -ForegroundColor Cyan
# One per trust context. The branch credential covers pushes to main; the
# environment credential is what the deploy job actually presents, because the
# job declares `environment: production`. Both are needed - a missing
# environment credential fails at deploy time with an opaque AADSTS70021.
$subjects = @(
  @{ name = 'main-branch'; subject = "repo:$($Repository):ref:refs/heads/$Branch" },
  @{ name = 'production-env'; subject = "repo:$($Repository):environment:production" }
)

foreach ($s in $subjects) {
  if ($WhatIfOnly) { Write-Host "   WOULD ADD $($s.name): $($s.subject)" -ForegroundColor Yellow; continue }
  $existing = az ad app federated-credential list --id $appId --query "[?name=='$($s.name)'].name" -o tsv
  if ($existing) { Write-Host "   $($s.name): exists" -ForegroundColor Green; continue }

  $body = @{
    name      = $s.name
    issuer    = 'https://token.actions.githubusercontent.com'
    subject   = $s.subject
    audiences = @('api://AzureADTokenExchange')
  } | ConvertTo-Json -Compress

  $tmp = New-TemporaryFile
  Set-Content -Path $tmp -Value $body -Encoding utf8
  az ad app federated-credential create --id $appId --parameters "@$tmp" | Out-Null
  Remove-Item $tmp -Force
  Write-Host "   $($s.name): added" -ForegroundColor Green
}

Write-Host '3. Role assignment on the Function App only...' -ForegroundColor Cyan
$scope = "/subscriptions/$subscriptionId/resourceGroups/$ResourceGroup/providers/Microsoft.Web/sites/$FunctionAppName"
if ($WhatIfOnly) {
  Write-Host "   WOULD GRANT 'Website Contributor' at $scope" -ForegroundColor Yellow
} else {
  $spId = az ad sp show --id $appId --query id -o tsv
  $have = az role assignment list --assignee $spId --scope $scope --query "[?roleDefinitionName=='Website Contributor'].id" -o tsv
  if ($have) {
    Write-Host '   already assigned' -ForegroundColor Green
  } else {
    az role assignment create --assignee-object-id $spId --assignee-principal-type ServicePrincipal `
      --role 'Website Contributor' --scope $scope | Out-Null
    Write-Host '   granted' -ForegroundColor Green
  }
}

Write-Host ''
Write-Host 'Add these as repository VARIABLES (not secrets - they are identifiers):' -ForegroundColor Yellow
Write-Host "  gh variable set AZURE_CLIENT_ID       --repo $Repository --body `"$appId`""
Write-Host "  gh variable set AZURE_TENANT_ID       --repo $Repository --body `"$tenantId`""
Write-Host "  gh variable set AZURE_SUBSCRIPTION_ID --repo $Repository --body `"$subscriptionId`""
Write-Host ''
Write-Host 'Then create a "production" environment on the repo so the deploy job can request it:' -ForegroundColor Yellow
Write-Host "  gh api -X PUT repos/$Repository/environments/production"
