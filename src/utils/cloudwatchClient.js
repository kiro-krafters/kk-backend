const { CloudWatchClient } = require('@aws-sdk/client-cloudwatch');

let client;

function getCloudWatchClient() {
  if (!client) {
    client = new CloudWatchClient({ region: process.env.COGNITO_REGION || 'us-east-1' });
  }
  return client;
}

module.exports = { getCloudWatchClient };
