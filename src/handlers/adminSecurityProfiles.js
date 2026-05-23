const { ListSecurityProfilesCommand, DescribeSecurityProfileCommand } = require('@aws-sdk/client-connect');
const { adminOnly } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function list(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new ListSecurityProfilesCommand({ InstanceId: process.env.CONNECT_INSTANCE_ID })
    );

    return success(event, { securityProfiles: result.SecurityProfileSummaryList || [] });
  } catch (err) {
    console.error('adminSecurityProfiles.list error:', err);
    return error(event, err.message);
  }
}

module.exports = { list };
