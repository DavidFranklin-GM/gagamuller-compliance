/*
  GagaMuller compliance evidence platform - infrastructure.

  Design intent, in priority order:

    1. NO SECRETS. Everything authenticates with the Function App's
       system-assigned managed identity. This estate has already had two expired
       app-registration secrets sit unnoticed for over a year; a compliance
       system that silently stops collecting because a credential lapsed is
       worse than no system, because the register looks healthy right up until
       an auditor asks for the missing months.

    2. EVIDENCE THAT CANNOT BE EDITED. Blob versioning plus a time-based
       immutability policy in unlocked state. Unlocked is deliberate: it allows
       the retention period to be extended and the configuration corrected
       during rollout. Lock it before the audit window - see README.

    3. THE COLLECTOR CANNOT CHANGE THE TENANT. Every Graph permission granted to
       the identity is read-only. Mail.Send is the sole exception and must be
       constrained to one mailbox by an Exchange application access policy.
*/

targetScope = 'resourceGroup'

@description('Short environment suffix, e.g. prod')
param env string = 'prod'

@description('Location for all resources')
param location string = resourceGroup().location

@description('Mailbox the reminder emails are sent from')
param notifySender string

@description('Backstop recipient when an obligation has no owner mapping')
param notifyFallback string

@description('Comma-separated obligationId:email owner mappings')
param obligationOwners string = ''

@description('Base URL of the compliance portal, used for the "Record completion" link')
param portalUrl string = 'https://my.gagamuller.com/compliance'

@description('Organisation name used in generated documents')
param orgName string = 'GagaMuller'

@description('Entra tenant ID, pinned so authentication cannot accept other tenants')
param tenantId string = subscription().tenantId

@description('Days evidence artefacts are protected from modification or deletion')
@minValue(1)
param immutabilityDays int = 2555   // 7 years

var suffix = uniqueString(resourceGroup().id)
var storageName = 'stgmcompliance${substring(suffix, 0, 8)}'
var functionAppName = 'func-gm-compliance-${env}'
var planName = 'plan-gm-compliance-${env}'
var insightsName = 'appi-gm-compliance-${env}'
var workspaceName = 'log-gm-compliance-${env}'

/* ---------------------------------------------------------------------------
   Evidence storage
   --------------------------------------------------------------------------- */

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  sku: { name: 'Standard_ZRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    /* Key access disabled so the ONLY way in is Entra identity. This is what
       makes "who touched the evidence" answerable - a shared key would make
       every access anonymous and indistinguishable. */
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    publicNetworkAccess: 'Enabled'
    networkAcls: {
      defaultAction: 'Allow'
      bypass: 'AzureServices'
    }
    encryption: {
      services: {
        blob: { enabled: true, keyType: 'Account' }
        table: { enabled: true, keyType: 'Account' }
      }
      keySource: 'Microsoft.Storage'
    }
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    isVersioningEnabled: true
    changeFeed: { enabled: true, retentionInDays: 3650 }
    deleteRetentionPolicy: { enabled: true, days: 365 }
    containerDeleteRetentionPolicy: { enabled: true, days: 365 }
  }
}

resource evidenceContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'evidence'
  properties: {
    publicAccess: 'None'
    /* Unlocked time-based retention. An auditor accepts this as tamper-evident
       once locked; locking is irreversible, so it is a deliberate manual step
       taken when the configuration is settled. */
    immutableStorageWithVersioning: { enabled: true }
  }
}

resource immutabilityPolicy 'Microsoft.Storage/storageAccounts/blobServices/containers/immutabilityPolicies@2023-05-01' = {
  parent: evidenceContainer
  name: 'default'
  properties: {
    immutabilityPeriodSinceCreationInDays: immutabilityDays
    allowProtectedAppendWritesAll: false
  }
}

resource tableService 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource evidenceRegister 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'EvidenceRegister'
}

resource attestations 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'Attestations'
}

resource notifyState 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'NotifyState'
}

resource documentApprovals 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'DocumentApprovals'
}

/* ---------------------------------------------------------------------------
   Observability - a collection failure must be loud, not silent
   --------------------------------------------------------------------------- */

resource workspace 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: workspaceName
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 90
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: insightsName
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: workspace.id
  }
}

/* ---------------------------------------------------------------------------
   Function App
   --------------------------------------------------------------------------- */

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: planName
  location: location
  sku: { name: 'Y1', tier: 'Dynamic' }
  properties: { reserved: false }
}

resource functionApp 'Microsoft.Web/sites@2023-12-01' = {
  name: functionAppName
  location: location
  kind: 'functionapp'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      http20Enabled: true
      netFrameworkVersion: 'v8.0'
      nodeVersion: '~24'
      /* Node 24 on Windows ships only as 64-bit. A 32-bit worker (the Consumption
         default) finds no Node 24, falls back to an ancient Node and fails to start. */
      use32BitWorkerProcess: false
      appSettings: [
        { name: 'FUNCTIONS_EXTENSION_VERSION', value: '~4' }
        { name: 'FUNCTIONS_WORKER_RUNTIME', value: 'node' }
        { name: 'WEBSITE_NODE_DEFAULT_VERSION', value: '~24' }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }

        /* Identity-based host storage: no AzureWebJobsStorage connection string. */
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'AzureWebJobsStorage__credential', value: 'managedidentity' }

        { name: 'EVIDENCE_STORAGE_ACCOUNT', value: storage.name }
        { name: 'EVIDENCE_CONTAINER', value: 'evidence' }
        { name: 'EVIDENCE_TABLE', value: 'EvidenceRegister' }
        { name: 'ATTESTATION_TABLE', value: 'Attestations' }
        { name: 'NOTIFY_STATE_TABLE', value: 'NotifyState' }
        { name: 'APPROVAL_TABLE', value: 'DocumentApprovals' }
        { name: 'ORG_NAME', value: orgName }

        { name: 'NOTIFY_SENDER', value: notifySender }
        { name: 'NOTIFY_FALLBACK', value: notifyFallback }
        { name: 'OBLIGATION_OWNERS', value: obligationOwners }
        { name: 'NOTIFY_MAX_PER_RUN', value: '3' }
        { name: 'COMPLIANCE_PORTAL_URL', value: portalUrl }

        /* Attestation recording stays disabled until Easy Auth is confirmed on
           (see enable-easy-auth.ps1). The code fails closed on this. */
        { name: 'PLATFORM_AUTH_ENFORCED', value: 'false' }

        { name: 'AZURE_TENANT_ID', value: tenantId }
      ]
    }
  }
}

/* ---------------------------------------------------------------------------
   RBAC - least privilege for the collector identity
   --------------------------------------------------------------------------- */

var blobContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
var tableContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3')
var queueContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '974c5e8b-45b9-4653-ba55-5f855dd0fb88')

resource blobRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, functionApp.id, 'blob')
  properties: {
    roleDefinitionId: blobContributor
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource tableRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, functionApp.id, 'table')
  properties: {
    roleDefinitionId: tableContributor
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

/* The Functions host itself needs queue access for its own bookkeeping when
   running without a connection string. */
resource queueRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: storage
  name: guid(storage.id, functionApp.id, 'queue')
  properties: {
    roleDefinitionId: queueContributor
    principalId: functionApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

/* ---------------------------------------------------------------------------
   Alerting - a silent gap in the register is the failure mode that matters
   --------------------------------------------------------------------------- */

/*
  Two distinct failures, deliberately two alerts.

  A collector that ERRORS logs something, and the first rule matches it.
  A collector that simply STOPS logs nothing at all, so no query over the
  trace stream can find it - and that is the failure this system exists to
  prevent, because a register with a silent gap looks healthy right up until
  an auditor asks for the missing months.

  The obvious fix - a rule saying "no successful run in 8 days" - is not
  available: Azure caps scheduledQueryRules windowSize at 2 days and the
  identity collector runs weekly, so the window cannot span the cadence.
  Instead CheckCollectionFreshness evaluates staleness daily against each
  collector's own cadence and logs COLLECTION STALE, which the second rule
  matches inside a window the platform does allow.
*/
resource collectionFailureAlert 'Microsoft.Insights/scheduledQueryRules@2023-03-15-preview' = {
  name: 'alert-compliance-collection-failure'
  location: location
  properties: {
    displayName: 'Compliance evidence collection failed'
    description: 'A collector run logged an error. Evidence gaps cannot be filled retrospectively, so investigate the same day.'
    severity: 1
    enabled: true
    evaluationFrequency: 'PT1H'
    windowSize: 'PT6H'
    scopes: [ insights.id ]
    criteria: {
      allOf: [
        {
          query: 'traces | where severityLevel >= 3 | where message has "FAILED" or message has "notify failed"'
          timeAggregation: 'Count'
          operator: 'GreaterThan'
          threshold: 0
          failingPeriods: { numberOfEvaluationPeriods: 1, minFailingPeriodsToAlert: 1 }
        }
      ]
    }
    autoMitigate: true
  }
}

resource collectionStaleAlert 'Microsoft.Insights/scheduledQueryRules@2023-03-15-preview' = {
  name: 'alert-compliance-collection-stale'
  location: location
  properties: {
    displayName: 'Compliance evidence collection has stopped'
    description: 'A collector has not run within its cadence. Unlike a failure this produces no error of its own, so it would otherwise go unnoticed until someone looked - which for evidence that cannot be backfilled is too late.'
    severity: 1
    enabled: true
    /* CheckCollectionFreshness runs daily at 07:00; a 26-hour window means one
       missed evaluation cycle still catches the next day's finding rather than
       falling between two windows. */
    evaluationFrequency: 'PT1H'
    windowSize: 'PT26H'
    scopes: [ insights.id ]
    criteria: {
      allOf: [
        {
          /* The literal token is produced by shared/freshness.js describe().
             The two are a pair: changing that string means changing this rule. */
          query: 'traces | where severityLevel >= 3 | where message has "COLLECTION STALE"'
          timeAggregation: 'Count'
          operator: 'GreaterThan'
          threshold: 0
          failingPeriods: { numberOfEvaluationPeriods: 1, minFailingPeriodsToAlert: 1 }
        }
      ]
    }
    /* Deliberately NOT auto-mitigated. A staleness alert that closes itself
       because the next daily check happened to pass leaves no trace that
       collection stopped - and the gap it left is permanent. */
    autoMitigate: false
  }
}

output functionAppName string = functionApp.name
output functionAppPrincipalId string = functionApp.identity.principalId
output storageAccountName string = storage.name
output appInsightsName string = insights.name
