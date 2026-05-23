const { GetCurrentMetricDataCommand } = require('@aws-sdk/client-connect');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getConnectClient } = require('../utils/connectClient');

async function getMetrics(event) {
  const { err } = await requireRole('supervisor')(event);
  if (err) return err;

  try {
    const result = await getConnectClient().send(
      new GetCurrentMetricDataCommand({
        InstanceId: process.env.CONNECT_INSTANCE_ID,
        Filters: {
          Queues: [
            process.env.CONNECT_QUEUE_GENERAL_ID,
            process.env.CONNECT_QUEUE_CLAIMS_ID,
          ].filter(Boolean),
          Channels: ['VOICE', 'CHAT'],
        },
        Groupings: ['QUEUE'],
        CurrentMetrics: [
          { Name: 'CONTACTS_IN_QUEUE', Unit: 'COUNT' },
          { Name: 'AGENTS_AVAILABLE', Unit: 'COUNT' },
          { Name: 'AGENTS_ON_CONTACT', Unit: 'COUNT' },
          { Name: 'AGENTS_AFTER_CONTACT_WORK', Unit: 'COUNT' },
          { Name: 'OLDEST_CONTACT_AGE', Unit: 'SECONDS' },
          { Name: 'AGENTS_ONLINE', Unit: 'COUNT' },
          { Name: 'AGENTS_STAFFED', Unit: 'COUNT' },
        ],
      })
    );

    const metrics = (result.MetricResults || []).map((r) => ({
      queue: r.Dimensions?.Queue,
      metrics: (r.Collections || []).map((c) => ({
        name: c.Metric.Name,
        value: c.Value,
        unit: c.Metric.Unit,
      })),
    }));

    return success(event, { metrics, retrievedAt: new Date().toISOString() });
  } catch (err) {
    console.error('metrics.getMetrics error:', err);
    return error(event, err.message);
  }
}

module.exports = { getMetrics };
