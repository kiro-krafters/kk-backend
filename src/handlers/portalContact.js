const { PutCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');
const { getDocClient } = require('../utils/dynamoClient');
const { success, error } = require('../middleware/response');

async function submit(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { customerName, email, phone, policyNumber, subject, message } = body;

    if (!customerName || !email || !message) {
      return error(event, 'customerName, email, and message are required', 400);
    }

    const contactId = uuidv4();
    const now = new Date().toISOString();

    await getDocClient().send(
      new PutCommand({
        TableName: process.env.DYNAMODB_HISTORY_TABLE,
        Item: {
          customerId: policyNumber || email,
          contactTimestamp: `${contactId}#${now}`,
          contactId,
          channel: 'contact-form',
          customerName,
          email,
          phone: phone || null,
          policyNumber: policyNumber || null,
          subject: subject || 'General Inquiry',
          message,
          status: 'submitted',
          startedAt: now,
        },
      })
    );

    return success(event, { contactId, status: 'submitted' }, 201);
  } catch (err) {
    console.error('portalContact.submit error:', err);
    return error(event, err.message);
  }
}

module.exports = { submit };
