/**
 * Page-number helpers shared by the PDF tools. Pure functions, no DOM.
 */

/**
 * Parse "1-3, 4-8, 9-" into one group of pages per comma-separated part:
 * [[1,2,3], [4..8], [9..total]]. Groups keep the order they were typed in
 * and may overlap. Returns null when any part is not a valid range.
 */
export function parseRangeGroups(input: string, total: number): number[][] | null {
  const parts = input
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!parts.length || total < 1) return null
  const groups: number[][] = []
  for (const part of parts) {
    const m = part.match(/^(\d+)?\s*(-|–|—|to)?\s*(\d+)?$/i)
    if (!m || (!m[1] && !m[3])) return null
    const dash = !!m[2]
    if (!dash && m[1] && m[3]) return null
    const start = m[1] ? parseInt(m[1], 10) : 1
    const end = dash ? (m[3] ? parseInt(m[3], 10) : total) : start
    if (start < 1 || start > total || end < start) return null
    const group: number[] = []
    for (let p = start; p <= Math.min(end, total); p++) group.push(p)
    groups.push(group)
  }
  return groups
}

/** [1,2,3,5,7,8] -> "1-3, 5, 7-8". Input may be unsorted or repeat. */
export function compressRanges(pages: Iterable<number>): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  const out: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    out.push(i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`)
    i = j + 1
  }
  return out.join(", ")
}

/** Split a list into consecutive chunks of `size` (last one may be shorter). */
export function chunk<T>(items: T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size))
  const out: T[][] = []
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n))
  return out
}

/** True when the pages are consecutive and ascending (3,4,5). */
export function isContiguous(pages: number[]): boolean {
  return pages.every((p, i) => i === 0 || p === pages[i - 1] + 1)
}

/**
 * File name for a set of pages taken from `base`:
 * one page -> "base-page-3.pdf", a run -> "base-pages-3-7.pdf",
 * anything else -> "base-<fallback>.pdf".
 */
export function pagesFileName(base: string, pages: number[], fallback: string, ext = "pdf"): string {
  if (pages.length === 1) return `${base}-page-${pages[0]}.${ext}`
  if (pages.length > 1 && isContiguous(pages)) return `${base}-pages-${pages[0]}-${pages[pages.length - 1]}.${ext}`
  return `${base}-${fallback}.${ext}`
}

export type SplitMode = "extract" | "single" | "every" | "ranges"

export interface SplitPart {
  /** Original 1-based page numbers, in output order. */
  pages: number[]
  name: string
}

/**
 * Work out which output files a split produces. `kept` is every page that
 * hasn't been removed, in document order. Range numbers always refer to the
 * original page numbers shown on the thumbnails.
 */
export function planSplit(
  mode: SplitMode,
  opts: { base: string; kept: number[]; selected: Set<number>; everyN: number; groups: number[][] | null },
): SplitPart[] {
  const { base, kept } = opts
  const keptSet = new Set(kept)
  if (mode === "extract") {
    const pages = kept.filter((n) => opts.selected.has(n))
    return pages.length ? [{ pages, name: pagesFileName(base, pages, "extract") }] : []
  }
  if (mode === "single") return kept.map((n) => ({ pages: [n], name: `${base}-page-${n}.pdf` }))
  if (mode === "every") {
    if (!Number.isFinite(opts.everyN) || opts.everyN < 1) return []
    return chunk(kept, opts.everyN).map((pages, i) => ({ pages, name: pagesFileName(base, pages, `part-${i + 1}`) }))
  }
  if (!opts.groups) return []
  return opts.groups
    .map((g) => g.filter((n) => keptSet.has(n)))
    .filter((pages) => pages.length > 0)
    .map((pages, i) => ({ pages, name: pagesFileName(base, pages, `part-${i + 1}`) }))
}
