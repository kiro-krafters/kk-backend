const { RecognizeTextCommand } = require('@aws-sdk/client-lex-runtime-v2');
const { getLexClient } = require('../utils/lexClient');
const { success, error } = require('../middleware/response');

const TRANSFER_INTENTS = ['FallbackIntent', 'TransferToAgent', 'RequestAgent'];
const TRANSFER_UTTERANCES = ['agent', 'human', 'talk to someone', 'representative', 'speak to agent'];

async function message(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { sessionId, text, locale } = body;

    if (!sessionId || !text) {
      return error(event, 'sessionId and text are required', 400);
    }

    const localeId = locale || process.env.LEX_LOCALE_ID || 'en_US';
    const lowerText = text.toLowerCase().trim();
    const isTransferUtterance = TRANSFER_UTTERANCES.some((u) => lowerText.includes(u));

    if (isTransferUtterance) {
      return success(event, {
        transferRequired: true,
        botResponse: "Let me connect you with an agent right away.",
        intent: 'TransferToAgent',
        sessionId,
      });
    }

    const result = await getLexClient().send(
      new RecognizeTextCommand({
        botId: process.env.LEX_BOT_ID,
        botAliasId: process.env.LEX_BOT_ALIAS_ID,
        localeId,
        sessionId,
        text,
      })
    );

    const intent = result.sessionState?.intent?.name || 'FallbackIntent';
    const botResponse =
      result.messages?.map((m) => m.content).join(' ') ||
      "I'm sorry, I didn't understand that. Would you like me to connect you with an agent?";

    const transferRequired = TRANSFER_INTENTS.includes(intent);

    return success(event, {
      transferRequired,
      botResponse,
      intent,
      sessionId,
      slots: result.sessionState?.intent?.slots || {},
    });
  } catch (err) {
    console.error('aiChat.message error:', err);
    return error(event, err.message);
  }
}

module.exports = { message };
