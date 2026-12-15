/**
 * Turns mammoth's HTML into the layout model. Works on any DOM-like tree
 * (the browser's DOMParser, or a small parser in tests).
 *
 * read-docx.ts plants invisible marker characters in the document before
 * mammoth converts it, to carry what HTML can't express:
 *   MARK.PARA_OPEN {json ParaProps} MARK.PARA_CLOSE  paragraph formatting
 *   MARK.SIZE_OPEN {points} MARK.SIZE_CLOSE          run font size (empty = reset)
 *   MARK.PAGE_BREAK                                   a manual page break
 * They live in the Unicode private use area, so real text never contains them.
 */
import type { Block, ImageBlock, ListItem, ParaProps, ParagraphBlock, Span, TableCell, TableRow } from "./model"

export const MARK = {
  PARA_OPEN: "\uE000",
  PARA_CLOSE: "\uE001",
  SIZE_OPEN: "\uE002",
  SIZE_CLOSE: "\uE003",
  PAGE_BREAK: "\uE004",
} as const

const MARK_RE = /\uE000([^\uE001]*)\uE001|\uE002([^\uE003]*)\uE003|\uE004/g

export interface DomNode {
  nodeType: number
  nodeName: string
  nodeValue: string | null
  childNodes: ArrayLike<DomNode>
  getAttribute?: (name: string) => string | null
}

export interface ImageRef {
  data: Uint8Array
  mime: string
  width?: number
  height?: number
}

interface InlineState {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strike?: boolean
  script?: "super" | "sub"
  href?: string
  noteRef?: boolean
}

interface Ctx {
  images: ImageRef[]
  inList: boolean
}

const BLOCK_TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "table", "blockquote", "div", "section",
  "article", "figure", "hr", "pre", "body", "main", "header", "footer", "dl",
])

const tagOf = (n: DomNode) => n.nodeName.toLowerCase()
const attrOf = (n: DomNode, name: string) => (n.getAttribute ? n.getAttribute(name) : null)
const childrenOf = (n: DomNode): DomNode[] => Array.from(n.childNodes)

function decodeDataUri(src: string): ImageRef | null {
  const m = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(src)
  if (!m) return null
  try {
    if (!m[2]) return { data: new TextEncoder().encode(decodeURIComponent(m[3])), mime: m[1] }
    const bin = atob(m[3])
    const data = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
    return { data, mime: m[1] }
  } catch {
    return null
  }
}

function imageFromElement(el: DomNode, ctx: Ctx): ImageBlock | null {
  const src = attrOf(el, "src") ?? ""
  let ref: ImageRef | null = null
  const local = /^w2p:(\d+)$/.exec(src)
  if (local) ref = ctx.images[Number(local[1])] ?? null
  else if (src.startsWith("data:")) ref = decodeDataUri(src)
  if (!ref) return null
  return {
    kind: "image",
    data: ref.data,
    mime: ref.mime,
    width: ref.width,
    height: ref.height,
    alt: attrOf(el, "alt") ?? undefined,
  }
}

function parseProps(json: string): ParaProps {
  try {
    const v = JSON.parse(json) as unknown
    return v && typeof v === "object" ? (v as ParaProps) : {}
  } catch {
    return {}
  }
}

/**
 * Collects one HTML paragraph. A Word paragraph can hold pictures and page
 * breaks, which become blocks of their own, so one builder may emit several
 * blocks.
 */
class ParagraphBuilder {
  private out: Block[] = []
  private spans: Span[] = []
  private size: number | undefined
  private split = false
  props: ParaProps = {}

  constructor(
    private ctx: Ctx,
    private heading?: number,
    private explicit = false,
  ) {}

  text(raw: string, st: InlineState): void {
    let last = 0
    MARK_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = MARK_RE.exec(raw))) {
      if (m.index > last) this.push(raw.slice(last, m.index), st)
      if (m[1] !== undefined) this.props = { ...this.props, ...parseProps(m[1]) }
      else if (m[2] !== undefined) {
        const v = parseFloat(m[2])
        this.size = Number.isFinite(v) && v > 0 ? v : undefined
      } else this.breakHere({ kind: "page-break" })
      last = m.index + m[0].length
    }
    if (last < raw.length) this.push(raw.slice(last), st)
  }

  private push(text: string, st: InlineState): void {
    if (st.noteRef) text = text.replace(/[[\]]/g, "")
    if (!text) return
    const span: Span = { text }
    if (st.bold) span.bold = true
    if (st.italic) span.italic = true
    if (st.underline) span.underline = true
    if (st.strike) span.strike = true
    if (st.script) span.script = st.script
    if (st.href) span.href = st.href
    if (this.size) span.size = this.size
    this.spans.push(span)
  }

  /** Close the current text segment and insert a block (picture, page break). */
  breakHere(block: Block): void {
    this.flush()
    this.out.push(block)
    this.split = true
  }

  private flush(): void {
    const hasText = this.spans.some((s) => s.text.trim() || s.text.includes("\t"))
    if (hasText) {
      const para: ParagraphBlock = { kind: "paragraph", spans: mergeSpans(this.spans), props: this.props }
      if (this.heading) para.heading = this.heading
      this.out.push(para)
    }
    this.spans = []
  }

  inline(node: DomNode, st: InlineState): void {
    if (node.nodeType === 3) {
      this.text(node.nodeValue ?? "", st)
      return
    }
    if (node.nodeType !== 1) return
    const tag = tagOf(node)
    switch (tag) {
      case "br":
        this.text("\n", st)
        return
      case "img": {
        const img = imageFromElement(node, this.ctx)
        if (img) {
          if (this.props.align && this.props.align !== "justify") img.align = this.props.align
          this.breakHere(img)
        }
        return
      }
      case "input":
        if ((attrOf(node, "type") ?? "").toLowerCase() === "checkbox") {
          this.text(attrOf(node, "checked") !== null ? "☒ " : "☐ ", st)
        }
        return
      case "script":
      case "style":
        return
    }
    let next = st
    if (tag === "strong" || tag === "b") next = { ...st, bold: true }
    else if (tag === "em" || tag === "i") next = { ...st, italic: true }
    else if (tag === "u" || tag === "ins") next = { ...st, underline: true }
    else if (tag === "s" || tag === "strike" || tag === "del") next = { ...st, strike: true }
    else if (tag === "sup") next = { ...st, script: "super" }
    else if (tag === "sub") next = { ...st, script: "sub" }
    else if (tag === "a") {
      const href = attrOf(node, "href") ?? ""
      if (/^#(footnote|endnote)-ref-/.test(href)) return
      if (/^#(footnote|endnote)-/.test(href)) next = { ...st, noteRef: true, script: st.script ?? "super" }
      else if (/^(https?:|mailto:)/i.test(href)) next = { ...st, href }
    }
    for (const child of childrenOf(node)) {
      if (child.nodeType === 1 && BLOCK_TAGS.has(tagOf(child))) {
        // Mammoth can nest a text box's paragraphs inside a run: lay them out after.
        this.flush()
        this.out.push(...parseBlock(child, this.ctx))
        this.split = true
      } else this.inline(child, next)
    }
  }

  finish(): Block[] {
    this.flush()
    if (!this.out.length && !this.split && this.explicit) {
      // An empty Word paragraph: keep it as a blank line, like Word does.
      const empty: ParagraphBlock = { kind: "paragraph", spans: [], props: this.props }
      if (this.heading) empty.heading = this.heading
      this.out.push(empty)
    }
    const paras = this.out.filter((b): b is ParagraphBlock => b.kind === "paragraph")
    if (paras.length) {
      const { label } = this.props
      if (label && !this.ctx.inList) {
        paras[0].spans.unshift({ text: `${label} `, bold: this.props.bold })
      }
      // Page-break-before belongs to the first piece, section breaks to the last.
      if (this.props.breakBefore || this.props.breakAfter) {
        for (const p of paras) p.props = { ...p.props, breakBefore: false, breakAfter: false }
        paras[0].props.breakBefore = this.props.breakBefore
        paras[paras.length - 1].props.breakAfter = this.props.breakAfter
      }
    } else {
      if (this.props.breakBefore && this.out.length) this.out.unshift({ kind: "page-break" })
      if (this.props.breakAfter) this.out.push({ kind: "page-break" })
    }
    return this.out
  }
}

function mergeSpans(spans: Span[]): Span[] {
  const out: Span[] = []
  for (const s of spans) {
    const prev = out[out.length - 1]
    if (
      prev &&
      !!prev.bold === !!s.bold &&
      !!prev.italic === !!s.italic &&
      !!prev.underline === !!s.underline &&
      !!prev.strike === !!s.strike &&
      prev.script === s.script &&
      prev.href === s.href &&
      prev.size === s.size
    ) {
      prev.text += s.text
    } else out.push({ ...s })
  }
  return out
}

function parseFlow(parent: DomNode, ctx: Ctx): Block[] {
  const out: Block[] = []
  let loose: ParagraphBuilder | null = null
  for (const child of childrenOf(parent)) {
    if (child.nodeType === 1 && BLOCK_TAGS.has(tagOf(child))) {
      if (loose) out.push(...loose.finish())
      loose = null
      out.push(...parseBlock(child, ctx))
    } else {
      if (!loose && child.nodeType === 3 && !(child.nodeValue ?? "").trim()) continue
      loose ??= new ParagraphBuilder(ctx)
      loose.inline(child, {})
    }
  }
  if (loose) out.push(...loose.finish())
  return out
}

function parseList(el: DomNode, ctx: Ctx): Block[] {
  const ordered = tagOf(el) === "ol"
  const items: ListItem[] = []
  let notes = false
  const inner: Ctx = { ...ctx, inList: true }
  for (const li of childrenOf(el)) {
    if (li.nodeType !== 1) continue
    if (tagOf(li) !== "li") {
      // Stray nested list directly inside a list: attach to the previous item.
      if (BLOCK_TAGS.has(tagOf(li)) && items.length) items[items.length - 1].blocks.push(...parseBlock(li, inner))
      continue
    }
    if (/^(footnote|endnote)-/.test(attrOf(li, "id") ?? "")) notes = true
    let blocks = parseFlow(li, inner)
    const first = blocks[0]
    if (!first || first.kind !== "paragraph") {
      blocks = [{ kind: "paragraph", spans: [], props: {} } as ParagraphBlock, ...blocks]
    }
    const lead = blocks[0] as ParagraphBlock
    // Word puts a space after the note mark, which mammoth drops; trim what's left.
    if (notes && lead.spans[0]) lead.spans[0] = { ...lead.spans[0], text: lead.spans[0].text.replace(/^\s+/, "") }
    items.push({ blocks, label: lead.props.label })
  }
  if (!items.length) return []
  const list: Block = { kind: "list", ordered, items, notes: notes || undefined }
  return notes ? [{ kind: "rule" }, list] : [list]
}

function parseTable(el: DomNode, ctx: Ctx): Block[] {
  const rows: TableRow[] = []
  const inner: Ctx = { ...ctx, inList: false }
  const visitRows = (node: DomNode, header: boolean) => {
    for (const child of childrenOf(node)) {
      if (child.nodeType !== 1) continue
      const tag = tagOf(child)
      if (tag === "thead") visitRows(child, true)
      else if (tag === "tbody" || tag === "tfoot") visitRows(child, false)
      else if (tag === "tr") {
        const cells: TableCell[] = []
        for (const c of childrenOf(child)) {
          if (c.nodeType !== 1) continue
          const ct = tagOf(c)
          if (ct !== "td" && ct !== "th") continue
          cells.push({
            blocks: parseFlow(c, inner),
            colSpan: Math.max(1, Math.min(63, parseInt(attrOf(c, "colspan") ?? "1", 10) || 1)),
            rowSpan: Math.max(1, Math.min(500, parseInt(attrOf(c, "rowspan") ?? "1", 10) || 1)),
            header: ct === "th" || undefined,
          })
        }
        if (cells.length) rows.push({ cells, header: (header || cells.every((c) => c.header)) || undefined })
      }
    }
  }
  visitRows(el, false)
  return rows.length ? [{ kind: "table", rows }] : []
}

function parseBlock(el: DomNode, ctx: Ctx): Block[] {
  const tag = tagOf(el)
  if (tag === "p" || /^h[1-6]$/.test(tag) || tag === "pre") {
    const heading = /^h[1-6]$/.test(tag) ? Number(tag[1]) : undefined
    const b = new ParagraphBuilder(ctx, heading, true)
    for (const child of childrenOf(el)) b.inline(child, {})
    return b.finish()
  }
  if (tag === "ul" || tag === "ol") return parseList(el, ctx)
  if (tag === "table") return parseTable(el, ctx)
  if (tag === "hr") return [{ kind: "rule" }]
  return parseFlow(el, ctx)
}

/** Convert mammoth's HTML (already parsed into a DOM) to layout blocks. */
export function htmlToBlocks(root: DomNode, images: ImageRef[]): Block[] {
  return parseFlow(root, { images, inList: false })
}
