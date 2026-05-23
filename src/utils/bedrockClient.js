const { BedrockRuntimeClient } = require('@aws-sdk/client-bedrock-runtime');

function getBedrockClient() {
  return new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });
}

module.exports = { getBedrockClient };
