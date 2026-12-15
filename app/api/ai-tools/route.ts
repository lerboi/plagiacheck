import { after } from 'next/server';

import { ai, AiOutputError } from '@/lib/ai';
import { getUserFromRequest } from '@/lib/server-auth';
import { recordToolUse } from '@/lib/server-history';
import { calculateTextTokenCost, deductTextTokens, refundTextTokens } from '@/lib/server-tokens';
import { isWritingTool, WRITING_TOOLS, type ToolRun } from '@/lib/writing/server';
import { MAX_INPUT_CHARS } from '@/lib/writing/text-stats';

/**
 * Shared route for the five writing tools (humanize, paraphrase, summarize,
 * grammar, ai-detect), used by the tool pages and by PlagiaAI.
 *
 * Request:  { text: string, tool: string, options?: object }
 * Response: { result, remainingTokens, tokensUsed }
 *
 * Tokens are deducted before the AI call and refunded on every failure after
 * that point. Each tool validates the AI's JSON before anything is returned.
 */

// Long rewrites run as several parallel AI calls; give them room.
export const maxDuration = 60;

function error(status: number, message: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error: message, ...extra }, { status });
}

export async function POST(req: Request) {
  let user: Awaited<ReturnType<typeof getUserFromRequest>> = null;
  try {
    user = await getUserFromRequest(req);
  } catch (e) {
    console.error('ai-tools auth check failed:', e);
  }
  if (!user) return error(401, 'Sign in to use this tool.', { code: 'UNAUTHORIZED' });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, 'The request body must be JSON.', { code: 'BAD_REQUEST' });
  }
  const { text, tool, options } = (body ?? {}) as { text?: unknown; tool?: unknown; options?: unknown };

  if (!text || !tool) return error(400, 'Missing text or tool parameter', { code: 'BAD_REQUEST' });
  if (typeof text !== 'string' || !text.trim()) return error(400, 'Add some text first.', { code: 'BAD_REQUEST' });
  if (text.length > MAX_INPUT_CHARS) {
    return error(400, `Text exceeds maximum length of ${MAX_INPUT_CHARS.toLocaleString('en-US')} characters`, {
      code: 'TOO_LONG',
      maxChars: MAX_INPUT_CHARS,
    });
  }
  if (!isWritingTool(tool)) return error(400, 'Invalid tool', { code: 'BAD_REQUEST' });
  const opts = options && typeof options === 'object' && !Array.isArray(options) ? (options as Record<string, unknown>) : {};

  if (!ai.isConfigured()) return error(503, 'The AI service is not configured. Please try again later.', { code: 'AI_UNAVAILABLE' });

  const cost = calculateTextTokenCost(text);
  let remainingTokens: number | null;
  try {
    remainingTokens = await deductTextTokens(user.id, cost);
  } catch (e) {
    // The balance couldn't be read or updated, so nothing was charged.
    console.error('ai-tools token deduction failed:', e);
    return error(503, "We couldn't reach your token balance, so nothing was charged. Please try again.", {
      code: 'TOKENS_UNAVAILABLE',
    });
  }
  if (remainingTokens === null) {
    return error(402, `This run needs ${cost.toLocaleString('en-US')} tokens, which is more than you have left.`, {
      code: 'INSUFFICIENT_TOKENS',
      tokensNeeded: cost,
    });
  }

  // From here on the user has paid: every failure must refund.
  let run: ToolRun<unknown>;
  try {
    run = await WRITING_TOOLS[tool](text, opts);
  } catch (e) {
    const refunded = await refundTextTokens(user.id, cost).catch((refundError) => {
      console.error('ai-tools refund failed:', refundError);
      return false;
    });
    console.error(`ai-tools ${tool} failed:`, e);
    const reason =
      e instanceof AiOutputError
        ? "The AI's answer couldn't be used."
        : 'The AI service is busy or unavailable right now.';
    return error(502, `${reason} ${refunded ? 'Your tokens were refunded. ' : ''}Please try again.`, {
      code: 'AI_FAILED',
      refunded,
    });
  }

  // History is best-effort and runs after the response is sent.
  try {
    const userId = user.id;
    after(() =>
      recordToolUse({
        userId,
        tool,
        input: text,
        output: run.preview,
        metadata: run.metadata,
        tokensUsed: cost,
      }),
    );
  } catch (e) {
    console.error('ai-tools could not schedule the history write:', e);
  }

  return Response.json({ result: run.result, remainingTokens, tokensUsed: cost });
}
