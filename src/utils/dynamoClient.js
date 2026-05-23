const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

let docClient;

function getDocClient() {
  if (!docClient) {
    const base = new DynamoDBClient({ region: process.env.COGNITO_REGION || 'us-east-1' });
    docClient = DynamoDBDocumentClient.from(base, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }
  return docClient;
}

module.exports = { getDocClient };
