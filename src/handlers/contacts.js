const { SearchContactsCommand } = require('@aws-sdk/client-connect');
const { QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');
const { getDocClient } = require('../utils/dynamoClient');

async function getHistory(event) {
  const { err } = await requireRole('agent')(event);
  if (err) return err;

  try {
    const { customerId } = event.pathParameters || {};
    const qs = event.queryStringParameters || {};
    const limit = parseInt(qs.limit || '5', 10);

    const dbResult = await getDocClient().send(
      new QueryCommand({
        TableName: process.env.DYNAMODB_HISTORY_TABLE,
        KeyConditionExpression: 'customerId = :c',
        ExpressionAttributeValues: { ':c': customerId },
        ScanIndexForward: false,
        Limit: limit,
      })
    );

    let connectContacts = [];
    try {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      const searchResult = await getConnectClient().send(
        new SearchContactsCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          TimeRange: {
            Type: 'INITIATION_TIMESTAMP',
            StartTime: thirtyDaysAgo,
            EndTime: now,
          },
          SearchCriteria: {
            ContactAnalysis: {
              Transcript: {
                Value: customerId,
                MatchType: 'CONTAINS',
              },
            },
          },
          MaxResults: limit,
          Sort: { FieldName: 'INITIATION_TIMESTAMP', Order: 'DESCENDING' },
        })
      );
      connectContacts = searchResult.Contacts || [];
    } catch (searchErr) {
      console.warn('Connect SearchContacts failed, using DynamoDB only:', searchErr.message);
    }

    return success(event, {
      customerId,
      history: dbResult.Items || [],
      connectContacts,
    });
  } catch (err) {
    console.error('contacts.getHistory error:', err);
    return error(event, err.message);
  }
}

module.exports = { getHistory };
