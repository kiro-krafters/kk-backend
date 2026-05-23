const { ConnectParticipantClient } = require('@aws-sdk/client-connectparticipant');

function getParticipantClient() {
  return new ConnectParticipantClient({ region: process.env.COGNITO_REGION || 'us-east-1' });
}

module.exports = { getParticipantClient };
