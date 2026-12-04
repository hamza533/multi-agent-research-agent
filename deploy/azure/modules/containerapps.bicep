// Container Apps environment + two apps built from the same image:
//   api    - external HTTPS ingress on 8000, runs migrations on start (image CMD)
//   worker - no ingress, `python -m app.worker`, claims run_graph / deliver_email jobs
// Secrets come from Key Vault references resolved with the user-assigned managed identity; no
// secret value appears in this template or in app settings.

@description('Azure region.')
param location string

@description('Container Apps environment name.')
param environmentName string

@description('API Container App name.')
param apiAppName string

@description('Worker Container App name.')
param workerAppName string

@description('Existing Log Analytics workspace name (same resource group).')
param workspaceName string

@description('Existing Application Insights name (same resource group).')
param appInsightsName string

@description('User-assigned managed identity resource ID.')
param identityId string

@description('ACR login server, e.g. myacr.azurecr.io.')
param registryLoginServer string

@description('Image repository name for the API/worker image.')
param apiImageRepository string = 'research-api'

@description('Image tag (the release version).')
param imageTag string

@description('Key Vault URI, e.g. https://kv-name.vault.azure.net/.')
param keyVaultUri string

@description('Gemini model name.')
param llmModel string

@description('Global LLM requests per minute.')
param llmMaxRpm int

@description('Comma-separated CORS allow-list (the UI origin).')
param allowedOrigins string

@description('Public UI URL (links in emails).')
param publicUiUrl string

@description('Parallel researchers per run.')
param researchConcurrency int

@description('Estimated cost cap per run in USD, as a string.')
param maxRunCostUsd string

@description('Run retention in days.')
param runRetentionDays int

@description('Langfuse host.')
param langfuseHost string

@description('Reference the Langfuse key secrets (they must exist in Key Vault).')
param enableTracing bool

@description('SMTP host (empty = email off).')
param smtpHost string

@description('SMTP port.')
param smtpPort int

@description('SMTP user.')
param smtpUser string

@description('Sender address.')
param emailFrom string

@description('Sentry DSN (optional, empty = off).')
param sentryDsn string

@description('API replica bounds.')
param apiMinReplicas int = 1
param apiMaxReplicas int = 4

@description('Concurrent HTTP requests per API replica before scaling out (SSE streams count).')
param apiConcurrentRequests int = 80

@description('Worker replica bounds.')
param workerMinReplicas int = 1
param workerMaxReplicas int = 4

@description('Tags applied to every resource.')
param tags object

resource workspace 'Microsoft.OperationalInsights/workspaces@2022-10-01' existing = {
  name: workspaceName
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' existing = {
  name: appInsightsName
}

var image = '${registryLoginServer}/${apiImageRepository}:${imageTag}'
var emailEnabled = !empty(smtpHost)

// Key Vault references. The secret names are fixed; values are set out-of-band.
var kvSecretNames = concat(
  [
    'database-url'
    'gemini-api-key'
    'tavily-api-key'
    'session-secret'
  ],
  enableTracing ? ['langfuse-public-key', 'langfuse-secret-key'] : [],
  emailEnabled ? ['smtp-password'] : []
)

var kvSecrets = [
  for secretName in kvSecretNames: {
    name: secretName
    keyVaultUrl: '${keyVaultUri}secrets/${secretName}'
    identity: identityId
  }
]

var secrets = concat(kvSecrets, [
  {
    name: 'appinsights-connection-string'
    value: appInsights.properties.ConnectionString
  }
])

var commonEnv = concat(
  [
    { name: 'WORKER_MODE', value: 'separate' }
    { name: 'DATABASE_URL', secretRef: 'database-url' }
    { name: 'SESSION_SECRET', secretRef: 'session-secret' }
    { name: 'GEMINI_API_KEY', secretRef: 'gemini-api-key' }
    { name: 'TAVILY_API_KEY', secretRef: 'tavily-api-key' }
    { name: 'LLM_PROVIDER', value: 'gemini' }
    { name: 'SEARCH_PROVIDER', value: 'tavily' }
    { name: 'LLM_MODEL', value: llmModel }
    { name: 'LLM_MAX_RPM', value: string(llmMaxRpm) }
    { name: 'RESEARCH_CONCURRENCY', value: string(researchConcurrency) }
    { name: 'MAX_RUN_COST_USD', value: maxRunCostUsd }
    { name: 'RUN_RETENTION_DAYS', value: string(runRetentionDays) }
    { name: 'ALLOWED_ORIGINS', value: allowedOrigins }
    { name: 'PUBLIC_UI_URL', value: publicUiUrl }
    { name: 'DEMO_MODE', value: 'false' }
    { name: 'EVAL_AUTO_APPROVE', value: 'false' }
    { name: 'COOKIE_SECURE', value: 'true' }
    { name: 'LANGFUSE_HOST', value: langfuseHost }
    { name: 'SMTP_HOST', value: smtpHost }
    { name: 'SMTP_PORT', value: string(smtpPort) }
    { name: 'SMTP_USER', value: smtpUser }
    { name: 'EMAIL_FROM', value: emailFrom }
    { name: 'SENTRY_DSN', value: sentryDsn }
    { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', secretRef: 'appinsights-connection-string' }
  ],
  enableTracing
    ? [
        { name: 'LANGFUSE_PUBLIC_KEY', secretRef: 'langfuse-public-key' }
        { name: 'LANGFUSE_SECRET_KEY', secretRef: 'langfuse-secret-key' }
      ]
    : [],
  emailEnabled ? [{ name: 'SMTP_PASSWORD', secretRef: 'smtp-password' }] : []
)

var registries = [
  {
    server: registryLoginServer
    identity: identityId
  }
]

resource environment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: environmentName
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: workspace.properties.customerId
        sharedKey: workspace.listKeys().primarySharedKey
      }
    }
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
    zoneRedundant: false
  }
}

resource api 'Microsoft.App/containerApps@2024-03-01' = {
  name: apiAppName
  location: location
  tags: tags
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${identityId}': {}
    }
  }
  properties: {
    environmentId: environment.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8000
        transport: 'auto'
        allowInsecure: false
        traffic: [
          {
            latestRevision: true
            weight: 100
          }
        ]
      }
      registries: registries
      secrets: secrets
    }
    template: {
      terminationGracePeriodSeconds: 60
      containers: [
        {
          name: 'api'
          image: image
          // Default image CMD: alembic upgrade head && uvicorn ... --port 8000
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
          env: commonEnv
          probes: [
            {
              // Migrations run before uvicorn starts; allow up to ~5 minutes.
              type: 'Startup'
              httpGet: {
                path: '/health'
                port: 8000
              }
              initialDelaySeconds: 5
              periodSeconds: 10
              failureThreshold: 30
              timeoutSeconds: 3
            }
            {
              type: 'Liveness'
              httpGet: {
                path: '/health'
                port: 8000
              }
              periodSeconds: 30
              failureThreshold: 3
              timeoutSeconds: 3
            }
            {
              type: 'Readiness'
              httpGet: {
                path: '/ready'
                port: 8000
              }
              periodSeconds: 15
              failureThreshold: 3
              timeoutSeconds: 5
            }
          ]
        }
      ]
      scale: {
        minReplicas: apiMinReplicas
        maxReplicas: apiMaxReplicas
        rules: [
          {
            name: 'http-concurrency'
            http: {
              metadata: {
                concurrentRequests: string(apiConcurrentRequests)
              }
            }
          }
        ]
      }
    }
  }
}

resource worker 'Microsoft.App/containerApps@2024-03-01' = {
  name: workerAppName
  location: location
  tags: tags
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${identityId}': {}
    }
  }
  properties: {
    environmentId: environment.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      registries: registries
      secrets: secrets
    }
    template: {
      // A run in progress either finishes its current step or is resumed from its checkpoint by
      // another replica once the job lease expires.
      terminationGracePeriodSeconds: 120
      containers: [
        {
          name: 'worker'
          image: image
          command: [
            'python'
            '-m'
            'app.worker'
          ]
          resources: {
            cpu: json('1.0')
            memory: '2Gi'
          }
          env: commonEnv
        }
      ]
      scale: {
        minReplicas: workerMinReplicas
        maxReplicas: workerMaxReplicas
        rules: [
          {
            name: 'cpu'
            custom: {
              type: 'cpu'
              metadata: {
                type: 'Utilization'
                value: '70'
              }
            }
          }
        ]
      }
    }
  }
}

output environmentName string = environment.name
output apiFqdn string = api.properties.configuration.ingress.fqdn
output apiName string = api.name
output workerName string = worker.name
