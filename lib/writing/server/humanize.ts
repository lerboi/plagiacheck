import { z } from "zod"

import { AiOutputError, generateJson } from "@/lib/ai"

import { chunkByParagraphs, joinChunks, missingTerms, parseTerms } from "../terms"
import { HUMANIZE_TONES, type HumanizeResult } from "../types"
import {
  clampNumber,
  documentBlock,
  DOCUMENT_RULE,
  keepTermsLine,
  mapLimit,
  PARALLEL_CALLS,
  pick,
  REWRITE_CHUNK_CHARS,
  type ToolHandler,
} from "./common"

const SYSTEM = `You are an editor who makes stiff, formulaic writing read naturally and clearly, the way a thoughtful person would write it.

You receive a tone, an intensity from 0 to 100, and a document.

Tone sets vocabulary and register:
- casual: conversational, contractions, everyday words.
- professional: clear and confident, no slang, keep domain terms, few contractions.
- academic: precise and measured, third person, keep the source's hedging, no contractions.
- creative: vivid and varied in rhythm, with figurative language only where it fits.
- friendly: warm and encouraging; addressing the reader directly is fine.
- persuasive: confident and benefit-led, strong verbs, clear takeaways.

Intensity sets how much the structure changes:
- 0-30 (light): keep sentence boundaries; replace stock phrases and stiff transitions; fix awkward wording.
- 31-65 (balanced): also split or merge sentences where it helps the flow; vary how sentences open and how long they are; prefer the active voice.
- 66-100 (strong): restructure freely within each paragraph and reorder points inside a paragraph when it reads better.

Always:
- Keep the meaning, facts, numbers, names, citations and quotations exactly. Do not add claims, examples or opinions that are not in the document.
- Keep paragraph breaks and any list structure.
- Cut filler and cliches such as "in today's fast-paced world", "it is important to note", "delve into", "plays a crucial role", "a testament to" and "navigate the complexities".
- Don't stack transitions like "Furthermore", "Moreover" and "Additionally".
- Prefer plain, specific words over inflated ones.
- Write in the same language as the document.
- Copy any term listed under "Keep unchanged" exactly.
${DOCUMENT_RULE}

Return JSON: {"humanizedText": "the rewritten document"}`

const schema = z.object({ humanizedText: z.string() })
const jsonSchema = {
  type: "object",
  properties: { humanizedText: { type: "string", description: "The rewritten document." } },
  required: ["humanizedText"],
}

export const humanize: ToolHandler<HumanizeResult> = async (text, options) => {
  const tone = pick(options.tone, HUMANIZE_TONES, "casual")
  const level = Math.round(clampNumber(options.level, 0, 100, 50))
  const keep = parseTerms(options.keep)
  const temperature = level <= 30 ? 0.5 : level <= 65 ? 0.7 : 0.85

  const { chunks, separators } = chunkByParagraphs(text, REWRITE_CHUNK_CHARS)
  const outputs = await mapLimit(chunks, PARALLEL_CALLS, async (chunk) => {
    const body = chunk.trim()
    if (!body) return chunk
    const prompt = [`Tone: ${tone}`, `Intensity: ${level}`, keepTermsLine(keep)].filter(Boolean).concat("", documentBlock(body)).join("\n")
    const out = await generateJson({ system: SYSTEM, prompt, temperature, jsonSchema }, schema)
    const rewritten = out.humanizedText.trim()
    if (!rewritten) throw new AiOutputError("The AI returned an empty rewrite")
    return rewritten
  })

  const humanizedText = joinChunks(outputs, separators).trim()
  if (!humanizedText) throw new AiOutputError("The AI returned an empty rewrite")

  return {
    result: { humanizedText, tone, level, missingTerms: missingTerms(text, humanizedText, keep) },
    preview: humanizedText,
    metadata: { tone, level, keepTerms: keep.length },
  }
}
