// Scout Research (multi-agent research agent) - Azure production profile (docs/SPEC.md section 4).
// Resource-group scoped. Deploy in two phases (see README.md):
//   1. deployApps=false  -> identity, monitoring, Key Vault, Postgres, ACR
//   2. set Key Vault secrets + push the image, then deployApps=true -> Container Apps
// No Blob Storage: the app stores no files (PDFs are rendered on demand, see docs/DECISIONS.md).
targetScope = 'resourceGroup'

// ---------- General ----------
@description('Azure region for all resources.')
param location string = resourceGroup().location

@description('Short name prefix (lowercase letters, digits, hyphens).')
@minLength(3)
@maxLength(12)
param namePrefix string = 'scout'

@description('Environment label used in names and tags.')
@allowed([
  'prod'
  'staging'
])
param environmentName string = 'prod'

@description('Extra tags merged into the defaults.')
param extraTags object = {}

@description('Create the Container Apps. Set false on the first deployment, before secrets and the image exist.')
param deployApps bool = true

@description('Image tag to run (the release version, e.g. 0.1.0).')
param imageTag string = 'latest'

// ---------- Postgres ----------
@description('Postgres administrator login.')
param postgresAdminLogin string = 'researchadmin'

@description('Postgres administrator password. Supplied at deploy time (env var / pipeline secret); never committed.')
@secure()
param postgresAdminPassword string

@description('Postgres compute SKU: Standard_B1ms (default) or Standard_B2s for higher volume.')
@allowed([
  'Standard_B1ms'
  'Standard_B2s'
  'Standard_B2ms'
  'Standard_D2ds_v5'
])
param postgresSkuName string = 'Standard_B1ms'

@description('Postgres storage in GB.')
@allowed([
  32
  64
  128
])
param postgresStorageGB int = 32

@description('Backup retention / point-in-time restore window in days.')
@minValue(7)
@maxValue(35)
param postgresBackupRetentionDays int = 7

@description('Geo-redundant Postgres backups (fixed at server creation).')
@allowed([
  'Enabled'
  'Disabled'
])
param postgresGeoRedundantBackup string = 'Disabled'

@description('Allow Azure services through the Postgres firewall. Set false if you move to VNet integration.')
param postgresAllowAzureServices bool = true

// ---------- Key Vault ----------
@description('Optional Entra object ID granted Key Vault Secrets Officer (to set the secrets).')
param keyVaultAdminPrincipalId string = ''

@description('Principal type of keyVaultAdminPrincipalId.')
@allowed([
  'User'
  'Group'
  'ServicePrincipal'
])
param keyVaultAdminPrincipalType string = 'User'

// ---------- App settings (non-secret) ----------
@description('Gemini Flash model name (paid Gemini API or Vertex AI in production).')
param llmModel string = 'gemini-3.6-flash'

@description('LLM requests per minute across all workers (paid tier allows far more than the free tier).')
param llmMaxRpm int = 120

@description('CORS allow-list: the UI origin(s), comma-separated.')
param allowedOrigins string

@description('Where people open the UI (used in emails).')
param publicUiUrl string

@description('Parallel researchers per run.')
@minValue(1)
@maxValue(8)
param researchConcurrency int = 4

@description('Estimated cost cap per run in USD.')
param maxRunCostUsd string = '2.00'

@description('Run retention in days (runs, notes, sources, events).')
param runRetentionDays int = 365

@description('Langfuse host (Cloud paid tier or self-hosted).')
param langfuseHost string = 'https://cloud.langfuse.com'

@description('Reference the langfuse-public-key / langfuse-secret-key secrets (they must exist in Key Vault).')
param enableTracing bool = true

@description('SMTP host for email delivery (empty disables email).')
param smtpHost string = ''

@description('SMTP port.')
param smtpPort int = 587

@description('SMTP user name.')
param smtpUser string = ''

@description('Sender address.')
param emailFrom string = 'Scout Research <reports@example.com>'

@description('Sentry DSN (optional).')
param sentryDsn string = ''

// ---------- Scaling ----------
@minValue(1)
param apiMinReplicas int = 1
@maxValue(30)
param apiMaxReplicas int = 4
@minValue(0)
param workerMinReplicas int = 1
@maxValue(30)
param workerMaxReplicas int = 4

// ---------- Names ----------
var suffix = take(uniqueString(resourceGroup().id, namePrefix, environmentName), 6)
var baseName = '${namePrefix}-${environmentName}'
var compactPrefix = toLower(replace(namePrefix, '-', ''))
var tags = union(
  {
    app: 'multi-agent-research-agent'
    environment: environmentName
    managedBy: 'bicep'
  },
  extraTags
)

var names = {
  identity: 'id-${baseName}'
  workspace: 'log-${baseName}'
  appInsights: 'appi-${baseName}'
  keyVault: take('kv-${compactPrefix}-${suffix}', 24)
  postgres: 'psql-${baseName}-${suffix}'
  registry: take('acr${compactPrefix}${suffix}', 50)
  containerEnv: 'cae-${baseName}'
  apiApp: take('ca-${namePrefix}-api', 32)
  workerApp: take('ca-${namePrefix}-worker', 32)
}

module identity 'modules/identity.bicep' = {
  name: 'identity'
  params: {
    location: location
    name: names.identity
    tags: tags
  }
}

module monitoring 'modules/monitoring.bicep' = {
  name: 'monitoring'
  params: {
    location: location
    workspaceName: names.workspace
    appInsightsName: names.appInsights
    tags: tags
  }
}

module keyVault 'modules/keyvault.bicep' = {
  name: 'keyvault'
  params: {
    location: location
    name: names.keyVault
    identityPrincipalId: identity.outputs.principalId
    adminPrincipalId: keyVaultAdminPrincipalId
    adminPrincipalType: keyVaultAdminPrincipalType
    tags: tags
  }
}

module postgres 'modules/postgres.bicep' = {
  name: 'postgres'
  params: {
    location: location
    name: names.postgres
    databaseName: 'research'
    administratorLogin: postgresAdminLogin
    administratorLoginPassword: postgresAdminPassword
    skuName: postgresSkuName
    skuTier: startsWith(postgresSkuName, 'Standard_B') ? 'Burstable' : 'GeneralPurpose'
    storageSizeGB: postgresStorageGB
    backupRetentionDays: postgresBackupRetentionDays
    geoRedundantBackup: postgresGeoRedundantBackup
    allowAzureServices: postgresAllowAzureServices
    tags: tags
  }
}

module registry 'modules/registry.bicep' = {
  name: 'registry'
  params: {
    location: location
    name: names.registry
    identityPrincipalId: identity.outputs.principalId
    tags: tags
  }
}

// Depends on the Key Vault / ACR modules through their outputs, so the role assignments exist
// before the first revision pulls the image and secrets.
module apps 'modules/containerapps.bicep' = if (deployApps) {
  name: 'containerapps'
  params: {
    location: location
    environmentName: names.containerEnv
    apiAppName: names.apiApp
    workerAppName: names.workerApp
    workspaceName: monitoring.outputs.workspaceName
    appInsightsName: monitoring.outputs.appInsightsName
    identityId: identity.outputs.id
    registryLoginServer: registry.outputs.loginServer
    imageTag: imageTag
    keyVaultUri: keyVault.outputs.vaultUri
    llmModel: llmModel
    llmMaxRpm: llmMaxRpm
    allowedOrigins: allowedOrigins
    publicUiUrl: publicUiUrl
    researchConcurrency: researchConcurrency
    maxRunCostUsd: maxRunCostUsd
    runRetentionDays: runRetentionDays
    langfuseHost: langfuseHost
    enableTracing: enableTracing
    smtpHost: smtpHost
    smtpPort: smtpPort
    smtpUser: smtpUser
    emailFrom: emailFrom
    sentryDsn: sentryDsn
    apiMinReplicas: apiMinReplicas
    apiMaxReplicas: apiMaxReplicas
    workerMinReplicas: workerMinReplicas
    workerMaxReplicas: workerMaxReplicas
    tags: tags
  }
}

@description('Public HTTPS FQDN of the API (empty until deployApps=true).')
output apiFqdn string = deployApps ? apps!.outputs.apiFqdn : ''

@description('ACR login server for docker push.')
output registryLoginServer string = registry.outputs.loginServer

@description('ACR name.')
output registryName string = registry.outputs.name

@description('Key Vault name (set the secrets here).')
output keyVaultName string = keyVault.outputs.name

@description('Postgres server FQDN (for the database-url secret).')
output postgresFqdn string = postgres.outputs.fqdn
