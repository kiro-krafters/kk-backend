const { success } = require('../middleware/response');

async function handler(event) {
  return success(event, {
    status: 'ok',
    service: 'kk-backend',
    stage: process.env.STAGE || 'dev',
    timestamp: new Date().toISOString(),
  });
}

module.exports = { handler };
