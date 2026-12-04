// Azure Container Registry (Basic). Admin user disabled: the apps pull with
// the managed identity (AcrPull), CI pushes with its OIDC service principal.

@description('Azure region.')
param location string

@description('Registry name (5-50 alphanumeric characters, globally unique).')
@minLength(5)
@maxLength(50)
param name string

@description('Principal ID of the managed identity that pulls images.')
param identityPrincipalId string

@description('Tags applied to every resource.')
param tags object

var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: name
  location: location
  tags: tags
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: 'Enabled'
  }
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, identityPrincipalId, acrPullRoleId)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
    principalId: identityPrincipalId
    principalType: 'ServicePrincipal'
  }
}

output name string = registry.name
output loginServer string = registry.properties.loginServer
