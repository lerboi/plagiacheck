/**
 * Public entry points of the citation engine: format one reference, format
 * a whole bibliography (sorted, numbered, disambiguated), and in-text forms.
 */
import { authorKey, sameAuthors, sortable } from "./names"
import { prepare, type FormatContext, type InText, type InTextOptions, type Src, type StyleImpl } from "./src"
import { apa } from "./styles/apa"
import { chicagoAuthorDate, chicagoNotes } from "./styles/chicago"
import { harvard } from "./styles/harvard"
import { ieee } from "./styles/ieee"
import { mla } from "./styles/mla"
import { runsToHtml, runsToText, squash } from "./text"
import type { Citation, Run, SourceType, StyleId } from "./types"

export interface StyleMeta {
  id: StyleId
  /** Full name for menus. */
  label: string
  /** Heading of the list in this style. */
  listTitle: string
  numbered: boolean
  /** What the in-text form is called. */
  inTextLabel: string
  /** Author-date styles add a, b, c to same-author same-year works. */
  authorDate: boolean
}

export const STYLES: StyleMeta[] = [
  { id: "apa", label: "APA 7th edition", listTitle: "References", numbered: false, inTextLabel: "In-text", authorDate: true },
  { id: "mla", label: "MLA 9th edition", listTitle: "Works Cited", numbered: false, inTextLabel: "In-text", authorDate: false },
  { id: "chicago-nb", label: "Chicago 17th, notes and bibliography", listTitle: "Bibliography", numbered: false, inTextLabel: "Short note", authorDate: false },
  { id: "chicago-ad", label: "Chicago 17th, author-date", listTitle: "References", numbered: false, inTextLabel: "In-text", authorDate: true },
  { id: "harvard", label: "Harvard (Cite Them Right)", listTitle: "Reference list", numbered: false, inTextLabel: "In-text", authorDate: true },
  { id: "ieee", label: "IEEE", listTitle: "References", numbered: true, inTextLabel: "In-text", authorDate: false },
]

export function styleMeta(id: StyleId): StyleMeta {
  return STYLES.find((s) => s.id === id) ?? STYLES[0]
}

const IMPL: Record<StyleId, StyleImpl> = {
  apa,
  mla,
  "chicago-nb": chicagoNotes,
  "chicago-ad": chicagoAuthorDate,
  harvard,
  ieee,
}

export function formatReference(c: Citation, style: StyleId, ctx: FormatContext = {}): Run[] {
  return IMPL[style].reference(prepare(c), ctx)
}

export function formatInText(c: Citation, style: StyleId, opts: InTextOptions = {}): InText {
  return IMPL[style].inText(prepare(c), opts)
}

export interface FormattedEntry {
  id: string
  citation: Citation
  runs: Run[]
  text: string
  html: string
  inText: InText
  /** 1-based number for numbered styles. */
  number?: number
  /** Same-author same-year letter, if any. */
  suffix?: string
}

const SEP = "\u0001"

function sortKey(s: Src, style: StyleId): string[] {
  const who = s.authors.length ? authorKey(s.authors).split("|").join(SEP) : sortable(s.title)
  const year = /^\d{4}/.test(s.year) ? s.year : s.year ? `9999${sortable(s.year)}` : "0000"
  const title = sortable(s.title)
  // MLA and Chicago notes sort same-author works by title; author-date styles by year.
  if (style === "mla" || style === "chicago-nb") return [who, title, year]
  return [who, year, title]
}

function compareKeys(a: string[], b: string[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return 0
}

/** Sort a list the way the style orders its reference list (IEEE keeps the given order). */
export function sortForStyle(items: Citation[], style: StyleId): Citation[] {
  if (styleMeta(style).numbered) return [...items]
  const keyed = items.map((c, i) => ({ c, i, key: sortKey(prepare(c), style) }))
  keyed.sort((x, y) => compareKeys(x.key, y.key) || x.i - y.i)
  return keyed.map((k) => k.c)
}

/** Format the whole list: sorted, numbered for IEEE, 2020a/2020b for author-date styles, dashes for repeated authors. */
export function formatBibliography(items: Citation[], style: StyleId): FormattedEntry[] {
  const meta = styleMeta(style)
  const sorted = sortForStyle(items, style)
  const srcs = sorted.map(prepare)

  const suffixes = new Map<number, string>()
  if (meta.authorDate) {
    const groups = new Map<string, number[]>()
    srcs.forEach((s, i) => {
      if (!s.authors.length) return
      const key = `${authorKey(s.authors)}${SEP}${s.year || "nd"}`
      const g = groups.get(key) ?? []
      g.push(i)
      groups.set(key, g)
    })
    for (const g of groups.values()) {
      if (g.length < 2) continue
      // Within the group the list is already in title order.
      const byTitle = [...g].sort((a, b) => (sortable(srcs[a].title) < sortable(srcs[b].title) ? -1 : 1))
      byTitle.forEach((idx, n) => suffixes.set(idx, String.fromCharCode(97 + (n % 26))))
    }
  }

  const dashes = style === "mla" || style === "chicago-nb" || style === "chicago-ad"
  return sorted.map((c, i) => {
    const s = srcs[i]
    const ctx: FormatContext = {
      suffix: suffixes.get(i),
      repeatAuthor: dashes && i > 0 && sameAuthors(srcs[i - 1].authors, s.authors),
    }
    const impl = IMPL[style]
    const runs = impl.reference(s, ctx)
    const number = meta.numbered ? i + 1 : undefined
    return {
      id: c.id,
      citation: c,
      runs,
      text: runsToText(runs),
      html: runsToHtml(runs),
      inText: impl.inText(s, { suffix: ctx.suffix, number }),
      number,
      suffix: ctx.suffix,
    }
  })
}

/** Plain-text list with a heading, as used for .txt downloads and "Copy all". */
export function bibliographyText(entries: FormattedEntry[], style: StyleId, withTitle = true): string {
  const meta = styleMeta(style)
  const lines = entries.map((e) => (e.number ? `[${e.number}] ${e.text}` : e.text))
  return (withTitle ? `${meta.listTitle}\n\n` : "") + lines.join("\n\n")
}

/** HTML list for rich-text clipboard: hanging indents and italics survive pasting into Word or Docs. */
export function bibliographyHtml(entries: FormattedEntry[], style: StyleId, withTitle = true): string {
  const meta = styleMeta(style)
  const font = "font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:2"
  const paras = entries.map((e) =>
    e.number
      ? `<p style="${font};margin:0;padding-left:0.5in;text-indent:-0.5in">[${e.number}]&nbsp;${e.html}</p>`
      : `<p style="${font};margin:0;padding-left:0.5in;text-indent:-0.5in">${e.html}</p>`,
  )
  const heading = withTitle
    ? `<p style="${font};margin:0;text-align:center;${style === "apa" ? "font-weight:bold;" : ""}">${meta.listTitle}</p>`
    : ""
  return `<div>${heading}${paras.join("")}</div>`
}

// ---------------------------------------------------------------------------
// Completeness hints for the form
// ---------------------------------------------------------------------------

type Need = "authors" | "title" | "container" | "publisher" | "date" | "year" | "url" | "volume" | "pages"

const NEEDS: Record<SourceType, Need[]> = {
  website: ["title", "container", "date", "url"],
  book: ["authors", "title", "publisher", "year"],
  journal: ["authors", "title", "container", "year", "volume", "pages"],
  newspaper: ["authors", "title", "container", "date"],
  video: ["authors", "title", "container", "date", "url"],
  report: ["authors", "title", "publisher", "year"],
  thesis: ["authors", "title", "publisher", "year"],
}

const NEED_LABEL: Record<SourceType, Partial<Record<Need, string>>> = {
  website: { container: "website name", date: "date" },
  book: {},
  journal: { container: "journal" },
  newspaper: { container: "publication", date: "date" },
  video: { authors: "channel", container: "platform", date: "date" },
  report: { publisher: "publisher" },
  thesis: { publisher: "university" },
}

/** Fields a complete citation of this type usually has but this one lacks. */
export function missingFields(c: Citation): string[] {
  const s = prepare(c)
  const out: string[] = []
  for (const need of NEEDS[c.type]) {
    let missing = false
    switch (need) {
      case "authors":
        missing = !s.authors.length
        break
      case "date":
      case "year":
        missing = !s.year
        break
      case "url":
        missing = !s.url && !s.doi
        break
      case "pages":
        missing = !s.pages
        break
      default:
        missing = !squash(s[need])
    }
    if (missing) out.push(NEED_LABEL[c.type][need] ?? (need === "authors" ? "author" : need))
  }
  return out
}
