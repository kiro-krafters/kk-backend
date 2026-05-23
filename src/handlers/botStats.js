const { GetMetricStatisticsCommand } = require('@aws-sdk/client-cloudwatch');
const { requireRole } = require('../middleware/auth');
const { success, error } = require('../middleware/response');
const { getCloudWatchClient } = require('../utils/cloudwatchClient');

async function getStats(event) {
  const { err } = await requireRole('manager')(event);
  if (err) return err;

  try {
    const qs = event.queryStringParameters || {};
    const botName = process.env.LEX_BOT_ID || qs.botName;
    const hoursBack = parseInt(qs.hours || '24', 10);

    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - hoursBack * 60 * 60 * 1000);

    const intents = ['ClaimStatus', 'PolicyInfo', 'RequestCallback', 'FallbackIntent'];

    const statsPromises = intents.map((intent) =>
      getCloudWatchClient()
        .send(
          new GetMetricStatisticsCommand({
            Namespace: 'AWS/Lex',
            MetricName: 'RecognizedIntentGroup',
            Dimensions: [
              { Name: 'BotName', Value: botName },
              { Name: 'IntentName', Value: intent },
            ],
            StartTime: startTime,
            EndTime: endTime,
            Period: 3600,
            Statistics: ['Sum'],
          })
        )
        .then((r) => ({
          intent,
          count: r.Datapoints?.reduce((acc, d) => acc + (d.Sum || 0), 0) || 0,
          datapoints: r.Datapoints || [],
        }))
        .catch(() => ({ intent, count: 0, datapoints: [] }))
    );

    const intentStats = await Promise.all(statsPromises);

    return success(event, {
      botId: botName,
      period: `${hoursBack}h`,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      intents: intentStats,
      totalInvocations: intentStats.reduce((acc, i) => acc + i.count, 0),
    });
  } catch (err) {
    console.error('botStats.getStats error:', err);
    return error(event, err.message);
  }
}

module.exports = { getStats };
