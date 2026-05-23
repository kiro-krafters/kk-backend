const {
  ListRoutingProfilesCommand,
  DescribeRoutingProfileCommand,
  CreateRoutingProfileCommand,
  UpdateRoutingProfileNameCommand,
  UpdateRoutingProfileQueuesCommand,
} = require('@aws-sdk/client-connect');
const { adminOnly, writeAuditLog } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function list(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new ListRoutingProfilesCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID })
    );

    const profiles = await Promise.all(
      (result.RoutingProfileSummaryList || []).map((p) =>
        getConnectClient()
          .send(
            new DescribeRoutingProfileCommand({
              InstanceId: process.env.CONNECT_INSTANCE_ID,
              RoutingProfileId: p.Id,
            })
          )
          .then((r) => r.RoutingProfile)
          .catch(() => p)
      )
    );

    return success(event, { routingProfiles: profiles });
  } catch (err) {
    console.error('adminRoutingProfiles.list error:', err);
    return error(event, err.message);
  }
}

async function create(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const body = JSON.parse(event.body || '{}');
    const { name, description, defaultOutboundQueueId, mediaConcurrencies, queueConfigs } = body;

    if (!name || !defaultOutboundQueueId || !mediaConcurrencies) {
      return error(event, 'name, defaultOutboundQueueId, and mediaConcurrencies are required', 400);
    }

    const result = await getConnectClient().send(
      new CreateRoutingProfileCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        Name: name,
        Description: description || '',
        DefaultOutboundQueueId: defaultOutboundQueueId,
        MediaConcurrencies: mediaConcurrencies,
        QueueConfigs: queueConfigs || [],
      })
    );

    await writeAuditLog(admin.email, 'CREATE_ROUTING_PROFILE', 'ROUTING_PROFILE', result.RoutingProfileId, null, body, event);

    return success(event, { routingProfileId: result.RoutingProfileId }, 201);
  } catch (err) {
    console.error('adminRoutingProfiles.create error:', err);
    return error(event, err.message);
  }
}

async function update(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const { profileId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { name, description, queueConfigs } = body;

    if (name) {
      await getConnectClient().send(
        new UpdateRoutingProfileNameCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          RoutingProfileId: profileId,
          Name: name,
          Description: description || '',
        })
      );
    }

    if (queueConfigs) {
      await getConnectClient().send(
        new UpdateRoutingProfileQueuesCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          RoutingProfileId: profileId,
          QueueConfigs: queueConfigs,
        })
      );
    }

    await writeAuditLog(admin.email, 'UPDATE_ROUTING_PROFILE', 'ROUTING_PROFILE', profileId, null, body, event);

    return success(event, { updated: true, profileId });
  } catch (err) {
    console.error('adminRoutingProfiles.update error:', err);
    return error(event, err.message);
  }
}

module.exports = { list, create, update };
