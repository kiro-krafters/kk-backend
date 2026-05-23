const { QueryCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { adminOnly } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getDocClient } = require('../utils/dynamoClient');

async function list(event) {
  const { err, user: admin } = await adminOnly(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const { adminId, startDate, endDate, limit = '50' } = qs;
    const maxItems = parseInt(limit, 10);

    if (adminId) {
      const result = await getDocClient().send(
        new QueryCommand({
          TableName: process.env.DYNAMODB_AUDIT_TABLE,
          KeyConditionExpression: startDate
            ? 'adminId = :a AND timestampAction BETWEEN :start AND :end'
            : 'adminId = :a',
          ExpressionAttributeValues: {
            ':a': adminId,
            ...(startDate && {
              ':start': startDate,
              ':end': endDate || new Date().toISOString(),
            }),
          },
          ScanIndexForward: false,
          Limit: maxItems,
        })
      );

      return success(event, { logs: result.Items || [], count: result.Count });
    }

    const result = await getDocClient().send(
      new ScanCommand({
        TableName: process.env.DYNAMODB_AUDIT_TABLE,
        Limit: maxItems,
      })
    );

    const logs = (result.Items || []).sort((a, b) =>
      b.timestampAction.localeCompare(a.timestampAction)
    );

    return success(event, { logs, count: result.Count });
  } catch (err) {
    console.error('adminAuditLogs.list error:', err);
    return error(event, err.message);
  }
}

module.exports = { list };
