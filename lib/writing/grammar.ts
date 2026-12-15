/**
 * Grammar issue bookkeeping shared by /api/ai-tools (locating the model's
 * issues in the input) and the grammar checker page (accepting fixes and
 * keeping offsets valid while the user edits).
 */
import { sentenceAt, type SentenceSpan } from "./sentences"

export const GRAMMAR_CATEGORIES = ["grammar", "spelling", "punctuation", "style", "clarity"] as const
export type GrammarCategory = (typeof GRAMMAR_CATEGORIES)[number]

export const GRAMMAR_SEVERITIES = ["error", "warning", "suggestion"] as const
export type GrammarSeverity = (typeof GRAMMAR_SEVERITIES)[number]

/** An issue as the model reports it: offsets are hints, not facts. */
export interface RawGrammarIssue {
  text: string
  replacement: string
  category: GrammarCategory
  severity: GrammarSeverity
  message: string
  sentence?: number
  startIndex?: number
}

/** An issue whose span has been verified against the input text. */
export interface GrammarIssue {
  id: string
  /** Offset of `original` in the text it was located in. */
  start: number
  end: number
  /** Exactly text.slice(start, end). */
  original: string
  replacement: string
  category: GrammarCategory
  severity: GrammarSeverity
  message: string
  // Legacy field names kept for older clients (PlagiaAI, PDF report).
  type: GrammarSeverity
  text: string
  startIndex: number
  endIndex: number
}

/**
 * Lower-case and unify quotes and spaces without changing the string length,
 * so offsets found in the normalized copy are valid in the original.
 */
function normalizeSameLength(s: string): string {
  let out = ""
  for (const ch of s) {
    let c = ch
    if (c === "‘" || c === "’" || c === "ʼ") c = "'"
    else if (c === "“" || c === "”") c = '"'
    else if (c === " ") c = " "
    else if (c === "–" || c === "—") c = "-"
    const lower = c.toLowerCase()
    out += lower.length === c.length ? lower : c
  }
  return out.length === s.length ? out : s
}

function occurrences(haystack: string, needle: string, from = 0, to = haystack.length): number[] {
  const found: number[] = []
  if (!needle) return found
  let i = haystack.indexOf(needle, from)
  while (i !== -1 && i + needle.length <= to) {
    found.push(i)
    i = haystack.indexOf(needle, i + 1)
  }
  return found
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end
}

/**
 * Find each reported issue in `text`. Search order:
 *  1. inside the sentence the model named, after any earlier issue in it;
 *  2. anywhere, choosing the occurrence nearest the claimed position.
 * Exact matches are tried before a case/quote-insensitive match. Issues that
 * can't be found, change nothing, or overlap an issue already placed are
 * dropped rather than guessed.
 */
export function locateIssues(text: string, sentences: SentenceSpan[], raw: RawGrammarIssue[]): GrammarIssue[] {
  const normText = normalizeSameLength(text)
  const placed: GrammarIssue[] = []
  // Last placed end per sentence, so repeated words in one sentence map in order.
  const cursor = new Map<number, number>()

  raw.forEach((r, n) => {
    const needle = r.text
    if (!needle || !needle.trim() || needle.length > 600) return
    if (r.replacement === needle) return

    const sentence =
      typeof r.sentence === "number" && Number.isInteger(r.sentence) && r.sentence >= 0 && r.sentence < sentences.length
        ? sentences[r.sentence]
        : undefined
    const claimed =
      sentence?.start ??
      (typeof r.startIndex === "number" && Number.isFinite(r.startIndex) ? Math.max(0, Math.min(text.length, r.startIndex)) : 0)

    const free = (start: number) => !placed.some((p) => overlaps(p, { start, end: start + needle.length }))
    const pick = (candidates: number[], near: number) =>
      candidates.filter(free).sort((a, b) => Math.abs(a - near) - Math.abs(b - near) || a - b)[0]

    let start: number | undefined
    for (const [hay, ndl] of [
      [text, needle],
      [normText, normalizeSameLength(needle)],
    ] as const) {
      if (start !== undefined) break
      if (sentence) {
        const from = Math.max(sentence.start, cursor.get(sentence.index) ?? sentence.start)
        start = occurrences(hay, ndl, from, sentence.end).find(free)
        if (start === undefined) start = occurrences(hay, ndl, sentence.start, sentence.end).find(free)
      }
      if (start === undefined) start = pick(occurrences(hay, ndl), claimed)
    }
    if (start === undefined) return

    const end = start + needle.length
    const original = text.slice(start, end)
    if (original === r.replacement) return
    const owner = sentence ?? sentenceAt(sentences, start)
    if (owner) cursor.set(owner.index, end)

    placed.push({
      id: `g${n}-${start}`,
      start,
      end,
      original,
      replacement: r.replacement,
      category: r.category,
      severity: r.severity,
      message: r.message.trim() || defaultMessage(r.category),
      type: r.severity,
      text: original,
      startIndex: start,
      endIndex: end,
    })
  })

  return placed.sort((a, b) => a.start - b.start)
}

function defaultMessage(category: GrammarCategory): string {
  switch (category) {
    case "spelling":
      return "Possible spelling mistake."
    case "punctuation":
      return "Punctuation issue."
    case "style":
      return "Style suggestion."
    case "clarity":
      return "Could be clearer."
    default:
      return "Grammar issue."
  }
}

/** Apply every issue whose span still matches, last first so offsets stay valid. */
export function applyIssues(text: string, issues: Pick<GrammarIssue, "start" | "end" | "original" | "replacement">[]): string {
  const sorted = [...issues].sort((a, b) => b.start - a.start)
  let out = text
  let floor = Infinity
  for (const issue of sorted) {
    if (issue.end > floor) continue // overlaps one already applied
    if (out.slice(issue.start, issue.end) !== issue.original) continue
    out = out.slice(0, issue.start) + issue.replacement + out.slice(issue.end)
    floor = issue.start
  }
  return out
}

/** Move an issue by `delta` characters. */
export function shiftIssue<T extends GrammarIssue>(issue: T, delta: number): T {
  if (!delta) return issue
  return {
    ...issue,
    start: issue.start + delta,
    end: issue.end + delta,
    startIndex: issue.start + delta,
    endIndex: issue.end + delta,
  }
}

/**
 * After a single edit (one keystroke, paste, or programmatic replace), work
 * out which issues are untouched, which moved, and which the edit landed in.
 * The edited region is found from the common prefix and suffix of the two
 * strings, which is exact for any one contiguous change.
 */
export function remapIssues<T extends GrammarIssue>(oldText: string, newText: string, issues: T[]): { kept: T[]; stale: T[] } {
  if (oldText === newText) return { kept: issues, stale: [] }
  const max = Math.min(oldText.length, newText.length)
  let prefix = 0
  while (prefix < max && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) prefix++
  let suffix = 0
  while (
    suffix < max - prefix &&
    oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)
  )
    suffix++
  const oldEditEnd = oldText.length - suffix
  const newEditEnd = newText.length - suffix
  const delta = newText.length - oldText.length
  const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}'-]/u.test(c)
  const kept: T[] = []
  const stale: T[] = []
  for (const issue of issues) {
    // Typing straight onto the end or start of a flagged word changes the word.
    const touchesEnd = issue.end === prefix && isWordChar(newText[prefix])
    const touchesStart = issue.start === oldEditEnd && isWordChar(newText[newEditEnd - 1])
    if (issue.end <= prefix && !touchesEnd) kept.push(issue)
    else if (issue.start >= oldEditEnd && !touchesStart) kept.push(shiftIssue(issue, delta))
    else stale.push(issue)
  }
  // An edit can change the text an issue points at without touching its span
  // boundaries only if the span overlaps the edit, which is handled above;
  // still, verify so a bad remap never applies a fix to the wrong words.
  return {
    kept: kept.filter((i) => newText.slice(i.start, i.end) === i.original),
    stale: stale.concat(kept.filter((i) => newText.slice(i.start, i.end) !== i.original)),
  }
}

const SEVERITY_WEIGHT: Record<GrammarSeverity, number> = { error: 3, warning: 1.5, suggestion: 0.5 }

/**
 * A 0-100 writing score: starts at 100 and drops with each open issue,
 * weighted by severity and scaled by length so a long essay isn't punished
 * for having more words.
 */
export function writingScore(words: number, issues: Pick<GrammarIssue, "severity">[]): number {
  if (!words) return 100
  const penalty = issues.reduce((sum, i) => sum + SEVERITY_WEIGHT[i.severity], 0)
  const per100 = (penalty / Math.max(words, 30)) * 100
  return Math.max(0, Math.min(100, Math.round(100 - per100 * 4)))
}
