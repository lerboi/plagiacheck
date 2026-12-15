/**
 * Measurable writing patterns used by the AI detector alongside the model's
 * sentence-by-sentence reading. None of these prove anything on their own:
 * skilled human writers trip several of them, and edited AI text can avoid
 * all of them. They are reported with their values so a reader can judge.
 */
import type { SentenceSpan } from "./sentences"
import { wordTokens } from "./text-stats"

/** Phrases that turn up far more often in AI-assisted text than in student writing. */
export const AI_TYPICAL_PHRASES = [
  "delve into",
  "delves into",
  "delving into",
  "tapestry",
  "testament to",
  "it is important to note",
  "it's important to note",
  "it is worth noting",
  "it's worth noting",
  "in today's fast-paced",
  "in today's world",
  "in today's digital",
  "ever-evolving",
  "ever-changing landscape",
  "plays a crucial role",
  "play a crucial role",
  "plays a pivotal role",
  "play a pivotal role",
  "plays a vital role",
  "a pivotal",
  "navigate the complexities",
  "navigating the complexities",
  "in the realm of",
  "the realm of",
  "multifaceted",
  "underscores the",
  "underscore the",
  "highlights the importance",
  "a myriad of",
  "myriad",
  "foster a",
  "fostering",
  "harness the",
  "harnessing",
  "unlock the potential",
  "unleash",
  "seamless",
  "seamlessly",
  "landscape of",
  "embark on",
  "embarking on",
  "intricate",
  "intricacies",
  "nuanced",
  "holistic",
  "paramount",
  "serves as a",
  "stands as a",
  "vibrant",
  "bustling",
  "game-changer",
  "cutting-edge",
  "leverage",
  "leveraging",
  "commendable",
  "meticulous",
  "meticulously",
  "whether you're",
  "when it comes to",
  "at the end of the day",
  "shed light on",
  "sheds light on",
  "a key aspect",
] as const

const TRANSITION_OPENERS = [
  "however",
  "furthermore",
  "moreover",
  "additionally",
  "in addition",
  "consequently",
  "therefore",
  "thus",
  "overall",
  "ultimately",
  "in conclusion",
  "in summary",
  "firstly",
  "secondly",
  "lastly",
  "finally",
  "notably",
  "importantly",
  "similarly",
  "conversely",
  "nevertheless",
  "nonetheless",
  "as a result",
  "on the other hand",
  "in contrast",
  "for instance",
  "for example",
]

export type SignalId = "burstiness" | "phrases" | "transitions" | "repetition" | "vocabulary" | "punctuation"

export interface StyleSignal {
  id: SignalId
  label: string
  /** Human-readable measurement, e.g. "0.31 (low)". */
  display: string
  /** How AI-like this measurement is, 0-100 (50 = neutral). */
  score: number
  /** Share of the pattern score, 0-1. Zero when the text is too short to measure it. */
  weight: number
  /** One sentence on what this measures and why it is weak evidence. */
  note: string
}

export interface SentencePattern {
  score: number
  flags: string[]
}

export interface StylometryResult {
  /** Weighted pattern score, 0-100. */
  score: number
  signals: StyleSignal[]
  sentences: SentencePattern[]
  words: number
}

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n))
/** Linear map of x from [x0, x1] onto [y0, y1], clamped at the ends. */
function lerp(x: number, x0: number, x1: number, y0: number, y1: number): number {
  if (x1 === x0) return y0
  const t = Math.max(0, Math.min(1, (x - x0) / (x1 - x0)))
  return y0 + t * (y1 - y0)
}

const STOPWORDS = new Set(
  "a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those there their they them he she his her we our you your i my me not no so do does did have has had can could would should will may might must than then also into about over such which who whom what when where why how all any each more most other some very just".split(
    " ",
  ),
)

function phraseHits(lower: string): string[] {
  const hits: string[] = []
  for (const phrase of AI_TYPICAL_PHRASES) {
    let i = lower.indexOf(phrase)
    while (i !== -1) {
      const before = i === 0 ? " " : lower[i - 1]
      const after = lower[i + phrase.length] ?? " "
      // Whole-word match only ("intricately" should not count as "intricate").
      if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) hits.push(phrase)
      i = lower.indexOf(phrase, i + phrase.length)
    }
  }
  // A longer phrase already counted ("delves into") shouldn't also count a shorter one inside it.
  return hits.filter((h, idx) => !hits.some((o, j) => j !== idx && o.length > h.length && o.includes(h)))
}

function opensWithTransition(lower: string): string | null {
  const start = lower.replace(/^[^\p{L}]+/u, "")
  for (const t of TRANSITION_OPENERS) {
    if (start.startsWith(t) && /^[,\s]/.test(start.slice(t.length) || " ")) return t
  }
  return null
}

/** Contractions, but not possessives ("the author's"). */
const CONTRACTION = /\b(?:[a-z]+n't|[a-z]+'(?:re|ve|ll|m|d)|(?:it|that|there|he|she|what|let|here|who|where|how)'s)\b/g
const CONTRACTION_ONE = new RegExp(CONTRACTION.source)

function countMatches(text: string, re: RegExp): number {
  return (text.match(re) ?? []).length
}

/** Moving-average type-token ratio: lexical variety that doesn't fall with length. */
function mattr(words: string[], window = 50): number {
  if (words.length < window) {
    return words.length ? new Set(words).size / words.length : 0
  }
  const counts = new Map<string, number>()
  let unique = 0
  for (let i = 0; i < window; i++) {
    const c = counts.get(words[i]) ?? 0
    if (c === 0) unique++
    counts.set(words[i], c + 1)
  }
  let total = unique / window
  let n = 1
  for (let i = window; i < words.length; i++) {
    const out = words[i - window]
    const co = counts.get(out)! - 1
    counts.set(out, co)
    if (co === 0) unique--
    const c = counts.get(words[i]) ?? 0
    if (c === 0) unique++
    counts.set(words[i], c + 1)
    total += unique / window
    n++
  }
  return total / n
}

export function analyzeStyle(text: string, sentences: SentenceSpan[]): StylometryResult {
  const words = wordTokens(text)
  const wordCount = words.length
  const per100 = (n: number) => (wordCount ? (n / wordCount) * 100 : 0)
  const lower = text.toLowerCase().replace(/’/g, "'")

  // 1. Burstiness: how much sentence length varies (coefficient of variation).
  const lengths = sentences.map((s) => wordTokens(s.text).length).filter((n) => n > 0)
  const mean = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length)
  const sd = Math.sqrt(lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lengths.length))
  const cv = mean ? sd / mean : 0
  const burstMeasurable = lengths.length >= 5
  const burstScore = burstMeasurable ? lerp(cv, 0.25, 0.75, 85, 15) : 50

  // 2. AI-typical phrases per 100 words.
  const allHits = phraseHits(lower)
  const hitRate = per100(allHits.length)
  const phraseScore = lerp(hitRate, 0, 1.5, 25, 90)

  // 3. Sentences that open with a stock transition.
  const openers = sentences.map((s) => opensWithTransition(s.text.toLowerCase()))
  const transitionShare = sentences.length ? openers.filter(Boolean).length / sentences.length : 0
  const transitionScore = lerp(transitionShare, 0.03, 0.3, 35, 85)

  // 4. Repeated three-word phrases (ignoring ones made only of filler words).
  const grams = new Map<string, number>()
  for (let i = 0; i + 2 < words.length; i++) {
    const g = [words[i], words[i + 1], words[i + 2]]
    if (g.every((w) => STOPWORDS.has(w))) continue
    const key = g.join(" ")
    grams.set(key, (grams.get(key) ?? 0) + 1)
  }
  const repeated = [...grams.values()].filter((c) => c > 1).length
  const repeatRate = per100(repeated)
  const repetitionScore = lerp(repeatRate, 0.2, 2, 40, 75)

  // 5. Vocabulary variety (moving-average type-token ratio).
  const variety = mattr(words)
  const vocabMeasurable = wordCount >= 60
  const vocabScore = vocabMeasurable ? lerp(variety, 0.7, 0.9, 40, 65) : 50

  // 6. Punctuation and register habits.
  const emDashes = countMatches(text, /—|\s--\s/g)
  const informal = countMatches(text, /[!?]|\.\.\.|…/g)
  const contractions = countMatches(lower, CONTRACTION)
  const punctuationScore = clamp(
    50 + Math.min(25, per100(emDashes) * 15) - Math.min(20, per100(informal) * 8) - Math.min(15, per100(contractions) * 5),
  )

  const signals: StyleSignal[] = [
    {
      id: "burstiness",
      label: "Sentence length variation",
      display: burstMeasurable ? `${cv.toFixed(2)} (${cv < 0.35 ? "low" : cv < 0.6 ? "moderate" : "high"})` : "Too few sentences",
      score: Math.round(burstScore),
      weight: burstMeasurable ? 0.3 : 0,
      note: "People tend to mix short and long sentences; very even lengths lean AI. Tightly edited prose can be even too.",
    },
    {
      id: "phrases",
      label: "Stock phrases",
      display: `${allHits.length} found (${hitRate.toFixed(1)} per 100 words)`,
      score: Math.round(phraseScore),
      weight: 0.25,
      note: "Words like \"delve\", \"pivotal\" or \"it is important to note\" are common in AI output, but people use them too.",
    },
    {
      id: "transitions",
      label: "Transition-led sentences",
      display: `${Math.round(transitionShare * 100)}% of sentences`,
      score: Math.round(transitionScore),
      weight: sentences.length >= 4 ? 0.15 : 0,
      note: "Many sentences opening with \"Furthermore\", \"Moreover\" or \"Overall\" is a formulaic pattern.",
    },
    {
      id: "repetition",
      label: "Repeated phrasing",
      display: `${repeated} repeated three-word phrase${repeated === 1 ? "" : "s"}`,
      score: Math.round(repetitionScore),
      weight: wordCount >= 80 ? 0.1 : 0,
      note: "Recycled phrasing can come from templates, but also from a writer's habits or the topic's vocabulary.",
    },
    {
      id: "vocabulary",
      label: "Vocabulary variety",
      display: vocabMeasurable ? `${variety.toFixed(2)} type-token ratio` : "Too short to measure",
      score: Math.round(vocabScore),
      weight: vocabMeasurable ? 0.05 : 0,
      note: "Consistently polished, varied wording leans AI in student writing; strong writers score high too.",
    },
    {
      id: "punctuation",
      label: "Punctuation and register",
      display: `${emDashes} em dash${emDashes === 1 ? "" : "es"}, ${contractions} contraction${contractions === 1 ? "" : "s"}, ${informal} !/?`,
      score: Math.round(punctuationScore),
      weight: wordCount >= 40 ? 0.15 : 0,
      note: "Frequent em dashes and no contractions or questions lean AI; formal assignments often look the same.",
    },
  ]

  const totalWeight = signals.reduce((a, s) => a + s.weight, 0)
  const score = totalWeight ? signals.reduce((a, s) => a + s.score * s.weight, 0) / totalWeight : 50
  const uniformity = (burstScore - 50) * 0.3

  const sentencePatterns: SentencePattern[] = sentences.map((s, i) => {
    const sl = s.text.toLowerCase().replace(/’/g, "'")
    const flags: string[] = []
    let value = 40 + (burstMeasurable ? uniformity : 0)
    const hits = phraseHits(sl)
    if (hits.length) {
      value += Math.min(45, hits.length * 18)
      flags.push(...hits.slice(0, 3).map((h) => `Stock phrase: "${h}"`))
    }
    if (openers[i]) {
      value += 12
      if (!hits.some((h) => h.startsWith(openers[i]!))) flags.push(`Opens with "${openers[i]}"`)
    }
    if (/—/.test(s.text)) {
      value += 6
      flags.push("Em dash")
    }
    if (CONTRACTION_ONE.test(sl) || /[!?]/.test(s.text)) value -= 12
    return { score: Math.round(clamp(value, 5, 95)), flags }
  })

  return { score: Math.round(score), signals, sentences: sentencePatterns, words: wordCount }
}
