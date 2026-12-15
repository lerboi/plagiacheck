/**
 * Map Open Library book records to citation fields. Two shapes are
 * supported: the Books API (`/api/books?jscmd=data`) and the edition JSON
 * (`/isbn/<isbn>.json`), whose authors are references resolved separately.
 */
import { stripTags } from "./markup"
import { parseNames } from "./names"
import { parseLooseDate } from "./text"
import type { CitationFields, LookupResult } from "./types"

type Json = Record<string, unknown>

const asObj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null)
const asStr = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")

function titleWithSubtitle(title: string, subtitle: string): string {
  const t = stripTags(title)
  const s = stripTags(subtitle)
  return s && !t.toLowerCase().includes(s.toLowerCase()) ? `${t}: ${s}` : t
}

/** "2nd ed." / "Second edition" / "2nd" -> "2"; anything else kept as typed. */
export function editionFromText(raw: string): string {
  const s = raw.trim()
  if (!s) return ""
  const m = /^(\d+)(?:st|nd|rd|th)?\b/i.exec(s)
  if (m) return m[1]
  const words = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]
  const w = words.indexOf(s.toLowerCase().split(/\s/)[0])
  if (w >= 0) return String(w + 1)
  return s.replace(/\s*edition\.?$/i, "").replace(/\s*ed\.?$/i, "")
}

function bookFields(parts: {
  title: string
  subtitle?: string
  authors: string[]
  publisher?: string
  place?: string
  date?: string
  edition?: string
}): LookupResult | null {
  const title = titleWithSubtitle(parts.title, parts.subtitle ?? "")
  if (!title) return null
  const fields: CitationFields = { authors: parseNames(parts.authors) }
  fields.title = title
  if (parts.publisher) fields.publisher = stripTags(parts.publisher)
  if (parts.place) fields.place = stripTags(parts.place).replace(/^\[|\]$/g, "")
  const d = parseLooseDate(parts.date)
  if (d.year) fields.year = d.year
  const ed = editionFromText(parts.edition ?? "")
  if (ed && ed !== "1") fields.edition = ed
  return { type: "book", fields }
}

/** Books API response: { "ISBN:978...": { title, authors: [{ name }], publishers: [{ name }], ... } }. */
export function fromOpenLibraryData(json: unknown, isbn?: string): LookupResult | null {
  const root = asObj(json)
  if (!root) return null
  const rec = asObj((isbn && root[`ISBN:${isbn}`]) || Object.values(root)[0])
  if (!rec) return null
  const names = Array.isArray(rec.authors) ? rec.authors.map((a) => asStr(asObj(a)?.name)).filter(Boolean) : []
  const pub = Array.isArray(rec.publishers) ? asStr(asObj(rec.publishers[0])?.name) : ""
  const place = Array.isArray(rec.publish_places) ? asStr(asObj(rec.publish_places[0])?.name) : ""
  return bookFields({
    title: asStr(rec.title),
    subtitle: asStr(rec.subtitle),
    authors: names,
    publisher: pub,
    place,
    date: asStr(rec.publish_date),
    edition: asStr(rec.edition_name),
  })
}

/** Author references ("/authors/OL123A") from an edition or work record. */
export function openLibraryAuthorKeys(json: unknown, max = 6): string[] {
  const rec = asObj(json)
  if (!rec || !Array.isArray(rec.authors)) return []
  const keys: string[] = []
  for (const a of rec.authors) {
    const o = asObj(a)
    const key = asStr(o?.key) || asStr(asObj(o?.author)?.key)
    if (/^\/authors\/OL\d+A$/.test(key)) keys.push(key)
    if (keys.length >= max) break
  }
  return keys
}

/** Work references ("/works/OL123W") from an edition record. */
export function openLibraryWorkKey(json: unknown): string | null {
  const rec = asObj(json)
  const works = rec && Array.isArray(rec.works) ? rec.works : []
  const key = asStr(asObj(works[0])?.key)
  return /^\/works\/OL\d+W$/.test(key) ? key : null
}

/** Edition record from /isbn/<isbn>.json plus resolved author names. */
export function fromOpenLibraryEdition(json: unknown, authorNames: string[]): LookupResult | null {
  const rec = asObj(json)
  if (!rec) return null
  const publishers = Array.isArray(rec.publishers) ? rec.publishers.map(asStr).filter(Boolean) : []
  const places = Array.isArray(rec.publish_places) ? rec.publish_places.map(asStr).filter(Boolean) : []
  // Fall back to the "by" statement when author records are missing.
  const by = asStr(rec.by_statement).replace(/^by\s+/i, "").replace(/[.;]\s*$/, "")
  return bookFields({
    title: asStr(rec.title),
    subtitle: asStr(rec.subtitle),
    authors: authorNames.length ? authorNames : by ? by.split(/\s*(?:,|;|\band\b|&)\s*/) : [],
    publisher: publishers[0],
    place: places[0],
    date: asStr(rec.publish_date),
    edition: asStr(rec.edition_name),
  })
}

export function openLibraryAuthorName(json: unknown): string {
  const rec = asObj(json)
  return rec ? stripTags(asStr(rec.personal_name) || asStr(rec.name)) : ""
}
