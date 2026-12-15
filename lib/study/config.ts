/**
 * Shared contract for the study tools (flashcards, quiz, essay outline,
 * concept explainer). Client-safe: no server imports, so pages can use the
 * same limits and cost formula the API route enforces.
 */

export type StudyTool = "flashcards" | "quiz" | "outline" | "explain"

export const STUDY_LIMITS = {
  /** Source text: notes, a chapter, extra context. */
  textMax: 30_000,
  /** Topic, essay prompt or concept. */
  topicMax: 500,
  subjectMax: 120,
  /** Notes shorter than this can't support a useful deck or quiz. */
  notesMin: 40,
} as const

/** Smallest charge per run, in text tokens. Topic-only runs cost exactly this. */
export const STUDY_MIN_TOKENS: Record<StudyTool, number> = {
  flashcards: 30,
  quiz: 30,
  outline: 20,
  explain: 20,
}

/**
 * Text-token cost of a run: the per-tool minimum, or 1 token per 6
 * characters of source text when that is higher. Mirrors
 * calculateTextTokenCost in lib/server-tokens.ts, which the route uses.
 */
export function studyTokenCost(tool: StudyTool, sourceText = ""): number {
  const text = sourceText.trim()
  return Math.max(STUDY_MIN_TOKENS[tool], text ? Math.ceil(text.length / 6) : 0)
}

export const DIFFICULTIES = ["easy", "medium", "hard"] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

export const FLASHCARD_STYLES = ["qa", "term", "cloze"] as const
export type FlashcardStyle = (typeof FLASHCARD_STYLES)[number]
export const FLASHCARD_COUNT = { min: 5, max: 40, default: 15 } as const

export const QUIZ_TYPES = ["mcq", "truefalse", "short"] as const
export type QuizQuestionType = (typeof QUIZ_TYPES)[number]
export const QUIZ_COUNT = { min: 3, max: 25, default: 10 } as const

export const ESSAY_TYPES = ["argumentative", "expository", "compare", "persuasive", "narrative", "research"] as const
export type EssayType = (typeof ESSAY_TYPES)[number]
export const ESSAY_LEVELS = ["high-school", "undergraduate", "postgraduate"] as const
export type EssayLevel = (typeof ESSAY_LEVELS)[number]
export const ESSAY_WORDS = { min: 300, max: 10_000, default: 1500 } as const

export const EXPLAIN_LEVELS = ["simple", "student", "expert"] as const
export type ExplainLevel = (typeof EXPLAIN_LEVELS)[number]

// ---------------------------------------------------------------------------
// Request options
// ---------------------------------------------------------------------------

export interface FlashcardOptions {
  count: number
  style: FlashcardStyle
  difficulty: Difficulty
}

export interface QuizOptions {
  count: number
  types: QuizQuestionType[]
  difficulty: Difficulty
}

export interface OutlineOptions {
  essayType: EssayType
  wordCount: number
  level: EssayLevel
}

export interface ExplainOptions {
  level: ExplainLevel
  subject?: string
}

export type StudyRequest =
  | { tool: "flashcards"; text?: string; topic?: string; options: FlashcardOptions }
  | { tool: "quiz"; text?: string; topic?: string; options: QuizOptions }
  | { tool: "outline"; text?: string; topic: string; options: OutlineOptions }
  | { tool: "explain"; text?: string; topic: string; options: ExplainOptions }

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export interface Flashcard {
  front: string
  back: string
  hint?: string
}

export interface FlashcardDeck {
  title: string
  cards: Flashcard[]
}

interface QuizQuestionBase {
  question: string
  explanation: string
  /** Verbatim supporting quote from the source text, when one was given. */
  sourceQuote?: string
}

export type QuizQuestion =
  | (QuizQuestionBase & { type: "mcq"; options: string[]; answer: number })
  | (QuizQuestionBase & { type: "truefalse"; answer: boolean })
  | (QuizQuestionBase & { type: "short"; answer: string })

export interface Quiz {
  title: string
  questions: QuizQuestion[]
}

export interface OutlineSection {
  heading: string
  purpose: string
  points: string[]
  evidence: string[]
  wordBudget: number
}

export interface EssayOutline {
  title: string
  thesis: string
  sections: OutlineSection[]
  counterargument?: { claim: string; rebuttal: string }
  conclusion: string
  researchQuestions: string[]
}

export interface Explanation {
  title: string
  summary: string
  /** Light markdown: short paragraphs, **bold**, lists. */
  explanation: string
  analogy: string
  /** Light markdown worked example. */
  example: string
  keyTerms: { term: string; definition: string }[]
  misconceptions: string[]
  checkQuestions: { question: string; answer: string }[]
}

export interface StudyResultMap {
  flashcards: FlashcardDeck
  quiz: Quiz
  outline: EssayOutline
  explain: Explanation
}

export interface StudyResponse<T> {
  result: T
  remainingTokens: number
  tokensUsed: number
}
