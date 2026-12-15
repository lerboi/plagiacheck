/**
 * AI detector scoring: one threshold set and one blend, used by the API, the
 * detector page, the heat map and the PDF report (which colours 0-29 green,
 * 30-69 amber, 70+ red), so a score never means two things in two places.
 */
import type { SentenceSpan } from "./sentences"
import { analyzeStyle, type StyleSignal } from "./stylometry"

/** Below `human`: likely human. At or above `ai`: likely AI. Between: mixed or unclear. */
export const AI_THRESHOLDS = { human: 30, ai: 70 } as const

export type DetectorBand = "human" | "mixed" | "ai"

export function bandFor(score: number): DetectorBand {
  if (score >= AI_THRESHOLDS.ai) return "ai"
  if (score >= AI_THRESHOLDS.human) return "mixed"
  return "human"
}

/** Legacy verdict strings the API has always returned (PlagiaAI shows these). */
export const VERDICT_BY_BAND = { human: "Likely Human", mixed: "Possibly AI", ai: "Likely AI" } as const
export type DetectorVerdict = (typeof VERDICT_BY_BAND)[DetectorBand]

/** Labels for the UI. */
export const BAND_LABEL: Record<DetectorBand, string> = {
  human: "Likely human",
  mixed: "Mixed or unclear",
  ai: "Likely AI",
}

/** Weight of the model's reading vs the measurable patterns in the overall score. */
export const MODEL_WEIGHT = 0.65
export const PATTERN_WEIGHT = 0.35
/** Per sentence the model's reading carries more weight: patterns are weak at that scale. */
export const SENTENCE_MODEL_WEIGHT = 0.7
/**
 * Below this many words a high score is scaled back toward the middle: less
 * text is less evidence, and a false "AI" call does more harm than a miss.
 * Low scores are left alone so short human writing is never pushed upward.
 */
export const FULL_EVIDENCE_WORDS = 150

export type DetectorConfidence = "low" | "medium" | "high"

export interface DetectedSentence {
  text: string
  score: number
  type: DetectorBand
  start: number
  end: number
  modelScore: number | null
  patternScore: number
  flags: string[]
}

export interface DetectionResult {
  overallScore: number
  verdict: DetectorVerdict
  analysis: string
  confidence: DetectorConfidence
  sentences: DetectedSentence[]
  signals: StyleSignal[]
  /** Length-weighted average of the model's sentence scores. */
  modelScore: number
  /** Weighted pattern score from the signals. */
  patternScore: number
  /** Score before the short-text adjustment. */
  rawScore: number
  wordCount: number
  thresholds: typeof AI_THRESHOLDS
  weights: { model: number; patterns: number }
}

const clamp = (n: number) => Math.max(0, Math.min(100, n))

export function blendDetection(
  text: string,
  sentences: SentenceSpan[],
  modelScores: Map<number, number>,
  modelAnalysis: string,
): DetectionResult {
  const style = analyzeStyle(text, sentences)

  // Model document score: sentence scores weighted by length, so a one-word
  // heading counts less than a long paragraph sentence.
  let weighted = 0
  let weightSum = 0
  for (const s of sentences) {
    const m = modelScores.get(s.index)
    if (m === undefined) continue
    const w = Math.max(1, s.text.length)
    weighted += m * w
    weightSum += w
  }
  const modelDoc = weightSum ? weighted / weightSum : 50

  const detected: DetectedSentence[] = sentences.map((s, i) => {
    const pattern = style.sentences[i]
    const m = modelScores.get(s.index)
    const base = m ?? modelDoc
    const score = Math.round(clamp(SENTENCE_MODEL_WEIGHT * base + (1 - SENTENCE_MODEL_WEIGHT) * pattern.score))
    return {
      text: s.text,
      score,
      type: bandFor(score),
      start: s.start,
      end: s.end,
      modelScore: m ?? null,
      patternScore: pattern.score,
      flags: pattern.flags,
    }
  })

  const rawScore = clamp(MODEL_WEIGHT * modelDoc + PATTERN_WEIGHT * style.score)
  const reliability = Math.max(0.5, Math.min(1, style.words / FULL_EVIDENCE_WORDS))
  const overallScore = Math.round(rawScore > 50 ? 50 + (rawScore - 50) * reliability : rawScore)

  const disagreement = Math.abs(modelDoc - style.score)
  const confidence: DetectorConfidence =
    style.words < 150 || disagreement > 40 ? "low" : style.words < 350 || disagreement > 25 ? "medium" : "high"

  const band = bandFor(overallScore)
  const notes: string[] = []
  const trimmed = modelAnalysis.trim().replace(/\s+/g, " ")
  if (trimmed) notes.push(trimmed.length > 700 ? `${trimmed.slice(0, 697).trimEnd()}...` : trimmed)
  if (style.words < FULL_EVIDENCE_WORDS) notes.push("The text is short, so this estimate is less reliable.")
  else if (confidence === "low") notes.push("The sentence reading and the writing patterns disagree, so this estimate is less reliable.")
  notes.push("Treat this as one signal, not proof.")

  return {
    overallScore,
    verdict: VERDICT_BY_BAND[band],
    analysis: notes.join(" "),
    confidence,
    sentences: detected,
    signals: style.signals,
    modelScore: Math.round(modelDoc),
    patternScore: style.score,
    rawScore: Math.round(rawScore),
    wordCount: style.words,
    thresholds: AI_THRESHOLDS,
    weights: { model: MODEL_WEIGHT, patterns: PATTERN_WEIGHT },
  }
}
