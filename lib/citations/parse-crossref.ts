/**
 * Map a Crossref /works/<doi> response to citation fields.
 */
import { stripTags } from "./markup"
import { parseName } from "./names"
import type { CitationFields, Contributor, LookupResult, SourceType } from "./types"

type Json = Record<string, unknown>

const asObj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null)
const asStr = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
const first = (v: unknown): string => (Array.isArray(v) ? asStr(v.find((x) => asStr(x).trim())) : asStr(v))

const TYPE_MAP: Record<string, SourceType> = {
  "journal-article": "journal",
  "proceedings-article": "journal",
  "journal-issue": "journal",
  book: "book",
  monograph: "book",
  "edited-book": "book",
  "reference-book": "book",
  "book-set": "book",
  "book-series": "book",
  "book-chapter": "book",
  "book-section": "book",
  "book-part": "book",
  "reference-entry": "book",
  report: "report",
  "report-component": "report",
  "report-series": "report",
  standard: "report",
  dataset: "report",
  "posted-content": "report",
  dissertation: "thesis",
}

const CHAPTER_TYPES = new Set(["book-chapter", "book-section", "book-part", "reference-entry"])

function dateParts(msg: Json): { year?: string; month?: string; day?: string } {
  for (const key of ["published-print", "published-online", "published", "issued", "created"]) {
    const parts = asObj(msg[key])?.["date-parts"]
    const row = Array.isArray(parts) && Array.isArray(parts[0]) ? (parts[0] as unknown[]) : null
    const y = row ? asStr(row[0]) : ""
    if (/^\d{4}$/.test(y)) {
      const m = row && row[1] ? String(row[1]) : ""
      const d = row && row[2] ? String(row[2]) : ""
      return { year: y, month: m || undefined, day: m && d ? d : undefined }
    }
  }
  return {}
}

function people(list: unknown): Contributor[] {
  if (!Array.isArray(list)) return []
  const out: Contributor[] = []
  for (const raw of list.slice(0, 200)) {
    const a = asObj(raw)
    if (!a) continue
    const family = stripTags(asStr(a.family))
    const given = stripTags(asStr(a.given))
    const name = stripTags(asStr(a.name))
    if (family) out.push({ kind: "person", given, family })
    else if (name) out.push(parseName(name) ?? { kind: "org", name })
  }
  return out
}

export interface CrossrefParsed extends LookupResult {
  /** Set when a chapter was cited as its whole book. */
  note?: string
}

export function fromCrossref(json: unknown): CrossrefParsed | null {
  const root = asObj(json)
  const msg = asObj(root?.message) ?? root
  if (!msg) return null
  const crType = asStr(msg.type)
  const type: SourceType = TYPE_MAP[crType] ?? (first(msg["container-title"]) ? "journal" : "report")

  let title = stripTags(first(msg.title))
  const subtitle = stripTags(first(msg.subtitle))
  if (subtitle && !title.toLowerCase().includes(subtitle.toLowerCase())) title = `${title}: ${subtitle}`
  let container = stripTags(first(msg["container-title"]))
  let note: string | undefined

  if (CHAPTER_TYPES.has(crType) && container) {
    // The form has no chapter type; cite the book that contains it.
    note = `This DOI is a chapter ("${title}"). It has been filled in as the whole book; edit it if you need the chapter.`
    title = container
    container = ""
  }

  const fields: CitationFields = { authors: people(msg.author) }
  fields.title = title || undefined
  const pub = stripTags(asStr(msg.publisher))
  const institution = Array.isArray(msg.institution) ? stripTags(asStr(asObj(msg.institution[0])?.name)) : ""

  if (type === "journal") {
    fields.container = container || undefined
    fields.volume = asStr(msg.volume) || undefined
    fields.issue = asStr(msg.issue) || asStr(asObj(msg["journal-issue"])?.issue) || undefined
    fields.pages = asStr(msg.page) || asStr(msg["article-number"]) || undefined
  } else if (type === "book") {
    fields.publisher = pub || undefined
    fields.place = asStr(msg["publisher-location"]) || undefined
    fields.edition = asStr(msg["edition-number"]) || undefined
  } else if (type === "report") {
    fields.publisher = institution || pub || stripTags(asStr(msg["group-title"])) || undefined
    fields.number = asStr(msg.number) || undefined
    if (crType === "posted-content" && container) fields.publisher = fields.publisher ?? container
  } else if (type === "thesis") {
    fields.publisher = institution || pub || undefined
    const degree = first(msg.degree)
    fields.degree = /master|m\.?a\.?|m\.?sc?|mphil/i.test(degree) ? "masters" : "phd"
  }

  Object.assign(fields, dateParts(msg))
  const doi = asStr(msg.DOI)
  if (doi) fields.doi = doi
  else if (asStr(msg.URL)) fields.url = asStr(msg.URL)

  if (!fields.title && !fields.authors.length) return null
  return { type, fields, note }
}
