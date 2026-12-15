/**
 * Reads the parts of a .docx that mammoth's HTML leaves out: paragraph
 * formatting from styles and direct formatting (alignment, indents, spacing,
 * line spacing, sizes, colours), list numbering as Word would display it,
 * picture sizes, section breaks and the page setup.
 *
 * Works on the raw XML with a small tag scanner (no DOM), so it runs in the
 * browser and in Node alike. Everything is best-effort: when a part is
 * missing or unusual we simply return less information.
 */
import { strFromU8, unzipSync } from "fflate"

/** Paragraph properties in Word units (twentieths of a point). */
export interface PPr {
  styleId?: string
  jc?: string
  left?: number
  right?: number
  /** Positive: first-line indent. Negative: hanging indent. */
  first?: number
  before?: number
  after?: number
  line?: number
  lineRule?: string
  keepNext?: boolean
  pageBreakBefore?: boolean
  contextual?: boolean
  numId?: string
  ilvl?: number
}

/** Run properties; size in points. */
export interface RPr {
  size?: number
  bold?: boolean
  italic?: boolean
  color?: string
  caps?: boolean
  font?: string
  fontTheme?: string
}

export interface ResolvedStyle {
  pPr: PPr
  rPr: RPr
  known: boolean
}

export interface DirectParagraph {
  /** Letters and digits of the paragraph text, used to line it up with mammoth's paragraphs. */
  key: string
  pPr: PPr
  label?: string
  breakAfter?: boolean
}

export interface DocxInfo {
  paragraphs: DirectParagraph[]
  /** Display size (points) of each picture in document order; null when unknown. */
  extents: ({ width: number; height: number } | null)[]
  resolveStyle: (styleId: string | null | undefined) => ResolvedStyle
  page?: { width: number; height: number; top: number; right: number; bottom: number; left: number }
  /** Name of the document's body font, e.g. "Calibri" or "Times New Roman". */
  bodyFont?: string
}

// ---------------------------------------------------------------------------
// Tiny XML scanner

const TOKEN_RE = /<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|<[!?][^>]*>|([^<]+)/g
const attrCache = new Map<string, RegExp>()

function attr(raw: string, name: string): string | undefined {
  let re = attrCache.get(name)
  if (!re) {
    re = new RegExp(`(?:^|\\s)${name.replace(/[.:]/g, "\\$&")}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    attrCache.set(name, re)
  }
  const m = re.exec(raw)
  if (!m) return undefined
  return decodeEntities(m[1] ?? m[2] ?? "")
}

function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s
  return s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (all, e: string) => {
    const k = e.toLowerCase()
    if (k === "lt") return "<"
    if (k === "gt") return ">"
    if (k === "amp") return "&"
    if (k === "quot") return '"'
    if (k === "apos") return "'"
    const code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all
  })
}

interface ScanHandlers {
  open?: (name: string, raw: string, stack: string[], selfClosing: boolean) => void
  close?: (name: string, stack: string[]) => void
  text?: (text: string, stack: string[]) => void
}

/**
 * Stream through XML calling handlers with the stack of open ancestors.
 * Subtrees named in `skip` are ignored entirely (tracked changes, the
 * "Choice" half of compatibility content, deleted text).
 */
function scan(xml: string, h: ScanHandlers, skip: Set<string> = SKIP): void {
  const stack: string[] = []
  let skipping = 0
  TOKEN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TOKEN_RE.exec(xml))) {
    if (m[5] !== undefined) {
      if (!skipping && h.text) h.text(m[5], stack)
      continue
    }
    const name = m[2]
    if (!name) continue
    const closing = m[1] === "/"
    const selfClosing = m[4] === "/" || /\/\s*$/.test(m[3] ?? "")
    if (closing) {
      if (skipping) {
        skipping--
        stack.pop()
        continue
      }
      // Tolerate stray closers: pop up to the matching name.
      const at = stack.lastIndexOf(name)
      if (at < 0) continue
      while (stack.length > at + 1) stack.pop()
      stack.pop()
      h.close?.(name, stack)
      continue
    }
    if (skipping) {
      if (!selfClosing) {
        skipping++
        stack.push(name)
      }
      continue
    }
    if (skip.has(name)) {
      if (!selfClosing) {
        skipping = 1
        stack.push(name)
      }
      continue
    }
    h.open?.(name, m[3] ?? "", stack, selfClosing)
    if (!selfClosing) stack.push(name)
    else h.close?.(name, stack)
  }
}

const SKIP = new Set([
  "mc:Choice",
  "w:pPrChange",
  "w:rPrChange",
  "w:sectPrChange",
  "w:tblPrChange",
  "w:trPrChange",
  "w:tcPrChange",
  "w:numberingChange",
  "w:del",
  "w:moveFrom",
])

function num(v: string | undefined): number | undefined {
  if (v === undefined) return undefined
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : undefined
}

function on(raw: string): boolean {
  const v = attr(raw, "w:val")
  return v === undefined || !(v === "0" || v === "false" || v === "off" || v === "none")
}

function applyPPr(t: PPr, name: string, raw: string, parent: string): void {
  if (parent === "w:numPr") {
    if (name === "w:ilvl") t.ilvl = num(attr(raw, "w:val"))
    else if (name === "w:numId") t.numId = attr(raw, "w:val")
    return
  }
  switch (name) {
    case "w:pStyle":
      t.styleId = attr(raw, "w:val")
      break
    case "w:jc":
      t.jc = attr(raw, "w:val")
      break
    case "w:ind": {
      const left = num(attr(raw, "w:left") ?? attr(raw, "w:start"))
      const right = num(attr(raw, "w:right") ?? attr(raw, "w:end"))
      const firstLine = num(attr(raw, "w:firstLine"))
      const hanging = num(attr(raw, "w:hanging"))
      if (left !== undefined) t.left = left
      if (right !== undefined) t.right = right
      if (hanging !== undefined) t.first = -hanging
      else if (firstLine !== undefined) t.first = firstLine
      break
    }
    case "w:spacing": {
      const before = num(attr(raw, "w:before"))
      const after = num(attr(raw, "w:after"))
      const line = num(attr(raw, "w:line"))
      if (before !== undefined) t.before = before
      if (after !== undefined) t.after = after
      if (attr(raw, "w:beforeAutospacing") === "1") t.before = 280
      if (attr(raw, "w:afterAutospacing") === "1") t.after = 280
      if (line !== undefined) {
        t.line = line
        t.lineRule = attr(raw, "w:lineRule") ?? "auto"
      }
      break
    }
    case "w:keepNext":
      t.keepNext = on(raw)
      break
    case "w:pageBreakBefore":
      t.pageBreakBefore = on(raw)
      break
    case "w:contextualSpacing":
      t.contextual = on(raw)
      break
  }
}

function applyRPr(t: RPr, name: string, raw: string): void {
  switch (name) {
    case "w:sz": {
      const v = num(attr(raw, "w:val"))
      if (v) t.size = v / 2
      break
    }
    case "w:b":
      t.bold = on(raw)
      break
    case "w:i":
      t.italic = on(raw)
      break
    case "w:caps":
    case "w:smallCaps":
      t.caps = on(raw)
      break
    case "w:color": {
      const v = attr(raw, "w:val")
      if (v && /^[0-9a-f]{6}$/i.test(v)) t.color = v.toUpperCase()
      else if (v === "auto") t.color = undefined
      break
    }
    case "w:rFonts": {
      const font = attr(raw, "w:ascii") ?? attr(raw, "w:hAnsi")
      const theme = attr(raw, "w:asciiTheme") ?? attr(raw, "w:hAnsiTheme")
      if (font) t.font = font
      if (theme) t.fontTheme = theme
      break
    }
  }
}

function mergePPr(into: PPr, from: PPr): PPr {
  for (const k of Object.keys(from) as (keyof PPr)[]) {
    if (k === "styleId") continue
    if (from[k] !== undefined) (into as Record<string, unknown>)[k] = from[k]
  }
  return into
}

function mergeRPr(into: RPr, from: RPr): RPr {
  for (const k of Object.keys(from) as (keyof RPr)[]) {
    if (from[k] !== undefined) (into as Record<string, unknown>)[k] = from[k]
  }
  return into
}

// ---------------------------------------------------------------------------
// styles.xml

interface StyleDef {
  id: string
  type: string
  name?: string
  basedOn?: string
  isDefault: boolean
  pPr: PPr
  rPr: RPr
}

function parseStyles(xml: string) {
  const styles = new Map<string, StyleDef>()
  const defaults = { pPr: {} as PPr, rPr: {} as RPr }
  let cur: StyleDef | null = null
  scan(xml, {
    open(name, raw, stack) {
      const parent = stack[stack.length - 1]
      if (name === "w:style") {
        cur = {
          id: attr(raw, "w:styleId") ?? "",
          type: attr(raw, "w:type") ?? "paragraph",
          isDefault: attr(raw, "w:default") === "1" || attr(raw, "w:default") === "true",
          pPr: {},
          rPr: {},
        }
        return
      }
      if (cur && parent === "w:style") {
        if (name === "w:name") cur.name = attr(raw, "w:val")
        else if (name === "w:basedOn") cur.basedOn = attr(raw, "w:val")
        return
      }
      const owner = parent === "w:numPr" ? stack[stack.length - 3] : stack[stack.length - 2]
      if ((parent === "w:pPr" || parent === "w:numPr") && (owner === "w:style" || owner === "w:pPrDefault")) {
        const target = owner === "w:style" ? cur?.pPr : defaults.pPr
        if (target) applyPPr(target, name, raw, parent)
      } else if (parent === "w:rPr" && (owner === "w:style" || owner === "w:rPrDefault")) {
        const target = owner === "w:style" ? cur?.rPr : defaults.rPr
        if (target) applyRPr(target, name, raw)
      }
    },
    close(name) {
      if (name === "w:style" && cur) {
        if (cur.id) styles.set(cur.id, cur)
        cur = null
      }
    },
  })
  return { styles, defaults }
}

// ---------------------------------------------------------------------------
// numbering.xml

interface Level {
  start: number
  fmt: string
  text: string
  font?: string
  legal?: boolean
}

interface Numbering {
  abstracts: Map<string, Level[]>
  nums: Map<string, { abs: string; overrides: Map<number, number> }>
}

function parseNumbering(xml: string): Numbering {
  const abstracts = new Map<string, Level[]>()
  const nums = new Map<string, { abs: string; overrides: Map<number, number> }>()
  let absId: string | null = null
  let level: Level | null = null
  let numId: string | null = null
  let overrideLvl: number | null = null
  scan(xml, {
    open(name, raw, stack) {
      const parent = stack[stack.length - 1]
      if (name === "w:abstractNum") {
        absId = attr(raw, "w:abstractNumId") ?? null
        if (absId !== null) abstracts.set(absId, [])
      } else if (name === "w:lvl" && parent === "w:abstractNum" && absId !== null) {
        const ilvl = num(attr(raw, "w:ilvl")) ?? 0
        level = { start: 1, fmt: "decimal", text: "" }
        abstracts.get(absId)![ilvl] = level
      } else if (level && parent === "w:lvl") {
        if (name === "w:start") level.start = num(attr(raw, "w:val")) ?? 1
        else if (name === "w:numFmt") level.fmt = attr(raw, "w:val") ?? "decimal"
        else if (name === "w:lvlText") level.text = attr(raw, "w:val") ?? ""
        else if (name === "w:isLgl") level.legal = on(raw)
      } else if (level && name === "w:rFonts" && parent === "w:rPr") {
        level.font = attr(raw, "w:ascii") ?? attr(raw, "w:hAnsi")
      } else if (name === "w:num") {
        numId = attr(raw, "w:numId") ?? null
        if (numId !== null) nums.set(numId, { abs: "", overrides: new Map() })
      } else if (numId !== null && name === "w:abstractNumId" && parent === "w:num") {
        nums.get(numId)!.abs = attr(raw, "w:val") ?? ""
      } else if (numId !== null && name === "w:lvlOverride") {
        overrideLvl = num(attr(raw, "w:ilvl")) ?? null
      } else if (numId !== null && overrideLvl !== null && name === "w:startOverride") {
        const v = num(attr(raw, "w:val"))
        if (v !== undefined) nums.get(numId)!.overrides.set(overrideLvl, v)
      }
    },
    close(name) {
      if (name === "w:lvl") level = null
      else if (name === "w:abstractNum") absId = null
      else if (name === "w:num") numId = null
      else if (name === "w:lvlOverride") overrideLvl = null
    },
  })
  return { abstracts, nums }
}

function letters(n: number, upper: boolean): string {
  if (n < 1) return String(n)
  const ch = String.fromCharCode(97 + ((n - 1) % 26))
  const s = ch.repeat(Math.floor((n - 1) / 26) + 1)
  return upper ? s.toUpperCase() : s
}

function roman(n: number, upper: boolean): string {
  if (n < 1 || n > 3999) return String(n)
  const table: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ]
  let out = ""
  for (const [v, s] of table) {
    while (n >= v) {
      out += s
      n -= v
    }
  }
  return upper ? out.toUpperCase() : out
}

function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case "lowerLetter":
      return letters(n, false)
    case "upperLetter":
      return letters(n, true)
    case "lowerRoman":
      return roman(n, false)
    case "upperRoman":
      return roman(n, true)
    case "decimalZero":
      return n < 10 ? `0${n}` : String(n)
    case "ordinal": {
      const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"
      return `${n}${s}`
    }
    case "none":
      return ""
    default:
      return String(n)
  }
}

/** Word stores many bullets as Symbol / Wingdings private-use characters. */
const PUA_BULLETS: Record<number, string> = {
  0xf0b7: "•",
  0xf0a7: "▪",
  0xf0d8: "➢",
  0xf076: "❖",
  0xf0fc: "✓",
  0xf06c: "●",
  0xf06e: "■",
  0xf071: "❑",
  0xf075: "◆",
  0xf0a8: "□",
  0xf0e0: "→",
  0xf0e8: "→",
}

function bulletText(text: string, font?: string): string {
  const t = text.trim()
  if (!t) return ""
  const cp = t.codePointAt(0) ?? 0
  if (PUA_BULLETS[cp]) return PUA_BULLETS[cp]
  if (cp >= 0xe000 && cp <= 0xf8ff) return "\u2022"
  if (t === "o" && (!font || /courier/i.test(font))) return "◦"
  if (/wingdings|symbol|webdings/i.test(font ?? "")) return "•"
  return t
}

function makeCounter(numbering: Numbering | null) {
  const counters = new Map<string, (number | undefined)[]>()
  return (numId: string | undefined, ilvl: number | undefined): string | undefined => {
    if (!numbering || !numId || numId === "0") return undefined
    const n = numbering.nums.get(numId)
    if (!n) return undefined
    const levels = numbering.abstracts.get(n.abs)
    const lvlIndex = Math.max(0, Math.min(8, ilvl ?? 0))
    const lvl = levels?.[lvlIndex]
    if (!levels || !lvl) return undefined
    const key = n.overrides.size ? `n${numId}` : `a${n.abs}`
    let c = counters.get(key)
    if (!c) {
      c = []
      counters.set(key, c)
    }
    const current = c[lvlIndex]
    c[lvlIndex] = current === undefined ? n.overrides.get(lvlIndex) ?? lvl.start : current + 1
    for (let j = lvlIndex + 1; j < 9; j++) c[j] = undefined
    if (lvl.fmt === "bullet") return bulletText(lvl.text, lvl.font)
    if (lvl.fmt === "none") return ""
    const counts = c
    return lvl.text.replace(/%([1-9])/g, (_, d: string) => {
      const i = Number(d) - 1
      const ref = levels[i]
      const value = counts[i] ?? n.overrides.get(i) ?? ref?.start ?? 1
      return formatNumber(value, lvl.legal ? "decimal" : ref?.fmt ?? "decimal")
    })
  }
}

// ---------------------------------------------------------------------------
// document.xml

/** Letters and digits only: robust against tabs, symbols and spacing differences. */
export function textKey(text: string): string {
  return text
    .replace(/[^0-9A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/g, "")
    .slice(0, 400)
}

function vmlSize(style: string | undefined): { width: number; height: number } | null {
  if (!style) return null
  const read = (prop: string) => {
    const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([\\d.]+)\\s*(pt|in|px|cm|mm)?`, "i").exec(style)
    if (!m) return undefined
    const v = parseFloat(m[1])
    const unit = (m[2] ?? "px").toLowerCase()
    return unit === "pt" ? v : unit === "in" ? v * 72 : unit === "cm" ? (v * 72) / 2.54 : unit === "mm" ? (v * 72) / 25.4 : v * 0.75
  }
  const width = read("width")
  const height = read("height")
  return width && height ? { width, height } : null
}

const DRAWING_PATH = ["a:graphic", "a:graphicData", "pic:pic", "pic:blipFill"]

function parseDocument(xml: string, resolve: (id: string | undefined) => ResolvedStyle, nextLabel: ReturnType<typeof makeCounter>) {
  interface Rec extends DirectParagraph {
    text: string
  }
  const paragraphs: Rec[] = []
  const open: Rec[] = []
  const extents: ({ width: number; height: number } | null)[] = []
  const sections: { para: number | null; type?: string; page?: DocxInfo["page"] }[] = []
  let section: (typeof sections)[number] | null = null
  let inText = 0
  let drawing: { width: number; height: number } | null = null
  let shape: { width: number; height: number } | null = null

  scan(xml, {
    open(name, raw, stack, selfClosing) {
      const parent = stack[stack.length - 1]
      if (name === "w:p") {
        const rec: Rec = { key: "", text: "", pPr: {} }
        paragraphs.push(rec)
        if (!selfClosing) open.push(rec)
        return
      }
      const top = open[open.length - 1]
      if (top && (parent === "w:pPr" || parent === "w:numPr")) {
        const owner = parent === "w:numPr" ? stack[stack.length - 3] : stack[stack.length - 2]
        if (owner === "w:p") applyPPr(top.pPr, name, raw, parent)
      }
      if (name === "w:sectPr") {
        section = { para: parent === "w:pPr" && top ? paragraphs.lastIndexOf(top) : null }
        sections.push(section)
        return
      }
      if (section && parent === "w:sectPr") {
        if (name === "w:type") section.type = attr(raw, "w:val")
        else if (name === "w:pgSz") {
          const w = num(attr(raw, "w:w"))
          const h = num(attr(raw, "w:h"))
          if (w && h) section.page = { ...(section.page ?? DEFAULT_PAGE), width: w / 20, height: h / 20 }
        } else if (name === "w:pgMar") {
          const m = (k: string) => Math.abs(num(attr(raw, k)) ?? 1440) / 20
          section.page = { ...(section.page ?? DEFAULT_PAGE), top: m("w:top"), right: m("w:right"), bottom: m("w:bottom"), left: m("w:left") }
        }
        return
      }
      if (name === "w:t" && !selfClosing) {
        inText++
        return
      }
      if (name === "wp:inline" || name === "wp:anchor") {
        drawing = null
        return
      }
      if (name === "wp:extent" && (parent === "wp:inline" || parent === "wp:anchor")) {
        const cx = num(attr(raw, "cx"))
        const cy = num(attr(raw, "cy"))
        if (cx && cy) drawing = { width: cx / 12700, height: cy / 12700 }
        return
      }
      if (name === "a:blip") {
        const n = stack.length
        const host = stack[n - 5]
        const path = stack.slice(n - 4)
        if ((host === "wp:inline" || host === "wp:anchor") && path.every((p, i) => p === DRAWING_PATH[i])) {
          if (attr(raw, "r:embed") || attr(raw, "r:link")) extents.push(drawing)
        }
        return
      }
      if (name === "v:shape" || name === "v:rect" || name === "v:roundrect") {
        shape = vmlSize(attr(raw, "style"))
        return
      }
      if (name === "v:imagedata" && attr(raw, "r:id")) {
        extents.push(shape)
      }
    },
    close(name) {
      if (name === "w:t") inText = Math.max(0, inText - 1)
      else if (name === "w:sectPr") section = null
      else if (name === "w:p") {
        const rec = open.pop()
        if (!rec) return
        rec.key = textKey(rec.text)
        const style = resolve(rec.pPr.styleId)
        const numId = rec.pPr.numId ?? style.pPr.numId
        const ilvl = rec.pPr.ilvl ?? style.pPr.ilvl
        rec.label = nextLabel(numId, ilvl)
      }
    },
    text(t) {
      const top = open[open.length - 1]
      if (inText && top) top.text += decodeEntities(t)
    },
  })

  // A section that starts on a new page puts a page break after the last
  // paragraph of the previous section. The default section type is "nextPage".
  for (let i = 0; i < sections.length - 1; i++) {
    const end = sections[i].para
    const nextType = sections[i + 1].type ?? "nextPage"
    if (end !== null && nextType !== "continuous" && paragraphs[end]) paragraphs[end].breakAfter = true
  }
  const body = sections.find((s) => s.para === null) ?? sections[sections.length - 1]
  return {
    paragraphs: paragraphs.map(({ text: _text, ...rest }) => rest),
    extents,
    page: body?.page,
  }
}

const DEFAULT_PAGE = { width: 612, height: 792, top: 72, right: 72, bottom: 72, left: 72 }

// ---------------------------------------------------------------------------

function themeFonts(xml: string | null): { major?: string; minor?: string } {
  if (!xml) return {}
  const major = /<a:majorFont>[\s\S]*?<a:latin\s[^>]*typeface="([^"]*)"/.exec(xml)?.[1]
  const minor = /<a:minorFont>[\s\S]*?<a:latin\s[^>]*typeface="([^"]*)"/.exec(xml)?.[1]
  return { major, minor }
}

export function readDocxInfo(bytes: Uint8Array): DocxInfo {
  const wanted = new Set(["word/document.xml", "word/styles.xml", "word/numbering.xml", "word/theme/theme1.xml"])
  let files: Record<string, Uint8Array> = {}
  try {
    files = unzipSync(bytes, { filter: (f) => wanted.has(f.name) })
  } catch {
    files = {}
  }
  const text = (name: string) => (files[name] ? strFromU8(files[name]) : null)

  const stylesXml = text("word/styles.xml")
  const { styles, defaults } = stylesXml ? parseStyles(stylesXml) : { styles: new Map<string, StyleDef>(), defaults: { pPr: {}, rPr: {} } }
  const defaultParaStyle = [...styles.values()].find((s) => s.type === "paragraph" && s.isDefault) ?? styles.get("Normal")

  const cache = new Map<string, ResolvedStyle>()
  const resolveStyle = (styleId: string | null | undefined): ResolvedStyle => {
    const id = styleId && styles.has(styleId) ? styleId : defaultParaStyle?.id ?? ""
    const hit = cache.get(id)
    if (hit) return hit
    const chain: StyleDef[] = []
    let s = styles.get(id)
    const seen = new Set<string>()
    while (s && !seen.has(s.id) && chain.length < 20) {
      seen.add(s.id)
      chain.unshift(s)
      s = s.basedOn ? styles.get(s.basedOn) : undefined
    }
    const pPr = mergePPr({}, defaults.pPr)
    const rPr = mergeRPr({}, defaults.rPr)
    for (const def of chain) {
      mergePPr(pPr, def.pPr)
      mergeRPr(rPr, def.rPr)
      if (def.pPr.numId !== undefined) pPr.numId = def.pPr.numId
    }
    const out = { pPr, rPr, known: chain.length > 0 }
    cache.set(id, out)
    return out
  }

  const numberingXml = text("word/numbering.xml")
  const nextLabel = makeCounter(numberingXml ? parseNumbering(numberingXml) : null)
  const docXml = text("word/document.xml")
  const doc = docXml ? parseDocument(docXml, resolveStyle, nextLabel) : { paragraphs: [], extents: [], page: undefined }

  const base = resolveStyle(null).rPr
  const theme = themeFonts(text("word/theme/theme1.xml"))
  const bodyFont = base.font ?? (base.fontTheme ? (/major/i.test(base.fontTheme) ? theme.major : theme.minor) : theme.minor)

  return { ...doc, resolveStyle, bodyFont }
}
