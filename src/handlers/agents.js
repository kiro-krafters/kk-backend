const {
  GetCurrentUserDataCommand,
  UpdateUserRoutingProfileCommand,
  AssociateUserProficienciesCommand,
  ListUsersCommand,
} = require('@aws-sdk/client-connect');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function getAgents(event) {
  const { err } = await requireRole('supervisor')(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new GetCurrentUserDataCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        Filters: {
          Queues: [
            process.env.CONNECT_QUEUE_GENERAL_ID,
            process.env.CONNECT_QUEUE_CLAIMS_ID,
          ].filter(Boolean),
        },
      })
    );

    const agents = (result.UserDataList || []).map((u) => ({
      userId: u.User?.Id,
      userArn: u.User?.Arn,
      status: u.Status?.StatusName,
      statusStartTimestamp: u.Status?.StatusStartTimestamp,
      activeContacts: u.ActiveSlotsByChannel,
      availableSlots: u.AvailableSlotsByChannel,
      maxSlots: u.MaxSlotsByChannel,
      queue: u.RoutingProfile?.Queues?.[0]?.Id,
      routingProfileId: u.RoutingProfile?.Id,
    }));

    return success(event, { agents, retrievedAt: new Date().toISOString() });
  } catch (err) {
    console.error('agents.getAgents error:', err);
    return error(event, err.message);
  }
}

async function updateRoutingProfile(event) {
  const { err } = await requireRole('manager')(event);
  if (err) return err;

  try {
    const { agentId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { routingProfileId } = body;

    if (!routingProfileId) return error(event, 'routingProfileId is required', 400);

    await getConnectClient().send(
      new UpdateUserRoutingProfileCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        UserId: agentId,
        RoutingProfileId: routingProfileId,
      })
    );

    return success(event, { updated: true, agentId, routingProfileId });
  } catch (err) {
    console.error('agents.updateRoutingProfile error:', err);
    return error(event, err.message);
  }
}

async function updateProficiency(event) {
  const { err } = await requireRole('manager')(event);
  if (err) return err;

  try {
    const { agentId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { proficiencies } = body;

    if (!proficiencies || !Array.isArray(proficiencies)) {
      return error(event, 'proficiencies array is required', 400);
    }

    await getConnectClient().send(
      new AssociateUserProficienciesCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        UserId: agentId,
        UserProficiencies: proficiencies.map((p) => ({
          AttributeName: p.name,
          AttributeValue: p.value,
          Level: p.level,
        })),
      })
    );

    return success(event, { updated: true, agentId, proficiencies });
  } catch (err) {
    console.error('agents.updateProficiency error:', err);
    return error(event, err.message);
  }
}

module.exports = { getAgents, updateRoutingProfile, updateProficiency };
