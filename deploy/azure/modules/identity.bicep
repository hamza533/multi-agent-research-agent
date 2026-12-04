// User-assigned managed identity shared by the API and worker Container Apps.
// It pulls images from ACR, reads Key Vault secrets and reads/writes blobs,
// so no registry password, storage key or secret value lives in app settings.

@description('Azure region.')
param location string

@description('Identity name.')
param name string

@description('Tags applied to every resource.')
param tags object

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: name
  location: location
  tags: tags
}

output id string = identity.id
output name string = identity.name
output principalId string = identity.properties.principalId
output clientId string = identity.properties.clientId
