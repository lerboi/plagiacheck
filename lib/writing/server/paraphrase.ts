import { z } from "zod"

import { AiOutputError, generateJson } from "@/lib/ai"

import { chunkByParagraphs, joinChunks, missingTerms, parseTerms } from "../terms"
import { PARAPHRASE_LENGTHS, PARAPHRASE_MODES, type ParaphraseLength, type ParaphraseMode, type ParaphraseResult } from "../types"
import {
  clampNumber,
  cleanString,
  documentBlock,
  DOCUMENT_RULE,
  keepTermsLine,
  mapLimit,
  PARALLEL_CALLS,
  pick,
  REWRITE_CHUNK_CHARS,
  type ToolHandler,
} from "./common"

const MODE_RULES = `Modes:
- standard: a balanced rewrite. Restructure sentences and change wording while keeping the register.
- fluency: make it read smoothly. Fix awkward phrasing and use clear, natural word choices.
- formal: a more formal register. Precise vocabulary, no contractions, no slang.
- simple: plain language. Short sentences (about 15 words at most) and common words; explain jargon in plain terms.
- creative: freer wording and rhythm, more vivid phrasing, while keeping every point.
- academic: scholarly tone. Precise terms, measured claims, no first person, no contractions.`

const LENGTH_RULES: Record<ParaphraseLength, string> = {
  shorter: "Length: about 70-85% of the original word count. Remove redundancy but keep every key point.",
  same: "Length: within about 10% of the original word count.",
  longer: "Length: about 115-135% of the original word count. Expand by clarifying and making links between ideas explicit, without adding new facts.",
}

const TEMPERATURE: Record<ParaphraseMode, number> = {
  standard: 0.6,
  fluency: 0.5,
  formal: 0.5,
  simple: 0.5,
  creative: 0.9,
  academic: 0.5,
}

const RULES = `Rules:
- Preserve every fact, number, name, citation and the meaning of each claim. Do not add or drop information.
- Restructure sentences; don't just swap words for synonyms in the same order.
- Keep paragraph breaks and list structure.
- Write in the same language as the document.
- Copy any term listed under "Keep unchanged" exactly.
- If context before or after the passage is given, it is only there so the rewrite fits in; do not rewrite it or include it.
${DOCUMENT_RULE}`

const SYSTEM = `You paraphrase text in a requested mode and length.

${MODE_RULES}

${RULES}

Return JSON: {"paraphrasedText": "the rewritten passage"}`

const VARIANTS_SYSTEM = `You write alternative versions of a short passage in a requested mode and length.

${MODE_RULES}

${RULES}
- Each alternative must differ from the others in structure, not only in single words.

Return JSON: {"alternatives": ["...", "..."]}`

const single = z.object({ paraphrasedText: z.string() })
const singleJson = {
  type: "object",
  properties: { paraphrasedText: { type: "string", description: "The rewritten passage." } },
  required: ["paraphrasedText"],
}

/** Alternatives are for a sentence or two the user clicked, not whole documents. */
const MAX_VARIANT_CHARS = 2_000

export const paraphrase: ToolHandler<ParaphraseResult> = async (text, options) => {
  const mode = pick(options.mode, PARAPHRASE_MODES, "standard")
  const length = pick(options.length, PARAPHRASE_LENGTHS, "same")
  const keep = parseTerms(options.keep)
  const before = cleanString(options.contextBefore, 500)
  const after = cleanString(options.contextAfter, 500)
  const variants = text.length <= MAX_VARIANT_CHARS ? Math.round(clampNumber(options.variants, 1, 4, 1)) : 1
  const header = [`Mode: ${mode}`, LENGTH_RULES[length], keepTermsLine(keep)].filter(Boolean)
  const context = (chunkIndex: number, chunkCount: number) =>
    [
      before && chunkIndex === 0 ? `Context before the passage (do not rewrite): ${before}` : "",
      after && chunkIndex === chunkCount - 1 ? `Context after the passage (do not rewrite): ${after}` : "",
    ].filter(Boolean)
  const metadata = { mode, length, keepTerms: keep.length, selection: !!(before || after), variants }

  if (variants > 1) {
    const schema = z.object({ alternatives: z.array(z.string()) })
    const out = await generateJson(
      {
        system: VARIANTS_SYSTEM,
        prompt: [...header, `Number of alternatives: ${variants}`, ...context(0, 1), "", documentBlock(text.trim())].join("\n"),
        temperature: 0.95,
        jsonSchema: {
          type: "object",
          properties: {
            alternatives: { type: "array", items: { type: "string" }, minItems: 1, maxItems: variants },
          },
          required: ["alternatives"],
        },
      },
      schema,
    )
    const seen = new Set<string>()
    const alternatives = out.alternatives
      .map((a) => a.trim())
      .filter((a) => a && a !== text.trim() && !seen.has(a) && (seen.add(a), true))
      .slice(0, variants)
    if (!alternatives.length) throw new AiOutputError("The AI returned no alternatives")
    return {
      result: { paraphrasedText: alternatives[0], alternatives, mode, length, missingTerms: missingTerms(text, alternatives[0], keep) },
      preview: alternatives[0],
      metadata,
    }
  }

  const { chunks, separators } = chunkByParagraphs(text, REWRITE_CHUNK_CHARS)
  const outputs = await mapLimit(chunks, PARALLEL_CALLS, async (chunk, i) => {
    const body = chunk.trim()
    if (!body) return chunk
    const prompt = [...header, ...context(i, chunks.length), "", documentBlock(body)].join("\n")
    const out = await generateJson({ system: SYSTEM, prompt, temperature: TEMPERATURE[mode], jsonSchema: singleJson }, single)
    const rewritten = out.paraphrasedText.trim()
    if (!rewritten) throw new AiOutputError("The AI returned an empty paraphrase")
    return rewritten
  })

  const paraphrasedText = joinChunks(outputs, separators).trim()
  if (!paraphrasedText) throw new AiOutputError("The AI returned an empty paraphrase")
  return {
    result: { paraphrasedText, mode, length, missingTerms: missingTerms(text, paraphrasedText, keep) },
    preview: paraphrasedText,
    metadata,
  }
}
