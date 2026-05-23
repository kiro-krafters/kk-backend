const { ConnectClient } = require('@aws-sdk/client-connect');

let client;

function getConnectClient() {
  if (!client) {
    client = new ConnectClient({ region: process.env.COGNITO_REGION || 'us-east-1' });
  }
  return client;
}

module.exports = { getConnectClient };
