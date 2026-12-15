/**
 * Pure grade maths for the GPA & Grade Calculator. No React, so it can be
 * tested directly in Node.
 */

export type ScaleId = "us-letter" | "us-percent" | "uk" | "percent"

export interface ScaleMeta {
  id: ScaleId
  label: string
  hint: string
  /** What the user types per course. */
  input: "letter" | "percent"
  /** What the result is. */
  result: "gpa" | "percent"
}

export const SCALES: ScaleMeta[] = [
  { id: "us-letter", label: "Letter grades", hint: "US 4.0 scale from letter grades (A+ to F)", input: "letter", result: "gpa" },
  { id: "us-percent", label: "Percent to 4.0", hint: "US 4.0 scale from percentages", input: "percent", result: "gpa" },
  { id: "uk", label: "UK degree", hint: "Credit-weighted average and UK degree classification", input: "percent", result: "percent" },
  { id: "percent", label: "Average %", hint: "Credit-weighted percentage average", input: "percent", result: "percent" },
]

export function scaleMeta(id: ScaleId): ScaleMeta {
  return SCALES.find((s) => s.id === id) ?? SCALES[0]
}

export const LETTERS = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-", "F"] as const
/** Grades that earn credit (or not) but don't count toward the GPA. */
export const NOT_COUNTED = ["P", "NP", "W"] as const

const POINTS: Record<string, number> = {
  A: 4.0,
  "A-": 3.7,
  "B+": 3.3,
  B: 3.0,
  "B-": 2.7,
  "C+": 2.3,
  C: 2.0,
  "C-": 1.7,
  "D+": 1.3,
  D: 1.0,
  "D-": 0.7,
  F: 0,
}

/** Grade points for a letter, or null if blank / not counted (P, NP, W). */
export function letterPoints(letter: string, aPlus43 = false): number | null {
  const l = letter.trim().toUpperCase()
  if (l === "A+") return aPlus43 ? 4.3 : 4.0
  return l in POINTS ? POINTS[l] : null
}

/** Common US mapping: 97+ A+, 93 A, 90 A-, 87 B+, 83 B, 80 B-, 77 C+, 73 C, 70 C-, 67 D+, 63 D, 60 D-, below 60 F. */
export function percentToLetter(p: number): string {
  const cut: [number, string][] = [
    [97, "A+"],
    [93, "A"],
    [90, "A-"],
    [87, "B+"],
    [83, "B"],
    [80, "B-"],
    [77, "C+"],
    [73, "C"],
    [70, "C-"],
    [67, "D+"],
    [63, "D"],
    [60, "D-"],
  ]
  for (const [min, l] of cut) if (p >= min) return l
  return "F"
}

/** UK undergraduate classification from a final weighted average. */
export function ukClass(avg: number): { label: string; short: string } {
  if (avg >= 70) return { label: "First-class honours", short: "First" }
  if (avg >= 60) return { label: "Upper second-class honours", short: "2:1" }
  if (avg >= 50) return { label: "Lower second-class honours", short: "2:2" }
  if (avg >= 40) return { label: "Third-class honours", short: "Third" }
  return { label: "Below honours pass mark", short: "Fail" }
}

/** Nearest letter for a GPA value on the 4.0 scale (for "about a B+" hints). */
export function gpaToLetter(gpa: number): string {
  if (gpa >= 4.0) return "A"
  const entries = Object.entries(POINTS).sort((a, b) => b[1] - a[1])
  let best = entries[0][0]
  let diff = Infinity
  for (const [l, p] of entries) {
    const d = Math.abs(p - gpa)
    if (d < diff) {
      diff = d
      best = l
    }
  }
  return best
}

/** Parse a user-typed number; "" and junk become null. Accepts commas as decimal separators. */
export function num(s: string | undefined | null): number | null {
  if (s == null) return null
  const t = String(s).trim().replace(/%$/, "").replace(",", ".")
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

// ---------------------------------------------------------------------------
// GPA
// ---------------------------------------------------------------------------

export interface CourseRow {
  id: string
  name: string
  credits: string
  /** Letter grade, used by the letter scale. */
  letter: string
  /** Percentage, used by the percentage scales. Kept separately so switching scales loses nothing. */
  percent: string
}

export interface Semester {
  id: string
  name: string
  courses: CourseRow[]
}

export interface CourseValue {
  /** Grade points (GPA scales) or percentage (percent scales); null if not counted. */
  value: number | null
  credits: number
  letter?: string
}

export function courseValue(c: CourseRow, scale: ScaleId, aPlus43: boolean): CourseValue {
  const credits = num(c.credits) ?? 0
  if (scale === "us-letter") return { value: letterPoints(c.letter, aPlus43), credits }
  const pct = num(c.percent)
  if (pct === null || pct < 0) return { value: null, credits }
  if (scale === "us-percent") {
    const letter = percentToLetter(pct)
    return { value: letterPoints(letter, aPlus43), credits, letter }
  }
  return { value: pct, credits }
}

export interface TermResult {
  /** GPA or weighted average; null when nothing is counted yet. */
  value: number | null
  /** Credits that count toward the result. */
  credits: number
  /** Sum of value x credits. */
  weighted: number
  /** Courses with a grade but no (or zero) credits. */
  missingCredits: number
}

export function termResult(courses: CourseRow[], scale: ScaleId, aPlus43: boolean): TermResult {
  let weighted = 0
  let credits = 0
  let missingCredits = 0
  for (const c of courses) {
    const v = courseValue(c, scale, aPlus43)
    if (v.value === null) continue
    if (!(v.credits > 0)) {
      missingCredits++
      continue
    }
    weighted += v.value * v.credits
    credits += v.credits
  }
  return { value: credits > 0 ? weighted / credits : null, credits, weighted, missingCredits }
}

/** Combine terms, plus optional earlier study (value + credits). */
export function cumulative(terms: TermResult[], prior?: { value: number | null; credits: number | null }): { value: number | null; credits: number } {
  let weighted = terms.reduce((s, t) => s + t.weighted, 0)
  let credits = terms.reduce((s, t) => s + t.credits, 0)
  if (prior && prior.value !== null && prior.credits && prior.credits > 0) {
    weighted += prior.value * prior.credits
    credits += prior.credits
  }
  return { value: credits > 0 ? weighted / credits : null, credits }
}

// ---------------------------------------------------------------------------
// Course grade (weighted categories or total points)
// ---------------------------------------------------------------------------

export interface ItemRow {
  id: string
  name: string
  weight: string
  score: string
  outOf: string
}

export interface CourseGradeResult {
  /** Current grade as a percentage of the graded work, or null. */
  grade: number | null
  /** Sum of all weights entered (weighted mode). */
  totalWeight: number
  /** Sum of weights of items that have a score. */
  gradedWeight: number
  /** True when weights don't add up to 100 and were scaled. */
  normalized: boolean
  /** Points mode totals. */
  earned: number
  possible: number
  /** Items with a score but missing or zero "out of". */
  invalid: number
}

export function itemPercent(row: ItemRow): number | null {
  const score = num(row.score)
  const outOf = num(row.outOf)
  if (score === null || outOf === null || outOf <= 0) return null
  return (score / outOf) * 100
}

export function courseGrade(rows: ItemRow[], mode: "weighted" | "points"): CourseGradeResult {
  let totalWeight = 0
  let gradedWeight = 0
  let acc = 0
  let earned = 0
  let possible = 0
  let invalid = 0
  for (const r of rows) {
    const w = num(r.weight)
    const pct = itemPercent(r)
    const hasScore = num(r.score) !== null
    if (hasScore && pct === null) invalid++
    if (mode === "points") {
      if (pct !== null) {
        earned += num(r.score)!
        possible += num(r.outOf)!
      }
      continue
    }
    if (w === null || w <= 0) continue
    totalWeight += w
    if (pct !== null) {
      gradedWeight += w
      acc += w * pct
    }
  }
  if (mode === "points") {
    return { grade: possible > 0 ? (earned / possible) * 100 : null, totalWeight: 0, gradedWeight: 0, normalized: false, earned, possible, invalid }
  }
  return {
    grade: gradedWeight > 0 ? acc / gradedWeight : null,
    totalWeight,
    gradedWeight,
    normalized: totalWeight > 0 && Math.abs(totalWeight - 100) > 0.01,
    earned: 0,
    possible: 0,
    invalid,
  }
}

// ---------------------------------------------------------------------------
// Final exam and target GPA
// ---------------------------------------------------------------------------

export type Reachability = "secured" | "possible" | "impossible"

export interface FinalResult {
  /** Score needed on the final, as a percentage. */
  required: number
  status: Reachability
  /** Course grade with 0% and 100% on the final. */
  floor: number
  ceiling: number
}

/** Score needed on a final worth `weight`% to finish with `target`%, given `current`% on the rest. */
export function requiredFinal(current: number, weight: number, target: number, maxScore = 100): FinalResult | null {
  if (!(weight > 0) || weight > 100) return null
  const w = weight / 100
  const required = (target - current * (1 - w)) / w
  const floor = current * (1 - w)
  const ceiling = floor + maxScore * w
  const status: Reachability = required <= 0 ? "secured" : required > maxScore ? "impossible" : "possible"
  return { required, status, floor, ceiling }
}

/** Final course grade for a given final exam score. */
export function gradeWithFinal(current: number, weight: number, score: number): number {
  const w = weight / 100
  return current * (1 - w) + score * w
}

export interface TargetResult {
  required: number
  status: Reachability
  /** Best cumulative reachable with perfect grades. */
  best: number
}

/** Average needed over `remaining` credits to bring a cumulative GPA from `current` to `target`. */
export function requiredGpa(current: number, completed: number, target: number, remaining: number, max: number): TargetResult | null {
  if (!(remaining > 0) || completed < 0) return null
  const required = (target * (completed + remaining) - current * completed) / remaining
  const best = (current * completed + max * remaining) / (completed + remaining)
  const status: Reachability = required <= 0 ? "secured" : required > max + 1e-9 ? "impossible" : "possible"
  return { required, status, best }
}

// ---------------------------------------------------------------------------
// Formatting and CSV
// ---------------------------------------------------------------------------

/** Fixed decimals without trailing noise: 3.5 -> "3.50" (gpa) / 87.25 -> "87.3" (percent). */
export function fmt(n: number, decimals = 2): string {
  return (Math.round(n * 10 ** decimals) / 10 ** decimals).toFixed(decimals)
}

export function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v)
  // Neutralise spreadsheet formulas and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n")
}
