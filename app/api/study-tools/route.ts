import { ai, generateJson } from "@/lib/ai"
import { getUserFromRequest } from "@/lib/server-auth"
import { recordToolUse, type ToolHistoryTool } from "@/lib/server-history"
import { calculateTextTokenCost, deductTextTokens, refundTextTokens } from "@/lib/server-tokens"
import { STUDY_MIN_TOKENS, type StudyTool } from "@/lib/study/config"
import {
  EXPLAIN_SYSTEM,
  FLASHCARDS_SYSTEM,
  OUTLINE_SYSTEM,
  QUIZ_SYSTEM,
  STUDY_TEMPERATURE,
  explainPrompt,
  flashcardsPrompt,
  outlinePrompt,
  quizPrompt,
} from "@/lib/study/prompts"
import {
  StudyRequestSchema,
  explainJsonSchema,
  explainSchema,
  flashcardsJsonSchema,
  flashcardsSchema,
  outlineJsonSchema,
  outlineSchema,
  quizJsonSchema,
  quizSchema,
  type ParsedStudyRequest,
} from "@/lib/study/schemas"

/**
 * POST /api/study-tools
 *
 * Body: { tool: "flashcards" | "quiz" | "outline" | "explain", text?, topic?, options }
 * Returns: { result, remainingTokens, tokensUsed }
 *
 * Costs text tokens: max(per-tool minimum, 1 token per 6 characters of
 * source text). Tokens are deducted before the AI call and refunded on any
 * failure.
 */
export const maxDuration = 60

/** Leave headroom under maxDuration so a slow run is still refunded. */
const AI_DEADLINE_MS = 52_000
/** Output ceilings per tool (reasoning tokens count against these too). */
const MAX_OUTPUT_TOKENS: Record<StudyTool, number> = {
  flashcards: 8192,
  quiz: 12_288,
  outline: 8192,
  explain: 8192,
}

const HISTORY_TOOL: Record<StudyTool, ToolHistoryTool> = {
  flashcards: "flashcards",
  quiz: "quiz",
  outline: "essay-outline",
  explain: "explain",
}

interface ToolOutput {
  result: unknown
  preview: string
  meta: Record<string, unknown>
}

class DeadlineError extends Error {}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError("AI request timed out")), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

async function runTool(req: ParsedStudyRequest): Promise<ToolOutput> {
  const { text, topic } = req
  const common = { maxOutputTokens: MAX_OUTPUT_TOKENS[req.tool] }

  switch (req.tool) {
    case "flashcards": {
      const deck = await generateJson(
        {
          ...common,
          system: FLASHCARDS_SYSTEM,
          prompt: flashcardsPrompt(req.options, text, topic),
          temperature: STUDY_TEMPERATURE.flashcards,
          jsonSchema: flashcardsJsonSchema(req.options),
        },
        flashcardsSchema(req.options),
      )
      return {
        result: deck,
        preview: `${deck.title} (${deck.cards.length} cards)\n${deck.cards
          .slice(0, 3)
          .map((c) => `${c.front} | ${c.back}`)
          .join("\n")}`,
        meta: { ...req.options, cards: deck.cards.length, source: text ? "notes" : "topic" },
      }
    }
    case "quiz": {
      // A little reasoning noticeably improves answer-key accuracy.
      const quiz = await generateJson(
        {
          ...common,
          system: QUIZ_SYSTEM,
          prompt: quizPrompt(req.options, text, topic),
          temperature: STUDY_TEMPERATURE.quiz,
          thinking: "low",
          jsonSchema: quizJsonSchema(req.options),
        },
        quizSchema(req.options, text),
      )
      return {
        result: quiz,
        preview: `${quiz.title} (${quiz.questions.length} questions)\n${quiz.questions
          .slice(0, 3)
          .map((q, i) => `${i + 1}. ${q.question}`)
          .join("\n")}`,
        meta: { ...req.options, questions: quiz.questions.length, source: text ? "notes" : "topic" },
      }
    }
    case "outline": {
      const outline = await generateJson(
        {
          ...common,
          system: OUTLINE_SYSTEM,
          prompt: outlinePrompt(req.options, text, topic),
          temperature: STUDY_TEMPERATURE.outline,
          jsonSchema: outlineJsonSchema(),
        },
        outlineSchema(req.options),
      )
      return {
        result: outline,
        preview: `${outline.title}\nThesis: ${outline.thesis}\n${outline.sections.map((s) => `- ${s.heading}`).join("\n")}`,
        meta: { ...req.options, sections: outline.sections.length, withNotes: !!text },
      }
    }
    case "explain": {
      const explanation = await generateJson(
        {
          ...common,
          system: EXPLAIN_SYSTEM,
          prompt: explainPrompt(req.options.level, req.options.subject?.trim() || undefined, text, topic),
          temperature: STUDY_TEMPERATURE.explain,
          thinking: req.options.level === "expert" ? "low" : undefined,
          jsonSchema: explainJsonSchema(),
        },
        explainSchema(),
      )
      if (!explanation.title) explanation.title = topic
      return {
        result: explanation,
        preview: `${explanation.title}: ${explanation.summary}`,
        meta: { ...req.options, withContext: !!text },
      }
    }
  }
}

export async function POST(req: Request) {
  // Set after a successful deduction so every failure path can refund.
  let refund: (() => Promise<boolean>) | null = null

  try {
    const user = await getUserFromRequest(req)
    if (!user) {
      return Response.json({ error: "Please sign in to use this tool." }, { status: 401 })
    }

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return Response.json({ error: "Invalid request." }, { status: 400 })
    }

    const parsed = StudyRequestSchema.safeParse(body)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const message = issue?.code === "custom" || issue?.code === "too_big" ? issue.message : "Invalid request."
      return Response.json({ error: message }, { status: 400 })
    }
    const input = parsed.data

    if (!ai.isConfigured()) {
      return Response.json({ error: "AI service not configured" }, { status: 500 })
    }

    // Topic-only runs cost the minimum; source text costs 1 token per 6 chars.
    const cost = Math.max(STUDY_MIN_TOKENS[input.tool], calculateTextTokenCost(input.text))

    let balance: number | null
    try {
      balance = await deductTextTokens(user.id, cost)
    } catch {
      // A database outage is not "insufficient tokens"; nothing was charged.
      return Response.json(
        { error: "We couldn't check your token balance right now. Nothing was charged. Please try again." },
        { status: 503 },
      )
    }
    if (balance === null) {
      return Response.json(
        {
          error: `This run needs ${cost} tokens and your balance is too low.`,
          code: "INSUFFICIENT_TOKENS",
          required: cost,
        },
        { status: 402 },
      )
    }
    refund = () => refundTextTokens(user.id, cost)

    let output: ToolOutput
    try {
      output = await withDeadline(runTool(input), AI_DEADLINE_MS)
    } catch (error) {
      console.error(`study-tools ${input.tool} failed:`, error instanceof Error ? error.message : error)
      const doRefund = refund
      refund = null
      const refunded = await doRefund().catch(() => false)
      const timedOut = error instanceof DeadlineError
      return Response.json(
        {
          error: `${timedOut ? "That took too long" : "We couldn't generate that right now"}.${
            refunded ? " Your tokens were refunded." : ""
          } Please try again${timedOut ? " with shorter text" : ""}.`,
          refunded,
        },
        { status: timedOut ? 504 : 502 },
      )
    }

    // Success is locked in; the outer catch must no longer refund.
    refund = null

    // Best-effort: recordToolUse never throws. Awaited so serverless hosts
    // don't freeze the function before the insert is sent.
    await recordToolUse({
      userId: user.id,
      tool: HISTORY_TOOL[input.tool],
      input: input.topic && input.text ? `${input.topic}\n\n${input.text}` : input.topic || input.text,
      output: output.preview,
      metadata: output.meta,
      tokensUsed: cost,
    })

    return Response.json({ result: output.result, remainingTokens: balance, tokensUsed: cost })
  } catch (error) {
    console.error("study-tools error:", error)
    if (refund) {
      try {
        await refund()
      } catch (refundError) {
        console.error("study-tools refund failed:", refundError)
      }
    }
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 })
  }
}
