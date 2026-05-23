const { StartOutboundVoiceContactCommand } = require('@aws-sdk/client-connect');
const { PutCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');
const { getConnectClient } = require('../utils/connectClient');
const { getDocClient } = require('../utils/dynamoClient');
const { success, error } = require('../middleware/response');

async function request(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { customerPhone, customerName, policyNumber, topic } = body;

    if (!customerPhone || !customerName) {
      return error(event, 'customerPhone and customerName are required', 400);
    }

    const callbackId = uuidv4();
    const now = new Date().toISOString();

    const queueId =
      topic === 'Claims'
        ? process.env.CONNECT_QUEUE_CLAIMS_ID
        : process.env.CONNECT_QUEUE_GENERAL_ID;

    let contactId = null;
    try {
      const result = await getConnectClient().send(
        new StartOutboundVoiceContactCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          ContactFlowId: process.env.CONNECT_VOICE_FLOW_ID,
          DestinationPhoneNumber: customerPhone,
          QueueId: queueId,
          Attributes: {
            customerName,
            policyNumber: policyNumber || '',
            topic: topic || 'General',
            callbackId,
            isCallback: 'true',
          },
        })
      );
      contactId = result.ContactId;
    } catch (connectErr) {
      console.warn('Outbound call failed, saving as pending:', connectErr.message);
    }

    await getDocClient().send(
      new PutCommand({
        TableName: process.env.DYNAMODB_CALLBACKS_TABLE,
        Item: {
          callbackId,
          customerPhone,
          customerName,
          policyNumber: policyNumber || '',
          topic: topic || 'General',
          status: contactId ? 'initiated' : 'pending',
          contactId: contactId || null,
          requestedAt: now,
        },
      })
    );

    return success(
      event,
      { callbackId, status: contactId ? 'initiated' : 'pending' },
      201
    );
  } catch (err) {
    console.error('portalCallback.request error:', err);
    return error(event, err.message);
  }
}

module.exports = { request };
