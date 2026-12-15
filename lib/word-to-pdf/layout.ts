/**
 * Layout engine: paginates the document model into a PDF with pdf-lib.
 *
 * Every block is first measured into "fragments" (a line of a paragraph, a
 * table row, a picture), each with a height, the gap above it and a draw
 * function. The paginator then stacks fragments onto pages, applying Word's
 * pagination rules: keep headings with the next paragraph, no single
 * orphan/widow lines, repeat table header rows, split rows that are too
 * tall, and honour manual page breaks.
 */
import { PDFDocument, PDFHexString, PDFName, PDFString, rgb, type Color, type PDFFont, type PDFImage, type PDFPage, type PDFRef } from "pdf-lib"

import { cleanText, createFontBook, standardCharsets, type Family, type FontBook, type FontLoader } from "./fonts"
import { forEachImage, type Align, type Block, type DocModel, type ImageBlock, type ListBlock, type ParagraphBlock, type TableBlock } from "./model"

export interface PdfSettings {
  pageSize: "letter" | "a4"
  margins: "normal" | "narrow"
  font: Family
  pageNumbers: boolean
}

export interface RenderOptions extends PdfSettings {
  title?: string
  /** Loads optional Unicode fonts; see fonts.ts. */
  loadFont?: FontLoader
  onProgress?: (p: { stage: "layout" | "pages" | "save"; fraction: number; pages: number }) => void
  isCancelled?: () => boolean
}

export interface RenderResult {
  bytes: Uint8Array
  pages: number
  /** Characters the fonts couldn't show, with what was drawn instead ("" = left out). */
  replaced: [string, string][]
  skippedImages: number
  unicodeFont: boolean
}

export class RenderCancelled extends Error {
  constructor() {
    super("Cancelled")
    this.name = "RenderCancelled"
  }
}

export const PAGE_SIZES = { letter: [612, 792], a4: [595.28, 841.89] } as const
const MARGINS = { normal: 72, narrow: 36 } as const

/** Single line height as a multiple of the font size (close to Arial / Times New Roman). */
const NATURAL = 1.15
/** Distance from the top of a single-spaced line box to the baseline, as a multiple of size. */
const ASCENT = 0.89
const TAB = 36
const CELL_PAD_X = 5.4
const CELL_PAD_Y = 3

const BLACK = rgb(0, 0, 0)
const LINK = rgb(0.02, 0.388, 0.757)
const BORDER = rgb(0.3, 0.3, 0.3)
const MUTED = rgb(0.4, 0.4, 0.4)

/** Fallback heading look when the document doesn't define its own styles. */
const HEADINGS = [
  { scale: 1.75, before: 18, after: 8, italic: false },
  { scale: 1.4, before: 16, after: 6, italic: false },
  { scale: 1.2, before: 14, after: 4, italic: false },
  { scale: 1.05, before: 12, after: 4, italic: false },
  { scale: 1, before: 10, after: 4, italic: false },
  { scale: 1, before: 10, after: 4, italic: true },
]

const tick = () => new Promise<void>((r) => setTimeout(r, 0))

function hexColor(hex: string | undefined): Color | undefined {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined
  const n = parseInt(hex, 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// ---------------------------------------------------------------------------
// Environment and paragraph styles

interface Env {
  doc: PDFDocument
  fonts: FontBook
  base: number
  contentW: number
  contentH: number
  images: Map<ImageBlock, PDFImage>
}

interface Ctx {
  inList?: boolean
  inCell?: boolean
  bold?: boolean
  notes?: boolean
  depth?: number
}

type LineRule = { kind: "multiple" | "exact" | "atLeast"; v: number }

interface PStyle {
  size: number
  bold: boolean
  italic: boolean
  color: Color
  caps: boolean
  align: Align
  left: number
  right: number
  first: number
  before: number
  after: number
  line: LineRule
  keepNext: boolean
  contextual: boolean
  key: string
}

function paraStyle(block: ParagraphBlock, env: Env, ctx: Ctx): PStyle {
  const p = block.props
  const h = block.heading && block.heading >= 1 && block.heading <= 6 ? HEADINGS[block.heading - 1] : null
  const styled = !!p.styled
  const baseSize = ctx.notes ? env.base * 0.82 : env.base
  const size = Math.max(4, Math.min(96, p.size ?? (h ? Math.round(env.base * h.scale * 2) / 2 : baseSize)))
  const line: LineRule =
    p.lineExact !== undefined
      ? { kind: "exact", v: p.lineExact }
      : p.lineAtLeast !== undefined
        ? { kind: "atLeast", v: p.lineAtLeast }
        : { kind: "multiple", v: p.lineMultiple ?? (styled ? 1 : h ? 1.05 : ctx.notes ? 1 : 1.15) }
  return {
    size,
    bold: !!ctx.bold || (styled ? !!p.bold : (p.bold ?? !!h)),
    italic: styled ? !!p.italic : (p.italic ?? !!h?.italic),
    color: hexColor(p.color) ?? BLACK,
    caps: !!p.caps,
    align: p.align ?? "left",
    left: ctx.inList ? 0 : Math.max(0, p.left ?? 0),
    right: Math.max(0, p.right ?? 0),
    first: ctx.inList ? 0 : (p.firstLine ?? 0),
    before: Math.max(0, p.before ?? (styled ? 0 : h ? h.before : 0)),
    after: Math.max(0, p.after ?? (styled ? 0 : h ? h.after : ctx.inList ? 2 : ctx.notes ? 2 : 8)),
    line,
    keepNext: !!h || !!p.keepNext,
    contextual: !!p.contextual || (!styled && !!ctx.inList),
    key: p.styleId ?? (h ? `h${block.heading}` : ctx.inList ? "list" : "body"),
  }
}

function lineHeight(rule: LineRule, size: number): number {
  const natural = size * NATURAL
  if (rule.kind === "exact") return Math.max(1, rule.v)
  if (rule.kind === "atLeast") return Math.max(rule.v, natural)
  return natural * rule.v
}

// ---------------------------------------------------------------------------
// Inline layout: atoms and line breaking

interface Piece {
  text: string
  font: PDFFont
  size: number
  /** Size before super/subscript shrinking; drives line height. */
  base: number
  w: number
  color: Color
  rise: number
  underline: boolean
  strike: boolean
  href?: string
}

type Atom =
  | { t: "box"; pieces: Piece[]; w: number }
  | { t: "glue"; piece: Piece; w: number }
  | { t: "tab"; piece: Piece; w: number }
  | { t: "br" }

interface CharStyle {
  bold: boolean
  italic: boolean
  size: number
  base: number
  rise: number
  color: Color
  underline: boolean
  strike: boolean
  href?: string
}

const sameStyle = (a: CharStyle, b: CharStyle) =>
  a.bold === b.bold && a.italic === b.italic && a.size === b.size && a.rise === b.rise && a.color === b.color &&
  a.underline === b.underline && a.strike === b.strike && a.href === b.href

const BREAK_AFTER = new Set(["-", "–", "—", "/", "\\", "_"])
const isCjk = (cp: number) =>
  (cp >= 0x2e80 && cp <= 0x9fff) || (cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xffef) || (cp >= 0x20000 && cp <= 0x2fa1f)

function tokenize(block: ParagraphBlock, st: PStyle, env: Env): Atom[] {
  const atoms: Atom[] = []
  let word: { text: string; style: CharStyle }[] = []

  const piecesOf = (text: string, s: CharStyle): Piece[] =>
    env.fonts.segments(text, s.bold, s.italic).map((seg) => ({
      text: seg.text,
      font: seg.font,
      size: s.size,
      base: s.base,
      w: env.fonts.width(seg.font, seg.text, s.size),
      color: s.color,
      rise: s.rise,
      underline: s.underline,
      strike: s.strike,
      href: s.href,
    }))

  const flush = () => {
    if (!word.length) return
    const pieces: Piece[] = []
    for (const part of word) pieces.push(...piecesOf(part.text, part.style))
    const w = pieces.reduce((a, p) => a + p.w, 0)
    if (pieces.length) atoms.push({ t: "box", pieces, w })
    word = []
  }
  const addChar = (ch: string, s: CharStyle) => {
    const last = word[word.length - 1]
    if (last && sameStyle(last.style, s)) last.text += ch
    else word.push({ text: ch, style: s })
  }
  const spacePiece = (s: CharStyle): Piece => piecesOf(" ", s)[0]

  for (const span of block.spans) {
    const base = span.size ?? st.size
    const scripted = span.script ? base * 0.65 : base
    const style: CharStyle = {
      bold: !!span.bold || st.bold,
      italic: !!span.italic || st.italic,
      size: scripted,
      base,
      rise: span.script === "super" ? base * 0.33 : span.script === "sub" ? -base * 0.14 : 0,
      color: span.href ? LINK : st.color,
      underline: !!span.underline || !!span.href,
      strike: !!span.strike,
      href: span.href,
    }
    let text = cleanText(span.text)
    if (st.caps) text = text.toUpperCase()
    const chars = Array.from(text)
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]
      if (ch === "\n" || ch === "\r") {
        flush()
        atoms.push({ t: "br" })
      } else if (ch === "\t") {
        flush()
        const piece = spacePiece(style)
        atoms.push({ t: "tab", piece, w: 0 })
      } else if (ch === " ") {
        flush()
        const piece = spacePiece(style)
        atoms.push({ t: "glue", piece, w: piece.w })
      } else {
        const cp = ch.codePointAt(0) ?? 0
        if (isCjk(cp)) {
          flush()
          addChar(ch, style)
          flush()
          continue
        }
        addChar(ch === "\u00A0" ? " " : ch, style)
        const next = chars[i + 1]
        if (BREAK_AFTER.has(ch) && next && /[0-9A-Za-z\u00C0-\u024F]/.test(next) && word.reduce((n, p) => n + p.text.length, 0) > 2) {
          flush()
        }
      }
    }
  }
  flush()
  return atoms
}

interface Line {
  atoms: Atom[]
  /** Natural width of the content. */
  w: number
  /** Offset of the line start from the paragraph box (indents + alignment). */
  x: number
  /** Extra width per glue when justified. */
  stretch: number
  h: number
  /** Top of line box to baseline. */
  asc: number
}

function splitBox(box: Extract<Atom, { t: "box" }>, avail: number, env: Env): Extract<Atom, { t: "box" }>[] {
  const out: Extract<Atom, { t: "box" }>[] = []
  let cur: Piece[] = []
  let curW = 0
  for (const p of box.pieces) {
    let text = ""
    for (const ch of p.text) {
      const cw = env.fonts.width(p.font, ch, p.size)
      if (curW + cw > avail && (curW > 0 || text)) {
        if (text) cur.push({ ...p, text, w: env.fonts.width(p.font, text, p.size) })
        out.push({ t: "box", pieces: cur, w: cur.reduce((a, q) => a + q.w, 0) })
        cur = []
        curW = 0
        text = ""
      }
      text += ch
      curW += cw
    }
    if (text) cur.push({ ...p, text, w: env.fonts.width(p.font, text, p.size) })
  }
  if (cur.length) out.push({ t: "box", pieces: cur, w: cur.reduce((a, q) => a + q.w, 0) })
  return out
}

function breakLines(atoms: Atom[], st: PStyle, boxW: number, env: Env): Line[] {
  const lines: Line[] = []
  const startX = (i: number) => Math.max(0, st.left + (i === 0 ? st.first : 0))
  const availFor = (i: number) => Math.max(24, boxW - startX(i) - st.right)

  let cur: Atom[] = []
  let w = 0
  let glue: Extract<Atom, { t: "glue" }>[] = []
  let paragraphStart = true
  const nextStop = (at: number) => (Math.floor(at / TAB + 1e-6) + 1) * TAB

  const finish = (forced: boolean, last: boolean) => {
    const i = lines.length
    const avail = availFor(i)
    let size = 0
    for (const a of cur) {
      if (a.t === "box") for (const p of a.pieces) size = Math.max(size, p.base)
      else if (a.t !== "br") size = Math.max(size, a.piece.base)
    }
    if (!size) size = st.size
    const h = lineHeight(st.line, size)
    const asc = (h - size * NATURAL) / 2 + size * ASCENT
    let x = startX(i)
    let stretch = 0
    const free = avail - w
    if (st.align === "center") x += Math.max(0, free / 2)
    else if (st.align === "right") x += Math.max(0, free)
    else if (st.align === "justify" && !forced && !last && free > 0) {
      const gaps = cur.filter((a) => a.t === "glue").length
      if (gaps) stretch = free / gaps
    }
    lines.push({ atoms: cur, w, x, stretch, h, asc })
    cur = []
    w = 0
    glue = []
  }

  for (const a of atoms) {
    if (a.t === "br") {
      finish(true, false)
      paragraphStart = true
      continue
    }
    if (a.t === "glue") {
      if (!cur.length && !paragraphStart) continue
      if (!cur.length) {
        cur.push(a)
        w += a.w
      } else glue.push(a)
      continue
    }
    const glueW = glue.reduce((sum, g) => sum + g.w, 0)
    const avail = availFor(lines.length)
    if (a.t === "tab") {
      const at = startX(lines.length) + w + glueW
      const tw = nextStop(at) - at
      if (cur.length && w + glueW + tw > avail) {
        finish(false, false)
        const at2 = startX(lines.length)
        cur.push({ ...a, w: nextStop(at2) - at2 })
        w = nextStop(at2) - at2
      } else {
        cur.push(...glue, { ...a, w: tw })
        w += glueW + tw
      }
      glue = []
      paragraphStart = false
      continue
    }
    if (!cur.length || w + glueW + a.w <= avail + 0.01) {
      if (a.w > avail && !cur.length) {
        const parts = splitBox(a, avail, env)
        parts.slice(0, -1).forEach((part) => {
          cur.push(part)
          w += part.w
          finish(false, false)
        })
        const tail = parts[parts.length - 1]
        if (tail) {
          cur.push(tail)
          w += tail.w
        }
      } else {
        cur.push(...glue, a)
        w += glueW + a.w
      }
      glue = []
      paragraphStart = false
      continue
    }
    finish(false, false)
    paragraphStart = false
    const nextAvail = availFor(lines.length)
    if (a.w > nextAvail) {
      const parts = splitBox(a, nextAvail, env)
      parts.slice(0, -1).forEach((part) => {
        cur.push(part)
        w += part.w
        finish(false, false)
      })
      const tail = parts[parts.length - 1]
      if (tail) {
        cur.push(tail)
        w += tail.w
      }
    } else {
      cur.push(a)
      w += a.w
    }
  }
  if (cur.length || !lines.length || paragraphStart) finish(true, true)
  return lines
}

interface Target {
  page: PDFPage
  links: { rect: [number, number, number, number]; href: string }[]
  /** Headings that start on this page, for the PDF's bookmarks. */
  heads: { title: string; level: number; y: number }[]
}

function drawLine(t: Target, line: Line, left: number, top: number): void {
  const baseline = top - line.asc
  let x = left + line.x
  let run: { text: string; x: number; p: Piece } | null = null
  const decorations: { x1: number; x2: number; y: number; th: number; color: Color }[] = []
  const links: { x1: number; x2: number; href: string; size: number }[] = []

  const flushRun = () => {
    if (run && run.text.trim()) {
      t.page.drawText(run.text, { x: run.x, y: baseline + run.p.rise, size: run.p.size, font: run.p.font, color: run.p.color })
    }
    run = null
  }
  const emit = (p: Piece, drawable: boolean) => {
    if (drawable) {
      const r = run as { text: string; x: number; p: Piece } | null
      if (r && r.p.font === p.font && r.p.size === p.size && r.p.color === p.color && r.p.rise === p.rise) r.text += p.text
      else {
        flushRun()
        run = { text: p.text, x, p }
      }
    }
    if (p.underline) decorations.push({ x1: x, x2: x + p.w, y: baseline + p.rise - p.base * 0.12, th: Math.max(0.5, p.base * 0.055), color: p.color })
    if (p.strike) decorations.push({ x1: x, x2: x + p.w, y: baseline + p.rise + p.size * 0.28, th: Math.max(0.5, p.base * 0.055), color: p.color })
    if (p.href) {
      const prev = links[links.length - 1]
      if (prev && prev.href === p.href && Math.abs(prev.x2 - x) < 0.5) prev.x2 = x + p.w
      else links.push({ x1: x, x2: x + p.w, href: p.href, size: p.base })
    }
    x += p.w
  }

  for (const a of line.atoms) {
    if (a.t === "box") a.pieces.forEach((p) => emit(p, true))
    else if (a.t === "glue") {
      emit(a.piece, true)
      if (line.stretch) {
        const last = decorations[decorations.length - 1]
        if (a.piece.underline && last && Math.abs(last.x2 - x) < 0.01) last.x2 += line.stretch
        flushRun()
        x += line.stretch
      }
    } else if (a.t === "tab") {
      flushRun()
      x += a.w
    }
  }
  flushRun()

  // Merge touching underline segments so they draw as one stroke.
  const merged: typeof decorations = []
  for (const d of decorations) {
    const prev = merged[merged.length - 1]
    if (prev && Math.abs(prev.x2 - d.x1) < 0.01 && Math.abs(prev.y - d.y) < 0.01 && prev.color === d.color) prev.x2 = d.x2
    else merged.push({ ...d })
  }
  for (const d of merged) {
    t.page.drawLine({ start: { x: d.x1, y: d.y }, end: { x: d.x2, y: d.y }, thickness: d.th, color: d.color })
  }
  for (const l of links) {
    t.links.push({ rect: [l.x1, baseline - l.size * 0.25, l.x2, baseline + l.size * 0.9], href: l.href })
  }
}

// ---------------------------------------------------------------------------
// Fragments

interface Frag {
  h: number
  before: number
  draw: (t: Target, left: number, top: number) => void
  keepNext?: boolean
  breakBefore?: boolean
  pageBreak?: boolean
  /** A line from an empty paragraph (Word users space things out with these). */
  blank?: boolean
  group?: { i: number; n: number }
  split?: (avail: number) => [Frag, Frag] | null
  /** Table header rows to redraw when this row starts a new page. */
  repeat?: Frag[]
}

interface Measured {
  frags: Frag[]
  before: number
  after: number
  key: string
  contextual: boolean
}

interface Box {
  x: number
  w: number
}

interface Marker {
  text?: string
  shape?: "disc" | "circle" | "square"
  /** Position relative to the text start (negative: to the left). */
  dx: number
}

const SHAPES: Record<string, Marker["shape"]> = { "•": "disc", "●": "disc", "◦": "circle", "○": "circle", "▪": "square", "■": "square" }

function drawMarker(t: Target, m: Marker, x: number, baseline: number, st: PStyle, env: Env): void {
  const s = st.size
  if (m.shape) {
    const cy = baseline + s * 0.3
    if (m.shape === "disc") t.page.drawCircle({ x: x + s * 0.2, y: cy, size: s * 0.17, color: st.color })
    else if (m.shape === "circle") t.page.drawCircle({ x: x + s * 0.2, y: cy, size: s * 0.15, borderColor: st.color, borderWidth: Math.max(0.5, s * 0.06) })
    else t.page.drawRectangle({ x: x + s * 0.05, y: cy - s * 0.14, width: s * 0.28, height: s * 0.28, color: st.color })
    return
  }
  if (!m.text) return
  let cx = x
  for (const seg of env.fonts.segments(m.text, false, false)) {
    t.page.drawText(seg.text, { x: cx, y: baseline, size: s, font: seg.font, color: st.color })
    cx += env.fonts.width(seg.font, seg.text, s)
  }
}

function measureParagraph(block: ParagraphBlock, box: Box, env: Env, ctx: Ctx, marker?: Marker): Measured {
  const st = paraStyle(block, env, ctx)
  const atoms = tokenize(block, st, env)
  const lines = breakLines(atoms, st, box.w, env)
  const n = lines.length
  const blank = !atoms.some((a) => a.t === "box" || a.t === "tab") && !marker
  const title = block.heading && !ctx.inCell ? block.spans.map((s) => s.text).join("").replace(/\s+/g, " ").trim().slice(0, 160) : ""
  const frags: Frag[] = lines.map((line, i) => ({
    h: line.h,
    before: 0,
    blank: blank || undefined,
    keepNext: st.keepNext && !blank,
    group: n > 1 ? { i, n } : undefined,
    draw: (t, left, top) => {
      if (i === 0 && title) t.heads.push({ title, level: block.heading ?? 1, y: top })
      // Marker first so copied / extracted text reads "1. Item", not "Item1.".
      if (i === 0 && marker) drawMarker(t, marker, left + box.x + marker.dx, top - line.asc, st, env)
      drawLine(t, line, left + box.x, top)
    },
  }))
  if (frags.length && block.props.breakBefore) frags[0].breakBefore = true
  if (block.props.breakAfter) frags.push(pageBreakFrag())
  return { frags, before: st.before, after: st.after, key: st.key, contextual: st.contextual }
}

function pageBreakFrag(): Frag {
  return { h: 0, before: 0, pageBreak: true, draw: () => {} }
}

function lowerAlpha(n: number): string {
  let s = ""
  while (n > 0) {
    n--
    s = String.fromCharCode(97 + (n % 26)) + s
    n = Math.floor(n / 26)
  }
  return s
}

function lowerRoman(n: number): string {
  const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]
  let s = ""
  for (const [v, r] of t) while (n >= v) ((s += r), (n -= v))
  return s
}

function measureList(list: ListBlock, box: Box, env: Env, ctx: Ctx): Measured {
  const depth = ctx.depth ?? 0
  const labels = list.items.map((it, i) => {
    if (it.label !== undefined && it.label !== "") return it.label
    if (!list.ordered) return ["•", "◦", "▪"][depth % 3]
    const n = i + 1
    return `${depth % 3 === 1 ? lowerAlpha(n) : depth % 3 === 2 ? lowerRoman(n) : n}.`
  })
  const first = list.items[0]?.blocks[0]
  const size = first && first.kind === "paragraph" ? paraStyle(first, env, { ...ctx, inList: true, notes: ctx.notes || list.notes }).size : env.base
  const labelW = Math.max(
    0,
    ...labels.map((l) => (SHAPES[l] ? size * 0.5 : env.fonts.segments(l, false, false).reduce((w, s) => w + env.fonts.width(s.font, s.text, size), 0))),
  )
  const hang = Math.max(18, labelW + size * 0.5)
  const indent = list.notes ? 0 : depth === 0 && !ctx.inCell ? 18 : ctx.inCell ? 4 : 18
  const textX = box.x + indent + hang
  const itemBox: Box = { x: textX, w: Math.max(36, box.x + box.w - textX) }
  const inner: Ctx = { ...ctx, inList: true, depth: depth + 1, notes: ctx.notes || list.notes }

  const join = new Joiner(!!ctx.inCell)
  list.items.forEach((item, i) => {
    const label = labels[i]
    const marker: Marker = SHAPES[label] ? { shape: SHAPES[label], dx: -hang } : { text: label, dx: -hang }
    join.add(measureBlocks(item.blocks, itemBox, env, inner, marker))
  })
  const res = join.result()
  // Lists from plain text / Markdown get a paragraph's worth of space after them.
  const styled = first?.kind === "paragraph" && first.props.styled
  if (!styled && depth === 0 && !ctx.inCell) res.after = Math.max(res.after, list.notes ? 2 : 8)
  return res
}

/** Min / max content widths, for sizing table columns. */
function contentWidths(blocks: Block[], env: Env, ctx: Ctx): { min: number; max: number } {
  let min = 0
  let max = 0
  for (const b of blocks) {
    if (b.kind === "paragraph") {
      const st = paraStyle(b, env, ctx)
      let line = 0
      let widest = 0
      let longest = 0
      for (const a of tokenize(b, st, env)) {
        if (a.t === "br") {
          widest = Math.max(widest, line)
          line = 0
        } else {
          line += a.t === "tab" ? TAB : a.w
          if (a.t === "box") longest = Math.max(longest, Math.min(a.w, 120))
        }
      }
      widest = Math.max(widest, line)
      const ind = st.left + st.right + Math.max(0, st.first)
      min = Math.max(min, longest + ind)
      max = Math.max(max, widest + ind)
    } else if (b.kind === "list") {
      for (const it of b.items) {
        const w = contentWidths(it.blocks, env, { ...ctx, inList: true })
        min = Math.max(min, w.min + 30)
        max = Math.max(max, w.max + 40)
      }
    } else if (b.kind === "table") {
      let rowMin = 0
      let rowMax = 0
      for (const r of b.rows) {
        let a = 0
        let z = 0
        for (const c of r.cells) {
          const w = contentWidths(c.blocks, env, { ...ctx, inCell: true })
          a += w.min + CELL_PAD_X * 2
          z += w.max + CELL_PAD_X * 2
        }
        rowMin = Math.max(rowMin, a)
        rowMax = Math.max(rowMax, z)
      }
      min = Math.max(min, rowMin)
      max = Math.max(max, rowMax)
    } else if (b.kind === "image") {
      const img = env.images.get(b)
      const w = b.width ?? (img ? img.width * 0.75 : 0)
      min = Math.max(min, Math.min(w, 48))
      max = Math.max(max, w)
    }
  }
  return { min, max }
}

interface Placement {
  row: number
  col: number
  colSpan: number
  rowSpan: number
  blocks: Block[]
  header: boolean
}

interface CellLayout {
  x: number
  w: number
  items: { frag: Frag; y: number }[]
  contentH: number
}

function layoutCell(blocks: Block[], w: number, env: Env, ctx: Ctx): CellLayout {
  const m = measureBlocks(blocks, { x: 0, w: Math.max(12, w - CELL_PAD_X * 2) }, env, { ...ctx, inCell: true, inList: false, depth: 0 })
  const items: { frag: Frag; y: number }[] = []
  let y = 0
  m.frags.forEach((f, i) => {
    if (f.pageBreak) return
    y += i === 0 ? 0 : f.before
    items.push({ frag: f, y })
    y += f.h
  })
  return { x: 0, w, items, contentH: y }
}

function drawCellBorder(t: Target, x: number, top: number, w: number, h: number): void {
  t.page.drawRectangle({ x, y: top - h, width: w, height: h, borderColor: BORDER, borderWidth: 0.5 })
}

/** One table row (no row spans): can be split across pages line by line. */
function rowFrag(cells: CellLayout[], minH: number, fixedH?: number): Frag {
  const h = fixedH ?? Math.max(minH, ...cells.map((c) => c.contentH + CELL_PAD_Y * 2))
  return {
    h,
    before: 0,
    draw: (t, left, top) => {
      for (const c of cells) {
        drawCellBorder(t, left + c.x, top, c.w, h)
        for (const it of c.items) it.frag.draw(t, left + c.x + CELL_PAD_X, top - CELL_PAD_Y - it.y)
      }
    },
    split: (avail) => {
      const usable = avail - CELL_PAD_Y * 2
      if (usable <= 0) return null
      let any = false
      const a: CellLayout[] = []
      const b: CellLayout[] = []
      for (const c of cells) {
        const fit = c.items.filter((it) => it.y + it.frag.h <= usable + 0.01)
        const rest = c.items.slice(fit.length)
        if (fit.length) any = true
        a.push({ ...c, items: fit, contentH: fit.length ? fit[fit.length - 1].y + fit[fit.length - 1].frag.h : 0 })
        const shift = rest.length ? rest[0].y : 0
        b.push({ ...c, items: rest.map((it) => ({ frag: it.frag, y: it.y - shift })), contentH: rest.length ? c.contentH - shift : 0 })
      }
      if (!any || b.every((c) => !c.items.length)) return null
      return [rowFrag(a, 0, avail), rowFrag(b, minH)]
    },
  }
}

function measureTable(table: TableBlock, box: Box, env: Env, ctx: Ctx): Measured {
  // Place cells on a grid, honouring row and column spans.
  const taken: boolean[][] = []
  const places: Placement[] = []
  let cols = 0
  table.rows.forEach((row, r) => {
    let c = 0
    for (const cell of row.cells) {
      while (taken[r]?.[c]) c++
      const rowSpan = Math.min(cell.rowSpan, table.rows.length - r)
      for (let i = 0; i < rowSpan; i++) for (let j = 0; j < cell.colSpan; j++) (taken[r + i] ??= [])[c + j] = true
      places.push({ row: r, col: c, colSpan: cell.colSpan, rowSpan, blocks: cell.blocks, header: !!cell.header || !!row.header })
      c += cell.colSpan
      cols = Math.max(cols, c)
    }
  })
  if (!places.length || !cols) return { frags: [], before: 0, after: 0, key: "table", contextual: false }

  // Column widths: HTML-style auto layout, stretched to the available width.
  const avail = box.w
  const floor = CELL_PAD_X * 2 + 8
  const min = new Array<number>(cols).fill(floor)
  const max = new Array<number>(cols).fill(floor)
  const sorted = [...places].sort((a, b) => a.colSpan - b.colSpan)
  for (const p of sorted) {
    const w = contentWidths(p.blocks, env, { ...ctx, inCell: true, bold: p.header })
    const needMin = w.min + CELL_PAD_X * 2
    const needMax = Math.min(avail, w.max + CELL_PAD_X * 2)
    const span = Array.from({ length: p.colSpan }, (_, i) => p.col + i)
    const haveMin = span.reduce((s, i) => s + min[i], 0)
    const haveMax = span.reduce((s, i) => s + max[i], 0)
    if (needMin > haveMin) span.forEach((i) => (min[i] += ((needMin - haveMin) * min[i]) / haveMin))
    if (needMax > haveMax) span.forEach((i) => (max[i] += ((needMax - haveMax) * max[i]) / haveMax))
  }
  for (let i = 0; i < cols; i++) max[i] = Math.max(max[i], min[i])
  const sumMin = min.reduce((a, b) => a + b, 0)
  const sumMax = max.reduce((a, b) => a + b, 0)
  let widths: number[]
  if (sumMin >= avail) widths = min.map((m) => (m * avail) / sumMin)
  else if (sumMax <= avail) {
    const extra = avail - sumMax
    widths = max.map((m) => m + (extra * 0.5 * m) / sumMax + (extra * 0.5) / cols)
  } else widths = min.map((m, i) => m + ((max[i] - m) * (avail - sumMin)) / (sumMax - sumMin))
  const colX: number[] = []
  widths.reduce((x, w, i) => ((colX[i] = x), x + w), 0)
  const spanW = (p: Placement) => widths.slice(p.col, p.col + p.colSpan).reduce((a, b) => a + b, 0)
  const minRowH = lineHeight({ kind: "multiple", v: 1 }, env.base) + CELL_PAD_Y * 2

  const byRow = new Map<number, Placement[]>()
  for (const p of places) (byRow.get(p.row) ?? byRow.set(p.row, []).get(p.row)!).push(p)

  const frags: Frag[] = []
  const header: Frag[] = []
  let r = 0
  while (r < table.rows.length) {
    // A group is the smallest run of rows that row spans don't cross.
    let end = r
    for (let i = r; i <= end; i++) for (const p of byRow.get(i) ?? []) end = Math.max(end, p.row + p.rowSpan - 1)
    const groupRows = Array.from({ length: end - r + 1 }, (_, i) => r + i)
    const isHeader = header.length === frags.length && groupRows.every((i) => table.rows[i].header)
    const cellCtx = (p: Placement): Ctx => ({ ...ctx, bold: p.header })

    if (end === r) {
      const cells = (byRow.get(r) ?? []).map((p) => ({ ...layoutCell(p.blocks, spanW(p), env, cellCtx(p)), x: box.x + colX[p.col] }))
      frags.push(rowFrag(cells, minRowH))
    } else {
      const start = r
      const heights = groupRows.map(() => minRowH)
      const laid = groupRows.flatMap((i) => (byRow.get(i) ?? []).map((p) => ({ p, c: { ...layoutCell(p.blocks, spanW(p), env, cellCtx(p)), x: box.x + colX[p.col] } })))
      for (const { p, c } of laid) if (p.rowSpan === 1) heights[p.row - start] = Math.max(heights[p.row - start], c.contentH + CELL_PAD_Y * 2)
      for (const { p, c } of laid) {
        if (p.rowSpan === 1) continue
        const have = heights.slice(p.row - start, p.row - start + p.rowSpan).reduce((a, b) => a + b, 0)
        const need = c.contentH + CELL_PAD_Y * 2
        if (need > have) heights[p.row - start + p.rowSpan - 1] += need - have
      }
      const total = heights.reduce((a, b) => a + b, 0)
      if (total > env.contentH * 0.9) {
        // Too tall to keep together: lay the rows out one by one.
        for (const i of groupRows) {
          const cells = (byRow.get(i) ?? []).map((p) => ({ ...layoutCell(p.blocks, spanW(p), env, cellCtx(p)), x: box.x + colX[p.col] }))
          frags.push(rowFrag(cells, minRowH))
        }
      } else {
        const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, 0))
        frags.push({
          h: total,
          before: 0,
          draw: (t, left, top) => {
            for (const { p, c } of laid) {
              const y = top - tops[p.row - start]
              const h = heights.slice(p.row - start, p.row - start + p.rowSpan).reduce((a, b) => a + b, 0)
              drawCellBorder(t, left + c.x, y, c.w, h)
              for (const it of c.items) it.frag.draw(t, left + c.x + CELL_PAD_X, y - CELL_PAD_Y - it.y)
            }
          },
        })
      }
    }
    if (isHeader) header.push(...frags.slice(header.length))
    r = end + 1
  }
  const headerH = header.reduce((a, f) => a + f.h, 0)
  const repeat = header.length && header.length < frags.length && headerH < env.contentH / 3 && !ctx.inCell ? header : undefined
  for (const f of header) f.keepNext = true
  if (repeat) for (const f of frags.slice(header.length)) f.repeat = repeat
  return { frags, before: 4, after: ctx.inCell ? 0 : 10, key: "table", contextual: false }
}

function measureImage(img: ImageBlock, box: Box, env: Env): Measured {
  const pdfImg = env.images.get(img)
  if (!pdfImg) return { frags: [], before: 0, after: 0, key: "image", contextual: false }
  let w = img.width ?? pdfImg.width * 0.75
  let h = img.height ?? pdfImg.height * 0.75
  if (!(w > 0 && h > 0)) {
    w = pdfImg.width * 0.75
    h = pdfImg.height * 0.75
  }
  const scale = Math.min(1, box.w / w, (env.contentH * 0.96) / h)
  w *= scale
  h *= scale
  const dx = img.align === "center" ? (box.w - w) / 2 : img.align === "right" ? box.w - w : 0
  return {
    frags: [{ h, before: 0, draw: (t, left, top) => t.page.drawImage(pdfImg, { x: left + box.x + dx, y: top - h, width: w, height: h }) }],
    before: 4,
    after: 8,
    key: "image",
    contextual: false,
  }
}

function measureRule(box: Box): Measured {
  const w = Math.min(144, box.w)
  return {
    frags: [{ h: 1, before: 0, draw: (t, left, top) => t.page.drawLine({ start: { x: left + box.x, y: top - 0.5 }, end: { x: left + box.x + w, y: top - 0.5 }, thickness: 0.6, color: MUTED }) }],
    before: 14,
    after: 8,
    key: "rule",
    contextual: false,
  }
}

function measureBlock(block: Block, box: Box, env: Env, ctx: Ctx, marker?: Marker): Measured {
  switch (block.kind) {
    case "paragraph":
      return measureParagraph(block, box, env, ctx, marker)
    case "list":
      return measureList(block, box, env, ctx)
    case "table":
      return measureTable(block, box, env, ctx)
    case "image":
      return measureImage(block, box, env)
    case "rule":
      return measureRule(box)
    case "page-break":
      return { frags: ctx.inCell ? [] : [pageBreakFrag()], before: 0, after: 0, key: "break", contextual: false }
  }
}

/** Stacks measured blocks, resolving the space between them like Word does. */
class Joiner {
  private frags: Frag[] = []
  private prev: Measured | null = null
  private first: Measured | null = null

  constructor(private trimEdges: boolean) {}

  add(m: Measured): void {
    if (!m.frags.length) return
    const prev = this.prev
    let gap: number
    if (prev) {
      const same = prev.key === m.key
      gap = (same && prev.contextual ? 0 : prev.after) + (same && m.contextual ? 0 : m.before)
    } else gap = this.trimEdges ? 0 : m.before
    m.frags[0].before += gap
    this.frags.push(...m.frags)
    this.first ??= m
    if (!(m.frags.length === 1 && m.frags[0].pageBreak)) this.prev = m
  }

  result(): Measured {
    const first = this.first
    const last = this.prev
    if (first && !this.trimEdges && this.frags.length) this.frags[0].before -= first.before
    return {
      frags: this.frags,
      before: first?.before ?? 0,
      after: last?.after ?? 0,
      key: first?.key ?? "",
      contextual: first?.contextual ?? false,
    }
  }
}

function measureBlocks(blocks: Block[], box: Box, env: Env, ctx: Ctx, marker?: Marker): Measured {
  const join = new Joiner(!!ctx.inCell)
  blocks.forEach((b, i) => join.add(measureBlock(b, box, env, ctx, i === 0 ? marker : undefined)))
  return join.result()
}

// ---------------------------------------------------------------------------
// Pagination

async function paginate(
  frags: Frag[],
  doc: PDFDocument,
  geo: { width: number; height: number; margin: number },
  report: (pages: number, fraction: number) => void,
  isCancelled?: () => boolean,
): Promise<Target[]> {
  const pages: Target[] = []
  const top = geo.height - geo.margin
  const bottom = geo.margin
  const contentH = top - bottom
  const left = geo.margin
  let target!: Target
  let y = top
  let atTop = true
  let overflowed = false

  const fresh = (overflow = true) => {
    target = { page: doc.addPage([geo.width, geo.height]), links: [], heads: [] }
    pages.push(target)
    y = top
    atTop = true
    overflowed = overflow
  }
  const place = (f: Frag, gap: number) => {
    f.draw(target, left, y - gap)
    y -= gap + f.h
    atTop = false
  }
  const chainHeight = (i: number, gap: number) => {
    let h = gap + frags[i].h
    let j = i
    for (let guard = 0; frags[j].keepNext && j + 1 < frags.length && guard < 30; guard++) {
      j++
      if (frags[j].pageBreak || frags[j].breakBefore) break
      h += frags[j].before + frags[j].h
      const g = frags[j].group
      if (!frags[j].keepNext && g && g.i === 0 && g.n > 1 && frags[j + 1]) h += frags[j + 1].h
    }
    return h
  }

  /** The rest of a split row keeps its table's repeating header. */
  const carry = (from: Frag, rest: Frag): Frag => {
    rest.repeat = from.repeat
    rest.before = 0
    return rest
  }

  fresh(false)
  let pending = false
  for (let i = 0; i < frags.length; i++) {
    if (i % 150 === 0) {
      if (isCancelled?.()) throw new RenderCancelled()
      report(pages.length, i / frags.length)
      await tick()
    }
    let f = frags[i]
    if (f.pageBreak) {
      if (pending) fresh(false)
      pending = true
      continue
    }
    if (pending) {
      fresh(false)
      pending = false
    }
    if (f.breakBefore && !atTop) fresh(false)
    // Blank paragraphs that spill onto a new page would just push the text down.
    if (f.blank && atTop && overflowed) continue

    for (let guard = 0; guard < 1000; guard++) {
      let gap = atTop ? 0 : f.before
      let avail = y - gap - bottom
      if (atTop && f.repeat) {
        const hh = f.repeat.reduce((a, r) => a + r.h, 0)
        if (hh + Math.min(f.h, contentH / 4) <= contentH) {
          for (const r of f.repeat) place(r, 0)
          gap = 0
          avail = y - bottom
          if (f.h > avail) {
            const parts = f.split?.(avail)
            if (parts) {
              place(parts[0], 0)
              fresh()
              f = carry(f, parts[1])
              continue
            }
          }
          place(f, 0)
          break
        }
      }
      if (!atTop) {
        if (f.keepNext) {
          const need = chainHeight(i, gap)
          if (need > avail && need - gap <= contentH * 0.7) {
            fresh()
            continue
          }
        }
        const g = f.group
        const next = frags[i + 1]
        if (g && next && f.h <= avail && f.h + next.h > avail) {
          // Orphan: don't leave a paragraph's first line alone at the bottom.
          // Widow: don't push its last line alone onto the next page.
          if (g.i === 0 || (g.i === g.n - 2 && g.i >= 2)) {
            fresh()
            continue
          }
        }
        if (f.h > avail) {
          const parts = f.split && avail > 36 && f.h > contentH * 0.4 ? f.split(avail) : null
          if (parts) {
            place(parts[0], gap)
            fresh()
            f = carry(f, parts[1])
            continue
          }
          fresh()
          continue
        }
      } else if (f.h > avail && f.split) {
        const parts = f.split(avail)
        if (parts) {
          place(parts[0], 0)
          fresh()
          f = carry(f, parts[1])
          continue
        }
      }
      place(f, gap)
      break
    }
  }
  report(pages.length, 1)
  return pages
}

// ---------------------------------------------------------------------------

function analyse(model: DocModel, winAnsi: Set<number>) {
  let needsUnicode = false
  const variants = [true, false, false, false]
  const visit = (blocks: Block[]) => {
    for (const b of blocks) {
      if (b.kind === "paragraph") {
        const bold = !!b.heading || !!b.props.bold
        const italic = !!b.props.italic
        if (bold || italic) variants[(bold ? 1 : 0) + (italic ? 2 : 0)] = true
        for (const s of b.spans) {
          const sb = bold || !!s.bold
          const si = italic || !!s.italic
          variants[(sb ? 1 : 0) + (si ? 2 : 0)] = true
          if (!needsUnicode) {
            for (const ch of cleanText(s.text)) {
              const cp = ch.codePointAt(0) ?? 0
              if (cp > 0x7e && !winAnsi.has(cp)) {
                needsUnicode = true
                break
              }
            }
          }
        }
      } else if (b.kind === "list") b.items.forEach((it) => visit(it.blocks))
      else if (b.kind === "table") b.rows.forEach((r) => r.cells.forEach((c) => visit(c.blocks)))
    }
  }
  visit(model.blocks)
  return { needsUnicode, variants }
}

function sniff(data: Uint8Array): "png" | "jpeg" | null {
  if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return "png"
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpeg"
  return null
}

function addLinks(doc: PDFDocument, t: Target): void {
  if (!t.links.length) return
  const refs = t.links.map((l) =>
    doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: l.rect,
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(l.href.replace(/[^\x21-\x7E]/g, (c) => encodeURIComponent(c))) },
      }),
    ),
  )
  t.page.node.set(PDFName.of("Annots"), doc.context.obj(refs))
}

/** Bookmarks from headings, nested by level, so viewers show a clickable outline. */
function addOutline(doc: PDFDocument, pages: Target[]): void {
  const items = pages.flatMap((t) => t.heads.map((h) => ({ ...h, page: t.page.ref })))
  if (items.length < 2) return
  const ctx = doc.context
  interface Node {
    ref: PDFRef
    children: Node[]
    item?: (typeof items)[number]
  }
  const root: Node = { ref: ctx.nextRef(), children: [] }
  const stack: { level: number; node: Node }[] = [{ level: 0, node: root }]
  for (const item of items) {
    while (stack.length > 1 && stack[stack.length - 1].level >= item.level) stack.pop()
    const node: Node = { ref: ctx.nextRef(), children: [], item }
    stack[stack.length - 1].node.children.push(node)
    stack.push({ level: item.level, node })
  }
  const count = (n: Node): number => n.children.reduce((sum, c) => sum + 1 + count(c), 0)
  const write = (parent: Node) => {
    parent.children.forEach((node, i) => {
      const item = node.item!
      const dict = ctx.obj({
        Title: PDFHexString.fromText(item.title || "Untitled"),
        Parent: parent.ref,
        Dest: [item.page, "XYZ", null, item.y, null],
      })
      if (i > 0) dict.set(PDFName.of("Prev"), parent.children[i - 1].ref)
      if (i < parent.children.length - 1) dict.set(PDFName.of("Next"), parent.children[i + 1].ref)
      if (node.children.length) {
        dict.set(PDFName.of("First"), node.children[0].ref)
        dict.set(PDFName.of("Last"), node.children[node.children.length - 1].ref)
        dict.set(PDFName.of("Count"), ctx.obj(count(node)))
      }
      ctx.assign(node.ref, dict)
      write(node)
    })
  }
  write(root)
  ctx.assign(
    root.ref,
    ctx.obj({ Type: "Outlines", First: root.children[0].ref, Last: root.children[root.children.length - 1].ref, Count: count(root) }),
  )
  doc.catalog.set(PDFName.of("Outlines"), root.ref)
}

export async function renderPdf(model: DocModel, opts: RenderOptions): Promise<RenderResult> {
  const [width, height] = PAGE_SIZES[opts.pageSize]
  const margin = MARGINS[opts.margins]
  const doc = await PDFDocument.create()
  const sets = await standardCharsets()
  const { needsUnicode, variants } = analyse(model, sets.winAnsi)
  const fonts = await createFontBook(doc, opts.font, { needsUnicode, variants, loadFont: opts.loadFont })

  const images = new Map<ImageBlock, PDFImage>()
  let skippedImages = 0
  const pending: ImageBlock[] = []
  forEachImage(model.blocks, (img) => pending.push(img))
  for (const img of pending) {
    const kind = sniff(img.data)
    try {
      if (kind === "png") images.set(img, await doc.embedPng(img.data))
      else if (kind === "jpeg") images.set(img, await doc.embedJpg(img.data))
      else skippedImages++
    } catch {
      skippedImages++
    }
  }

  const env: Env = {
    doc,
    fonts,
    base: opts.font === "serif" ? 12 : 11,
    contentW: width - margin * 2,
    contentH: height - margin * 2,
    images,
  }
  const report = (stage: "layout" | "pages" | "save", fraction: number, pages: number) => opts.onProgress?.({ stage, fraction, pages })

  const box: Box = { x: 0, w: env.contentW }
  const join = new Joiner(false)
  for (let i = 0; i < model.blocks.length; i++) {
    if (i % 40 === 0) {
      if (opts.isCancelled?.()) throw new RenderCancelled()
      report("layout", i / model.blocks.length, 0)
      await tick()
    }
    join.add(measureBlock(model.blocks[i], box, env, {}))
  }
  const frags = join.result().frags
  // Trailing blank paragraphs and page breaks would only add empty pages.
  while (frags.length && (frags[frags.length - 1].pageBreak || frags[frags.length - 1].blank)) frags.pop()

  const pages = await paginate(frags, doc, { width, height, margin }, (n, f) => report("pages", f, n), opts.isCancelled)

  pages.forEach((t, i) => {
    addLinks(doc, t)
    if (opts.pageNumbers) {
      const label = String(i + 1)
      const font = fonts.regular()
      const size = 9
      const w = fonts.width(font, label, size)
      t.page.drawText(label, { x: (width - w) / 2, y: Math.max(14, margin / 2 - size / 2), size, font, color: MUTED })
    }
  })

  addOutline(doc, pages)
  if (opts.title) doc.setTitle(opts.title)
  doc.setCreator("Plagiacheck")
  doc.setProducer("Plagiacheck Word to PDF")
  doc.setCreationDate(new Date())
  doc.setModificationDate(new Date())

  report("save", 0, pages.length)
  await tick()
  const bytes = await doc.save({ useObjectStreams: true })
  report("save", 1, pages.length)
  return {
    bytes,
    pages: pages.length,
    replaced: [...fonts.replaced.entries()],
    skippedImages,
    unicodeFont: fonts.unicode,
  }
}
