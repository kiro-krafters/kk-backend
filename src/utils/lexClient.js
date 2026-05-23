const { LexRuntimeV2Client } = require('@aws-sdk/client-lex-runtime-v2');

let client;

function getLexClient() {
  if (!client) {
    client = new LexRuntimeV2Client({ region: process.env.COGNITO_REGION || 'us-east-1' });
  }
  return client;
}

module.exports = { getLexClient };
