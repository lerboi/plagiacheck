/**
 * Which form fields each source type shows, with labels and hints.
 */
import type { CitationFields, SourceType } from "./types"

export type FieldKey = Exclude<keyof CitationFields, "authors" | "month" | "day" | "degree"> | "date" | "degree"

export interface FieldSpec {
  key: FieldKey
  label: string
  placeholder?: string
  hint?: string
  /** Grid span on wide screens (of 6). */
  span?: 2 | 3 | 4 | 6
}

export const SOURCE_TYPES: { value: SourceType; label: string; authorLabel: string }[] = [
  { value: "website", label: "Website", authorLabel: "Author" },
  { value: "journal", label: "Journal", authorLabel: "Author" },
  { value: "book", label: "Book", authorLabel: "Author" },
  { value: "newspaper", label: "News / magazine", authorLabel: "Author" },
  { value: "video", label: "Video", authorLabel: "Channel or creator" },
  { value: "report", label: "Report", authorLabel: "Author" },
  { value: "thesis", label: "Thesis", authorLabel: "Author" },
]

export const FIELDS: Record<SourceType, FieldSpec[]> = {
  website: [
    { key: "title", label: "Page title", span: 6 },
    { key: "container", label: "Website name", placeholder: "e.g. BBC News", span: 3 },
    { key: "publisher", label: "Publisher", hint: "Only if different from the website", span: 3 },
    { key: "date", label: "Published", span: 6 },
    { key: "url", label: "URL", placeholder: "https://", span: 6 },
  ],
  journal: [
    { key: "title", label: "Article title", span: 6 },
    { key: "container", label: "Journal", span: 6 },
    { key: "volume", label: "Volume", span: 2 },
    { key: "issue", label: "Issue", span: 2 },
    { key: "pages", label: "Pages", placeholder: "45-67", span: 2 },
    { key: "date", label: "Published", span: 6 },
    { key: "doi", label: "DOI", placeholder: "10.xxxx/xxxxx", span: 3 },
    { key: "url", label: "URL", hint: "If there's no DOI", span: 3 },
  ],
  book: [
    { key: "title", label: "Book title", span: 6 },
    { key: "edition", label: "Edition", placeholder: "e.g. 2", span: 2 },
    { key: "publisher", label: "Publisher", span: 2 },
    { key: "place", label: "City", hint: "Chicago, Harvard and IEEE", span: 2 },
    { key: "date", label: "Year", span: 6 },
    { key: "doi", label: "DOI", span: 3 },
    { key: "url", label: "URL", hint: "For e-books without a DOI", span: 3 },
  ],
  newspaper: [
    { key: "title", label: "Article title", span: 6 },
    { key: "container", label: "Newspaper or magazine", span: 3 },
    { key: "pages", label: "Pages", placeholder: "A1", span: 3 },
    { key: "date", label: "Published", span: 6 },
    { key: "url", label: "URL", span: 6 },
  ],
  video: [
    { key: "title", label: "Video title", span: 6 },
    { key: "container", label: "Platform", placeholder: "YouTube", span: 6 },
    { key: "date", label: "Uploaded", span: 6 },
    { key: "url", label: "URL", span: 6 },
  ],
  report: [
    { key: "title", label: "Report title", span: 6 },
    { key: "number", label: "Report number", span: 2 },
    { key: "publisher", label: "Publisher", hint: "Organisation that issued it", span: 2 },
    { key: "place", label: "City", span: 2 },
    { key: "date", label: "Year", span: 6 },
    { key: "url", label: "URL", span: 3 },
    { key: "doi", label: "DOI", span: 3 },
  ],
  thesis: [
    { key: "title", label: "Thesis title", span: 6 },
    { key: "degree", label: "Degree", span: 2 },
    { key: "publisher", label: "University", span: 4 },
    { key: "container", label: "Database or archive", placeholder: "e.g. ProQuest Dissertations & Theses", span: 6 },
    { key: "date", label: "Year", span: 6 },
    { key: "url", label: "URL", span: 6 },
  ],
}

/** Types whose date field takes month and day as well as the year. */
export const FULL_DATE: Record<SourceType, "full" | "month" | "year"> = {
  website: "full",
  newspaper: "full",
  video: "full",
  journal: "month",
  book: "year",
  report: "year",
  thesis: "year",
}
