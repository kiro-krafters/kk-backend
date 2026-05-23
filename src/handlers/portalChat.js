const { StartChatContactCommand, UpdateContactAttributesCommand } = require('@aws-sdk/client-connect');
const {
  CreateParticipantConnectionCommand,
  SendMessageCommand,
  GetTranscriptCommand,
  DisconnectParticipantCommand,
} = require('@aws-sdk/client-connectparticipant');
const { PutCommand, UpdateCommand, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');
const { getConnectClient } = require('../utils/connectClient');
const { getParticipantClient } = require('../utils/connectParticipant');
const { getDocClient } = require('../utils/dynamoClient');
const { success, error } = require('../middleware/response');

async function start(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { customerName, policyNumber, topic, language } = body;

    if (!customerName || !policyNumber) {
      return error(event, 'customerName and policyNumber are required', 400);
    }

    const sessionId = uuidv4();
    const now = new Date().toISOString();

    const chatResult = await getConnectClient().send(
      new StartChatContactCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        ContactFlowId: process.env.CONNECT_CHAT_FLOW_ID,
        ParticipantDetails: { DisplayName: customerName },
        Attributes: {
          customerName,
          policyNumber,
          topic: topic || 'General',
          language: language || 'en',
          sessionId,
        },
      })
    );

    const { ContactId, ParticipantId, ParticipantToken } = chatResult;

    await getDocClient().send(
      new PutCommand({
        TableName: process.env.DYNAMODB_SESSIONS_TABLE,
        Item: {
          sessionId,
          contactId: ContactId,
          participantId: ParticipantId,
          participantToken: ParticipantToken,
          customerId: policyNumber,
          customerName,
          policyNumber,
          topic: topic || 'General',
          status: 'active',
          startedAt: now,
        },
      })
    );

    await getDocClient().send(
      new PutCommand({
        TableName: process.env.DYNAMODB_HISTORY_TABLE,
        Item: {
          customerId: policyNumber,
          contactTimestamp: `${ContactId}#${now}`,
          contactId: ContactId,
          channel: 'chat',
          queue: topic === 'Claims' ? 'kk_queue_claims_dev' : 'kk_queue_general_dev',
          status: 'in-progress',
          customerName,
          startedAt: now,
        },
      })
    );

    return success(event, { sessionId, contactId: ContactId, participantToken: ParticipantToken }, 201);
  } catch (err) {
    console.error('portalChat.start error:', err);
    return error(event, err.message);
  }
}

async function getConnectionToken(participantToken) {
  const result = await getParticipantClient().send(
    new CreateParticipantConnectionCommand({
      ParticipantToken: participantToken,
      Type: ['CONNECTION_CREDENTIALS'],
    })
  );
  return result.ConnectionCredentials.ConnectionToken;
}

async function sendMessage(event) {
  try {
    const { sessionId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { message, contentType = 'text/plain' } = body;

    if (!message) return error(event, 'message is required', 400);

    const session = await getDocClient().send(
      new GetCommand({ TableName: process.env.DYNAMODB_SESSIONS_TABLE, Key: { sessionId } })
    );
    if (!session.Item) return error(event, 'Session not found', 404);

    const connectionToken = await getConnectionToken(session.Item.participantToken);

    await getParticipantClient().send(
      new SendMessageCommand({
        ConnectionToken: connectionToken,
        Content: message,
        ContentType: contentType,
      })
    );

    return success(event, { sent: true });
  } catch (err) {
    console.error('portalChat.sendMessage error:', err);
    return error(event, err.message);
  }
}

async function getMessages(event) {
  try {
    const { sessionId } = event.pathParameters || {};

    const session = await getDocClient().send(
      new GetCommand({ TableName: process.env.DYNAMODB_SESSIONS_TABLE, Key: { sessionId } })
    );
    if (!session.Item) return error(event, 'Session not found', 404);

    const connectionToken = await getConnectionToken(session.Item.participantToken);

    const transcript = await getParticipantClient().send(
      new GetTranscriptCommand({
        ConnectionToken: connectionToken,
        MaxResults: 100,
        SortOrder: 'ASCENDING',
      })
    );

    return success(event, { messages: transcript.Transcript || [] });
  } catch (err) {
    console.error('portalChat.getMessages error:', err);
    return error(event, err.message);
  }
}

async function end(event) {
  try {
    const { sessionId } = event.pathParameters || {};

    const session = await getDocClient().send(
      new GetCommand({ TableName: process.env.DYNAMODB_SESSIONS_TABLE, Key: { sessionId } })
    );
    if (!session.Item) return error(event, 'Session not found', 404);

    const connectionToken = await getConnectionToken(session.Item.participantToken);

    await getParticipantClient().send(
      new DisconnectParticipantCommand({
        ConnectionToken: connectionToken,
      })
    );

    const now = new Date().toISOString();
    await getDocClient().send(
      new UpdateCommand({
        TableName: process.env.DYNAMODB_SESSIONS_TABLE,
        Key: { sessionId },
        UpdateExpression: 'SET #s = :s, endedAt = :e',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':s': 'ended', ':e': now },
      })
    );

    return success(event, { ended: true });
  } catch (err) {
    console.error('portalChat.end error:', err);
    return error(event, err.message);
  }
}

module.exports = { start, sendMessage, getMessages, end };
