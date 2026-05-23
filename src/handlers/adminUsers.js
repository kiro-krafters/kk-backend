const {
  ListUsersCommand,
  DescribeUserCommand,
  CreateUserCommand,
  DeleteUserCommand,
  UpdateUserIdentityInfoCommand,
  UpdateUserPhoneConfigCommand,
} = require('@aws-sdk/client-connect');
const {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  AdminUpdateUserAttributesCommand,
  AdminAddUserToGroupCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  ListGroupsForUserCommand,
} = require('@aws-sdk/client-cognito-identity-provider');
const { adminOnly, writeAuditLog } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');
const { getCognitoClient } = require('../utils/cognitoClient');

async function list(event) {
  const { err, user } = await adminOnly(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const maxResults = parseInt(qs.maxResults || '50', 10);

    const connectResult = await getConnectClient().send(
      new ListUsersCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, MaxResults: maxResults })
    );

    return success(event, {
      users: connectResult.UserSummaryList || [],
      nextToken: connectResult.NextToken,
    });
  } catch (err) {
    console.error('adminUsers.list error:', err);
    return error(event, err.message);
  }
}

async function get(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const { userId } = event.pathParameters || {};

    const connectResult = await getConnectClient().send(
      new DescribeUserCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, UserId: userId })
    );

    return success(event, { user: connectResult.User });
  } catch (err) {
    console.error('adminUsers.get error:', err);
    return error(event, err.message);
  }
}

async function create(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const body = JSON.parse(event.body || '{}');
    const {
      username, password, email, firstName, lastName,
      phone, securityProfileIds, routingProfileId,
      cognitoGroup,
    } = body;

    if (!username || !email || !securityProfileIds || !routingProfileId) {
      return error(event, 'username, email, securityProfileIds, and routingProfileId are required', 400);
    }

    const connectResult = await getConnectClient().send(
      new CreateUserCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        Username: username,
        Password: password || 'TempPass@1234',
        IdentityInfo: { FirstName: firstName || '', LastName: lastName || '', Email: email },
        PhoneConfig: {
          PhoneType: 'SOFT_PHONE',
          AutoAccept: false,
          AfterContactWorkTimeLimit: 30,
          DeskPhoneNumber: phone || null,
        },
        SecurityProfileIds: securityProfileIds,
        RoutingProfileId: routingProfileId,
      })
    );

    await getCognitoClient().send(
      new AdminCreateUserCommand({
        UserPoolId: process.env.COGNITO_USER_POOL_ID,
        Username: email,
        TemporaryPassword: password || 'TempPass@1234',
        MessageAction: 'SUPPRESS',
        UserAttributes: [
          { Name: 'email', Value: email },
          { Name: 'email_verified', Value: 'true' },
          { Name: 'given_name', Value: firstName || '' },
          { Name: 'family_name', Value: lastName || '' },
        ],
      })
    );

    if (password) {
      await getCognitoClient().send(
        new AdminSetUserPasswordCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: email,
          Password: password,
          Permanent: true,
        })
      );
    }

    if (cognitoGroup) {
      await getCognitoClient().send(
        new AdminAddUserToGroupCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: email,
          GroupName: cognitoGroup,
        })
      );
    }

    await writeAuditLog(admin.email, 'CREATE_USER', 'USER', connectResult.UserId, null, { username, email, cognitoGroup }, event);

    return success(event, { userId: connectResult.UserId, userArn: connectResult.UserArn }, 201);
  } catch (err) {
    console.error('adminUsers.create error:', err);
    return error(event, err.message);
  }
}

async function update(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const { userId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { firstName, lastName, email, phone, attributes } = body;

    const oldUser = await getConnectClient()
      .send(new DescribeUserCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, UserId: userId }))
      .then((r) => r.User)
      .catch(() => null);

    if (firstName || lastName || email) {
      await getConnectClient().send(
        new UpdateUserIdentityInfoCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          UserId: userId,
          IdentityInfo: {
            FirstName: firstName || oldUser?.IdentityInfo?.FirstName,
            LastName: lastName || oldUser?.IdentityInfo?.LastName,
            Email: email || oldUser?.IdentityInfo?.Email,
          },
        })
      );
    }

    if (phone !== undefined) {
      await getConnectClient().send(
        new UpdateUserPhoneConfigCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          UserId: userId,
          PhoneConfig: { PhoneType: 'SOFT_PHONE', AutoAccept: false, AfterContactWorkTimeLimit: 30 },
        })
      );
    }

    if (email && attributes) {
      await getCognitoClient().send(
        new AdminUpdateUserAttributesCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: email,
          UserAttributes: Object.entries(attributes).map(([Name, Value]) => ({ Name, Value })),
        })
      );
    }

    await writeAuditLog(admin.email, 'UPDATE_USER', 'USER', userId, oldUser, body, event);

    return success(event, { updated: true, userId });
  } catch (err) {
    console.error('adminUsers.update error:', err);
    return error(event, err.message);
  }
}

async function remove(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const { userId } = event.pathParameters || {};
    const qs = event.queryStringParameters || {};
    const cognitoUsername = qs.cognitoUsername;

    await getConnectClient().send(
      new DeleteUserCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID, UserId: userId })
    );

    if (cognitoUsername) {
      await getCognitoClient().send(
        new AdminDeleteUserCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: cognitoUsername,
        })
      );
    }

    await writeAuditLog(admin.email, 'DELETE_USER', 'USER', userId, { userId, cognitoUsername }, null, event);

    return success(event, { deleted: true, userId });
  } catch (err) {
    console.error('adminUsers.remove error:', err);
    return error(event, err.message);
  }
}

async function updateGroup(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const { userId } = event.pathParameters || {};
    const body = JSON.parse(event.body || '{}');
    const { cognitoUsername, addGroup, removeGroup } = body;

    if (!cognitoUsername) return error(event, 'cognitoUsername is required', 400);

    if (removeGroup) {
      await getCognitoClient().send(
        new AdminRemoveUserFromGroupCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: cognitoUsername,
          GroupName: removeGroup,
        })
      );
    }

    if (addGroup) {
      await getCognitoClient().send(
        new AdminAddUserToGroupCommand({
          UserPoolId: process.env.COGNITO_USER_POOL_ID,
          Username: cognitoUsername,
          GroupName: addGroup,
        })
      );
    }

    await writeAuditLog(admin.email, 'UPDATE_USER_GROUP', 'USER', userId, { removeGroup }, { addGroup }, event);

    return success(event, { updated: true, userId, cognitoUsername, addGroup, removeGroup });
  } catch (err) {
    console.error('adminUsers.updateGroup error:', err);
    return error(event, err.message);
  }
}

module.exports = { list, get, create, update, remove, updateGroup };
