/**
 * A cleaned-up, read-only view of a citation that the style formatters
 * work from: whitespace squashed, DOI normalised, dates parsed.
 */
import { normalizeDoi } from "./identifiers"
import { cleanAuthors, sameAuthors, sortable, surname } from "./names"
import { dayNumber, monthIndex, parseIso, squash, stripEndPeriod, type DateParts } from "./text"
import type { Citation, Contributor, Run, SourceType } from "./types"

export interface Src {
  type: SourceType
  authors: Contributor[]
  title: string
  container: string
  publisher: string
  place: string
  /** Four-digit year or "" (may be free text such as "in press"). */
  year: string
  /** 0-11 or null. */
  month: number | null
  day: number | null
  volume: string
  issue: string
  pages: string
  edition: string
  number: string
  degree: "phd" | "masters"
  doi: string
  url: string
  accessed: { year: string; month: number; day: number } | null
}

export interface FormatContext {
  /** Letter that separates works by the same author in the same year (2020a, 2020b). */
  suffix?: string
  /** Replace the author names with a dash because the previous entry has the same authors (MLA, Chicago). */
  repeatAuthor?: boolean
}

export interface InTextOptions {
  suffix?: string
  /** Reference number (IEEE). */
  number?: number
  /** Page or page range to include. */
  page?: string
}

export interface InText {
  /** e.g. (Smith & Lee, 2020), [3], or a Chicago short note. */
  parenthetical: Run[]
  /** e.g. Smith and Lee (2020). Not every style has one. */
  narrative?: Run[]
}

export interface StyleImpl {
  reference(s: Src, ctx: FormatContext): Run[]
  inText(s: Src, opts: InTextOptions): InText
}

export function prepare(c: Citation): Src {
  const f = c.fields
  const acc: DateParts = parseIso(f.accessed)
  const doi = normalizeDoi(f.doi) || squash(f.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
  return {
    type: c.type,
    authors: cleanAuthors(f.authors),
    title: stripEndPeriod(squash(f.title)),
    container: squash(f.container),
    publisher: squash(f.publisher),
    place: squash(f.place),
    year: squash(f.year),
    month: squash(f.year) ? monthIndex(f.month) : null,
    day: squash(f.year) && monthIndex(f.month) !== null ? dayNumber(f.day) : null,
    volume: squash(f.volume),
    issue: squash(f.issue),
    pages: squash(f.pages).replace(/^pp?\.\s*/i, ""),
    edition: squash(f.edition),
    number: squash(f.number).replace(/^(report\s+)?(no\.?|number)\s*/i, ""),
    degree: f.degree === "masters" ? "masters" : "phd",
    doi,
    url: squash(f.url),
    accessed: acc.year && acc.month && acc.day ? { year: acc.year, month: Number(acc.month) - 1, day: Number(acc.day) } : null,
  }
}

/** Single organisation author whose name matches `other` (publisher or site name). */
export function authorIs(s: Src, other: string): boolean {
  return s.authors.length === 1 && !!other && sortable(surname(s.authors[0])) === sortable(other)
}

export function sameAuthorList(a: Src, b: Src): boolean {
  return sameAuthors(a.authors, b.authors)
}

/** Types whose own title is italic (stand-alone works) in most styles. */
export function isStandalone(type: SourceType): boolean {
  return type === "book" || type === "report" || type === "thesis"
}

/** "p. 12" or "pp. 12–14". */
export function pageLocator(page: string | undefined, dash = "–"): string {
  const p = squash(page).replace(/^pp?\.\s*/i, "")
  if (!p) return ""
  const range = /[-–—,]/.test(p)
  return `${range ? "pp." : "p."} ${p.replace(/\s*(?:-{1,2}|–|—)\s*/g, dash)}`
}
