/**
 * Shared types for the citation generator. Everything in lib/citations is
 * plain TypeScript with no framework or path-alias imports, so the
 * formatting engine can be unit-tested directly in Node.
 */

export type SourceType = "website" | "book" | "journal" | "newspaper" | "video" | "report" | "thesis"

export type StyleId = "apa" | "mla" | "chicago-nb" | "chicago-ad" | "harvard" | "ieee"

export interface Contributor {
  /** People are split into given and family names; organisations use `name`. */
  kind: "person" | "org"
  /** First and middle names, e.g. "Mary Ann". */
  given?: string
  /** Last name, including particles such as "van" or "de". */
  family?: string
  /** Organisation name. */
  name?: string
}

export interface CitationFields {
  authors: Contributor[]
  title?: string
  /** Website name, journal, newspaper or magazine, video platform, or the database a thesis is held in. */
  container?: string
  /** Book publisher, website owner, report publisher, or the university for a thesis. */
  publisher?: string
  /** Place of publication (used by Chicago, Harvard and IEEE). */
  place?: string
  year?: string
  /** 1-12 as a string, or empty. */
  month?: string
  day?: string
  volume?: string
  issue?: string
  pages?: string
  edition?: string
  /** Report number. */
  number?: string
  /** Thesis level. */
  degree?: "phd" | "masters"
  /** Bare DOI, e.g. "10.1000/xyz123". */
  doi?: string
  url?: string
  /** Access date as YYYY-MM-DD. */
  accessed?: string
}

export interface Citation {
  id: string
  type: SourceType
  fields: CitationFields
  createdAt: number
}

/** A piece of formatted text. Italic runs become <i> in HTML and italics in Word. */
export interface Run {
  text: string
  italic?: boolean
}

export interface LookupResult {
  type: SourceType
  fields: CitationFields
}
