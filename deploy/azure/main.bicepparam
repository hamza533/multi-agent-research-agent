// Example parameters for the production profile. No secrets here: the Postgres admin password and
// the image tag come from environment variables at deploy time; app secrets live in Key Vault.
//   export POSTGRES_ADMIN_PASSWORD='<strong password>'
//   export IMAGE_TAG='0.1.0'
//   export DEPLOY_APPS='false'   # first deployment only
using 'main.bicep'

param namePrefix = 'scout'
param environmentName = 'prod'

param deployApps = bool(readEnvironmentVariable('DEPLOY_APPS', 'true'))
param imageTag = readEnvironmentVariable('IMAGE_TAG', 'latest')

param postgresAdminLogin = 'researchadmin'
param postgresAdminPassword = readEnvironmentVariable('POSTGRES_ADMIN_PASSWORD', '')
param postgresSkuName = 'Standard_B1ms'
param postgresStorageGB = 32
param postgresBackupRetentionDays = 7
param postgresGeoRedundantBackup = 'Disabled'
param postgresAllowAzureServices = true

// Object ID of the person or group who will set the Key Vault secrets (optional).
param keyVaultAdminPrincipalId = ''

param llmModel = 'gemini-3.6-flash'
param llmMaxRpm = 120
param allowedOrigins = 'https://research.example.com'
param publicUiUrl = 'https://research.example.com'
param researchConcurrency = 4
param maxRunCostUsd = '2.00'
param runRetentionDays = 365
param langfuseHost = 'https://cloud.langfuse.com'
param enableTracing = true
param smtpHost = ''
param smtpPort = 587
param smtpUser = ''
param emailFrom = 'Scout Research <reports@example.com>'
param sentryDsn = ''

param apiMinReplicas = 1
param apiMaxReplicas = 4
param workerMinReplicas = 1
param workerMaxReplicas = 4

param extraTags = {
  owner: 'platform-team'
}
