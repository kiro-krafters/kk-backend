const {
  ListQueuesCommand,
  DescribeQueueCommand,
  CreateQueueCommand,
  UpdateQueueNameCommand,
  UpdateQueueHoursOfOperationCommand,
  UpdateQueueMaxContactsCommand,
} = require('@aws-sdk/client-connect');
const { adminOnly, writeAuditLog } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function list(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new ListQueuesCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, QueueTypes: ['STANDARD'] })
    );

    const queues = await Promise.all(
      (result.QueueSummaryList || []).map((q) =>
        getConnectClient()
          .send(new DescribeQueueCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, QueueId: q.Id }))
          .then((r) => r.Queue)
          .catch(() => q)
      )
    );

    return success(event, { queues });
  } catch (err) {
    console.error('adminQueues.list error:', err);
    return error(event, err.message);
  }
}

async function create(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const body = JSON.parse(event.body || '{}');
    const { name, description, hoursOfOperationId, maxContacts } = body;

    if (!name || !hoursOfOperationId) {
      return error(event, 'name and hoursOfOperationId are required', 400);
    }

    const result = await getConnectClient().send(
      new CreateQueueCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        Name: name,
        Description: description || '',
        HoursOfOperationId: hoursOfOperationId,
        MaxContacts: maxContacts || 0,
      })
    );

    await writeAuditLog(admin.email, 'CREATE_QUEUE', 'QUEUE', result.QueueId, null, body, event);

    return success(event, { queueId: result.QueueId, queueArn: result.QueueArn }, 201);
  } catch (err) {
    console.error('adminQueues.create error:', err);
    return error(event, err.message);
  }
}

async function update(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const { queueId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { name, hoursOfOperationId, maxContacts } = body;

    const oldQueue = await getConnectClient()
      .send(new DescribeQueueCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, QueueId: queueId }))
      .then((r) => r.Queue)
      .catch(() => null);

    if (name) {
      await getConnectClient().send(
        new UpdateQueueNameCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          QueueId: queueId,
          Name: name,
        })
      );
    }

    if (hoursOfOperationId) {
      await getConnectClient().send(
        new UpdateQueueHoursOfOperationCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          QueueId: queueId,
          HoursOfOperationId: hoursOfOperationId,
        })
      );
    }

    if (maxContacts !== undefined) {
      await getConnectClient().send(
        new UpdateQueueMaxContactsCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          QueueId: queueId,
          MaxContacts: maxContacts,
        })
      );
    }

    await writeAuditLog(admin.email, 'UPDATE_QUEUE', 'QUEUE', queueId, oldQueue, body, event);

    return success(event, { updated: true, queueId });
  } catch (err) {
    console.error('adminQueues.update error:', err);
    return error(event, err.message);
  }
}

module.exports = { list, create, update };
