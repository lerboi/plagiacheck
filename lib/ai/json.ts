import type { ZodType, ZodTypeDef } from "zod"

import { geminiProvider } from "./gemini"
import type { GenerateOptions } from "./types"

/**
 * Thrown when the model replied but the reply could not be turned into the
 * shape the route needs. Routes treat it like any other AI failure: refund
 * the tokens and return a friendly 502.
 */
export class AiOutputError extends Error {
  constructor(message: string, readonly raw?: string) {
    super(message)
    this.name = "AiOutputError"
  }
}

/**
 * Pull the first JSON value out of a model reply. JSON mode normally returns
 * bare JSON, but models still occasionally wrap it in ```json fences or add a
 * sentence before it, so be forgiving about the envelope.
 */
export function parseJsonLoose(raw: string): unknown {
  const text = raw.trim()
  try {
    return JSON.parse(text)
  } catch {
    // fall through
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) {
    try {
      return JSON.parse(fenced[1])
    } catch {
      // fall through
    }
  }
  const start = text.search(/[[{]/)
  if (start >= 0) {
    const open = text[start]
    const close = open === "{" ? "}" : "]"
    const end = text.lastIndexOf(close)
    if (end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1))
      } catch {
        // fall through
      }
    }
  }
  throw new AiOutputError("The AI reply was not valid JSON", raw)
}

/**
 * Generate, parse and validate in one call. The JSON schema steers the model;
 * the zod schema is the contract the route relies on (providers treat a
 * response schema as guidance, so we never trust it blindly). One retry on a
 * malformed reply, because a second sample usually fixes a truncated or
 * off-shape answer and is far cheaper than failing the user's request.
 */
export async function generateJson<T>(
  options: GenerateOptions & { jsonSchema: Record<string, unknown> },
  schema: ZodType<T, ZodTypeDef, unknown>,
  { retries = 1 }: { retries?: number } = {},
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = await geminiProvider.generate(options)
    if (!raw.trim()) {
      lastError = new AiOutputError("The AI returned an empty reply")
      continue
    }
    try {
      const parsed = schema.safeParse(parseJsonLoose(raw))
      if (parsed.success) return parsed.data
      lastError = new AiOutputError(
        `The AI reply had the wrong shape: ${parsed.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join(".") || "(root)"} ${i.message}`)
          .join("; ")}`,
        raw,
      )
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new AiOutputError("The AI reply could not be used")
}
