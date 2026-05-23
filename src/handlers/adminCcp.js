const { adminOnly } = require('../middleware/adminOnly');
const { success, error } = require('../middleware/response');

async function getConfig(event) {
  const { err } = await adminOnly(event);
  if (err) return err;

  try {
    const instanceAlias = process.env.CONNECT_INSTANCE_ID
      ? `kk-connect-${process.env.STAGE || 'dev'}`
      : 'kk-connect-dev';

    return success(event, {
      ccpUrl: `https://${instanceAlias}.my.connect.aws/ccp-v2`,
      instanceArn: process.env.CONNECT_INSTANCE_ARN,
      instanceId: process.env.CONNECT_INSTANCE_ID,
      loginPopup: true,
      loginPopupAutoClose: true,
      softphone: { allowFramedSoftphone: true },
      features: {
        contactRecording: { allowAgentToRecord: false },
      },
      region: process.env.COGNITO_REGION || 'us-east-1',
    });
  } catch (err) {
    console.error('adminCcp.getConfig error:', err);
    return error(event, err.message);
  }
}

module.exports = { getConfig };
