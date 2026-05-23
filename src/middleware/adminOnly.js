const { authenticate } = require('./auth');
const { error } = require('./response');
const { getDocClient } = require('../utils/dynamoClient');
const { PutCommand } = require('@aws-sdk/lib-dynamodb');

async function adminOnly(event) {
  const { user, err } = await authenticate(event);
  if (err) return { err };

  if (user.role !== 'admin') {
    return { err: error(event, 'Forbidden: admin access required', 403) };
  }

  return { user };
}

async function writeAuditLog(adminId, action, resourceType, resourceId, oldValue, newValue, event) {
  try {
    const timestamp = new Date().toISOString();
    const ip =
      event?.requestContext?.identity?.sourceIp ||
      event?.headers?.['x-forwarded-for'] ||
      'unknown';

    await getDocClient().send(
      new PutCommand({
        TableName: process.env.DYNAMODB_AUDIT_TABLE,
        Item: {
          adminId,
          timestampAction: `${timestamp}#${action}`,
          action,
          resourceType,
          resourceId: resourceId || 'n/a',
          oldValue: oldValue ? JSON.stringify(oldValue) : null,
          newValue: newValue ? JSON.stringify(newValue) : null,
          ip,
          createdAt: timestamp,
        },
      })
    );
  } catch (e) {
    console.error('Audit log write failed:', e.message);
  }
}

module.exports = { adminOnly, writeAuditLog };
