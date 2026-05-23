const { CognitoIdentityProviderClient } = require('@aws-sdk/client-cognito-identity-provider');

let client;

function getCognitoClient() {
  if (!client) {
    client = new CognitoIdentityProviderClient({ region: process.env.COGNITO_REGION || 'us-east-1' });
  }
  return client;
}

module.exports = { getCognitoClient };
