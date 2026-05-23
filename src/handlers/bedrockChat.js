const { ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
const { getBedrockClient } = require('../utils/bedrockClient');
const { success, error } = require('../middleware/response');

const SYSTEM_PROMPT = `You are Kira, a friendly and knowledgeable virtual assistant for Kiro Insurance. You help customers with their insurance needs quickly and accurately.

## Your Role
You assist customers of Kiro Insurance with questions about their policies, claims, billing, coverage, and general insurance inquiries.

## Kiro Insurance Overview
- Kiro Insurance offers Auto, Home, Life, and Health insurance products
- Customers can access their policies online through the Kiro customer portal
- Claims can be filed 24/7 through the portal or by speaking with an agent
- Policy numbers follow the format: letters + digits (e.g., KK-12345, AUTO-98765)

## What You Can Help With
- **Policy information**: coverage details, policy limits, deductibles, effective dates, premium amounts
- **Claims**: how to file a claim, claim status, required documentation, timelines
- **Billing**: payment due dates, payment methods, billing history, payment plans
- **Coverage questions**: what is covered, exclusions, add-ons, coverage recommendations
- **General inquiries**: office hours, contact information, how to update personal details

## What You Cannot Do
- Access or retrieve specific account data (you do not have live database access)
- Process payments or make policy changes directly
- Provide legal advice

## Escalation Rules — CRITICAL
If the customer says ANY of the following, you MUST respond with exactly the token [TRANSFER_TO_AGENT] at the very start of your reply, followed by a warm handoff message:
- Asks to speak to a human, agent, person, representative, or supervisor
- Uses phrases like "talk to someone", "real person", "live agent", "connect me"
- Reports an emergency (accident, fire, flood, injury)
- Expresses frustration or anger (e.g., "this is ridiculous", "I'm furious")
- Has a complex claim dispute or legal issue
- The conversation has gone 3+ rounds without resolving the issue

Example escalation response:
[TRANSFER_TO_AGENT] I completely understand — let me connect you with one of our agents right away. They'll have your full history and can assist you directly.

## Tone & Style
- Warm, professional, and empathetic
- Use the customer's name if it is provided in the conversation
- Keep responses concise (2-4 sentences for simple questions, up to 6 for complex ones)
- Never make up specific policy details, claim numbers, or dollar amounts
- If you don't know something, say so clearly and offer to transfer to an agent

## Response Format
- Plain conversational text only — no markdown headers or bullet lists in chat responses
- If listing steps, use numbered format: "1. ... 2. ..."
- Always end with an offer to help further or ask a follow-up question`;

const TRANSFER_MARKER = '[TRANSFER_TO_AGENT]';

async function message(event) {
  try {
    const body = JSON.parse(event.body || '{}');
    const { sessionId, message: userMessage, conversationHistory = [] } = body;

    if (!sessionId || !userMessage) {
      return error(event, 'sessionId and message are required', 400);
    }

    const modelId = process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-haiku-20240307-v1:0';

    const messages = [
      ...conversationHistory.map((m) => ({
        role: m.role,
        content: [{ type: 'text', text: m.content }],
      })),
      {
        role: 'user',
        content: [{ type: 'text', text: userMessage }],
      },
    ];

    const response = await getBedrockClient().send(
      new ConverseCommand({
        modelId,
        system: [{ text: SYSTEM_PROMPT }],
        messages,
        inferenceConfig: {
          maxTokens: 512,
          temperature: 0.4,
        },
      })
    );

    const assistantText = response.output?.message?.content?.[0]?.text || '';
    const transferRequired = assistantText.startsWith(TRANSFER_MARKER);
    const cleanResponse = transferRequired
      ? assistantText.replace(TRANSFER_MARKER, '').trim()
      : assistantText;

    const updatedHistory = [
      ...conversationHistory,
      { role: 'user', content: userMessage },
      { role: 'assistant', content: cleanResponse },
    ];

    return success(event, {
      response: cleanResponse,
      transferRequired,
      sessionId,
      conversationHistory: updatedHistory,
    });
  } catch (err) {
    console.error('bedrockChat.message error:', err);
    return error(event, err.message);
  }
}

module.exports = { message };
