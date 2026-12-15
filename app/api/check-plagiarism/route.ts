import { z } from "zod"

import { ai } from "@/lib/ai"
import { aiEstimateCheck, webPlagiarismCheck, WebSearchUnavailable, type WebCheckResult } from "@/lib/plagiarism/web-check"
import { getUserFromRequest } from "@/lib/server-auth"
import { recordToolUse } from "@/lib/server-history"
import { calculateTextTokenCost, deductTextTokens, refundTextTokens } from "@/lib/server-tokens"

/**
 * Plagiarism check, streamed as server-sent events.
 *
 * Events: `{ progress, message }` while working, then one
 * `{ progress: 100, result, remainingTokens, tokensUsed }`, or
 * `{ progress: 100, error }`. The result keeps the original fields
 * (plagiarismPercentage, matches[].text/startIndex/endIndex/similarity/reason)
 * that PlagiaAI reads, and adds sources, per-match source links and stats.
 */

export const maxDuration = 60

const MAX_INPUT_LENGTH = 50_000

const Body = z.object({
  text: z.string().min(1).max(MAX_INPUT_LENGTH),
  options: z
    .object({
      excludeQuotes: z.boolean().optional(),
      excludeReferences: z.boolean().optional(),
      depth: z.enum(["quick", "standard", "deep"]).optional(),
    })
    .optional(),
})

export async function POST(req: Request) {
  const user = await getUserFromRequest(req)
  if (!user) return Response.json({ error: "Please sign in to check for plagiarism." }, { status: 401 })

  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.code === "too_big")
    return Response.json(
      { error: tooLong ? `Text exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.` : "Add some text to check." },
      { status: 400 },
    )
  }
  const text = parsed.data.text
  if (text.trim().split(/\s+/).length < 15) {
    return Response.json({ error: "Add at least 15 words so there is something to compare." }, { status: 400 })
  }
  if (!ai.isConfigured()) return Response.json({ error: "The checker is temporarily unavailable." }, { status: 503 })

  const opts = {
    excludeQuotes: parsed.data.options?.excludeQuotes ?? true,
    excludeReferences: parsed.data.options?.excludeReferences ?? true,
    depth: parsed.data.options?.depth ?? "standard",
  }

  const cost = calculateTextTokenCost(text)
  let newBalance: number | null
  try {
    newBalance = await deductTextTokens(user.id, cost)
  } catch (error) {
    console.error("plagiarism deduct failed:", error)
    return Response.json({ error: "Couldn't reach your token balance. Please try again." }, { status: 503 })
  }
  if (newBalance === null) {
    return Response.json({ error: "Not enough tokens for this check.", code: "INSUFFICIENT_TOKENS" }, { status: 402 })
  }

  const userId = user.id
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
        } catch {
          // Client went away; keep working so refunds/history still happen.
        }
      }
      let refunded = false
      const refund = async () => {
        if (refunded) return false
        refunded = true
        try {
          return await refundTextTokens(userId, cost)
        } catch {
          return false
        }
      }

      try {
        send({ progress: 2, message: "Reading your text" })
        let result: WebCheckResult
        let tokensUsed = cost
        let balance = newBalance as number
        try {
          result = await webPlagiarismCheck(text, opts, (progress, message) => send({ progress, message }))
        } catch (error) {
          if (!(error instanceof WebSearchUnavailable)) throw error
          console.error("plagiarism web search unavailable:", error.message)
          send({ progress: 40, message: "Web search unavailable, running an AI estimate" })
          result = await aiEstimateCheck(text, opts)
          // A degraded check shouldn't cost the full price: refund it.
          if (await refund()) {
            tokensUsed = 0
            balance += cost
            result.note = `${result.note} No tokens were charged.`
          }
        }

        send({ progress: 100, message: "Done", result, remainingTokens: balance, tokensUsed })

        await recordToolUse({
          userId,
          tool: "plagiarism",
          input: text,
          output: `${result.plagiarismPercentage}% similarity · ${result.matches.length} match${result.matches.length === 1 ? "" : "es"} · ${result.sources.length} source${result.sources.length === 1 ? "" : "s"}`,
          metadata: {
            plagiarismPercentage: result.plagiarismPercentage,
            matchCount: result.matches.length,
            sources: result.sources.slice(0, 10).map((s) => ({ url: s.url, title: s.title, percent: s.percent })),
            method: result.method,
            options: opts,
          },
          tokensUsed,
        })
      } catch (error) {
        console.error("plagiarism check failed:", error)
        const ok = await refund()
        send({
          progress: 100,
          error: ok
            ? "The check couldn't be completed. Your tokens were refunded; please try again."
            : "The check couldn't be completed. Please try again.",
        })
      } finally {
        try {
          controller.close()
        } catch {
          // already closed
        }
      }
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
