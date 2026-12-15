import { z } from "zod"

import { AiOutputError, generateJson } from "@/lib/ai"

import { countWords } from "../text-stats"
import { SUMMARY_FORMATS, type SummaryFormat, type SummaryResult, type SummarySection } from "../types"
import { clampNumber, cleanString, documentBlock, DOCUMENT_RULE, pick, type ToolHandler } from "./common"

const SYSTEM = `You summarize documents for students.

Be faithful: include only what the document says, keep names, numbers, dates and technical terms exactly, and never add outside facts, opinions or advice. Write in the same language as the document.

Length matters: aim for the target word count you are given, counting every word you write (headings included), and stay within 15% of it.
${DOCUMENT_RULE}`

const str = z.string()
const strList = z.array(z.string())
const itemSchema = z.object({ text: z.string(), sub: z.array(z.string()).optional().default([]) })
const sectionSchema = z.object({ heading: z.string(), items: z.array(itemSchema) })

const itemJson = {
  type: "object",
  properties: { text: { type: "string" }, sub: { type: "array", items: { type: "string" } } },
  required: ["text", "sub"],
}
const sectionsJson = {
  type: "array",
  items: {
    type: "object",
    properties: { heading: { type: "string" }, items: { type: "array", items: itemJson } },
    required: ["heading", "items"],
  },
}

interface Spec {
  instructions: (target: number) => string
  jsonSchema: Record<string, unknown>
  schema: z.ZodType<Draft, z.ZodTypeDef, unknown>
}

interface Draft {
  summary?: string
  bulletPoints?: string[]
  tldr?: string
  takeaways?: string[]
  sections?: SummarySection[]
  keyTerms?: { term: string; definition: string }[]
}

const bulletRange = (target: number, per: number, min: number, max: number) => {
  const n = Math.max(min, Math.min(max, Math.round(target / per)))
  return `${Math.max(min, n - 1)}-${Math.min(max, n + 1)}`
}

const SPECS: Record<SummaryFormat, Spec> = {
  paragraph: {
    instructions: (t) =>
      `Format: prose in "summary". ${t <= 160 ? "One paragraph." : "Several paragraphs separated by a blank line, each covering one main part of the document."}`,
    jsonSchema: { type: "object", properties: { summary: { type: "string" } }, required: ["summary"] },
    schema: z.object({ summary: str }),
  },
  bullets: {
    instructions: (t) =>
      `Format: ${bulletRange(t, 20, 2, 25)} bullet points in "bulletPoints", most important first. Each is one complete sentence covering one distinct point. No bullet symbols or numbering.`,
    jsonSchema: {
      type: "object",
      properties: { bulletPoints: { type: "array", items: { type: "string" } } },
      required: ["bulletPoints"],
    },
    schema: z.object({ bulletPoints: strList }),
  },
  takeaways: {
    instructions: (t) =>
      `Format: "tldr" is one or two sentences (at most 40 words) with the single most important idea. "takeaways" is ${bulletRange(Math.max(0, t - 30), 20, 2, 15)} key takeaways, each one sentence, most important first. No bullet symbols.`,
    jsonSchema: {
      type: "object",
      properties: { tldr: { type: "string" }, takeaways: { type: "array", items: { type: "string" } } },
      required: ["tldr", "takeaways"],
    },
    schema: z.object({ tldr: str, takeaways: strList }),
  },
  notes: {
    instructions: () =>
      `Format: study notes. "sections" has 2-6 sections in the document's order, each with a short "heading" and "items": concise bullet points (fragments are fine). Use "sub" for a supporting detail under an item, often empty. "keyTerms" lists important terms the document defines or relies on, with a short definition taken from the document; use an empty list if there are none.`,
    jsonSchema: {
      type: "object",
      properties: {
        sections: sectionsJson,
        keyTerms: {
          type: "array",
          items: {
            type: "object",
            properties: { term: { type: "string" }, definition: { type: "string" } },
            required: ["term", "definition"],
          },
        },
      },
      required: ["sections", "keyTerms"],
    },
    schema: z.object({
      sections: z.array(sectionSchema),
      keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })).optional().default([]),
    }),
  },
  outline: {
    instructions: () =>
      `Format: a hierarchical outline that follows the document's structure. "sections" lists the main parts in order, each with a short "heading" and "items" (its main points as short phrases or sentences); each item has "sub" with supporting points, which can be empty.`,
    jsonSchema: { type: "object", properties: { sections: sectionsJson }, required: ["sections"] },
    schema: z.object({ sections: z.array(sectionSchema) }),
  },
}

function clean(list: string[] | undefined): string[] {
  return (list ?? []).map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean)
}

function cleanSections(sections: SummarySection[] | undefined): SummarySection[] {
  return (sections ?? [])
    .map((s) => ({
      heading: s.heading.replace(/^#+\s*/, "").trim(),
      items: s.items.map((i) => ({ text: clean([i.text])[0] ?? "", sub: clean(i.sub) })).filter((i) => i.text),
    }))
    .filter((s) => s.heading || s.items.length)
}

interface Shaped {
  summary: string
  bulletPoints: string[]
  tldr?: string
  sections?: SummarySection[]
  keyTerms?: { term: string; definition: string }[]
  markdown: string
}

function shape(format: SummaryFormat, d: Draft): Shaped {
  switch (format) {
    case "paragraph": {
      const summary = (d.summary ?? "").trim()
      return { summary, bulletPoints: [], markdown: summary }
    }
    case "bullets": {
      const bulletPoints = clean(d.bulletPoints)
      return { summary: "", bulletPoints, markdown: bulletPoints.map((b) => `- ${b}`).join("\n") }
    }
    case "takeaways": {
      const tldr = (d.tldr ?? "").trim()
      const bulletPoints = clean(d.takeaways)
      const md = [tldr ? `**TL;DR:** ${tldr}` : "", bulletPoints.length ? `## Key takeaways\n${bulletPoints.map((b) => `- ${b}`).join("\n")}` : ""]
      return { summary: tldr, bulletPoints, tldr, markdown: md.filter(Boolean).join("\n\n") }
    }
    case "notes":
    case "outline": {
      const sections = cleanSections(d.sections)
      const keyTerms = format === "notes" ? (d.keyTerms ?? []).map((k) => ({ term: k.term.trim(), definition: k.definition.trim() })).filter((k) => k.term) : undefined
      const md = sections.map((s, i) => {
        const heading = format === "outline" ? `## ${i + 1}. ${s.heading}` : `## ${s.heading}`
        const items = s.items.map((it) => [`- ${it.text}`, ...it.sub.map((x) => `  - ${x}`)].join("\n")).join("\n")
        return `${heading}\n${items}`
      })
      if (keyTerms?.length) md.push(`## Key terms\n${keyTerms.map((k) => `- **${k.term}**: ${k.definition}`).join("\n")}`)
      return { summary: "", bulletPoints: [], sections, keyTerms, markdown: md.join("\n\n") }
    }
  }
}

/** Words the reader actually reads (markup excluded). */
function wordsIn(s: Shaped): number {
  return countWords(s.markdown.replace(/[#*]+|^\s*-\s+/gm, " ").replace(/TL;DR:/g, " "))
}

export const summarize: ToolHandler<SummaryResult> = async (text, options) => {
  const format = pick(options.format, SUMMARY_FORMATS, "paragraph")
  const lengthPercent = Math.round(clampNumber(options.length, 5, 100, 50))
  const focus = cleanString(options.focus, 120)
  const inputWords = countWords(text)
  // Honour the slider: the target is that share of the input, with a floor so
  // tiny inputs still get a readable sentence or two.
  const targetWords = Math.max(Math.min(12, inputWords), Math.round((inputWords * lengthPercent) / 100))
  const spec = SPECS[format]

  const basePrompt = [
    `Target length: about ${targetWords} words (${lengthPercent}% of the document's ${inputWords} words).`,
    spec.instructions(targetWords),
    focus ? `Focus: give priority to ${focus}. If the document says little about it, summarize normally and say so in one short sentence.` : "",
  ].filter(Boolean)

  const attempt = async (extra?: string) => {
    const draft = await generateJson(
      {
        system: SYSTEM,
        prompt: [...basePrompt, ...(extra ? [extra] : []), "", documentBlock(text)].join("\n"),
        temperature: 0.3,
        jsonSchema: spec.jsonSchema,
      },
      spec.schema,
    )
    const shaped = shape(format, draft)
    if (!shaped.markdown.trim()) throw new AiOutputError("The AI returned an empty summary")
    return { shaped, words: wordsIn(shaped) }
  }

  let best = await attempt()
  // One correction pass when the length is clearly off target.
  const ratio = (w: number) => w / Math.max(1, targetWords)
  if (targetWords >= 30 && (ratio(best.words) < 0.6 || ratio(best.words) > 1.5)) {
    const direction = best.words < targetWords ? "too short" : "too long"
    try {
      const retry = await attempt(
        `A previous attempt came out at ${best.words} words, which is ${direction}. This time write about ${targetWords} words.`,
      )
      if (Math.abs(Math.log(ratio(retry.words))) < Math.abs(Math.log(ratio(best.words)))) best = retry
    } catch (error) {
      // Keep the first summary; a failed correction shouldn't fail the run.
      console.error("Summary length correction failed:", error)
    }
  }

  const s = best.shaped
  return {
    result: {
      format,
      summary: s.summary,
      bulletPoints: s.bulletPoints,
      ...(s.tldr !== undefined ? { tldr: s.tldr } : {}),
      ...(s.sections ? { sections: s.sections } : {}),
      ...(s.keyTerms ? { keyTerms: s.keyTerms } : {}),
      markdown: s.markdown,
      wordCount: best.words,
      targetWords,
      inputWords,
      lengthPercent,
      ...(focus ? { focus } : {}),
    },
    preview: s.markdown,
    metadata: { format, length: lengthPercent, targetWords, words: best.words, focus: focus || undefined },
  }
}
