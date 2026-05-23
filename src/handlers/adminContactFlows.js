const { ListContactFlowsCommand } = require('@aws-sdk/client-connect');
const { adminOnly } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function list(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new ListContactFlowsCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        ContactFlowTypes: ['CONTACT_FLOW', 'CUSTOMER_QUEUE', 'CUSTOMER_HOLD', 'OUTBOUND_WHISPER'],
      })
    );

    return success(event, { contactFlows: result.ContactFlowSummaryList || [] });
  } catch (err) {
    console.error('adminContactFlows.list error:', err);
    return error(event, err.message);
  }
}

module.exports = { list };
