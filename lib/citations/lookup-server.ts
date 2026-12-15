/**
 * Server-only lookups behind /api/citation-lookup: Crossref for DOIs, Open
 * Library for ISBNs, and the page itself for URLs. Only the identifier the
 * user pasted is sent upstream; no user data.
 */
import { isbn10to13 } from "./identifiers"
import { fromCrossref } from "./parse-crossref"
import { parseHtmlMetadata } from "./parse-html"
import {
  fromOpenLibraryData,
  fromOpenLibraryEdition,
  openLibraryAuthorKeys,
  openLibraryAuthorName,
  openLibraryWorkKey,
} from "./parse-openlibrary"
import { SafeFetchError, safeFetch } from "./safe-fetch"
import type { LookupResult } from "./types"

const UA = "Plagiacheck citation lookup/1.0"
const TIMEOUT_MS = 6000

export class LookupFailure extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "LookupFailure"
    this.status = status
  }
}

export interface LookupOutcome {
  result: LookupResult
  note?: string
}

/** GET JSON from a fixed, trusted API host with a deadline. Returns null on 404. */
async function getJson(url: string, deadline: AbortSignal): Promise<unknown | null> {
  let res: Response
  try {
    res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: deadline, cache: "no-store" })
  } catch {
    if (deadline.aborted) throw new LookupFailure(504, "The lookup service took too long to respond. Try again or fill in the form.")
    throw new LookupFailure(502, "The lookup service couldn't be reached. Try again or fill in the form.")
  }
  if (res.status === 404) return null
  if (!res.ok) throw new LookupFailure(502, `The lookup service answered with an error (${res.status}). Try again later.`)
  try {
    return await res.json()
  } catch {
    throw new LookupFailure(502, "The lookup service sent something unexpected.")
  }
}

function deadline(ms = TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(ms)
}

export async function lookupDoi(doi: string): Promise<LookupOutcome> {
  const json = await getJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, deadline())
  if (!json) throw new LookupFailure(404, "No record was found for that DOI. Check it, or fill in the form.")
  const parsed = fromCrossref(json)
  if (!parsed) throw new LookupFailure(404, "That DOI's record has no usable details.")
  const { note, ...result } = parsed
  if (!result.fields.doi) result.fields.doi = doi
  return { result, note }
}

export async function lookupIsbn(isbn: string): Promise<LookupOutcome> {
  const signal = deadline()
  const isbn13 = isbn.length === 10 ? isbn10to13(isbn) : isbn
  const data = await getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, signal)
  const fromData = data ? fromOpenLibraryData(data, isbn) : null
  if (fromData?.fields.title && fromData.fields.authors.length) return { result: fromData }

  // Fallback: the edition record, with author records resolved by key.
  const edition = await getJson(`https://openlibrary.org/isbn/${isbn13}.json`, signal)
  if (!edition) {
    if (fromData) return { result: fromData }
    throw new LookupFailure(404, "No book was found for that ISBN. Check it, or fill in the form.")
  }
  let keys = openLibraryAuthorKeys(edition)
  if (!keys.length) {
    const work = openLibraryWorkKey(edition)
    if (work) {
      const workJson = await getJson(`https://openlibrary.org${work}.json`, signal).catch(() => null)
      keys = openLibraryAuthorKeys(workJson)
    }
  }
  const names = (
    await Promise.all(keys.map((k) => getJson(`https://openlibrary.org${k}.json`, signal).then(openLibraryAuthorName).catch(() => "")))
  ).filter(Boolean)
  const fromEdition = fromOpenLibraryEdition(edition, names)
  const result = fromEdition ?? fromData
  if (!result) throw new LookupFailure(404, "No book was found for that ISBN. Check it, or fill in the form.")
  // Prefer the Books API values where the edition record is missing them.
  if (fromData && fromEdition) {
    for (const key of ["publisher", "place", "year"] as const) {
      if (!fromEdition.fields[key] && fromData.fields[key]) fromEdition.fields[key] = fromData.fields[key]
    }
  }
  return { result }
}

export async function lookupUrl(url: string): Promise<LookupOutcome> {
  let page
  try {
    page = await safeFetch(url, { accept: "html", timeoutMs: TIMEOUT_MS, maxBytes: 1_500_000, maxRedirects: 3 })
  } catch (err) {
    if (err instanceof SafeFetchError) {
      const status = err.code === "blocked" ? 400 : err.code === "type" ? 422 : err.code === "timeout" ? 504 : err.code === "not-found" ? 404 : 502
      throw new LookupFailure(status, err.message)
    }
    throw new LookupFailure(502, "We couldn't read that page.")
  }
  const parsed = parseHtmlMetadata(page.body, page.url)
  const { doi, ...result } = parsed

  // Scholarly pages often carry a DOI; Crossref has cleaner author and journal data.
  if (doi && (result.type === "journal" || result.type === "report" || result.type === "book")) {
    try {
      const fromDoi = await lookupDoi(doi)
      const merged: LookupResult = {
        type: fromDoi.result.type,
        fields: { ...result.fields, ...stripEmpty(fromDoi.result.fields) },
      }
      if (!merged.fields.authors.length) merged.fields.authors = result.fields.authors
      return { result: merged, note: fromDoi.note }
    } catch {
      // Keep the page data.
    }
  }
  if (!result.fields.title) {
    return { result, note: "That page has no title in its metadata. Fill in the missing details." }
  }
  return { result }
}

function stripEmpty<T extends object>(o: T): Partial<T> {
  const out: Partial<T> = {}
  for (const [k, v] of Object.entries(o) as [keyof T, T[keyof T]][]) {
    if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) continue
    out[k] = v
  }
  return out
}
