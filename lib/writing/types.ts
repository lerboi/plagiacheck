/**
 * Request options and response shapes for /api/ai-tools, shared by the route
 * and the five writing tool pages. Field names marked "legacy" are read by
 * PlagiaAI and older clients; keep them.
 */
import type { DetectionResult } from "./detector"
import type { GrammarIssue } from "./grammar"

export type WritingToolName = "humanize" | "paraphrase" | "summarize" | "grammar" | "ai-detect"

// ── Humanizer ────────────────────────────────────────────────────────────
export const HUMANIZE_TONES = ["casual", "professional", "academic", "creative", "friendly", "persuasive"] as const
export type HumanizeTone = (typeof HUMANIZE_TONES)[number]

export interface HumanizeResult {
  humanizedText: string // legacy
  tone: HumanizeTone
  level: number
  /** Terms the user asked to keep that the rewrite dropped or changed. */
  missingTerms: string[]
}

// ── Paraphraser ──────────────────────────────────────────────────────────
export const PARAPHRASE_MODES = ["standard", "fluency", "formal", "simple", "creative", "academic"] as const
export type ParaphraseMode = (typeof PARAPHRASE_MODES)[number]

export const PARAPHRASE_LENGTHS = ["shorter", "same", "longer"] as const
export type ParaphraseLength = (typeof PARAPHRASE_LENGTHS)[number]

export interface ParaphraseResult {
  paraphrasedText: string // legacy
  /** Present when options.variants > 1: distinct rewrites, best first. */
  alternatives?: string[]
  mode: ParaphraseMode
  length: ParaphraseLength
  missingTerms: string[]
}

// ── Summarizer ───────────────────────────────────────────────────────────
export const SUMMARY_FORMATS = ["paragraph", "bullets", "takeaways", "notes", "outline"] as const
export type SummaryFormat = (typeof SUMMARY_FORMATS)[number]

export interface SummaryItem {
  text: string
  sub: string[]
}

export interface SummarySection {
  heading: string
  items: SummaryItem[]
}

export interface SummaryResult {
  format: SummaryFormat
  /** Paragraph text (paragraph format) or the TL;DR (takeaways). Legacy. */
  summary: string
  /** Bullets (bullets format) or takeaways. Legacy. */
  bulletPoints: string[]
  tldr?: string
  sections?: SummarySection[]
  keyTerms?: { term: string; definition: string }[]
  /** The whole summary as light Markdown, for copy, download and hand-off. */
  markdown: string
  wordCount: number
  targetWords: number
  inputWords: number
  lengthPercent: number
  focus?: string
}

// ── Grammar ──────────────────────────────────────────────────────────────
export const ENGLISH_VARIANTS = ["us", "uk"] as const
export type EnglishVariant = (typeof ENGLISH_VARIANTS)[number]

export const WRITING_GOALS = ["general", "academic", "business", "casual"] as const
export type WritingGoal = (typeof WRITING_GOALS)[number]

export interface GrammarResult {
  /** The input with every returned issue applied. Legacy. */
  correctedText: string
  /** Located issues, in document order, with verified offsets. Legacy shape plus extras. */
  issues: GrammarIssue[]
  variant: EnglishVariant
  goal: WritingGoal
  style: boolean
  score: number
  wordCount: number
}

// ── AI detector ──────────────────────────────────────────────────────────
export type { DetectionResult }

export interface ApiSuccess<T> {
  result: T
  remainingTokens: number
  tokensUsed: number
}
