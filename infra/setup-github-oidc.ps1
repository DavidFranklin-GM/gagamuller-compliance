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

# GitHub does not always issue the documented `repo:owner/name:...` subject.
# This repository presents an IMMUTABLE prefix carrying numeric owner and
# repository ids:
#
#   repo:DavidFranklin-GM@306181736/gagamuller-compliance@1314046395:environment:production
#
# and does so even with use_immutable_subject reporting false. Credentials
# written against the documented form therefore matched nothing, and the deploy
# failed with AADSTS700213 - which names the presented subject, and is the only
# reason this was diagnosable at all.
#
# So the prefix is read from GitHub rather than assumed. Both forms are then
# registered: the immutable one because it is what is currently presented, and
# the classic one because GitHub has been changing this and a credential that
# matches nothing is harmless. Immutable subjects are also the better trust
# anchor - they survive a repository or owner rename, where the name-based form
# would silently transfer trust to whoever claimed the old name.
$prefixes = @("repo:$Repository")
try {
  $oidc = gh api "repos/$Repository/actions/oidc/customization/sub" 2>$null | ConvertFrom-Json
  if ($oidc.sub_claim_prefix -and $prefixes -notcontains $oidc.sub_claim_prefix) {
    $prefixes += $oidc.sub_claim_prefix
    Write-Host "   GitHub presents: $($oidc.sub_claim_prefix)" -ForegroundColor Yellow
  }
} catch {
  Write-Warning "   Could not read the OIDC subject prefix from GitHub (is gh authenticated?). Registering the documented form only."
}

$subjects = @()
foreach ($p in $prefixes) {
  $tag = if ($p -like '*@*') { '-immutable' } else { '' }
  $subjects += @{ name = "main-branch$tag";    subject = "$($p):ref:refs/heads/$Branch" }
  $subjects += @{ name = "production-env$tag"; subject = "$($p):environment:production" }
}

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
