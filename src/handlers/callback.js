const { StartOutboundVoiceContactCommand } = require('@aws-sdk/client-connect');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function trigger(event) {
  const { err } = await requireRole('agent')(event);
  if (err) return err;

  try {
    const body = JSON.parse(event.body || '{}');
    const { destinationPhone, queueId, attributes } = body;

    if (!destinationPhone) return error(event, 'destinationPhone is required', 400);

    const result = await getConnectClient().send(
      new StartOutboundVoiceContactCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        ContactFlowId: process.env.CONNECT_VOICE_FLOW_ID,
        DestinationPhoneNumber: destinationPhone,
        QueueId: queueId || process.env.CONNECT_QUEUE_GENERAL_ID,
        Attributes: {
          callbackRequested: 'true',
          ...(attributes || {}),
        },
      })
    );

    return success(event, { contactId: result.ContactId, initiated: true });
  } catch (err) {
    console.error('callback.trigger error:', err);
    return error(event, err.message);
  }
}

module.exports = { trigger };
