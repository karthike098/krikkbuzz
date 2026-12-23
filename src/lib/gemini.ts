import { GoogleGenAI } from '@google/genai';
import type { BallRecord } from '../shared/types.ts';

const GEMINI_MODEL = 'gemini-helium';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateBallCommentary(
  ball: Pick<
    BallRecord,
    | 'innings'
    | 'overNumber'
    | 'ballInOver'
    | 'batter'
    | 'bowler'
    | 'runsOffBat'
    | 'extras'
    | 'extraType'
    | 'totalRuns'
    | 'isWicket'
    | 'wicketType'
    | 'dismissedPlayer'
  >,
  scoreLine: string,
): Promise<string | null> {
  const ai = getClient();
  if (!ai) return null;

  const eventParts = [
    `Ball ${ball.overNumber}.${ball.ballInOver} (Innings ${ball.innings})`,
    `Bowler: ${ball.bowler}`,
    `Batter: ${ball.batter}`,
    `Runs off bat: ${ball.runsOffBat}`,
    `Extras: ${ball.extras} (${ball.extraType})`,
    `Total runs on ball: ${ball.totalRuns}`,
    ball.isWicket
      ? `Wicket: YES (${ball.wicketType || 'out'}, dismissed: ${ball.dismissedPlayer || ball.batter})`
      : 'Wicket: NO',
    `Current match score after ball: ${scoreLine}`,
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: eventParts,
      system_instruction:
        'You are a crisp TV cricket commentator. Write exactly ONE vivid commentary sentence (maximum 18 words) describing ONLY the ball event provided. Do not invent fielders, speeds, venue details, or player history not listed.',
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    const text = interaction.output_text?.trim();
    if (!text) return null;
    return text.replace(/^["']|["']$/g, '').slice(0, 180);
  } catch (error) {
    console.error('Gemini ball commentary skipped:', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function moderateChatMessage(
  message: string,
): Promise<{ allowed: boolean; reason: string; moderatedByAi: boolean }> {
  const ai = getClient();
  if (!ai) {
    // Minimal safety keyword screen if API key is unavailable in a local test environment.
    const blockedTerms = /\b(kill yourself|slur|f\*ck|fuck|bitch|asshole|nigger|bastard|idiot loser)\b/i;
    if (blockedTerms.test(message)) {
      return {
        allowed: false,
        reason: 'Message blocked for abusive language.',
        moderatedByAi: false,
      };
    }
    return { allowed: true, reason: 'ok', moderatedByAi: false };
  }

  try {
    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: `Check this live cricket fan chat message for moderation:\n"""${message.slice(0, 500)}"""`,
      system_instruction:
        'You are a strict live sports chat moderator. Allow normal cricket banter, excitement, cheering, team rivalry, predictions, and emojis. Block hate speech, harassment, slurs, profanity/abuse, threats, sexual content, scams, or spam links. Respond with JSON only.',
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            allowed: {
              type: 'boolean',
              description: 'True if the message is safe for a sports fan chat, false if abusive or harmful.',
            },
            reason: {
              type: 'string',
              description: 'Brief plain-language reason if blocked, or "ok" if allowed.',
            },
          },
          required: ['allowed', 'reason'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return { allowed: true, reason: 'ok', moderatedByAi: false };
    }
    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    return {
      allowed: parsed.allowed !== false,
      reason: parsed.reason || 'Message violates community guidelines.',
      moderatedByAi: true,
    };
  } catch (error) {
    console.error('Gemini moderation fallback error:', error instanceof Error ? error.message : error);
    return { allowed: true, reason: 'ok', moderatedByAi: false };
  }
}

export async function askTheMatch(
  question: string,
  matchContext: string,
): Promise<string> {
  const ai = getClient();
  if (!ai) {
    throw new Error('AI match assistant is currently unavailable because GEMINI_API_KEY is not configured.');
  }

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: `Match data (authoritative PostgreSQL snapshot):\n${matchContext}\n\nFan question: ${question.trim()}`,
    system_instruction: [
      'You are Krikbuzz Live\'s AI cricket match analyst.',
      'Answer ONLY using the exact match data provided in the prompt.',
      'Never invent, guess, or extrapolate player statistics, historical records, toss details, weather, injuries, or future scores.',
      'If the requested information is not present in the provided match data (for example, toss result, player ages, or stats for a match with no balls bowled), clearly say that this information is unavailable in the stored match data.',
      'Keep answers concise, factual, and easy to scan (2-4 sentences or short lines with exact numbers from the data).',
    ].join(' '),
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI assistant returned an empty response. Please try rephrasing your question.');
  }
  return text;
}
