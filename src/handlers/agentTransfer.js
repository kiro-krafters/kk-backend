const { UpdateContactAttributesCommand } = require('@aws-sdk/client-connect');
const { UpdateCommand, GetCommand } = require('@aws-sdk/lib-dynamodb');
const { getConnectClient } = require('../utils/connectClient');
const { getDocClient } = require('../utils/dynamoClient');
const { success, error } = require('../middleware/response');

async function transfer(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { sessionId, queue, reason } = body;

    if (!sessionId) return error(event, 'sessionId is required', 400);

    const session = await getDocClient().send(
      new GetCommand({ TableName: process.env.DYNAMODB_SESSIONS_TABLE, Key: { sessionId } })
    );
    if (!session.Item) return error(event, 'Session not found', 404);
    if (!session.Item.contactId) return error(event, 'Contact ID not found in session', 400);

    const targetQueue =
      queue === 'claims'
        ? process.env.CONNECT_QUEUE_CLAIMS_ID
        : process.env.CONNECT_QUEUE_GENERAL_ID;

    await getConnectClient().send(
      new UpdateContactAttributesCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        InitialContactId: session.Item.contactId,
        Attributes: {
          transferToAgent: 'true',
          transferQueue: queue || 'general',
          transferQueueId: targetQueue,
          transferReason: reason || 'customer_requested',
        },
      })
    );

    await getDocClient().send(
      new UpdateCommand({
        TableName: process.env.DYNAMODB_SESSIONS_TABLE,
        Key: { sessionId },
        UpdateExpression: 'SET #s = :s, transferredAt = :t, transferQueue = :q',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':s': 'transferred',
          ':t': new Date().toISOString(),
          ':q': queue || 'general',
        },
      })
    );

    return success(event, {
      transferred: true,
      queue: queue || 'general',
      message: 'Connecting you to an agent. Please hold.',
    });
  } catch (err) {
    console.error('agentTransfer.transfer error:', err);
    return error(event, err.message);
  }
}

module.exports = { transfer };
