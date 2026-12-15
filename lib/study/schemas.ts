/**
 * Request validation, response JSON Schemas (to steer the model) and zod
 * validators (the contract the route relies on) for the study tools.
 *
 * Server-only in practice: imported by app/api/study-tools/route.ts.
 *
 * The zod validators are deliberately lenient per item and strict about the
 * whole: a single malformed card or question is dropped instead of failing
 * the run, but a reply where most items are unusable fails validation so
 * generateJson retries once.
 */
import { z } from "zod"

import {
  DIFFICULTIES,
  ESSAY_LEVELS,
  ESSAY_TYPES,
  ESSAY_WORDS,
  EXPLAIN_LEVELS,
  FLASHCARD_COUNT,
  FLASHCARD_STYLES,
  QUIZ_COUNT,
  QUIZ_TYPES,
  STUDY_LIMITS,
  type EssayOutline,
  type Explanation,
  type Flashcard,
  type FlashcardDeck,
  type FlashcardOptions,
  type OutlineOptions,
  type Quiz,
  type QuizOptions,
  type QuizQuestion,
  type QuizQuestionType,
} from "./config"

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------

const textField = z
  .string()
  .max(STUDY_LIMITS.textMax, `Text is too long. The limit is ${STUDY_LIMITS.textMax.toLocaleString("en-US")} characters.`)
  .optional()
const topicField = z
  .string()
  .max(STUDY_LIMITS.topicMax, `Keep the topic under ${STUDY_LIMITS.topicMax} characters.`)
  .optional()
const difficulty = z.enum(DIFFICULTIES).default("medium")

export const StudyRequestSchema = z
  .discriminatedUnion("tool", [
    z.object({
      tool: z.literal("flashcards"),
      text: textField,
      topic: topicField,
      options: z
        .object({
          count: z.number().int().min(FLASHCARD_COUNT.min).max(FLASHCARD_COUNT.max).default(FLASHCARD_COUNT.default),
          style: z.enum(FLASHCARD_STYLES).default("qa"),
          difficulty,
        })
        .default({}),
    }),
    z.object({
      tool: z.literal("quiz"),
      text: textField,
      topic: topicField,
      options: z
        .object({
          count: z.number().int().min(QUIZ_COUNT.min).max(QUIZ_COUNT.max).default(QUIZ_COUNT.default),
          types: z
            .array(z.enum(QUIZ_TYPES))
            .min(1, "Pick at least one question type.")
            .max(QUIZ_TYPES.length)
            .default(["mcq", "truefalse"])
            .transform((t) => Array.from(new Set(t))),
          difficulty,
        })
        .default({}),
    }),
    z.object({
      tool: z.literal("outline"),
      text: textField,
      topic: topicField,
      options: z
        .object({
          essayType: z.enum(ESSAY_TYPES).default("argumentative"),
          wordCount: z.number().int().min(ESSAY_WORDS.min).max(ESSAY_WORDS.max).default(ESSAY_WORDS.default),
          level: z.enum(ESSAY_LEVELS).default("undergraduate"),
        })
        .default({}),
    }),
    z.object({
      tool: z.literal("explain"),
      text: textField,
      topic: topicField,
      options: z
        .object({
          level: z.enum(EXPLAIN_LEVELS).default("student"),
          subject: z.string().max(STUDY_LIMITS.subjectMax).optional(),
        })
        .default({}),
    }),
  ])
  .transform((req) => ({
    ...req,
    text: cleanSource(req.text),
    topic: (req.topic ?? "").replace(/\s+/g, " ").trim(),
  }))
  .superRefine((req, ctx) => {
    if (req.tool === "flashcards" || req.tool === "quiz") {
      if (!req.text && !req.topic) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Paste your notes or enter a topic." })
      } else if (req.text && !req.topic && req.text.length < STUDY_LIMITS.notesMin) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Add a bit more text: a few sentences at least." })
      }
    } else if (!req.topic) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: req.tool === "outline" ? "Enter your essay prompt or topic." : "Enter the concept you want explained.",
      })
    }
  })

export type ParsedStudyRequest = z.infer<typeof StudyRequestSchema>

/** Trim, normalise line endings and collapse runs of blank lines. */
function cleanSource(text: string | undefined): string {
  if (!text) return ""
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const str = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "")
/** Like str but keeps line breaks (for markdown fields). */
const block = (v: unknown): string =>
  typeof v === "string"
    ? v
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : ""
const strList = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, max) : []
/** Loose key for spotting duplicates. */
const dedupeKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()

/** Lenient top level: we validate items one by one. */
const looseObject = z.record(z.unknown())

// ---------------------------------------------------------------------------
// Flashcards
// ---------------------------------------------------------------------------

export function flashcardsJsonSchema(opts: FlashcardOptions): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      title: { type: "string", description: "Short deck title, at most 8 words." },
      cards: {
        type: "array",
        minItems: 1,
        maxItems: opts.count,
        items: {
          type: "object",
          properties: {
            front: { type: "string", description: "Prompt side. One atomic question, term or cloze sentence." },
            back: { type: "string", description: "Answer side. Concise, at most two short sentences." },
            hint: { type: "string", description: "Optional cue that does not give the answer away. Empty string if none." },
          },
          required: ["front", "back"],
        },
      },
    },
    required: ["title", "cards"],
  }
}

const CLOZE_BLANK = /_{3,}/

export function flashcardsSchema(opts: FlashcardOptions) {
  return looseObject.transform((raw, ctx): FlashcardDeck => {
    const items = Array.isArray(raw.cards) ? raw.cards : []
    const seen = new Set<string>()
    const cards: Flashcard[] = []
    for (const item of items) {
      if (!item || typeof item !== "object") continue
      const rec = item as Record<string, unknown>
      let front = str(rec.front)
      const back = str(rec.back)
      const hint = str(rec.hint)
      if (!front || !back || front.length > 600 || back.length > 800) continue
      if (dedupeKey(front) === dedupeKey(back)) continue
      if (opts.style === "cloze") {
        if (!CLOZE_BLANK.test(front)) continue
        front = front.replace(/_{3,}/g, "_____")
      }
      const key = dedupeKey(front)
      if (seen.has(key)) continue
      seen.add(key)
      const card: Flashcard = { front, back }
      if (hint && dedupeKey(hint) !== dedupeKey(back) && hint.length <= 200) card.hint = hint
      cards.push(card)
    }
    if (!cards.length || cards.length < items.length / 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "too few usable cards" })
      return z.NEVER
    }
    return { title: str(raw.title).slice(0, 120) || "Study deck", cards: cards.slice(0, opts.count) }
  })
}

// ---------------------------------------------------------------------------
// Quiz
// ---------------------------------------------------------------------------

export function quizJsonSchema(opts: QuizOptions): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      title: { type: "string", description: "Short quiz title, at most 8 words." },
      questions: {
        type: "array",
        minItems: 1,
        maxItems: opts.count,
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: opts.types },
            question: { type: "string" },
            options: {
              type: "array",
              items: { type: "string" },
              description: "mcq only: exactly 4 answer options without letter prefixes. Empty array for other types.",
            },
            correctOption: { type: "integer", minimum: 0, maximum: 3, description: "mcq only: 0-based index of the correct option." },
            correctBoolean: { type: "boolean", description: "truefalse only: true if the statement is true." },
            answerText: { type: "string", description: "short only: the model answer, a word, number or short phrase." },
            explanation: { type: "string", description: "1-2 sentences on why the answer is right." },
            sourceQuote: {
              type: "string",
              description: "Exact words copied from the material that support the answer, at most 25 words. Empty string if no material.",
            },
          },
          required: ["type", "question", "explanation"],
        },
      },
    },
    required: ["title", "questions"],
  }
}

/** Fold quotes, dashes and whitespace so a verbatim quote can be found in the source. */
function foldForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
}

/** Strip "A) ", "b. ", "(c) " prefixes models sometimes add to options. */
function stripOptionLabel(s: string): string {
  return s.replace(/^\(?[A-Da-d1-4][).:]\s+/, "").trim()
}

function shuffleOptions(options: string[], answer: number): { options: string[]; answer: number } {
  // Numeric options read best in ascending order; everything else is
  // shuffled so the correct answer isn't always in the same slot.
  const numeric = options.every((o) => /^-?[\d.,]+\s*%?$/.test(o.replace(/\s/g, "")))
  const indexed = options.map((text, i) => ({ text, correct: i === answer }))
  if (numeric) {
    indexed.sort((a, b) => parseFloat(a.text.replace(/,/g, "")) - parseFloat(b.text.replace(/,/g, "")))
  } else {
    for (let i = indexed.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[indexed[i], indexed[j]] = [indexed[j], indexed[i]]
    }
  }
  return { options: indexed.map((o) => o.text), answer: indexed.findIndex((o) => o.correct) }
}

function normalizeQuestion(rec: Record<string, unknown>, allowed: Set<QuizQuestionType>, source: string): QuizQuestion | null {
  const type = str(rec.type) as QuizQuestionType
  const question = str(rec.question)
  if (!allowed.has(type) || !question || question.length > 600) return null
  const explanation = str(rec.explanation).slice(0, 800)
  let sourceQuote: string | undefined
  const quote = str(rec.sourceQuote).replace(/^["'“‘]+|["'”’]+$/g, "")
  // Only keep quotes that really are in the material; a paraphrase dressed
  // up as a quote would mislead the student.
  if (source && quote.length >= 8 && foldForMatch(source).includes(foldForMatch(quote))) sourceQuote = quote

  if (type === "mcq") {
    const options = Array.isArray(rec.options) ? rec.options.map((o) => stripOptionLabel(str(o))) : []
    if (options.length !== 4 || options.some((o) => !o || o.length > 300)) return null
    if (new Set(options.map(dedupeKey)).size !== 4) return null
    let answer = typeof rec.correctOption === "number" && Number.isInteger(rec.correctOption) ? rec.correctOption : -1
    if (answer < 0 || answer > 3) {
      const text = dedupeKey(str(rec.answerText))
      answer = text ? options.findIndex((o) => dedupeKey(o) === text) : -1
    }
    if (answer < 0 || answer > 3) return null
    return { type, question, explanation, sourceQuote, ...shuffleOptions(options, answer) }
  }
  if (type === "truefalse") {
    let answer: boolean | null = typeof rec.correctBoolean === "boolean" ? rec.correctBoolean : null
    if (answer === null) {
      const t = str(rec.answerText).toLowerCase()
      if (t === "true") answer = true
      else if (t === "false") answer = false
    }
    if (answer === null) return null
    return { type, question, explanation, sourceQuote, answer }
  }
  const answer = str(rec.answerText)
  if (!answer || answer.length > 300) return null
  return { type: "short", question, explanation, sourceQuote, answer }
}

export function quizSchema(opts: QuizOptions, source: string) {
  const allowed = new Set(opts.types)
  return looseObject.transform((raw, ctx): Quiz => {
    const items = Array.isArray(raw.questions) ? raw.questions : []
    const seen = new Set<string>()
    const questions: QuizQuestion[] = []
    for (const item of items) {
      if (!item || typeof item !== "object") continue
      const q = normalizeQuestion(item as Record<string, unknown>, allowed, source)
      if (!q) continue
      const key = dedupeKey(q.question)
      if (seen.has(key)) continue
      seen.add(key)
      questions.push(q)
    }
    // Drop the odd malformed question, but a reply where most are broken is
    // a bad sample: fail so generateJson retries.
    if (!questions.length || questions.length <= items.length / 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "too few valid questions" })
      return z.NEVER
    }
    return { title: str(raw.title).slice(0, 120) || "Practice quiz", questions: questions.slice(0, opts.count) }
  })
}

// ---------------------------------------------------------------------------
// Essay outline
// ---------------------------------------------------------------------------

export function outlineJsonSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      title: { type: "string", description: "Working title for the essay." },
      thesis: { type: "string", description: "The thesis statement, one or two sentences." },
      sections: {
        type: "array",
        minItems: 3,
        maxItems: 12,
        description: "Every part of the essay in order, including the introduction and the conclusion.",
        items: {
          type: "object",
          properties: {
            heading: { type: "string" },
            purpose: { type: "string", description: "One sentence: what this section does for the argument." },
            points: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 6, description: "Short planning notes, not prose." },
            evidence: {
              type: "array",
              items: { type: "string" },
              maxItems: 4,
              description: "Kinds of evidence to look for. Never invented statistics, quotes or citations.",
            },
            wordBudget: { type: "integer", minimum: 20, description: "Suggested words for this section." },
          },
          required: ["heading", "purpose", "points", "evidence", "wordBudget"],
        },
      },
      counterargument: {
        type: "object",
        properties: {
          claim: { type: "string", description: "The strongest opposing view." },
          rebuttal: { type: "string", description: "How to answer it." },
        },
        required: ["claim", "rebuttal"],
      },
      conclusion: { type: "string", description: "The final takeaway the conclusion should land, one or two sentences." },
      researchQuestions: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 6 },
    },
    required: ["title", "thesis", "sections", "conclusion", "researchQuestions"],
  }
}

/**
 * Scale word budgets so they add up exactly to the target, rounded to tens
 * (fives for short essays). Any rounding remainder goes to the largest section.
 */
export function balanceWordBudgets(budgets: number[], target: number): number[] {
  if (!budgets.length) return []
  const step = target < 1000 ? 5 : 10
  const clean = budgets.map((b) => (Number.isFinite(b) && b > 0 ? b : 0))
  const fallback = target / budgets.length
  const filled = clean.map((b) => b || fallback)
  const total = filled.reduce((a, b) => a + b, 0)
  const scaled = filled.map((b) => Math.max(step, Math.round(((b / total) * target) / step) * step))
  const diff = target - scaled.reduce((a, b) => a + b, 0)
  let largest = 0
  scaled.forEach((b, i) => {
    if (b > scaled[largest]) largest = i
  })
  scaled[largest] = Math.max(step, scaled[largest] + diff)
  return scaled
}

export function outlineSchema(opts: OutlineOptions) {
  return looseObject.transform((raw, ctx): EssayOutline => {
    const rawSections = Array.isArray(raw.sections) ? raw.sections : []
    const sections = rawSections
      .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
      .map((s) => ({
        heading: str(s.heading).slice(0, 200),
        purpose: str(s.purpose).slice(0, 500),
        points: strList(s.points, 8),
        evidence: strList(s.evidence, 6),
        wordBudget: typeof s.wordBudget === "number" ? s.wordBudget : 0,
      }))
      .filter((s) => s.heading && (s.points.length || s.purpose))
      .slice(0, 14)
    const thesis = str(raw.thesis)
    if (sections.length < 3 || !thesis) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "incomplete outline" })
      return z.NEVER
    }
    const budgets = balanceWordBudgets(
      sections.map((s) => s.wordBudget),
      opts.wordCount,
    )
    sections.forEach((s, i) => (s.wordBudget = budgets[i]))

    const outline: EssayOutline = {
      title: str(raw.title).slice(0, 200) || "Essay outline",
      thesis,
      sections,
      conclusion: str(raw.conclusion),
      researchQuestions: strList(raw.researchQuestions, 8),
    }
    const counter = raw.counterargument
    if (counter && typeof counter === "object") {
      const claim = str((counter as Record<string, unknown>).claim)
      const rebuttal = str((counter as Record<string, unknown>).rebuttal)
      if (claim && rebuttal) outline.counterargument = { claim, rebuttal }
    }
    return outline
  })
}

// ---------------------------------------------------------------------------
// Concept explainer
// ---------------------------------------------------------------------------

export function explainJsonSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      title: { type: "string", description: "The concept's name, properly capitalised." },
      summary: { type: "string", description: "The core idea in one or two plain sentences." },
      explanation: { type: "string", description: "Markdown: 2-5 short paragraphs; **bold** and simple lists allowed; no headings." },
      analogy: { type: "string", description: "One analogy in 2-4 sentences, ending with where it breaks down." },
      example: { type: "string", description: "Markdown worked example: the setup, numbered steps, then the result." },
      keyTerms: {
        type: "array",
        minItems: 2,
        maxItems: 6,
        items: {
          type: "object",
          properties: { term: { type: "string" }, definition: { type: "string" } },
          required: ["term", "definition"],
        },
      },
      misconceptions: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 4 },
      checkQuestions: {
        type: "array",
        minItems: 2,
        maxItems: 4,
        items: {
          type: "object",
          properties: { question: { type: "string" }, answer: { type: "string" } },
          required: ["question", "answer"],
        },
      },
    },
    required: ["title", "summary", "explanation", "analogy", "example", "keyTerms", "misconceptions", "checkQuestions"],
  }
}

export function explainSchema() {
  return looseObject.transform((raw, ctx): Explanation => {
    const pairs = <K extends string, V extends string>(v: unknown, k: K, val: V, max: number) =>
      (Array.isArray(v) ? v : [])
        .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
        .map((x) => ({ [k]: str(x[k]), [val]: str(x[val]) }) as Record<K | V, string>)
        .filter((x) => x[k] && x[val])
        .slice(0, max)

    const result: Explanation = {
      title: str(raw.title).slice(0, 200),
      summary: str(raw.summary),
      explanation: block(raw.explanation),
      analogy: block(raw.analogy),
      example: block(raw.example),
      keyTerms: pairs(raw.keyTerms, "term", "definition", 8),
      misconceptions: strList(raw.misconceptions, 6),
      checkQuestions: pairs(raw.checkQuestions, "question", "answer", 5),
    }
    if (!result.summary || !result.explanation) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "incomplete explanation" })
      return z.NEVER
    }
    return result
  })
}
