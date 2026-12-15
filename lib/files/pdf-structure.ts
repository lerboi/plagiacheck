/**
 * Rebuild readable document structure (headings, paragraphs, lists) from
 * the positioned text fragments pdf.js extracts. Pure functions with no
 * pdf.js import, so they can be unit-tested in Node.
 *
 * PDFs store text as positioned glyph runs, not paragraphs, so this is a
 * set of layout heuristics: fragments on one baseline form a line, lines
 * close together form a paragraph, larger or bold short lines become
 * headings, and bullet glyphs or "1." markers become list items.
 */

import { normalizeRuns, plainText, type Block, type Run } from "./doc-model"

export interface PdfTextItem {
  str: string
  /** Left edge of the fragment (PDF user space, origin bottom-left). */
  x: number
  /** Baseline. */
  y: number
  width: number
  /** Font size. */
  size: number
  bold: boolean
  italic: boolean
  hasEOL: boolean
}

export interface PdfPageText {
  width: number
  height: number
  items: PdfTextItem[]
  /** Images on the page, placed between the lines by their top edge (PDF y). */
  images?: { top: number; block: Block }[]
}

interface Line {
  y: number
  size: number
  x0: number
  x1: number
  runs: Run[]
}

const BULLET_RE = /^\s*([•◦▪▫‣∙●○■□►▸✓✔➢➤–—-]|\*|\(?\d{1,3}[.)])\s+/
const ORDERED_RE = /^\s*\(?\d{1,3}[.)]\s+/
const SENTENCE_END_RE = /[.!?:;"”'’)\]]\s*$/

function lineText(line: Line): string {
  return plainText(line.runs)
}

function isBoldLine(line: Line): boolean {
  return line.runs.some((r) => r.text.trim()) && line.runs.every((r) => !r.text.trim() || r.bold)
}

function buildLines(items: PdfTextItem[]): Line[] {
  const lines: Line[] = []
  let cur: Line | null = null
  const push = () => {
    if (cur && lineText(cur).trim()) {
      cur.runs = normalizeRuns(cur.runs)
      lines.push(cur)
    }
    cur = null
  }
  for (const it of items) {
    const size = it.size > 0 ? it.size : 10
    if (it.str) {
      const sameLine =
        cur !== null &&
        Math.abs(it.y - cur.y) <= Math.max(cur.size, size) * 0.45 &&
        it.x >= cur.x1 - Math.max(cur.size, size) * 0.6
      if (!sameLine) {
        push()
        if (!it.str.trim()) {
          if (it.hasEOL) push()
          continue
        }
        cur = { y: it.y, size, x0: it.x, x1: it.x + it.width, runs: [] }
      }
      const line = cur as Line
      const prevText = lineText(line)
      const gap = it.x - line.x1
      if (prevText && gap > size * 0.18 && !/\s$/.test(prevText) && !/^\s/.test(it.str)) {
        line.runs.push({ text: " " })
      }
      line.runs.push({ text: it.str, bold: it.bold || undefined, italic: it.italic || undefined })
      line.x1 = Math.max(line.x1, it.x + it.width)
      // Track the dominant size (superscripts shouldn't shrink the line).
      if (it.str.trim().length > 2) line.size = Math.max(line.size, size)
    }
    if (it.hasEOL) push()
  }
  push()
  return lines
}

function median(values: number[]): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))]
}

/** Most common font size, weighted by how much text uses it. */
function bodyFontSize(lines: Line[]): number {
  const weight = new Map<number, number>()
  for (const l of lines) {
    const key = Math.round(l.size * 2) / 2
    weight.set(key, (weight.get(key) ?? 0) + lineText(l).length)
  }
  let best = 10
  let bestW = -1
  for (const [size, w] of weight) {
    if (w > bestW) {
      best = size
      bestW = w
    }
  }
  return best
}

const normalizeForRepeat = (s: string) => s.trim().toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ")
const isPageNumber = (s: string) => /^(page\s*)?[-–]?\s*\d{1,4}\s*[-–]?(\s*(of|\/)\s*\d{1,4})?$/i.test(s.trim())

/**
 * Drop running headers/footers: page numbers, and lines that repeat at the
 * top or bottom of most pages.
 */
function stripRunningLines(pages: Line[][]): Line[][] {
  const counts = new Map<string, number>()
  if (pages.length >= 3) {
    for (const lines of pages) {
      const edge = new Set([...lines.slice(0, 2), ...lines.slice(-2)].map((l) => normalizeForRepeat(lineText(l))))
      for (const key of edge) counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5))
  return pages.map((lines) =>
    lines.filter((l, i) => {
      const atEdge = i < 2 || i >= lines.length - 2
      if (!atEdge) return true
      const text = lineText(l)
      if (isPageNumber(text)) return false
      return (counts.get(normalizeForRepeat(text)) ?? 0) < threshold
    }),
  )
}

interface Para {
  lines: Line[]
  runs: Run[]
}

function joinLineInto(para: Para, line: Line) {
  const prev = plainText(para.runs)
  const next = lineText(line)
  if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) {
    // Hyphenated word broken across lines: "docu-" + "ment" -> "document".
    const last = para.runs[para.runs.length - 1]
    last.text = last.text.replace(/-$/, "")
  } else if (prev && !/\s$/.test(prev)) {
    para.runs.push({ text: " " })
  }
  para.runs.push(...line.runs.map((r) => ({ ...r })))
  para.lines.push(line)
}

export function pdfPagesToBlocks(pages: PdfPageText[], opts: { pageBreaks?: boolean } = {}): Block[] {
  const pageLines = stripRunningLines(pages.map((p) => buildLines(p.items)))
  const all = pageLines.flat()
  if (!all.length) return []
  const body = bodyFontSize(all)

  const blocks: Block[] = []
  let carry: Para | null = null // paragraph that may continue on the next page

  const emit = (para: Para, leftMargin: number) => {
    const text = plainText(para.runs).trim()
    if (!text) return
    const size = median(para.lines.map((l) => l.size))
    const allBold = para.runs.every((r) => !r.text.trim() || r.bold)
    const runs = normalizeRuns(trimRuns(para.runs))
    const first = para.lines[0]
    if (BULLET_RE.test(text)) {
      const ordered = ORDERED_RE.test(text)
      const level = Math.max(0, Math.min(2, Math.round((first.x0 - leftMargin) / (body * 1.8))))
      blocks.push({ type: "list-item", ordered, level, runs: stripMarker(runs) })
      return
    }
    if (size >= body * 1.2 && text.length < 200) {
      const ratio = size / body
      const level: 1 | 2 | 3 = ratio >= 1.7 ? 1 : ratio >= 1.35 ? 2 : 3
      blocks.push({ type: "heading", level, runs: runs.map((r) => ({ ...r, bold: undefined })) })
      return
    }
    if (allBold && para.lines.length === 1 && text.length < 90 && !/[.,;]$/.test(text)) {
      blocks.push({ type: "heading", level: 3, runs: runs.map((r) => ({ ...r, bold: undefined })) })
      return
    }
    blocks.push({ type: "paragraph", runs })
  }

  pageLines.forEach((lines, pageIndex) => {
    const images = [...(pages[pageIndex].images ?? [])].sort((a, b) => b.top - a.top)
    if (!lines.length) {
      if (images.length) {
        if (carry) emit(carry, 0)
        carry = null
        if (pageIndex > 0 && opts.pageBreaks && blocks.length) blocks.push({ type: "page-break" })
        for (const img of images) blocks.push(img.block)
      }
      return
    }
    const bodyLines = lines.filter((l) => Math.abs(l.size - body) < 1)
    const ref = bodyLines.length ? bodyLines : lines
    const leftMargin = percentile(ref.map((l) => l.x0), 10)
    const rightEdge = percentile(ref.map((l) => l.x1), 90)
    const gaps: number[] = []
    for (let i = 1; i < lines.length; i++) {
      const g = lines[i - 1].y - lines[i].y
      if (g > body * 0.8 && g < body * 3) gaps.push(g)
    }
    const lineGap = median(gaps) || body * 1.3

    let para: Para | null = null
    if (carry && !opts.pageBreaks) {
      const firstText = lineText(lines[0])
      const continues =
        !SENTENCE_END_RE.test(plainText(carry.runs)) &&
        /^[a-z(]/.test(firstText.trim()) &&
        Math.abs(lines[0].size - carry.lines[0].size) < 1
      if (continues) para = carry
      else emit(carry, leftMargin)
    } else if (carry) {
      emit(carry, leftMargin)
    }
    carry = null
    if (pageIndex > 0 && opts.pageBreaks && blocks.length) blocks.push({ type: "page-break" })

    let nextImage = 0
    lines.forEach((line) => {
      // Images whose top is above this line come before it.
      while (nextImage < images.length && images[nextImage].top > line.y + line.size * 0.5) {
        if (para) emit(para, leftMargin)
        para = null
        blocks.push(images[nextImage++].block)
      }
      if (!para) {
        para = { lines: [line], runs: line.runs.map((r) => ({ ...r })) }
        return
      }
      const prev: Line = para.lines[para.lines.length - 1]
      const prevText = lineText(prev)
      const text = lineText(line)
      const gap = prev.y - line.y
      const sizeChanged = Math.abs(line.size - prev.size) > 1
      const bigGap = gap > lineGap * 1.45 || gap < -body // jumped up: new column
      const bullet = BULLET_RE.test(text)
      const prevShortEnd = prev.x1 < rightEdge - body * 3 && SENTENCE_END_RE.test(prevText)
      const indented = line.x0 > leftMargin + body * 1.2 && line.x0 > prev.x0 + body * 0.8
      const inList = BULLET_RE.test(lineText(para.lines[0]))
      // A short all-bold first line followed by regular text is a run-in
      // heading ("Methods" then the paragraph), not one paragraph.
      const boldLead = para.lines.length === 1 && isBoldLine(prev) && !isBoldLine(line) && prevText.length < 90
      if (sizeChanged || bigGap || bullet || prevShortEnd || (indented && !inList) || boldLead) {
        emit(para, leftMargin)
        para = { lines: [line], runs: line.runs.map((r) => ({ ...r })) }
      } else {
        joinLineInto(para, line)
      }
    })
    if (nextImage < images.length) {
      if (para) emit(para, leftMargin)
      para = null
      while (nextImage < images.length) blocks.push(images[nextImage++].block)
    }
    carry = para
  })
  if (carry) emit(carry, 0)
  return blocks
}

function trimRuns(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r }))
  while (out.length && !out[0].text.trim()) out.shift()
  while (out.length && !out[out.length - 1].text.trim()) out.pop()
  if (out.length) {
    out[0].text = out[0].text.replace(/^\s+/, "")
    out[out.length - 1].text = out[out.length - 1].text.replace(/\s+$/, "")
  }
  return out
}

function stripMarker(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r }))
  if (out.length) out[0].text = out[0].text.replace(BULLET_RE, "")
  if (out.length && !out[0].text) out.shift()
  return out
}

/** Plain text with blank lines between blocks; list items keep a marker. */
export function blocksToPlainText(blocks: Block[]): string {
  const parts: string[] = []
  let n = 0
  for (const b of blocks) {
    if (b.type === "list-item") {
      n = b.ordered ? n + 1 : 0
      parts.push(`${"  ".repeat(b.level)}${b.ordered ? `${n}.` : "•"} ${plainText(b.runs)}`)
      continue
    }
    n = 0
    if (b.type === "heading" || b.type === "paragraph") parts.push(plainText(b.runs))
    else if (b.type === "table") parts.push(b.rows.map((row) => row.map((c) => plainText(c)).join("\t")).join("\n"))
  }
  // Keep consecutive list items together, separate everything else.
  return parts.join("\n\n").replace(/\n\n(?=\s*(•|\d+\.) )/g, "\n")
}
