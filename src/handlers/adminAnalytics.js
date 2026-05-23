const { GetMetricDataV2Command, SearchContactsCommand } = require('@aws-sdk/client-connect');
const { adminOnly } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function historical(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const endTime = qs.endTime ? new Date(qs.endTime) : new Date();
    const startTime = qs.startTime
      ? new Date(qs.startTime)
      : new Date(endTime.getTime() - 7 * 24 * 60 * 60 * 1000);

    const result = await getConnectClient().send(
      new GetMetricDataV2Command({
        ResourceArn: process.env.CONNECT_INSTANCE_ARN,
        StartTime: startTime,
        EndTime: endTime,
        Interval: { TimeZone: 'UTC', IntervalPeriod: 'DAY' },
        Filters: [
          {
            FilterKey: 'QUEUE',
            FilterValues: [
              process.env.CONNECT_QUEUE_GENERAL_ID,
              process.env.CONNECT_QUEUE_CLAIMS_ID,
            ].filter(Boolean),
          },
        ],
        Groupings: ['QUEUE', 'CHANNEL'],
        Metrics: [
          { Name: 'CONTACTS_HANDLED' },
          { Name: 'CONTACTS_ABANDONED' },
          { Name: 'AVG_HANDLE_TIME' },
          { Name: 'AVG_QUEUE_ANSWER_TIME' },
          { Name: 'SERVICE_LEVEL', Threshold: [{ Comparison: 'LT', ThresholdValue: 20 }] },
        ],
      })
    );

    return success(event, {
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      metricResults: result.MetricResults || [],
    });
  } catch (err) {
    console.error('adminAnalytics.historical error:', err);
    return error(event, err.message);
  }
}

async function contacts(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const endTime = qs.endTime ? new Date(qs.endTime) : new Date();
    const startTime = qs.startTime
      ? new Date(qs.startTime)
      : new Date(endTime.getTime() - 24 * 60 * 60 * 1000);

    const result = await getConnectClient().send(
      new SearchContactsCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        TimeRange: { Type: 'INITIATION_TIMESTAMP', StartTime: startTime, EndTime: endTime },
        MaxResults: parseInt(qs.maxResults || '50', 10),
        Sort: { FieldName: 'INITIATION_TIMESTAMP', Order: 'DESCENDING' },
      })
    );

    return success(event, {
      contacts: result.Contacts || [],
      totalCount: result.TotalCount,
      nextToken: result.NextToken,
    });
  } catch (err) {
    console.error('adminAnalytics.contacts error:', err);
    return error(event, err.message);
  }
}

async function summary(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - 24 * 60 * 60 * 1000);

    const [metricsResult, contactsResult] = await Promise.allSettled([
      getConnectClient().send(
        new GetMetricDataV2Command({
          ResourceArn: process.env.CONNECT_INSTANCE_ARN,
          StartTime: startTime,
          EndTime: endTime,
          Interval: { TimeZone: 'UTC', IntervalPeriod: 'TOTAL' },
          Filters: [
            {
              FilterKey: 'QUEUE',
              FilterValues: [
                process.env.CONNECT_QUEUE_GENERAL_ID,
                process.env.CONNECT_QUEUE_CLAIMS_ID,
              ].filter(Boolean),
            },
          ],
          Metrics: [
            { Name: 'CONTACTS_HANDLED' },
            { Name: 'CONTACTS_ABANDONED' },
            { Name: 'AVG_HANDLE_TIME' },
          ],
        })
      ),
      getConnectClient().send(
        new SearchContactsCommand({
          InstanceId: process.env.CONNECT_INSTANCE_ID,
          TimeRange: { Type: 'INITIATION_TIMESTAMP', StartTime: startTime, EndTime: endTime },
          MaxResults: 1,
        })
      ),
    ]);

    const metrics =
      metricsResult.status === 'fulfilled' ? metricsResult.value.MetricResults || [] : [];
    const totalContacts =
      contactsResult.status === 'fulfilled' ? contactsResult.value.TotalCount || 0 : 0;

    const getValue = (name) => {
      for (const r of metrics) {
        const m = r.Collections?.find((c) => c.Metric?.Name === name);
        if (m) return m.Value || 0;
      }
      return 0;
    };

    return success(event, {
      period: '24h',
      totalContacts,
      contactsHandled: getValue('CONTACTS_HANDLED'),
      contactsAbandoned: getValue('CONTACTS_ABANDONED'),
      avgHandleTimeSeconds: getValue('AVG_HANDLE_TIME'),
    });
  } catch (err) {
    console.error('adminAnalytics.summary error:', err);
    return error(event, err.message);
  }
}

module.exports = { historical, contacts, summary };
