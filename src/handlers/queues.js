const {
  ListQueuesCommand,
  DescribeQueueCommand,
  UpdateQueueHoursOfOperationCommand,
} = require('@aws-sdk/client-connect');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function getQueues(event) {
  const { err } = await requireRole('supervisor')(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new ListQueuesCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        QueueTypes: ['STANDARD'],
      })
    );

    const queueIds = (result.QueueSummaryList || []).map((q) => q.Id);

    const queueDetails = await Promise.all(
      queueIds.map((id) =>
        getConnectClient()
          .send(new DescribeQueueCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, QueueId: id }))
          .then((r) => r.Queue)
          .catch(() => null)
      )
    );

    return success(event, { queues: queueDetails.filter(Boolean) });
  } catch (err) {
    console.error('queues.getQueues error:', err);
    return error(event, err.message);
  }
}

async function updateHours(event) {
  const { err } = await requireRole('manager')(event);
  if (err) return err;

  try {
    const { queueId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { hoursOfOperationId } = body;

    if (!hoursOfOperationId) return error(event, 'hoursOfOperationId is required', 400);

    await getConnectClient().send(
      new UpdateQueueHoursOfOperationCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        QueueId: queueId,
        HoursOfOperationId: hoursOfOperationId,
      })
    );

    return success(event, { updated: true, queueId, hoursOfOperationId });
  } catch (err) {
    console.error('queues.updateHours error:', err);
    return error(event, err.message);
  }
}

module.exports = { getQueues, updateHours };
