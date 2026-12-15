import { z } from 'zod';

import { ai, generateJson } from '@/lib/ai';
import { getUserFromRequest } from '@/lib/server-auth';
import { recordToolUse } from '@/lib/server-history';
import { calculateTextTokenCost, deductTextTokens, refundTextTokens } from '@/lib/server-tokens';

/**
 * POST /api/speech-to-text — tidy up a transcript.
 *
 * Body: { transcript: string, action: "clean" | "format" }
 *  - clean: remove filler words and false starts, fix mis-heard words,
 *    punctuation and paragraphs, keep speaker labels and meaning.
 *  - format: punctuation, capitalization and paragraphs only; words unchanged.
 *
 * Returns { result: { cleanedText, changes }, remainingTokens, tokensUsed }.
 * Costs ceil(length / 6) text tokens, refunded on failure.
 */
export const maxDuration = 60;

const MAX_TRANSCRIPT_LENGTH = 50_000;

const resultSchema = z.object({
  cleanedText: z.string().min(1),
  changes: z.number().nonnegative().catch(0),
});

const RESULT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    cleanedText: { type: 'string', description: 'The full tidied transcript.' },
    changes: { type: 'number', description: 'Approximate number of corrections made.' },
  },
  required: ['cleanedText', 'changes'],
};

const SHARED_RULES = `- Keep the transcript in its original language. Never translate, summarize or shorten it.
- Keep speaker labels such as "Speaker 1:" and timestamps such as "[12:30]" exactly where they are.
- Keep paragraph breaks between speakers.`;

const CLEAN_PROMPT = `You tidy up speech transcripts so they read like clean notes.

Rules:
- Remove filler words (um, uh, you know, like used as filler), stutters and false starts.
- Fix words the speech recognition clearly misheard, using the surrounding context.
- Add proper punctuation and capitalization and fix grammar slips from speaking.
- Split long passages into paragraphs at natural topic changes.
- Keep every idea, fact, number, name and the speaker's wording otherwise. Do not add anything.
${SHARED_RULES}`;

const FORMAT_PROMPT = `You format raw speech transcripts.

Rules:
- Add punctuation, capitalization and paragraph breaks only.
- Keep every word exactly as written, including filler words. Report 0 changes to wording.
${SHARED_RULES}`;

export async function POST(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { transcript?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { transcript } = body;
  const action = body.action === 'format' ? 'format' : 'clean';

  if (typeof transcript !== 'string' || !transcript.trim()) {
    return Response.json({ error: 'No transcript provided' }, { status: 400 });
  }
  if (transcript.length > MAX_TRANSCRIPT_LENGTH) {
    return Response.json(
      { error: `Transcripts can be tidied up to ${MAX_TRANSCRIPT_LENGTH.toLocaleString('en-US')} characters at a time.` },
      { status: 400 }
    );
  }
  if (!ai.isConfigured()) {
    return Response.json({ error: 'AI service not configured' }, { status: 500 });
  }

  const cost = calculateTextTokenCost(transcript);
  let newBalance: number | null;
  try {
    newBalance = await deductTextTokens(user.id, cost);
  } catch {
    return Response.json({ error: "Couldn't check your token balance. Try again in a moment." }, { status: 503 });
  }
  if (newBalance === null) {
    return Response.json({ error: 'Insufficient tokens', code: 'INSUFFICIENT_TOKENS' }, { status: 402 });
  }

  let result: z.infer<typeof resultSchema>;
  try {
    result = await generateJson(
      {
        system: action === 'clean' ? CLEAN_PROMPT : FORMAT_PROMPT,
        prompt: `${action === 'clean' ? 'Tidy up' : 'Format'} this transcript:\n\n${transcript}`,
        temperature: 0.2,
        jsonSchema: RESULT_JSON_SCHEMA,
        // Long transcripts come back at full length.
        maxOutputTokens: Math.min(32_768, Math.ceil(transcript.length / 2.5) + 1024),
      },
      resultSchema
    );
  } catch (error) {
    console.error('Speech-to-text cleanup error:', error);
    await refundTextTokens(user.id, cost);
    return Response.json(
      { error: "Couldn't tidy up the transcript right now. Your tokens were refunded. Try again." },
      { status: 502 }
    );
  }

  const cleaned = { cleanedText: result.cleanedText.trim(), changes: Math.round(result.changes) };

  await recordToolUse({
    userId: user.id,
    tool: 'speech-to-text',
    input: transcript,
    output: cleaned.cleanedText,
    metadata: { action },
    tokensUsed: cost,
  });

  return Response.json({ result: cleaned, remainingTokens: newBalance, tokensUsed: cost });
}
