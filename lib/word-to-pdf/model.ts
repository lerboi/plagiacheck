/**
 * Layout model for Word to PDF. Richer than lib/files/doc-model (six heading
 * levels, nested lists, merged table cells, paragraph formatting read from
 * the .docx) because the PDF has to look like the document, not just carry
 * its text. Everything here is plain data so it can be built in the browser
 * and tested in Node.
 */

export type Align = "left" | "center" | "right" | "justify"

/** Inline text with formatting. Sizes are in points. */
export interface Span {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  script?: "super" | "sub"
  /** External target (http, https, mailto). Drawn as a link and made clickable. */
  href?: string
  /** Explicit size for this run; otherwise the paragraph size applies. */
  size?: number
}

/**
 * Paragraph formatting as Word resolved it (style chain plus direct
 * formatting). Every field is optional: anything missing falls back to the
 * layout engine's defaults, which is also how .txt and .md input is styled.
 */
export interface ParaProps {
  align?: Align
  /** Left / right indent in points. */
  left?: number
  right?: number
  /** First-line indent in points; negative for a hanging indent. */
  firstLine?: number
  /** Space before / after in points. */
  before?: number
  after?: number
  /** Line spacing: a multiple of single spacing, or an exact / minimum height in points. */
  lineMultiple?: number
  lineExact?: number
  lineAtLeast?: number
  size?: number
  bold?: boolean
  italic?: boolean
  /** Hex colour without '#', e.g. "2F5496". */
  color?: string
  caps?: boolean
  keepNext?: boolean
  breakBefore?: boolean
  /** A section break that starts a new page follows this paragraph. */
  breakAfter?: boolean
  /** Word's "don't add space between paragraphs of the same style". */
  contextual?: boolean
  styleId?: string
  /** The paragraph's style was found in the document, so missing bold/italic mean "off". */
  styled?: boolean
  /** List label Word would show ("1.", "a)", "•"), when numbering could be resolved. */
  label?: string
}

export interface ParagraphBlock {
  kind: "paragraph"
  /** 1-6 for headings. */
  heading?: number
  spans: Span[]
  props: ParaProps
}

export interface ListItem {
  blocks: Block[]
  /** Resolved label from the document; the engine numbers items itself when absent. */
  label?: string
}

export interface ListBlock {
  kind: "list"
  ordered: boolean
  items: ListItem[]
  /** Footnotes / endnotes collected at the end of the document. */
  notes?: boolean
}

export interface TableCell {
  blocks: Block[]
  colSpan: number
  rowSpan: number
  header?: boolean
}

export interface TableRow {
  cells: TableCell[]
  header?: boolean
}

export interface TableBlock {
  kind: "table"
  rows: TableRow[]
}

export interface ImageBlock {
  kind: "image"
  data: Uint8Array
  mime: string
  /** Display size from the document, in points, when known. */
  width?: number
  height?: number
  align?: Align
  alt?: string
}

export type Block =
  | ParagraphBlock
  | ListBlock
  | TableBlock
  | ImageBlock
  | { kind: "page-break" }
  | { kind: "rule" }

export interface DocModel {
  blocks: Block[]
  /** Hints read from the source file, used to preselect settings. */
  meta: {
    title?: string
    pageSize?: "letter" | "a4"
    narrowMargins?: boolean
    font?: "sans" | "serif"
  }
}

/** Walk every span in the model (including lists and tables). */
export function forEachSpan(blocks: Block[], fn: (span: Span) => void): void {
  for (const b of blocks) {
    if (b.kind === "paragraph") b.spans.forEach(fn)
    else if (b.kind === "list") b.items.forEach((it) => forEachSpan(it.blocks, fn))
    else if (b.kind === "table") b.rows.forEach((r) => r.cells.forEach((c) => forEachSpan(c.blocks, fn)))
  }
}

export function forEachImage(blocks: Block[], fn: (img: ImageBlock) => void): void {
  for (const b of blocks) {
    if (b.kind === "image") fn(b)
    else if (b.kind === "list") b.items.forEach((it) => forEachImage(it.blocks, fn))
    else if (b.kind === "table") b.rows.forEach((r) => r.cells.forEach((c) => forEachImage(c.blocks, fn)))
  }
}

export function modelStats(model: DocModel): { words: number; images: number; tables: number } {
  let words = 0
  let images = 0
  let tables = 0
  const visit = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.kind === "paragraph") {
        const text = b.spans.map((s) => s.text).join("")
        words += text.split(/\s+/).filter((w) => /[0-9A-Za-z\u00C0-\uFFFF]/.test(w)).length
      } else if (b.kind === "list") b.items.forEach((it) => visit(it.blocks))
      else if (b.kind === "table") {
        tables++
        b.rows.forEach((r) => r.cells.forEach((c) => visit(c.blocks)))
      } else if (b.kind === "image") images++
    }
  }
  visit(model.blocks)
  return { words, images, tables }
}
