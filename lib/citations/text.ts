/**
 * Text helpers for the citation styles: whitespace, capitalisation, dates,
 * page ranges, editions, and a tiny run builder that tracks italics.
 */
import type { Run } from "./types"

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]
/** MLA abbreviates months longer than four letters, with "Sept." for September. */
export const MONTHS_MLA = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."]
export const MONTHS_IEEE = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."]

/** Trim and collapse whitespace. Undefined and blank become "". */
export function squash(s: string | undefined | null): string {
  return (s ?? "").replace(/\s+/g, " ").trim()
}

/** Remove one trailing full stop (not an ellipsis) so styles can add their own punctuation. */
export function stripEndPeriod(s: string): string {
  return /[^.]\.$/.test(s) ? s.slice(0, -1) : s
}

/** True when the text already ends with terminal punctuation (ignoring closing quotes, not brackets). */
export function endsWithTerminal(s: string): boolean {
  return /[.?!]["'”’]*\s*$/.test(s)
}

export function endsWithQuestionOrBang(s: string): boolean {
  return /[?!]["'”’]*$/.test(s.trim())
}

// ---------------------------------------------------------------------------
// Capitalisation
// ---------------------------------------------------------------------------

const ARTICLES_CONJ = ["a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "as", "vs", "vs.", "v.", "via"]
const SHORT_PREPS = ["at", "by", "for", "in", "of", "off", "on", "per", "to", "up", "out", "down", "from", "into", "like", "near", "onto", "over", "past", "upon", "with", "than", "till"]
const LONG_PREPS = [
  "about",
  "above",
  "across",
  "after",
  "against",
  "along",
  "amid",
  "among",
  "around",
  "before",
  "behind",
  "below",
  "beneath",
  "beside",
  "besides",
  "between",
  "beyond",
  "despite",
  "during",
  "except",
  "inside",
  "outside",
  "since",
  "through",
  "throughout",
  "toward",
  "towards",
  "under",
  "underneath",
  "until",
  "within",
  "without",
]

/** APA capitalises every word of four letters or more; MLA and Chicago lowercase prepositions of any length. */
function isMinor(word: string, mode: "apa" | "mla"): boolean {
  const w = word.toLowerCase()
  // APA lists "if" among its short minor words; MLA and Chicago capitalise subordinating conjunctions.
  if (mode === "apa") return w.length <= 3 && (w === "if" || ARTICLES_CONJ.includes(w) || SHORT_PREPS.includes(w))
  return ARTICLES_CONJ.includes(w) || SHORT_PREPS.includes(w) || LONG_PREPS.includes(w)
}

/** Words we never recase: acronyms, mixed case (iPhone, McDonald), anything with digits or dots inside. */
function isProtected(core: string): boolean {
  if (/\d/.test(core)) return true
  if (/\w\.\w/.test(core)) return true
  const letters = core.replace(/[^\p{L}]/gu, "")
  if (letters.length >= 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return true
  if (/\p{Ll}\p{Lu}/u.test(core)) return true
  return false
}

function mostlyUppercase(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, "")
  if (letters.length < 8) return false
  const upper = letters.replace(/[^\p{Lu}]/gu, "").length
  return upper / letters.length > 0.8
}

const capFirst = (w: string) => w.replace(/\p{L}/u, (c) => c.toUpperCase())

interface Token {
  lead: string
  core: string
  trail: string
}

function tokenize(word: string): Token {
  const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(word)
  return m ? { lead: m[1], core: m[2], trail: m[3] } : { lead: "", core: word, trail: "" }
}

/**
 * Title case. `mode` "apa" keeps words of four or more letters capitalised;
 * "mla" (also used for Chicago) lowercases all prepositions. Words after a
 * colon, the first word and the last word are always capitalised. Acronyms
 * and mixed-case words are left alone.
 */
export function titleCase(input: string, mode: "apa" | "mla" = "mla"): string {
  let s = squash(input)
  if (!s) return s
  if (mostlyUppercase(s)) s = s.toLowerCase()
  const words = s.split(" ")
  let forceNext = true
  return words
    .map((word, idx) => {
      const { lead, core, trail } = tokenize(word)
      const force = forceNext || idx === words.length - 1 || /^[("“‘']/.test(lead)
      forceNext = /[:?!—]$/.test(trail) || /[:?!]$/.test(core)
      if (!core || isProtected(core)) return word
      const parts = core.split("-")
      const out = parts
        .map((p, i) => {
          if (!p || isProtected(p)) return p
          const minor = isMinor(p, mode)
          if ((force && i === 0) || !minor || (i > 0 && mode === "apa" && p.length > 3)) return capFirst(p)
          return p.toLowerCase()
        })
        .join("-")
      return lead + out + trail
    })
    .join(" ")
}

/**
 * Heuristic: does the title look Title Cased? Only then do we convert to
 * sentence case, so a title already typed in sentence case (with proper
 * nouns capitalised) is left exactly as the user wrote it.
 */
export function looksTitleCased(s: string): boolean {
  const words = squash(s).split(" ").slice(1)
  let total = 0
  let upper = 0
  for (const w of words) {
    const { core } = tokenize(w)
    if (core.length < 4 || isProtected(core)) continue
    if (LONG_PREPS.includes(core.toLowerCase()) || SHORT_PREPS.includes(core.toLowerCase())) continue
    total++
    if (/^\p{Lu}/u.test(core)) upper++
  }
  return total >= 2 && upper / total >= 0.75
}

/**
 * Sentence case for APA, Harvard and IEEE titles: capitalise the first word
 * and the first word after a colon; lowercase other words unless they are
 * acronyms or mixed case. Titles that are not Title Cased are kept as typed.
 */
export function sentenceCase(input: string): string {
  let s = squash(input)
  if (!s) return s
  const shouty = mostlyUppercase(s)
  if (shouty) s = s.toLowerCase()
  const convert = shouty || looksTitleCased(s)
  const words = s.split(" ")
  let forceNext = true
  return words
    .map((word) => {
      const { lead, core, trail } = tokenize(word)
      const force = forceNext
      forceNext = /[:?!—]$/.test(trail) || /[:?!]$/.test(core)
      if (!core) return word
      if (force) return lead + (isProtected(core) ? core : capFirst(core)) + trail
      if (!convert || isProtected(core) || core === "I" || /^I['’]/.test(core)) return word
      return lead + core.split("-").map((p) => (isProtected(p) ? p : p.toLowerCase())).join("-") + trail
    })
    .join(" ")
}

/**
 * Short title for in-text citations and notes: the main title (before a
 * colon); titles longer than five words are cut to four, without ending on
 * an article, preposition or conjunction.
 */
export function shortTitle(title: string): string {
  const main = squash(squash(title).split(/:\s/)[0])
  const words = main.split(" ").filter(Boolean)
  if (words.length <= 5) return stripEndPeriod(main)
  const cut = words.slice(0, 4)
  while (cut.length > 1 && isMinor(tokenize(cut[cut.length - 1]).core, "mla")) cut.pop()
  return cut.join(" ").replace(/[,;:]$/, "")
}

// ---------------------------------------------------------------------------
// Numbers, editions, pages
// ---------------------------------------------------------------------------

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"]
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

/**
 * "2" / "2nd" / "second" -> "2nd ed." (or "2nd edn" for Harvard). First
 * editions are not listed. Free text such as "Rev." becomes "Rev. ed.".
 */
export function editionLabel(raw: string | undefined, abbr: "ed." | "edn" = "ed."): string {
  const s = squash(raw)
  if (!s) return ""
  const words: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }
  const num = /^(\d+)(st|nd|rd|th)?\b/i.exec(s)
  const n = num ? parseInt(num[1], 10) : words[s.toLowerCase().split(/\s/)[0]]
  if (n) return n === 1 ? "" : `${ordinal(n)} ${abbr}`
  if (/\bedn?\.?$/i.test(s)) return s
  if (/\bedition$/i.test(s)) return s.replace(/\s*edition$/i, ` ${abbr}`)
  return `${s} ${abbr}`
}

/** Normalise "12-34", "12 - 34", "12–34" to the given dash. */
export function pageRange(raw: string | undefined, dash = "–"): string {
  const s = squash(raw)
  if (!s) return ""
  return s.replace(/\s*(?:-{1,2}|–|—)\s*/g, dash)
}

export function isPageRange(raw: string | undefined): boolean {
  return /[-–—,]/.test(squash(raw))
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export interface DateParts {
  year?: string
  month?: string
  day?: string
}

/** Parse "2020-05-04", "2020/05/04", "2020-05", "2020", "May 4, 2020", "4 May 2020" and ISO timestamps. */
export function parseLooseDate(raw: string | undefined | null): DateParts {
  const s = squash(raw)
  if (!s) return {}
  let m = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?(?:[T\s].*)?$/.exec(s)
  if (m) return clean({ year: m[1], month: m[2], day: m[3] })
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s)
  if (m) return clean({ year: m[1], month: m[2], day: m[3] })
  const monthIdx = (name: string) => {
    const i = MONTHS.findIndex((mm) => mm.toLowerCase().startsWith(name.toLowerCase().replace(/\./, "").slice(0, 3)))
    return i >= 0 ? String(i + 1) : undefined
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s)
  if (m) return clean({ year: m[3], month: monthIdx(m[1]), day: m[2] })
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/.exec(s)
  if (m) return clean({ year: m[3], month: monthIdx(m[2]), day: m[1] })
  m = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(s)
  if (m) return clean({ year: m[2], month: monthIdx(m[1]) })
  m = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(s)
  if (m) return { year: m[1] }
  return {}
}

function clean(d: DateParts): DateParts {
  const out: DateParts = {}
  if (d.year && /^\d{4}$/.test(d.year)) out.year = d.year
  const mo = d.month ? parseInt(d.month, 10) : NaN
  if (out.year && mo >= 1 && mo <= 12) {
    out.month = String(mo)
    const day = d.day ? parseInt(d.day, 10) : NaN
    if (day >= 1 && day <= 31) out.day = String(day)
  }
  return out
}

export function monthIndex(month: string | undefined): number | null {
  const n = month ? parseInt(month, 10) : NaN
  return n >= 1 && n <= 12 ? n - 1 : null
}

export function dayNumber(day: string | undefined): number | null {
  const n = day ? parseInt(day, 10) : NaN
  return n >= 1 && n <= 31 ? n : null
}

/** Today's date as YYYY-MM-DD in the local time zone. */
export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}

export function parseIso(iso: string | undefined): DateParts {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(squash(iso))
  return m ? clean({ year: m[1], month: m[2], day: m[3] }) : {}
}

// ---------------------------------------------------------------------------
// URLs and DOIs
// ---------------------------------------------------------------------------

export function doiUrl(doi: string): string {
  return `https://doi.org/${doi}`
}

/** MLA drops the protocol from URLs. */
export function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//i, "")
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/** Merge neighbouring runs with the same formatting and drop empties. */
export function normalizeRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (!r.text) continue
    const prev = out[out.length - 1]
    if (prev && !!prev.italic === !!r.italic) prev.text += r.text
    else out.push(r.italic ? { text: r.text, italic: true } : { text: r.text })
  }
  return out
}

export function runsToText(runs: Run[]): string {
  return runs.map((r) => r.text).join("")
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export function runsToHtml(runs: Run[]): string {
  return runs.map((r) => (r.italic ? `<i>${escapeHtml(r.text)}</i>` : escapeHtml(r.text))).join("")
}

/** Builds a reference left to right, keeping italics as separate runs. */
export class Out {
  private runs: Run[] = []

  /** Plain text. */
  t(text: string | undefined | false | null): this {
    if (text) this.runs.push({ text })
    return this
  }

  /** Italic text. */
  i(text: string | undefined | false | null): this {
    if (text) this.runs.push({ text, italic: true })
    return this
  }

  add(runs: Run[]): this {
    for (const r of runs) this.runs.push({ ...r })
    return this
  }

  get text(): string {
    return runsToText(this.runs)
  }

  get empty(): boolean {
    return !this.text.trim()
  }

  /** Add a full stop unless the text already ends with . ? or ! */
  period(): this {
    if (!this.empty && !endsWithTerminal(this.text)) this.t(".")
    return this
  }

  /** Add a separator such as ", " or ". " only when there is text before it. */
  sep(s: string): this {
    if (!this.empty) {
      if (s.startsWith(".") && endsWithTerminal(this.text)) this.t(s.slice(1))
      else this.t(s)
    }
    return this
  }

  space(): this {
    if (!this.empty && !/\s$/.test(this.text)) this.t(" ")
    return this
  }

  done(): Run[] {
    const runs = normalizeRuns(this.runs)
    // Trim stray whitespace at the end.
    const last = runs[runs.length - 1]
    if (last) last.text = last.text.replace(/\s+$/, "")
    return runs.filter((r) => r.text)
  }
}

/** Join pieces (each a list of runs) with a separator, skipping empty pieces. */
export function joinRuns(pieces: (Run[] | null | undefined | false)[], separator: string): Run[] {
  const out: Run[] = []
  for (const p of pieces) {
    if (!p || !runsToText(p).trim()) continue
    if (out.length) out.push({ text: separator })
    out.push(...p)
  }
  return out
}

/** Plain-text piece. */
export const T = (text: string | undefined): Run[] => (text ? [{ text }] : [])
/** Italic piece. */
export const I = (text: string | undefined): Run[] => (text ? [{ text, italic: true }] : [])

/**
 * A quoted title with the following punctuation tucked inside the closing
 * quote (American style), unless the title already ends in ? or !.
 */
export function quoted(title: string, punct: string, open = "“", close = "”"): string {
  if (!title) return ""
  if (endsWithQuestionOrBang(title)) return `${open}${title}${close}`
  return `${open}${title}${punct}${close}`
}
