/**
 * Deterministic SVG builders for the Chart, Infographic and Thumbnail tools.
 *
 * The AI only ever returns a JSON spec (labels, numbers, short text, hex
 * colours). Every visual decision is made here, so output is predictable and
 * text is always crisp. The module is pure (no DOM, no Node APIs, no network):
 * the API route renders the first version, and the tool pages import the same
 * functions to re-render after the user edits data, text, colours, layout or
 * size, without another AI call.
 *
 * Safety: every string that reaches the markup goes through escapeXml, every
 * colour through normalizeHex, and every number through num(). Nothing from
 * the model or the user is ever inserted as raw markup.
 */

// ============================================================================
// Primitives
// ============================================================================

/** Escape text for XML and drop control characters that make SVG invalid. */
export function escapeXml(value: unknown): string {
  if (value == null) return ""
  let out = ""
  for (const ch of String(value)) {
    const code = ch.codePointAt(0) ?? 0
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 0xfffe || code === 0xffff) continue
    if (ch === "&") out += "&amp;"
    else if (ch === "<") out += "&lt;"
    else if (ch === ">") out += "&gt;"
    else if (ch === '"') out += "&quot;"
    else if (ch === "'") out += "&apos;"
    else out += ch
  }
  return out
}

/** Numbers in attributes: finite, two decimals max, never "-0". */
function num(n: number): string {
  if (!Number.isFinite(n)) return "0"
  const r = Math.round(n * 100) / 100
  return String(r === 0 ? 0 : r)
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v)
}

/** Collapse whitespace, trim and cap a value coming from the model or a form. */
export function cleanText(v: unknown, max: number): string {
  if (v == null) return ""
  if (typeof v !== "string" && typeof v !== "number") return ""
  const s = String(v).replace(/\s+/g, " ").trim()
  return Array.from(s).slice(0, max).join("")
}

/** Like cleanText but keeps paragraph breaks (for longer bodies). */
function cleanBody(v: unknown, max: number): string {
  if (typeof v !== "string") return cleanText(v, max)
  const s = v
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim()
  return Array.from(s).slice(0, max).join("")
}

/** FNV-1a. Used for deterministic ids and decoration seeds. */
function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function seeded(seed: number): () => number {
  let a = seed || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ============================================================================
// Text measurement and wrapping
// ============================================================================

export type FontKind = "sans" | "serif" | "mono"

const FONT_FAMILY: Record<FontKind, string> = {
  sans: "Helvetica, Arial, 'Liberation Sans', sans-serif",
  serif: "Georgia, 'Times New Roman', Times, serif",
  mono: "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
}

// Helvetica advance widths (1/1000 em) for ASCII 32-126. Arial and Liberation
// Sans share these metrics, so wrapping matches what browsers actually draw.
const W_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
]
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584,
]

function isWide(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    code >= 0x1f000
  )
}

function charUnits(code: number, bold: boolean): number {
  if (code >= 32 && code <= 126) return (bold ? W_BOLD : W_REGULAR)[code - 32]
  if (code < 32) return 0
  if (isWide(code)) return 1000
  if (code === 0x2026 || code === 0x2014) return 1000
  if (code === 0x2013) return 556
  if (code >= 0x2018 && code <= 0x201f) return bold ? 500 : 333
  if (code >= 0xc0 && code <= 0x24f) return bold ? 640 : 600
  return 640
}

export interface MeasureOptions {
  font?: FontKind
  bold?: boolean
  /** Extra space between characters, in px (SVG letter-spacing). */
  spacing?: number
}

/** Approximate rendered width of `text` in px at `size`. */
export function measureText(text: string, size: number, o: MeasureOptions = {}): number {
  const font = o.font ?? "sans"
  let units = 0
  let count = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    units += font === "mono" ? (isWide(code) ? 1000 : 602) : charUnits(code, !!o.bold)
    count++
  }
  // Georgia is wider than Helvetica, especially in bold.
  const factor = font === "serif" ? (o.bold ? 1.12 : 1.06) : 1
  return (units / 1000) * size * factor + (o.spacing ?? 0) * Math.max(0, count - 1)
}

function sliceToWidth(word: string, maxWidth: number, size: number, o: MeasureOptions): string {
  const chars = Array.from(word)
  let out = ""
  for (const ch of chars) {
    if (out && measureText(out + ch, size, o) > maxWidth) break
    out += ch
  }
  return out || chars[0] || ""
}

/** Wrap text into lines no wider than `maxWidth` px. Long words are split. */
export function wrapText(text: string, maxWidth: number, size: number, o: MeasureOptions = {}): string[] {
  const out: string[] = []
  const width = Math.max(size, maxWidth)
  const paragraphs = String(text ?? "").replace(/\r\n?/g, "\n").split("\n")
  for (const para of paragraphs) {
    const words = para.split(/[ \t]+/).filter(Boolean)
    let line = ""
    for (const original of words) {
      let w = original
      while (measureText(w, size, o) > width) {
        if (line) {
          out.push(line)
          line = ""
        }
        const head = sliceToWidth(w, width, size, o)
        out.push(head)
        w = w.slice(head.length)
      }
      if (!w) continue
      const candidate = line ? `${line} ${w}` : w
      if (line && measureText(candidate, size, o) > width) {
        out.push(line)
        line = w
      } else {
        line = candidate
      }
    }
    if (line) out.push(line)
  }
  return out
}

function ellipsize(text: string, maxWidth: number, size: number, o: MeasureOptions = {}): string {
  if (measureText(text, size, o) <= maxWidth) return text
  let chars = Array.from(text)
  while (chars.length > 1 && measureText(chars.join("").trimEnd() + "…", size, o) > maxWidth) chars = chars.slice(0, -1)
  return chars.join("").trimEnd() + "…"
}

function clampLines(lines: string[], max: number, maxWidth: number, size: number, o: MeasureOptions = {}): string[] {
  if (lines.length <= max) return lines
  const kept = lines.slice(0, Math.max(1, max))
  kept[kept.length - 1] = ellipsize(`${kept[kept.length - 1]}…`, maxWidth, size, o)
  return kept
}

export interface FitOptions extends MeasureOptions {
  maxWidth: number
  maxLines: number
  maxSize: number
  minSize: number
  /** Line height as a multiple of the font size. */
  lineHeight?: number
  /** Optional cap on the block height in px. */
  maxHeight?: number
}

export interface FittedText {
  size: number
  lines: string[]
  lineHeight: number
}

/** Largest font size (between min and max) at which the text fits. */
export function fitText(text: string, o: FitOptions): FittedText {
  const lh = o.lineHeight ?? 1.15
  const fits = (size: number, lines: string[]) =>
    lines.length <= o.maxLines && (!o.maxHeight || lines.length * size * lh <= o.maxHeight + 0.5)
  let size = o.maxSize
  while (size > o.minSize) {
    const lines = wrapText(text, o.maxWidth, size, o)
    if (fits(size, lines)) return { size, lines, lineHeight: size * lh }
    size = Math.max(o.minSize, size - Math.max(1, Math.round(size * 0.04)))
  }
  size = o.minSize
  const byHeight = o.maxHeight ? Math.max(1, Math.floor((o.maxHeight + 0.5) / (size * lh))) : o.maxLines
  const lines = clampLines(wrapText(text, o.maxWidth, size, o), Math.min(o.maxLines, byHeight), o.maxWidth, size, o)
  return { size, lines, lineHeight: size * lh }
}

// ============================================================================
// Colour
// ============================================================================

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** "#ABC" / "#aabbcc" / "#aabbccdd" -> "#aabbcc"; anything else -> null. */
export function normalizeHex(v: unknown): string | null {
  if (typeof v !== "string") return null
  const s = v.trim()
  if (!HEX_RE.test(s)) return null
  let h = s.slice(1).toLowerCase()
  if (h.length <= 4) h = h.slice(0, 3).split("").map((c) => c + c).join("")
  else h = h.slice(0, 6)
  return `#${h}`
}

function rgbOf(hex: string): [number, number, number] {
  const h = (normalizeHex(hex) ?? "#000000").slice(1)
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function hexOf([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0")).join("")}`
}

/** Blend a toward b by t (0 = a, 1 = b). */
export function mixColors(a: string, b: string, t: number): string {
  const x = rgbOf(a)
  const y = rgbOf(b)
  return hexOf([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t])
}

function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const INK = "#0f172a"
const WHITE = "#ffffff"

/** Dark ink or white, whichever reads better on `bg`. */
function readableOn(bg: string, dark = INK, light = WHITE): string {
  return contrastRatio(dark, bg) >= contrastRatio(light, bg) ? dark : light
}

/** Keep `fg` if it reaches `min` contrast on `bg`, otherwise fall back. */
function ensureContrast(fg: string, bg: string, min = 4.5): string {
  return contrastRatio(fg, bg) >= min ? fg : readableOn(bg)
}

/** Shift a colour darker or lighter until it reaches `min` contrast on `bg`. */
function adjustForContrast(color: string, bg: string, min = 3): string {
  if (contrastRatio(color, bg) >= min) return color
  const target = luminance(bg) > 0.4 ? "#000000" : "#ffffff"
  for (let t = 0.1; t <= 0.9; t += 0.1) {
    const c = mixColors(color, target, t)
    if (contrastRatio(c, bg) >= min) return c
  }
  return readableOn(bg)
}

// ============================================================================
// Document wrapper and drawing helpers
// ============================================================================

function svgDoc(inner: string, w: number, h: number, o: { title?: string; background?: string | null } = {}): string {
  const W = Math.round(w)
  const H = Math.ceil(h)
  const label = o.title ? escapeXml(o.title) : ""
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet" role="img"${label ? ` aria-label="${label}"` : ""}>` +
    (label ? `<title>${label}</title>` : "") +
    (o.background ? `<rect width="${W}" height="${H}" fill="${o.background}"/>` : "") +
    inner +
    `</svg>`
  )
}

interface TextStyle {
  size: number
  fill: string
  weight?: number
  anchor?: "start" | "middle" | "end"
  font?: FontKind
  opacity?: number
  spacing?: number
  italic?: boolean
  transform?: string
}

function textEl(x: number, y: number, content: string, s: TextStyle): string {
  const a = [`x="${num(x)}"`, `y="${num(y)}"`, `font-family="${FONT_FAMILY[s.font ?? "sans"]}"`, `font-size="${num(s.size)}"`]
  if (s.weight && s.weight !== 400) a.push(`font-weight="${s.weight}"`)
  if (s.italic) a.push(`font-style="italic"`)
  if (s.anchor && s.anchor !== "start") a.push(`text-anchor="${s.anchor}"`)
  if (s.spacing) a.push(`letter-spacing="${num(s.spacing)}"`)
  if (s.opacity != null && s.opacity < 1) a.push(`opacity="${num(s.opacity)}"`)
  if (s.transform) a.push(`transform="${s.transform}"`)
  a.push(`fill="${s.fill}"`)
  return `<text ${a.join(" ")}>${escapeXml(content)}</text>`
}

function linesEl(lines: string[], x: number, firstBaseline: number, lineHeight: number, s: TextStyle): string {
  return lines.map((l, i) => textEl(x, firstBaseline + i * lineHeight, l, s)).join("")
}

function rectEl(x: number, y: number, w: number, h: number, fill: string, extra = ""): string {
  return `<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(0, w))}" height="${num(Math.max(0, h))}" fill="${fill}"${extra ? ` ${extra}` : ""}/>`
}

function measureOpts(s: { font?: FontKind; weight?: number; spacing?: number }): MeasureOptions {
  return { font: s.font, bold: (s.weight ?? 400) >= 600, spacing: s.spacing }
}

// ============================================================================
// Numbers
// ============================================================================

/** Parse "1,200", "$4.5k", "12%", "3.2M" and similar into a number (NaN if not numeric). */
export function parseNumericValue(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN
  if (typeof v !== "string") return NaN
  let s = v.trim().replace(/[$€£¥₹,\s]/g, "").replace(/^\((.*)\)$/, "-$1")
  s = s.replace(/%$/, "")
  let mult = 1
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([kKmMbB])$/)
  if (m) {
    s = m[1]
    const suffix = m[2].toLowerCase()
    mult = suffix === "k" ? 1e3 : suffix === "m" ? 1e6 : 1e9
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return NaN
  const n = Number(s) * mult
  return Number.isFinite(n) ? n : NaN
}

function toNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null
  const n = parseNumericValue(v)
  return Number.isFinite(n) ? n : null
}

function trimNum(n: number, digits: number): string {
  return String(Number(n.toFixed(digits)))
}

/** Compact, locale-independent number label: 1,250 / 12.5k / 3.4M / 0.25. */
export function formatNum(n: number): string {
  if (!Number.isFinite(n)) return "0"
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${trimNum(n / 1e9, abs >= 1e10 ? 0 : 1)}B`
  if (abs >= 1e6) return `${trimNum(n / 1e6, abs >= 1e7 ? 0 : 1)}M`
  if (abs >= 1e4) return `${trimNum(n / 1e3, abs >= 1e5 ? 0 : 1)}k`
  if (abs >= 1000) {
    const r = Math.round(n)
    return `${r < 0 ? "-" : ""}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`
  }
  if (Number.isInteger(n)) return String(n)
  if (abs < 1) return trimNum(n, 2)
  return trimNum(n, abs < 10 ? 2 : 1)
}

function niceStep(range: number, count: number): number {
  const raw = range / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const f = raw / mag
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nf * mag
}

/** Axis domain that includes zero and lands on round tick values. */
function niceScale(min: number, max: number, count = 5): { lo: number; hi: number; ticks: number[] } {
  let lo = Math.min(0, min)
  let hi = Math.max(0, max)
  if (!(hi > lo)) hi = lo + 1
  const step = niceStep(hi - lo, count)
  lo = Math.floor(lo / step + 1e-9) * step
  hi = Math.ceil(hi / step - 1e-9) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)))
  return { lo, hi, ticks }
}

// ============================================================================
// Charts: spec types and normalisation
// ============================================================================

export const CHART_TYPES = ["bar", "line", "pie", "flowchart", "mindmap", "timeline", "comparison"] as const
export type ChartType = (typeof CHART_TYPES)[number]
export const DATA_CHART_TYPES = ["bar", "line", "pie"] as const
export type DataChartType = (typeof DATA_CHART_TYPES)[number]

export function isChartType(v: unknown): v is ChartType {
  return typeof v === "string" && (CHART_TYPES as readonly string[]).includes(v)
}

export function isDataChartType(v: unknown): v is DataChartType {
  return typeof v === "string" && (DATA_CHART_TYPES as readonly string[]).includes(v)
}

export const CHART_LIMITS = {
  categories: { bar: 40, line: 60, pie: 12 } as Record<DataChartType, number>,
  series: 6,
  nodes: 12,
  branches: 10,
  events: 12,
  items: 5,
  rows: 12,
}

export interface DataPoint {
  name: string
  value: number
}
export interface DataSeries {
  name: string
  values: (number | null)[]
}
export interface FlowNode {
  label: string
}
export interface TimelineEvent {
  date: string
  label: string
}
export interface ComparisonRow {
  attribute: string
  values: string[]
}

interface ChartBase {
  title: string
  description?: string
}

export type DataChartSpec = ChartBase & {
  chartType: DataChartType
  /** First series as name/value pairs; kept for older consumers. */
  data: DataPoint[]
  /** Category labels shared by every series (multi-series charts). */
  categories?: string[]
  series?: DataSeries[]
  xLabel?: string
  yLabel?: string
}

export type ChartSpec =
  | DataChartSpec
  | (ChartBase & { chartType: "flowchart"; nodes: FlowNode[] })
  | (ChartBase & { chartType: "mindmap"; center: string; branches: string[] })
  | (ChartBase & { chartType: "timeline"; events: TimelineEvent[] })
  | (ChartBase & { chartType: "comparison"; items: string[]; rows: ComparisonRow[] })

/** Categories + series for a data chart, whichever form the spec uses. */
export function chartSeries(spec: DataChartSpec): { categories: string[]; series: DataSeries[] } {
  if (Array.isArray(spec.series) && spec.series.length && Array.isArray(spec.categories) && spec.categories.length) {
    const categories = spec.categories.map((c) => String(c ?? ""))
    return {
      categories,
      series: spec.series.map((s) => ({
        name: String(s?.name ?? ""),
        values: categories.map((_, i) => {
          const v = Array.isArray(s?.values) ? s.values[i] : null
          return typeof v === "number" && Number.isFinite(v) ? v : null
        }),
      })),
    }
  }
  const data = Array.isArray(spec.data) ? spec.data : []
  return {
    categories: data.map((d) => String(d?.name ?? "")),
    series: [
      {
        name: spec.yLabel || "Value",
        values: data.map((d) => (typeof d?.value === "number" && Number.isFinite(d.value) ? d.value : null)),
      },
    ],
  }
}

function normalizeDataPart(r: Record<string, unknown>, type: DataChartType): { categories: string[]; series: DataSeries[] } {
  const maxCats = CHART_LIMITS.categories[type]
  let categories: string[] = []
  let series: DataSeries[] = []
  if (Array.isArray(r.series) && r.series.length && Array.isArray(r.categories) && r.categories.length) {
    categories = r.categories.slice(0, maxCats).map((c) => cleanText(c, 60))
    series = r.series
      .filter(isObj)
      .slice(0, CHART_LIMITS.series)
      .map((s, i) => ({
        name: cleanText(s.name, 40) || `Series ${i + 1}`,
        values: categories.map((_, k) => toNumberOrNull(Array.isArray(s.values) ? s.values[k] : undefined)),
      }))
  } else if (Array.isArray(r.data)) {
    const pts = r.data
      .filter(isObj)
      .slice(0, maxCats)
      .map((d) => ({ name: cleanText(d.name ?? d.label ?? d.category, 60), value: toNumberOrNull(d.value ?? d.y ?? d.count) }))
    categories = pts.map((p) => p.name)
    series = [{ name: cleanText(r.yLabel, 40) || "Value", values: pts.map((p) => p.value) }]
  }
  // Drop series with no numbers, then categories with no numbers in any series.
  series = series.filter((s) => s.values.some((v) => v !== null))
  if (type === "pie") series = series.slice(0, 1)
  const keep = categories.map((_, k) => series.some((s) => s.values[k] !== null))
  const cats = categories.map((c, k) => c || `#${k + 1}`).filter((_, k) => keep[k])
  series = series.map((s) => ({ name: s.name, values: s.values.filter((_, k) => keep[k]) }))
  return { categories: cats, series }
}

function guessChartType(r: Record<string, unknown>): ChartType {
  if (Array.isArray(r.series) || Array.isArray(r.data)) return "bar"
  if (Array.isArray(r.nodes)) return "flowchart"
  if (Array.isArray(r.branches)) return "mindmap"
  if (Array.isArray(r.events)) return "timeline"
  if (Array.isArray(r.items) || Array.isArray(r.rows)) return "comparison"
  return "bar"
}

function labelOf(v: unknown, max: number): string {
  if (isObj(v)) return cleanText(v.label ?? v.text ?? v.name ?? v.title, max)
  return cleanText(v, max)
}

/**
 * Turn whatever the model (or the page's editor) produced into a clean
 * ChartSpec: numbers parsed, sizes capped, empty entries dropped. Returns
 * null only when the input is not an object at all.
 */
export function normalizeChartSpec(raw: unknown, requestedType?: string | null): ChartSpec | null {
  if (!isObj(raw)) return null
  const chartType: ChartType = isChartType(requestedType)
    ? requestedType
    : isChartType(raw.chartType)
      ? raw.chartType
      : guessChartType(raw)
  const title = cleanText(raw.title, 90) || "Chart"
  const description = cleanText(raw.description, 240) || undefined

  switch (chartType) {
    case "bar":
    case "line":
    case "pie": {
      const { categories, series } = normalizeDataPart(raw, chartType)
      const first = series[0]
      const data: DataPoint[] = first
        ? categories
            .map((name, k) => ({ name, value: first.values[k] }))
            .filter((d): d is DataPoint => typeof d.value === "number")
        : []
      const spec: DataChartSpec = { chartType, title, description, data, categories, series }
      const xLabel = cleanText(raw.xLabel, 40)
      const yLabel = cleanText(raw.yLabel, 40)
      if (xLabel) spec.xLabel = xLabel
      if (yLabel) spec.yLabel = yLabel
      return spec
    }
    case "flowchart": {
      const nodes = (Array.isArray(raw.nodes) ? raw.nodes : [])
        .map((n) => ({ label: labelOf(n, 120) }))
        .filter((n) => n.label)
        .slice(0, CHART_LIMITS.nodes)
      return { chartType, title, description, nodes }
    }
    case "mindmap": {
      const branches = (Array.isArray(raw.branches) ? raw.branches : [])
        .map((b) => labelOf(b, 80))
        .filter(Boolean)
        .slice(0, CHART_LIMITS.branches)
      return { chartType, title, description, center: cleanText(raw.center, 60) || title, branches }
    }
    case "timeline": {
      const events = (Array.isArray(raw.events) ? raw.events : [])
        .filter(isObj)
        .map((e) => ({ date: cleanText(e.date ?? e.year ?? e.when, 30), label: cleanText(e.label ?? e.event ?? e.title, 120) }))
        .filter((e) => e.date || e.label)
        .slice(0, CHART_LIMITS.events)
      return { chartType, title, description, events }
    }
    case "comparison": {
      const items = (Array.isArray(raw.items) ? raw.items : [])
        .map((i) => labelOf(i, 40))
        .filter(Boolean)
        .slice(0, CHART_LIMITS.items)
      const rows = (Array.isArray(raw.rows) ? raw.rows : [])
        .filter(isObj)
        .map((r) => ({
          attribute: cleanText(r.attribute ?? r.label ?? r.name, 60),
          values: items.map((_, i) => cleanText(Array.isArray(r.values) ? r.values[i] : "", 80)),
        }))
        .filter((r) => r.attribute)
        .slice(0, CHART_LIMITS.rows)
      return { chartType, title, description, items, rows }
    }
  }
}

/** True when a normalised spec has nothing worth drawing. */
export function isChartSpecEmpty(spec: ChartSpec): boolean {
  switch (spec.chartType) {
    case "bar":
    case "line": {
      const { series } = chartSeries(spec)
      return !series.some((s) => s.values.some((v) => v !== null))
    }
    case "pie": {
      const { series } = chartSeries(spec)
      return !(series[0]?.values.some((v) => v !== null && v > 0) ?? false)
    }
    case "flowchart":
      return spec.nodes.length === 0
    case "mindmap":
      return spec.branches.length === 0
    case "timeline":
      return spec.events.length === 0
    case "comparison":
      return spec.items.length === 0 || spec.rows.length === 0
  }
}

// ============================================================================
// Charts: themes and palettes
// ============================================================================

export type ChartTheme = "light" | "dark"
export type ChartPalette = "vivid" | "muted" | "accessible" | "mono"

export const CHART_PALETTES: Record<ChartPalette, { label: string; colors: string[] }> = {
  vivid: { label: "Vivid", colors: ["#0ea5e9", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444", "#6366f1", "#ec4899", "#14b8a6"] },
  muted: { label: "Muted", colors: ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7"] },
  accessible: {
    label: "Colour-blind safe",
    colors: ["#0072b2", "#e69f00", "#009e73", "#cc79a7", "#56b4e9", "#d55e00", "#f0e442", "#999999"],
  },
  mono: { label: "Mono", colors: ["#1d4ed8", "#60a5fa", "#1e3a8a", "#93c5fd", "#3b82f6", "#172554", "#2563eb", "#bfdbfe"] },
}

interface ChartColors {
  bg: string
  text: string
  sub: string
  muted: string
  grid: string
  axis: string
  surface: string
  border: string
  node: string
  header: string
}

const CHART_COLORS: Record<ChartTheme, ChartColors> = {
  light: {
    bg: "#ffffff",
    text: "#0f172a",
    sub: "#334155",
    muted: "#64748b",
    grid: "#e2e8f0",
    axis: "#94a3b8",
    surface: "#f8fafc",
    border: "#e2e8f0",
    node: "#ffffff",
    header: "#0f172a",
  },
  dark: {
    bg: "#0f172a",
    text: "#f1f5f9",
    sub: "#cbd5e1",
    muted: "#94a3b8",
    grid: "#1e293b",
    axis: "#475569",
    surface: "#162033",
    border: "#334155",
    node: "#111a2e",
    header: "#1e293b",
  },
}

export interface ChartRenderOptions {
  theme?: ChartTheme
  palette?: ChartPalette
  /** Print numbers on bars, points and slices (default true). */
  showValues?: boolean
}

interface ChartCtx {
  c: ChartColors
  pal: string[]
  showValues: boolean
}

function chartCtx(o: ChartRenderOptions = {}): ChartCtx {
  const theme: ChartTheme = o.theme === "dark" ? "dark" : "light"
  const paletteKey: ChartPalette = o.palette && CHART_PALETTES[o.palette] ? o.palette : "vivid"
  const c = CHART_COLORS[theme]
  // Keep every series colour readable against the background.
  const pal = CHART_PALETTES[paletteKey].colors.map((col) => adjustForContrast(col, c.bg, 1.6))
  return { c, pal, showValues: o.showValues !== false }
}

const FONT_SM = 11

/** Title, optional description and optional legend; returns the used height. */
function chartHeader(
  W: number,
  title: string,
  description: string | undefined,
  ctx: ChartCtx,
  legend?: { label: string; color: string }[],
): { svg: string; height: number } {
  let svg = ""
  const t = fitText(title || "Chart", { maxWidth: W - 64, maxLines: 2, maxSize: 22, minSize: 17, bold: true, lineHeight: 1.25 })
  let y = 22 + t.size
  svg += linesEl(t.lines, W / 2, y, t.lineHeight, { size: t.size, weight: 700, anchor: "middle", fill: ctx.c.text })
  y += (t.lines.length - 1) * t.lineHeight
  if (description) {
    const d = clampLines(wrapText(description, W - 120, 13), 2, W - 120, 13)
    y += 8
    d.forEach((line) => {
      y += 18
      svg += textEl(W / 2, y, line, { size: 13, anchor: "middle", fill: ctx.c.muted })
    })
  }
  if (legend && legend.length) {
    y += 14
    const items = legend.map((l) => {
      const label = ellipsize(l.label, 180, 12)
      return { ...l, label, w: 18 + measureText(label, 12) }
    })
    const rows: (typeof items)[] = []
    let row: typeof items = []
    let rowW = 0
    for (const it of items) {
      if (row.length && rowW + 20 + it.w > W - 64) {
        rows.push(row)
        row = []
        rowW = 0
      }
      rowW += (row.length ? 20 : 0) + it.w
      row.push(it)
    }
    if (row.length) rows.push(row)
    rows.forEach((r) => {
      y += 20
      const total = r.reduce((n, it, i) => n + it.w + (i ? 20 : 0), 0)
      let x = (W - total) / 2
      r.forEach((it) => {
        svg += rectEl(x, y - 10, 12, 12, it.color, `rx="3"`)
        svg += textEl(x + 18, y, it.label, { size: 12, fill: ctx.c.sub })
        x += it.w + 20
      })
    })
  }
  return { svg, height: y + 14 }
}

function emptyChart(title: string, ctx: ChartCtx, message = "No data to show"): string {
  const W = 800
  const head = chartHeader(W, title, undefined, ctx)
  const H = head.height + 220
  return svgDoc(
    head.svg + textEl(W / 2, head.height + 110, message, { size: 14, anchor: "middle", fill: ctx.c.muted }),
    W,
    H,
    { title, background: ctx.c.bg },
  )
}

// ============================================================================
// Charts: bar
// ============================================================================

function yAxis(
  scale: { lo: number; hi: number; ticks: number[] },
  y: (v: number) => number,
  x0: number,
  x1: number,
  ctx: ChartCtx,
): string {
  let svg = ""
  for (const t of scale.ticks) {
    const ty = y(t)
    svg += `<line x1="${num(x0)}" y1="${num(ty)}" x2="${num(x1)}" y2="${num(ty)}" stroke="${t === 0 ? ctx.c.axis : ctx.c.grid}" stroke-width="${t === 0 ? 1.5 : 1}"/>`
    svg += textEl(x0 - 10, ty + 4, formatNum(t), { size: FONT_SM, anchor: "end", fill: ctx.c.muted })
  }
  return svg
}

function axisTitles(
  xLabel: string | undefined,
  yLabel: string | undefined,
  plot: { left: number; top: number; width: number; height: number },
  bottomY: number,
  ctx: ChartCtx,
): string {
  let svg = ""
  if (yLabel) {
    const cy = plot.top + plot.height / 2
    svg += textEl(18, cy, ellipsize(yLabel, plot.height, 12), {
      size: 12,
      anchor: "middle",
      fill: ctx.c.muted,
      weight: 600,
      transform: `rotate(-90 18 ${num(cy)})`,
    })
  }
  if (xLabel) {
    svg += textEl(plot.left + plot.width / 2, bottomY, ellipsize(xLabel, plot.width, 12), {
      size: 12,
      anchor: "middle",
      fill: ctx.c.muted,
      weight: 600,
    })
  }
  return svg
}

function renderBarChart(spec: DataChartSpec, ctx: ChartCtx): string {
  const { categories, series } = chartSeries(spec)
  const n = categories.length
  const m = Math.max(1, series.length)
  const W = clamp(Math.round(120 + n * Math.max(m * 16 + 14, 40)), 800, 1400)
  const legend = series.length > 1 ? series.map((s, j) => ({ label: s.name, color: ctx.pal[j % ctx.pal.length] })) : undefined
  const head = chartHeader(W, spec.title, spec.description, ctx, legend)

  const values = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  const scale = niceScale(Math.min(...values, 0), Math.max(...values, 0))
  const tickW = Math.max(...scale.ticks.map((t) => measureText(formatNum(t), FONT_SM)))
  const left = 24 + tickW + 12 + (spec.yLabel ? 22 : 0)
  const right = 28
  const plotW = W - left - right
  const groupW = plotW / n
  const groupGap = Math.min(28, groupW * 0.28)
  const barW = (groupW - groupGap) / m

  // Category labels: wrap under the bars, or rotate when space is tight.
  const labelW = groupW - 6
  const wrapped = categories.map((c) => wrapText(c, Math.max(labelW, 24), FONT_SM))
  const rotate = labelW < 36 || wrapped.some((l) => l.length > 2)
  const rotatedW = Math.min(150, Math.max(...categories.map((c) => measureText(c, FONT_SM)), 0))
  const labelBlock = rotate ? rotatedW * Math.sin((40 * Math.PI) / 180) + 22 : Math.max(...wrapped.map((l) => l.length), 1) * 14 + 12
  const plotH = 300
  const top = head.height + 14
  const bottom = top + plotH
  const H = bottom + labelBlock + (spec.xLabel ? 30 : 0) + 22
  const y = (v: number) => top + (plotH * (scale.hi - v)) / (scale.hi - scale.lo)
  const y0 = y(0)

  let svg = head.svg
  svg += yAxis(scale, y, left, W - right, ctx)

  categories.forEach((cat, i) => {
    const gx = left + i * groupW + groupGap / 2
    series.forEach((s, j) => {
      const v = s.values[i]
      if (v === null) return
      const yv = y(v)
      const h = Math.abs(yv - y0)
      const x = gx + j * barW
      const color = ctx.pal[j % ctx.pal.length]
      const r = Math.min(4, barW / 3, h / 2)
      svg += rectEl(x + 0.5, Math.min(yv, y0), barW - 1, h, color, r > 0.5 ? `rx="${num(r)}"` : "")
      if (ctx.showValues) {
        const label = formatNum(v)
        if (measureText(label, 10.5, { bold: true }) <= barW + 10) {
          svg += textEl(x + barW / 2, v >= 0 ? yv - 6 : yv + 14, label, { size: 10.5, weight: 600, anchor: "middle", fill: ctx.c.sub })
        }
      }
    })
    const cx = left + i * groupW + groupW / 2
    if (rotate) {
      const ly = bottom + 14
      // Rotated labels run down-left; keep them inside the canvas.
      const room = Math.min(150, (cx - 8) / Math.cos((40 * Math.PI) / 180))
      svg += textEl(cx, ly, ellipsize(cat, room, FONT_SM), {
        size: FONT_SM,
        anchor: "end",
        fill: ctx.c.sub,
        transform: `rotate(-40 ${num(cx)} ${num(ly)})`,
      })
    } else {
      svg += linesEl(clampLines(wrapped[i], 2, labelW, FONT_SM), cx, bottom + 18, 14, { size: FONT_SM, anchor: "middle", fill: ctx.c.sub })
    }
  })
  svg += `<line x1="${num(left)}" y1="${num(y0)}" x2="${num(W - right)}" y2="${num(y0)}" stroke="${ctx.c.axis}" stroke-width="1.5"/>`
  svg += axisTitles(spec.xLabel, spec.yLabel, { left, top, width: plotW, height: plotH }, H - 18, ctx)
  return svgDoc(svg, W, H, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: line
// ============================================================================

function renderLineChart(spec: DataChartSpec, ctx: ChartCtx): string {
  const { categories, series } = chartSeries(spec)
  const n = categories.length
  const W = n > 30 ? 1100 : 800
  const legend = series.length > 1 ? series.map((s, j) => ({ label: s.name, color: ctx.pal[j % ctx.pal.length] })) : undefined
  const head = chartHeader(W, spec.title, spec.description, ctx, legend)

  const values = series.flatMap((s) => s.values).filter((v): v is number => v !== null)
  const minV = Math.min(...values)
  const maxV = Math.max(...values)
  // Lines don't need a zero baseline when every value is far from zero.
  const scale = minV > 0 && minV > (maxV - minV) * 1.5 ? niceScaleTight(minV, maxV) : niceScale(minV, maxV)
  const tickW = Math.max(...scale.ticks.map((t) => measureText(formatNum(t), FONT_SM)))
  const left = 24 + tickW + 12 + (spec.yLabel ? 22 : 0)
  const right = 36
  const plotW = W - left - right
  const plotH = 300
  const top = head.height + 14
  const bottom = top + plotH
  const x = (i: number) => (n === 1 ? left + plotW / 2 : left + (i * plotW) / (n - 1))
  const y = (v: number) => top + (plotH * (scale.hi - v)) / (scale.hi - scale.lo)

  const labelMax = 110
  const widest = Math.min(labelMax, Math.max(...categories.map((c) => measureText(c, FONT_SM)), 10))
  const every = Math.max(1, Math.ceil((n * (widest + 12)) / plotW))
  const H = bottom + 34 + (spec.xLabel ? 30 : 0) + 14

  let svg = head.svg
  svg += yAxis(scale, y, left, W - right, ctx)
  svg += `<line x1="${num(left)}" y1="${num(bottom)}" x2="${num(W - right)}" y2="${num(bottom)}" stroke="${ctx.c.axis}" stroke-width="1.5"/>`

  series.forEach((s, j) => {
    const color = ctx.pal[j % ctx.pal.length]
    let d = ""
    let pen = false
    const pts: { x: number; y: number; v: number }[] = []
    s.values.forEach((v, i) => {
      if (v === null) {
        pen = false
        return
      }
      const px = x(i)
      const py = y(v)
      d += `${pen ? "L" : "M"}${num(px)} ${num(py)} `
      pen = true
      pts.push({ x: px, y: py, v })
    })
    if (series.length === 1 && pts.length > 1) {
      const base = y(clamp(0, scale.lo, scale.hi))
      // Area under each unbroken run of points.
      let run: typeof pts = []
      const flush = () => {
        if (run.length > 1) {
          const path = run.map((p, k) => `${k ? "L" : "M"}${num(p.x)} ${num(p.y)}`).join(" ")
          svg += `<path d="${path} L${num(run[run.length - 1].x)} ${num(base)} L${num(run[0].x)} ${num(base)} Z" fill="${color}" fill-opacity="0.12"/>`
        }
        run = []
      }
      s.values.forEach((v, i) => {
        if (v === null) flush()
        else run.push({ x: x(i), y: y(v), v })
      })
      flush()
    }
    svg += `<path d="${d.trim()}" fill="none" stroke="${color}" stroke-width="${series.length > 3 ? 2.25 : 3}" stroke-linecap="round" stroke-linejoin="round"/>`
    if (n <= 40) {
      pts.forEach((p) => {
        svg += `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="${series.length > 1 ? 3.5 : 4}" fill="${ctx.c.bg}" stroke="${color}" stroke-width="2"/>`
      })
    }
    if (ctx.showValues && series.length === 1 && n <= 16) {
      pts.forEach((p) => {
        svg += textEl(p.x, p.y - 10, formatNum(p.v), { size: 10.5, weight: 600, anchor: "middle", fill: ctx.c.sub })
      })
    }
  })

  categories.forEach((c, i) => {
    if (i % every !== 0) return
    svg += textEl(x(i), bottom + 20, ellipsize(c, Math.min(labelMax, every * (plotW / Math.max(1, n - 1)) - 8), FONT_SM), {
      size: FONT_SM,
      anchor: "middle",
      fill: ctx.c.sub,
    })
  })
  svg += axisTitles(spec.xLabel, spec.yLabel, { left, top, width: plotW, height: plotH }, H - 16, ctx)
  return svgDoc(svg, W, H, { title: spec.title, background: ctx.c.bg })
}

function niceScaleTight(min: number, max: number): { lo: number; hi: number; ticks: number[] } {
  const step = niceStep(Math.max(max - min, Math.abs(max) * 0.01 || 1), 5)
  const lo = Math.floor(min / step + 1e-9) * step
  let hi = Math.ceil(max / step - 1e-9) * step
  if (hi <= lo) hi = lo + step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)))
  return { lo, hi, ticks }
}

// ============================================================================
// Charts: pie
// ============================================================================

function renderPieChart(spec: DataChartSpec, ctx: ChartCtx): string {
  const { categories, series } = chartSeries(spec)
  const values = series[0]?.values ?? []
  let slices: { name: string; value: number; other?: boolean }[] = categories
    .map((name, i) => ({ name, value: values[i] }))
    .filter((d): d is { name: string; value: number } => typeof d.value === "number" && d.value > 0)
  const dropped = values.some((v) => v !== null && v <= 0)
  if (slices.length > 10) {
    const sorted = [...slices].sort((a, b) => b.value - a.value)
    const rest = sorted.slice(9).reduce((s, d) => s + d.value, 0)
    slices = [...sorted.slice(0, 9), { name: "Other", value: rest, other: true }]
  }
  const W = 800
  const head = chartHeader(W, spec.title, spec.description, ctx)
  if (!slices.length) return emptyChart(spec.title, ctx, "A pie chart needs at least one positive value")

  const total = slices.reduce((s, d) => s + d.value, 0)
  // Eight palette colours, then lighter tints; "Other" is always neutral.
  const colorOf = (i: number) =>
    slices[i].other
      ? ctx.c.axis
      : i < ctx.pal.length
        ? ctx.pal[i]
        : mixColors(ctx.pal[i % ctx.pal.length], ctx.c.bg, 0.45)
  const r = 150
  const top = head.height + 16
  const cx = 230
  const cy = top + r + 6
  const legendX = 440
  const rowH = 28
  const legendTop = Math.max(top + 6, cy - (slices.length * rowH) / 2)
  let H = Math.max(cy + r + 30, legendTop + slices.length * rowH + 20)
  if (dropped) H += 24

  let svg = head.svg
  let acc = 0
  slices.forEach((d, i) => {
    const color = colorOf(i)
    const frac = d.value / total
    if (frac >= 0.99999) {
      svg += `<circle cx="${num(cx)}" cy="${num(cy)}" r="${r}" fill="${color}"/>`
    } else {
      const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2
      const a1 = ((acc + d.value) / total) * Math.PI * 2 - Math.PI / 2
      const large = frac > 0.5 ? 1 : 0
      svg += `<path d="M${num(cx)} ${num(cy)} L${num(cx + Math.cos(a0) * r)} ${num(cy + Math.sin(a0) * r)} A${r} ${r} 0 ${large} 1 ${num(cx + Math.cos(a1) * r)} ${num(cy + Math.sin(a1) * r)} Z" fill="${color}" stroke="${ctx.c.bg}" stroke-width="2" stroke-linejoin="round"/>`
    }
    acc += d.value
  })
  if (ctx.showValues) {
    acc = 0
    slices.forEach((d, i) => {
      const frac = d.value / total
      const mid = ((acc + d.value / 2) / total) * Math.PI * 2 - Math.PI / 2
      acc += d.value
      if (frac < 0.05) return
      const color = colorOf(i)
      const lr = frac >= 0.99999 ? 0 : r * 0.64
      svg += textEl(cx + Math.cos(mid) * lr, cy + Math.sin(mid) * lr + 5, `${Math.round(frac * 100)}%`, {
        size: 14,
        weight: 700,
        anchor: "middle",
        fill: readableOn(color),
      })
    })
  }
  slices.forEach((d, i) => {
    const ly = legendTop + i * rowH + 18
    const color = colorOf(i)
    const right = `${formatNum(d.value)} · ${Math.round((d.value / total) * 1000) / 10}%`
    const rightW = measureText(right, 12)
    svg += rectEl(legendX, ly - 11, 14, 14, color, `rx="3"`)
    svg += textEl(legendX + 24, ly, ellipsize(d.name, W - 40 - legendX - 24 - rightW - 16, 13), { size: 13, fill: ctx.c.text })
    svg += textEl(W - 40, ly, right, { size: 12, anchor: "end", fill: ctx.c.muted })
  })
  if (dropped) {
    svg += textEl(W / 2, H - 18, "Zero and negative values are left out of the pie.", { size: 11.5, anchor: "middle", fill: ctx.c.muted })
  }
  return svgDoc(svg, W, H, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: flowchart
// ============================================================================

function renderFlowchart(spec: Extract<ChartSpec, { chartType: "flowchart" }>, ctx: ChartCtx): string {
  const W = 800
  const head = chartHeader(W, spec.title, spec.description, ctx)
  const boxW = 460
  const x = (W - boxW) / 2
  const textW = boxW - 84
  const gap = 36
  let y = head.height + 12
  let svg = head.svg
  spec.nodes.forEach((n, i) => {
    const lines = wrapText(n.label, textW, 15, { bold: true })
    const boxH = Math.max(60, lines.length * 20 + 28)
    const color = ctx.pal[i % ctx.pal.length]
    svg += rectEl(x, y, boxW, boxH, ctx.c.node, `rx="14" stroke="${color}" stroke-width="2"`)
    svg += `<circle cx="${num(x + 34)}" cy="${num(y + boxH / 2)}" r="16" fill="${color}"/>`
    svg += textEl(x + 34, y + boxH / 2 + 5, String(i + 1), { size: 13, weight: 700, anchor: "middle", fill: readableOn(color) })
    const firstBase = y + boxH / 2 - ((lines.length - 1) * 20) / 2 + 5
    svg += linesEl(lines, x + 64, firstBase, 20, { size: 15, weight: 600, fill: ctx.c.text })
    y += boxH
    if (i < spec.nodes.length - 1) {
      const cx = W / 2
      svg += `<line x1="${cx}" y1="${num(y + 4)}" x2="${cx}" y2="${num(y + gap - 12)}" stroke="${ctx.c.axis}" stroke-width="2"/>`
      svg += `<polygon points="${cx},${num(y + gap - 3)} ${cx - 6},${num(y + gap - 13)} ${cx + 6},${num(y + gap - 13)}" fill="${ctx.c.axis}"/>`
      y += gap
    }
  })
  return svgDoc(svg, W, y + 32, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: mind map
// ============================================================================

function renderMindMap(spec: Extract<ChartSpec, { chartType: "mindmap" }>, ctx: ChartCtx): string {
  const W = 960
  const head = chartHeader(W, spec.title, spec.description, ctx)
  const n = spec.branches.length
  const boxes = spec.branches.map((b) => {
    const lines = clampLines(wrapText(b, 160, 13, { bold: true }), 3, 160, 13, { bold: true })
    const w = Math.max(96, Math.max(...lines.map((l) => measureText(l, 13, { bold: true }))) + 30)
    return { lines, w, h: lines.length * 17 + 20 }
  })
  const maxBoxH = Math.max(...boxes.map((b) => b.h), 40)
  const rx = 320
  const ry = n > 6 ? 210 : 180
  const cx = W / 2
  const cy = head.height + 12 + maxBoxH / 2 + ry
  const H = cy + ry + maxBoxH / 2 + 28
  const centerColor = ctx.pal[0]

  let edges = ""
  let nodes = ""
  boxes.forEach((b, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2
    const bx = clamp(cx + Math.cos(angle) * rx, 12 + b.w / 2, W - 12 - b.w / 2)
    const by = cy + Math.sin(angle) * ry
    const color = ctx.pal[(i + 1) % ctx.pal.length]
    const midX = cx + (bx - cx) * 0.55
    edges += `<path d="M${num(cx)} ${num(cy)} C${num(midX)} ${num(cy)} ${num(midX)} ${num(by)} ${num(bx)} ${num(by)}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>`
    nodes += rectEl(bx - b.w / 2, by - b.h / 2, b.w, b.h, ctx.c.node, `rx="12" stroke="${color}" stroke-width="2"`)
    nodes += linesEl(b.lines, bx, by - ((b.lines.length - 1) * 17) / 2 + 4.5, 17, { size: 13, weight: 600, anchor: "middle", fill: ctx.c.text })
  })
  const center = fitText(spec.center, { maxWidth: 124, maxLines: 3, maxSize: 17, minSize: 12, bold: true, lineHeight: 1.2 })
  let svg = head.svg + edges + nodes
  svg += `<circle cx="${num(cx)}" cy="${num(cy)}" r="76" fill="${centerColor}"/>`
  svg += linesEl(center.lines, cx, cy - ((center.lines.length - 1) * center.lineHeight) / 2 + center.size * 0.35, center.lineHeight, {
    size: center.size,
    weight: 700,
    anchor: "middle",
    fill: readableOn(centerColor),
  })
  return svgDoc(svg, W, H, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: timeline
// ============================================================================

function renderTimeline(spec: Extract<ChartSpec, { chartType: "timeline" }>, ctx: ChartCtx): string {
  const events = spec.events
  return events.length <= 6 ? renderTimelineHorizontal(spec, ctx) : renderTimelineVertical(spec, ctx)
}

function renderTimelineHorizontal(spec: Extract<ChartSpec, { chartType: "timeline" }>, ctx: ChartCtx): string {
  const W = 960
  const head = chartHeader(W, spec.title, spec.description, ctx)
  const events = spec.events
  const n = events.length
  const padX = 90
  const step = n > 1 ? (W - padX * 2) / (n - 1) : 0
  const labelW = n > 1 ? Math.min(200, step * 2 - 24) : 260
  const blocks = events.map((e) => {
    const lines = clampLines(wrapText(e.label, labelW, 12.5), 5, labelW, 12.5)
    return { date: ellipsize(e.date, labelW, 13, { bold: true }), lines, h: 20 + lines.length * 16 }
  })
  const aboveH = Math.max(0, ...blocks.filter((_, i) => i % 2 === 0).map((b) => b.h))
  const belowH = Math.max(0, ...blocks.filter((_, i) => i % 2 === 1).map((b) => b.h))
  const lineY = head.height + 20 + aboveH + 48
  const H = lineY + 48 + belowH + 30
  let svg = head.svg
  svg += `<line x1="${padX - 30}" y1="${num(lineY)}" x2="${W - padX + 30}" y2="${num(lineY)}" stroke="${ctx.c.grid}" stroke-width="4" stroke-linecap="round"/>`
  blocks.forEach((b, i) => {
    const x = n > 1 ? padX + i * step : W / 2
    const color = ctx.pal[i % ctx.pal.length]
    const above = i % 2 === 0
    const tip = above ? lineY - 40 : lineY + 40
    svg += `<line x1="${num(x)}" y1="${num(lineY)}" x2="${num(x)}" y2="${num(tip)}" stroke="${color}" stroke-width="2"/>`
    svg += `<circle cx="${num(x)}" cy="${num(lineY)}" r="9" fill="${color}" stroke="${ctx.c.bg}" stroke-width="3"/>`
    const dateColor = adjustForContrast(color, ctx.c.bg, 3)
    // Centre the text block on the event, but never past the canvas edge.
    const blockW = Math.max(measureText(b.date, 13, { bold: true }), ...b.lines.map((l) => measureText(l, 12.5)))
    const lx = clamp(x, blockW / 2 + 16, W - blockW / 2 - 16)
    if (above) {
      const lastBase = tip - 10
      const firstBase = lastBase - (b.lines.length - 1) * 16
      svg += textEl(lx, firstBase - 20, b.date, { size: 13, weight: 700, anchor: "middle", fill: dateColor })
      svg += linesEl(b.lines, lx, firstBase, 16, { size: 12.5, anchor: "middle", fill: ctx.c.sub })
    } else {
      svg += textEl(lx, tip + 20, b.date, { size: 13, weight: 700, anchor: "middle", fill: dateColor })
      svg += linesEl(b.lines, lx, tip + 38, 16, { size: 12.5, anchor: "middle", fill: ctx.c.sub })
    }
  })
  return svgDoc(svg, W, H, { title: spec.title, background: ctx.c.bg })
}

function renderTimelineVertical(spec: Extract<ChartSpec, { chartType: "timeline" }>, ctx: ChartCtx): string {
  const W = 800
  const head = chartHeader(W, spec.title, spec.description, ctx)
  const railX = 230
  const textX = railX + 32
  const textW = W - textX - 48
  let y = head.height + 16
  const rows = spec.events.map((e) => {
    const lines = wrapText(e.label, textW, 14)
    const dates = clampLines(wrapText(e.date, railX - 70, 13.5, { bold: true }), 2, railX - 70, 13.5, { bold: true })
    return { lines, dates, h: Math.max(lines.length * 19, dates.length * 18) + 26 }
  })
  const total = rows.reduce((s, r) => s + r.h, 0)
  let svg = head.svg
  svg += `<line x1="${railX}" y1="${num(y + 6)}" x2="${railX}" y2="${num(y + total - 20)}" stroke="${ctx.c.grid}" stroke-width="3" stroke-linecap="round"/>`
  rows.forEach((r, i) => {
    const color = ctx.pal[i % ctx.pal.length]
    const base = y + 18
    svg += `<circle cx="${railX}" cy="${num(base - 5)}" r="8" fill="${color}" stroke="${ctx.c.bg}" stroke-width="3"/>`
    svg += linesEl(r.dates, railX - 24, base, 18, { size: 13.5, weight: 700, anchor: "end", fill: adjustForContrast(color, ctx.c.bg, 3) })
    svg += linesEl(r.lines, textX, base, 19, { size: 14, fill: ctx.c.sub })
    y += r.h
  })
  return svgDoc(svg, W, y + 16, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: comparison table
// ============================================================================

const YES_RE = /^(yes|y|true|✓|✔|✅|included|supported)$/i
const NO_RE = /^(no|n|false|✗|✘|❌|-|—|none|not supported|not included)$/i

function renderComparison(spec: Extract<ChartSpec, { chartType: "comparison" }>, ctx: ChartCtx): string {
  const items = spec.items
  const W = items.length > 3 ? 960 : 800
  const head = chartHeader(W, spec.title, spec.description, ctx)
  const tableX = 24
  const tableW = W - 48
  const firstW = Math.round(tableW * 0.27)
  const colW = (tableW - firstW) / Math.max(1, items.length)
  const headerFill = ctx.c.header
  let y = head.height + 8
  let svg = head.svg

  const headLines = items.map((it) => clampLines(wrapText(it, colW - 20, 14, { bold: true }), 3, colW - 20, 14, { bold: true }))
  const headerH = Math.max(...headLines.map((l) => l.length), 1) * 18 + 30
  svg += rectEl(tableX, y, tableW, headerH, headerFill, `rx="10"`)
  items.forEach((_, i) => {
    const color = ctx.pal[i % ctx.pal.length]
    const x = tableX + firstW + i * colW
    svg += rectEl(x + 10, y + 8, colW - 20, 4, color, `rx="2"`)
    const lines = headLines[i]
    svg += linesEl(lines, x + colW / 2, y + headerH / 2 - ((lines.length - 1) * 18) / 2 + 9, 18, {
      size: 14,
      weight: 700,
      anchor: "middle",
      fill: readableOn(headerFill),
    })
  })
  y += headerH

  spec.rows.forEach((r, ri) => {
    const attr = wrapText(r.attribute, firstW - 28, 13, { bold: true })
    const cells = items.map((_, ci) => {
      const v = r.values[ci] ?? ""
      const glyph = YES_RE.test(v) ? "yes" : NO_RE.test(v) ? "no" : null
      return { glyph, lines: glyph ? [] : wrapText(v || "–", colW - 24, 12.5) }
    })
    const maxLines = Math.max(attr.length, ...cells.map((c) => (c.glyph ? 1 : c.lines.length)))
    const rowH = maxLines * 17 + 24
    if (ri % 2 === 0) svg += rectEl(tableX, y, tableW, rowH, ctx.c.surface)
    svg += linesEl(attr, tableX + 16, y + rowH / 2 - ((attr.length - 1) * 17) / 2 + 4.5, 17, { size: 13, weight: 600, fill: ctx.c.text })
    cells.forEach((c, ci) => {
      const cx = tableX + firstW + ci * colW + colW / 2
      const cy = y + rowH / 2
      if (c.glyph === "yes") {
        const g = adjustForContrast("#16a34a", ctx.c.bg, 3)
        svg += `<path d="M${num(cx - 7)} ${num(cy)} l5 5 l10 -11" fill="none" stroke="${g}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>`
      } else if (c.glyph === "no") {
        const g = adjustForContrast("#dc2626", ctx.c.bg, 3)
        svg += `<path d="M${num(cx - 6)} ${num(cy - 6)} l12 12 M${num(cx + 6)} ${num(cy - 6)} l-12 12" stroke="${g}" stroke-width="2.5" stroke-linecap="round"/>`
      } else {
        svg += linesEl(c.lines, cx, cy - ((c.lines.length - 1) * 17) / 2 + 4.5, 17, { size: 12.5, anchor: "middle", fill: ctx.c.sub })
      }
    })
    for (let c = 0; c < items.length; c++) {
      const lx = tableX + firstW + c * colW
      svg += `<line x1="${num(lx)}" y1="${num(y)}" x2="${num(lx)}" y2="${num(y + rowH)}" stroke="${ctx.c.border}" stroke-width="1"/>`
    }
    y += rowH
  })
  svg += `<line x1="${tableX}" y1="${num(y)}" x2="${tableX + tableW}" y2="${num(y)}" stroke="${ctx.c.border}" stroke-width="1"/>`
  return svgDoc(svg, W, y + 28, { title: spec.title, background: ctx.c.bg })
}

// ============================================================================
// Charts: dispatcher
// ============================================================================

/**
 * Render any chart spec. The spec is normalised first, so hand-edited specs
 * from the page (strings for numbers, blank rows) are safe to pass in.
 */
export function buildChartSvg(input: ChartSpec, options: ChartRenderOptions = {}): string {
  const ctx = chartCtx(options)
  const spec = normalizeChartSpec(input, input?.chartType)
  if (!spec) return emptyChart("Chart", ctx)
  if (isChartSpecEmpty(spec)) return emptyChart(spec.title, ctx)
  switch (spec.chartType) {
    case "bar":
      return renderBarChart(spec, ctx)
    case "line":
      return renderLineChart(spec, ctx)
    case "pie":
      return renderPieChart(spec, ctx)
    case "flowchart":
      return renderFlowchart(spec, ctx)
    case "mindmap":
      return renderMindMap(spec, ctx)
    case "timeline":
      return renderTimeline(spec, ctx)
    case "comparison":
      return renderComparison(spec, ctx)
  }
}

// ============================================================================
// Infographic
// ============================================================================

export interface InfographicSpec {
  title: string
  intro?: string
  stats?: { label: string; value: string }[]
  sections?: { heading: string; body: string }[]
  conclusion?: string
}

export const INFOGRAPHIC_LIMITS = {
  title: 90,
  intro: 320,
  stats: 4,
  statLabel: 48,
  statValue: 14,
  sections: 6,
  heading: 90,
  body: 320,
  conclusion: 260,
}

export function normalizeInfographicSpec(raw: unknown): InfographicSpec | null {
  if (!isObj(raw)) return null
  const L = INFOGRAPHIC_LIMITS
  const stats = (Array.isArray(raw.stats) ? raw.stats : [])
    .filter(isObj)
    .map((s) => ({ label: cleanText(s.label, L.statLabel), value: cleanText(s.value, L.statValue) }))
    .filter((s) => s.value)
    .slice(0, L.stats)
  const sections = (Array.isArray(raw.sections) ? raw.sections : [])
    .filter(isObj)
    .map((s) => ({ heading: cleanText(s.heading ?? s.title, L.heading), body: cleanBody(s.body ?? s.text, L.body) }))
    .filter((s) => s.heading || s.body)
    .slice(0, L.sections)
  const spec: InfographicSpec = { title: cleanText(raw.title, L.title) || "Untitled" }
  const intro = cleanBody(raw.intro, L.intro)
  const conclusion = cleanBody(raw.conclusion, L.conclusion)
  if (intro) spec.intro = intro
  if (stats.length) spec.stats = stats
  if (sections.length) spec.sections = sections
  if (conclusion) spec.conclusion = conclusion
  return spec
}

export function isInfographicEmpty(spec: InfographicSpec): boolean {
  return !spec.intro && !(spec.stats?.length ?? 0) && !(spec.sections?.length ?? 0) && !spec.conclusion
}

export type InfographicLayout = "classic" | "cards" | "steps"
export type InfographicTheme = "ocean" | "sunset" | "forest" | "midnight"

export const INFOGRAPHIC_LAYOUTS: { value: InfographicLayout; label: string; hint: string }[] = [
  { value: "classic", label: "Classic", hint: "Header band, stat cards and numbered sections" },
  { value: "cards", label: "Cards", hint: "Bold stat tiles and a two-column card grid" },
  { value: "steps", label: "Steps", hint: "A vertical path, good for processes and guides" },
]

interface InfoTheme {
  label: string
  bg: string
  surface: string
  text: string
  muted: string
  border: string
  header: [string, string]
  accents: string[]
}

export const INFOGRAPHIC_THEMES: Record<InfographicTheme, InfoTheme> = {
  ocean: {
    label: "Ocean",
    bg: "#ffffff",
    surface: "#f0f7fc",
    text: "#0f172a",
    muted: "#475569",
    border: "#dbe7f0",
    header: ["#075985", "#0284c7"],
    accents: ["#0284c7", "#0d9488", "#7c3aed", "#c2410c", "#be185d", "#4338ca"],
  },
  sunset: {
    label: "Sunset",
    bg: "#fffaf5",
    surface: "#fdeee2",
    text: "#1c1917",
    muted: "#57534e",
    border: "#f3dcc8",
    header: ["#c2410c", "#be123c"],
    accents: ["#c2410c", "#be123c", "#a16207", "#7e22ce", "#0f766e", "#b45309"],
  },
  forest: {
    label: "Forest",
    bg: "#ffffff",
    surface: "#eef7f0",
    text: "#0f1f17",
    muted: "#4b5a52",
    border: "#d5e8da",
    header: ["#065f46", "#0f766e"],
    accents: ["#047857", "#0f766e", "#4d7c0f", "#0e7490", "#a16207", "#6d28d9"],
  },
  midnight: {
    label: "Midnight",
    bg: "#0b1120",
    surface: "#131c31",
    text: "#e2e8f0",
    muted: "#94a3b8",
    border: "#1f2a44",
    header: ["#1e1b4b", "#312e81"],
    accents: ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#f472b6", "#fb923c"],
  },
}

export interface InfographicRenderOptions {
  layout?: InfographicLayout
  theme?: InfographicTheme
}

function infoAccent(t: InfoTheme, i: number): string {
  return t.accents[i % t.accents.length]
}

function gradientDef(id: string, from: string, to: string, x2 = 1, y2 = 1): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`
}

function renderInfoClassic(spec: InfographicSpec, t: InfoTheme, uid: string): string {
  const W = 800
  const pad = 56
  const inner = W - pad * 2
  const headText = readableOn(t.header[0])
  let svg = `<defs>${gradientDef(`${uid}h`, t.header[0], t.header[1])}</defs>`
  const title = fitText(spec.title, { maxWidth: inner, maxLines: 3, maxSize: 36, minSize: 24, bold: true, lineHeight: 1.18 })
  const headerH = 52 + title.lines.length * title.lineHeight + 36
  svg += rectEl(0, 0, W, headerH, `url(#${uid}h)`)
  svg += linesEl(title.lines, W / 2, 46 + title.size, title.lineHeight, { size: title.size, weight: 800, anchor: "middle", fill: headText })
  svg += rectEl(W / 2 - 28, headerH - 28, 56, 4, headText, `rx="2" opacity="0.55"`)
  let y = headerH

  if (spec.intro) {
    const lines = wrapText(spec.intro, inner, 16)
    y += 42
    svg += linesEl(lines, W / 2, y, 25, { size: 16, anchor: "middle", fill: t.text })
    y += (lines.length - 1) * 25 + 12
  }

  const stats = spec.stats ?? []
  if (stats.length) {
    y += 28
    const gap = 16
    const cardW = (inner - gap * (stats.length - 1)) / stats.length
    const cards = stats.map((s) => {
      const v = fitText(s.value, { maxWidth: cardW - 28, maxLines: 1, maxSize: 38, minSize: 20, bold: true })
      const label = wrapText(s.label, cardW - 28, 13)
      return { v, label }
    })
    const valueSize = Math.min(...cards.map((c) => c.v.size))
    const cardH = 30 + valueSize + 14 + Math.max(...cards.map((c) => c.label.length), 1) * 17 + 20
    cards.forEach((c, i) => {
      const x = pad + i * (cardW + gap)
      const color = adjustForContrast(infoAccent(t, i), t.surface, 3)
      svg += rectEl(x, y, cardW, cardH, t.surface, `rx="16"`)
      svg += rectEl(x + 20, y, cardW - 40, 4, color, `rx="2"`)
      svg += textEl(x + cardW / 2, y + 26 + valueSize, c.v.lines[0] ?? "", { size: valueSize, weight: 800, anchor: "middle", fill: color })
      svg += linesEl(c.label, x + cardW / 2, y + 26 + valueSize + 26, 17, { size: 13, anchor: "middle", fill: t.muted })
    })
    y += cardH + 8
  }

  const sections = spec.sections ?? []
  if (sections.length) y += 26
  sections.forEach((s, i) => {
    const color = adjustForContrast(infoAccent(t, i), t.bg, 3)
    const textX = pad + 54
    const textW = W - pad - textX
    const heading = wrapText(s.heading, textW, 18, { bold: true })
    const body = wrapText(s.body, textW, 15)
    y += 10
    svg += `<circle cx="${pad + 18}" cy="${num(y + 18)}" r="18" fill="${color}"/>`
    svg += textEl(pad + 18, y + 23, String(i + 1), { size: 14, weight: 800, anchor: "middle", fill: readableOn(color) })
    svg += linesEl(heading, textX, y + 23, 24, { size: 18, weight: 700, fill: t.text })
    let by = y + 23 + (heading.length - 1) * 24 + (heading.length ? 28 : 0)
    if (!heading.length) by = y + 22
    svg += linesEl(body, textX, by, 23, { size: 15, fill: t.muted })
    y = by + (body.length ? (body.length - 1) * 23 : -23) + 24
    if (i < sections.length - 1) {
      svg += `<line x1="${textX}" y1="${num(y)}" x2="${W - pad}" y2="${num(y)}" stroke="${t.border}" stroke-width="1"/>`
    }
  })

  if (spec.conclusion) {
    y += 34
    const lines = wrapText(spec.conclusion, inner - 64, 16, { bold: true })
    const boxH = 50 + lines.length * 24 + 20
    const color = adjustForContrast(infoAccent(t, 0), t.surface, 3)
    svg += rectEl(pad, y, inner, boxH, t.surface, `rx="16"`)
    svg += rectEl(pad, y, 6, boxH, color, `rx="3"`)
    svg += textEl(pad + 32, y + 34, "KEY TAKEAWAY", { size: 11.5, weight: 700, spacing: 1.6, fill: color })
    svg += linesEl(lines, pad + 32, y + 64, 24, { size: 16, weight: 600, fill: t.text })
    y += boxH
  }
  return svgDoc(svg, W, y + 52, { title: spec.title, background: t.bg })
}

function renderInfoCards(spec: InfographicSpec, t: InfoTheme, uid: string): string {
  const W = 960
  const pad = 56
  const inner = W - pad * 2
  let svg = `<defs>${gradientDef(`${uid}h`, t.header[0], t.header[1])}</defs>`
  let y = 64
  const lead = adjustForContrast(infoAccent(t, 0), t.bg, 3)
  svg += rectEl(pad, y, 56, 6, lead, `rx="3"`)
  y += 24
  const title = fitText(spec.title, { maxWidth: inner - 80, maxLines: 3, maxSize: 44, minSize: 28, bold: true, lineHeight: 1.12 })
  svg += linesEl(title.lines, pad, y + title.size, title.lineHeight, { size: title.size, weight: 800, fill: t.text, spacing: -0.5 })
  y += title.size + (title.lines.length - 1) * title.lineHeight
  if (spec.intro) {
    const lines = wrapText(spec.intro, inner - 120, 17)
    y += 22
    svg += linesEl(lines, pad, y + 17, 26, { size: 17, fill: t.muted })
    y += 17 + (lines.length - 1) * 26
  }

  const stats = spec.stats ?? []
  if (stats.length) {
    y += 40
    const gap = 16
    const tileW = (inner - gap * (stats.length - 1)) / stats.length
    const tiles = stats.map((s, i) => {
      const fill = infoAccent(t, i)
      const ink = readableOn(fill)
      return {
        fill,
        ink,
        v: fitText(s.value, { maxWidth: tileW - 40, maxLines: 1, maxSize: 46, minSize: 22, bold: true }),
        label: wrapText(s.label, tileW - 40, 14),
      }
    })
    const vs = Math.min(...tiles.map((tl) => tl.v.size))
    const tileH = 28 + vs + 16 + Math.max(...tiles.map((tl) => tl.label.length), 1) * 19 + 22
    tiles.forEach((tl, i) => {
      const x = pad + i * (tileW + gap)
      svg += rectEl(x, y, tileW, tileH, tl.fill, `rx="18"`)
      svg += textEl(x + 22, y + 24 + vs, tl.v.lines[0] ?? "", { size: vs, weight: 800, fill: tl.ink })
      svg += linesEl(tl.label, x + 22, y + 24 + vs + 28, 19, { size: 14, fill: tl.ink, opacity: 0.92 })
    })
    y += tileH
  }

  const sections = spec.sections ?? []
  if (sections.length) y += 32
  const gap = 20
  const colW = (inner - gap) / 2
  const card = (s: { heading: string; body: string }, i: number, w: number) => {
    const heading = wrapText(s.heading, w - 52, 18, { bold: true })
    const body = wrapText(s.body, w - 52, 14.5)
    const h = 30 + 18 + 14 + heading.length * 24 + (body.length ? 8 + body.length * 22 : 0) + 22
    return { heading, body, h, i }
  }
  for (let i = 0; i < sections.length; i += 2) {
    const pair = sections.slice(i, i + 2)
    const full = pair.length === 1
    const w = full ? inner : colW
    const cards = pair.map((s, k) => card(s, i + k, w))
    const rowH = Math.max(...cards.map((c) => c.h))
    cards.forEach((c, k) => {
      const x = pad + k * (colW + gap)
      const color = adjustForContrast(infoAccent(t, c.i), t.surface, 3)
      svg += rectEl(x, y, w, rowH, t.surface, `rx="18"`)
      svg += rectEl(x + 26, y, 44, 5, color, `rx="2.5"`)
      svg += textEl(x + 26, y + 40, String(c.i + 1).padStart(2, "0"), { size: 13, weight: 800, spacing: 1.5, fill: color })
      let ty = y + 40 + 32
      svg += linesEl(c.heading, x + 26, ty, 24, { size: 18, weight: 700, fill: t.text })
      ty += (c.heading.length - 1) * 24 + 30
      svg += linesEl(c.body, x + 26, ty, 22, { size: 14.5, fill: t.muted })
    })
    y += rowH + gap
  }
  if (sections.length) y -= gap

  if (spec.conclusion) {
    y += 32
    const ink = readableOn(t.header[0])
    const lines = wrapText(spec.conclusion, inner - 72, 18, { bold: true })
    const boxH = 48 + 20 + lines.length * 26 + 22
    svg += rectEl(pad, y, inner, boxH, `url(#${uid}h)`, `rx="20"`)
    svg += textEl(pad + 36, y + 42, "IN SHORT", { size: 12, weight: 700, spacing: 2, fill: ink, opacity: 0.8 })
    svg += linesEl(lines, pad + 36, y + 76, 26, { size: 18, weight: 700, fill: ink })
    y += boxH
  }
  return svgDoc(svg, W, y + 56, { title: spec.title, background: t.bg })
}

function renderInfoSteps(spec: InfographicSpec, t: InfoTheme): string {
  const W = 800
  const pad = 56
  const inner = W - pad * 2
  let svg = ""
  let y = 60
  const title = fitText(spec.title, { maxWidth: inner, maxLines: 3, maxSize: 38, minSize: 24, bold: true, lineHeight: 1.15 })
  svg += linesEl(title.lines, W / 2, y + title.size, title.lineHeight, { size: title.size, weight: 800, anchor: "middle", fill: t.text })
  y += title.size + (title.lines.length - 1) * title.lineHeight + 22
  svg += rectEl(W / 2 - 32, y, 64, 5, adjustForContrast(infoAccent(t, 0), t.bg, 3), `rx="2.5"`)
  y += 5
  if (spec.intro) {
    const lines = wrapText(spec.intro, inner - 40, 16)
    y += 34
    svg += linesEl(lines, W / 2, y, 25, { size: 16, anchor: "middle", fill: t.muted })
    y += (lines.length - 1) * 25
  }

  const stats = spec.stats ?? []
  if (stats.length) {
    y += 36
    const colW = inner / stats.length
    const cells = stats.map((s) => ({
      v: fitText(s.value, { maxWidth: colW - 24, maxLines: 1, maxSize: 34, minSize: 18, bold: true }),
      label: wrapText(s.label, colW - 24, 13),
    }))
    const vs = Math.min(...cells.map((c) => c.v.size))
    const stripH = 26 + vs + 12 + Math.max(...cells.map((c) => c.label.length), 1) * 17 + 20
    svg += `<line x1="${pad}" y1="${num(y)}" x2="${W - pad}" y2="${num(y)}" stroke="${t.border}" stroke-width="1"/>`
    svg += `<line x1="${pad}" y1="${num(y + stripH)}" x2="${W - pad}" y2="${num(y + stripH)}" stroke="${t.border}" stroke-width="1"/>`
    cells.forEach((c, i) => {
      const cx = pad + colW * i + colW / 2
      const color = adjustForContrast(infoAccent(t, i), t.bg, 3)
      svg += textEl(cx, y + 22 + vs, c.v.lines[0] ?? "", { size: vs, weight: 800, anchor: "middle", fill: color })
      svg += linesEl(c.label, cx, y + 22 + vs + 24, 17, { size: 13, anchor: "middle", fill: t.muted })
      if (i > 0) svg += `<line x1="${num(pad + colW * i)}" y1="${num(y + 18)}" x2="${num(pad + colW * i)}" y2="${num(y + stripH - 18)}" stroke="${t.border}" stroke-width="1"/>`
    })
    y += stripH
  }

  const sections = spec.sections ?? []
  const railX = pad + 22
  const cardX = pad + 62
  const cardW = W - pad - cardX
  const steps: { y: number; color: string }[] = []
  let body = ""
  if (sections.length || spec.conclusion) y += 40
  sections.forEach((s, i) => {
    const color = adjustForContrast(infoAccent(t, i), t.bg, 3)
    const heading = wrapText(s.heading, cardW - 44, 17, { bold: true })
    const text = wrapText(s.body, cardW - 44, 14.5)
    const h = 24 + heading.length * 23 + (text.length ? 8 + text.length * 22 : 0) + 18
    body += rectEl(cardX, y, cardW, h, t.surface, `rx="14"`)
    body += linesEl(heading, cardX + 22, y + 24 + 17, 23, { size: 17, weight: 700, fill: t.text })
    body += linesEl(text, cardX + 22, y + 24 + 17 + (heading.length - 1) * 23 + 30, 22, { size: 14.5, fill: t.muted })
    steps.push({ y: y + 30, color })
    body += `<circle cx="${railX}" cy="${num(y + 30)}" r="20" fill="${color}" stroke="${t.bg}" stroke-width="4"/>`
    body += textEl(railX, y + 35, String(i + 1), { size: 14, weight: 800, anchor: "middle", fill: readableOn(color) })
    y += h + 18
  })
  if (spec.conclusion) {
    const color = adjustForContrast(infoAccent(t, sections.length), t.bg, 3)
    const lines = wrapText(spec.conclusion, cardW - 44, 16, { bold: true })
    const h = 22 + 14 + 18 + lines.length * 24 + 20
    body += rectEl(cardX, y, cardW, h, t.surface, `rx="14" stroke="${color}" stroke-width="1.5"`)
    body += textEl(cardX + 22, y + 32, "TAKEAWAY", { size: 11.5, weight: 700, spacing: 1.6, fill: color })
    body += linesEl(lines, cardX + 22, y + 60, 24, { size: 16, weight: 600, fill: t.text })
    steps.push({ y: y + 30, color })
    body += `<circle cx="${railX}" cy="${num(y + 30)}" r="20" fill="${color}" stroke="${t.bg}" stroke-width="4"/>`
    body += `<path d="M${railX - 7} ${num(y + 30)} l5 5 l9 -10" fill="none" stroke="${readableOn(color)}" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>`
    y += h + 18
  }
  if (steps.length > 1) {
    svg += `<line x1="${railX}" y1="${num(steps[0].y)}" x2="${railX}" y2="${num(steps[steps.length - 1].y)}" stroke="${t.border}" stroke-width="3"/>`
  }
  svg += body
  return svgDoc(svg, W, y + 38, { title: spec.title, background: t.bg })
}

/** Render an infographic in one of the layouts and colour themes. */
export function renderInfographic(input: InfographicSpec, options: InfographicRenderOptions = {}): string {
  const spec = normalizeInfographicSpec(input) ?? { title: "Untitled" }
  const layout: InfographicLayout = INFOGRAPHIC_LAYOUTS.some((l) => l.value === options.layout) ? (options.layout as InfographicLayout) : "classic"
  const themeKey: InfographicTheme = options.theme && INFOGRAPHIC_THEMES[options.theme] ? options.theme : "ocean"
  const theme = INFOGRAPHIC_THEMES[themeKey]
  const uid = `i${hashString(JSON.stringify([spec, layout, themeKey])).toString(36)}`
  if (layout === "cards") return renderInfoCards(spec, theme, uid)
  if (layout === "steps") return renderInfoSteps(spec, theme)
  return renderInfoClassic(spec, theme, uid)
}

// ============================================================================
// Thumbnail
// ============================================================================

export interface ThumbnailPalette {
  from?: string
  to?: string
  text?: string
  accent?: string
}

export interface ThumbnailSpec {
  title: string
  subtitle?: string
  palette?: ThumbnailPalette
  /** Short label shown as a kicker (e.g. "TECH", "GUIDE"). */
  vibe?: string
}

export type ThumbnailStyle = "gradient" | "minimal" | "editorial" | "tech" | "playful"
export type ThumbnailSize = "og" | "youtube" | "square" | "portrait"

export const THUMBNAIL_STYLES: { value: ThumbnailStyle; label: string; hint: string }[] = [
  { value: "gradient", label: "Bold gradient", hint: "Saturated gradient, big type" },
  { value: "minimal", label: "Minimal", hint: "Light, quiet, lots of space" },
  { value: "editorial", label: "Editorial", hint: "Serif headline, magazine feel" },
  { value: "tech", label: "Dark tech", hint: "Dark grid with a neon glow" },
  { value: "playful", label: "Playful", hint: "Bright colours and shapes" },
]

export const THUMBNAIL_SIZES: Record<ThumbnailSize, { width: number; height: number; label: string; hint: string }> = {
  og: { width: 1200, height: 630, label: "Blog / OG", hint: "1200 × 630" },
  youtube: { width: 1280, height: 720, label: "YouTube", hint: "1280 × 720" },
  square: { width: 1080, height: 1080, label: "Square", hint: "1080 × 1080" },
  portrait: { width: 1080, height: 1350, label: "Portrait", hint: "1080 × 1350" },
}

/** Accepts the current style keys and the older modern / bold / gradient names. */
export function normalizeThumbnailStyle(v: unknown): ThumbnailStyle {
  const s = typeof v === "string" ? v.trim().toLowerCase() : ""
  if (THUMBNAIL_STYLES.some((t) => t.value === s)) return s as ThumbnailStyle
  if (s === "dark" || s === "dark-tech" || s === "neon") return "tech"
  if (s === "fun") return "playful"
  if (s === "magazine" || s === "serif") return "editorial"
  // "modern", "bold", "gradient" and anything unknown
  return "gradient"
}

export function normalizeThumbnailSize(v: unknown): ThumbnailSize {
  const s = typeof v === "string" ? v.trim().toLowerCase() : ""
  return s in THUMBNAIL_SIZES ? (s as ThumbnailSize) : "og"
}

export const THUMBNAIL_DEFAULT_PALETTE = { from: "#0ea5e9", to: "#6366f1", text: "#ffffff", accent: "#fbbf24" }

export function sanitizePalette(p?: ThumbnailPalette | null): Required<ThumbnailPalette> {
  const d = THUMBNAIL_DEFAULT_PALETTE
  const from = normalizeHex(p?.from) ?? d.from
  let to = normalizeHex(p?.to) ?? d.to
  if (to === from) to = mixColors(from, "#000000", 0.35)
  return {
    from,
    to,
    text: normalizeHex(p?.text) ?? d.text,
    accent: normalizeHex(p?.accent) ?? d.accent,
  }
}

export function normalizeThumbnailSpec(raw: unknown): ThumbnailSpec | null {
  if (!isObj(raw)) return null
  const spec: ThumbnailSpec = { title: cleanText(raw.title, 120) || "Untitled" }
  const subtitle = cleanText(raw.subtitle, 100)
  const vibe = cleanText(raw.vibe ?? raw.kicker, 24)
  if (subtitle) spec.subtitle = subtitle
  if (vibe) spec.vibe = vibe
  spec.palette = sanitizePalette(isObj(raw.palette) ? (raw.palette as ThumbnailPalette) : undefined)
  return spec
}

export interface ThumbnailRenderOptions {
  style?: ThumbnailStyle | string
  size?: ThumbnailSize | string
}

interface ThumbCtx {
  W: number
  H: number
  pad: number
  orient: "landscape" | "square" | "portrait"
  title: string
  subtitle: string
  kicker: string
  pal: Required<ThumbnailPalette>
  uid: string
  rand: () => number
}

function titleFit(
  ctx: ThumbCtx,
  maxWidth: number,
  o: { font?: FontKind; scale?: number; maxHeight?: number; extraLines?: number } = {},
): FittedText {
  const { W, H, orient } = ctx
  const s = o.scale ?? 1
  const maxSize = Math.round((orient === "landscape" ? H * 0.135 : orient === "square" ? W * 0.095 : W * 0.1) * s)
  const minSize = Math.round((orient === "landscape" ? H * 0.06 : W * 0.05) * s)
  return fitText(ctx.title, {
    maxWidth,
    maxLines: (orient === "landscape" ? 3 : orient === "square" ? 4 : 5) + (o.extraLines ?? 0),
    maxSize,
    minSize,
    bold: true,
    font: o.font,
    lineHeight: o.font === "serif" ? 1.12 : 1.08,
    maxHeight: o.maxHeight,
  })
}

function subtitleLines(ctx: ThumbCtx, maxWidth: number, size: number, o: MeasureOptions = {}): string[] {
  if (!ctx.subtitle) return []
  return clampLines(wrapText(ctx.subtitle, maxWidth, size, o), ctx.orient === "portrait" ? 3 : 2, maxWidth, size, o)
}

function subtitleSize(ctx: ThumbCtx): number {
  return Math.round(clamp(Math.min(ctx.W, ctx.H) * 0.045, 24, 46))
}

function kickerSize(ctx: ThumbCtx): number {
  return Math.round(clamp(Math.min(ctx.W, ctx.H) * 0.036, 18, 34))
}

/**
 * Nudge a background darker (for light text) or lighter (for dark text) until
 * large text reaches `min` contrast, so the chosen text colour stays usable.
 */
function bgForText(bg: string, text: string, min = 3.2): string {
  if (contrastRatio(text, bg) >= min) return bg
  const toward = luminance(text) > 0.4 ? "#000000" : "#ffffff"
  for (let t = 0.08; t <= 0.64; t += 0.08) {
    const c = mixColors(bg, toward, t)
    if (contrastRatio(text, c) >= min) return c
  }
  return mixColors(bg, toward, 0.64)
}

/** Pick the title colour: the palette's text colour when it reads well, else ink or white. */
function titleColor(pal: Required<ThumbnailPalette>, bgs: string[], min = 3): string {
  if (bgs.every((b) => contrastRatio(pal.text, b) >= min)) return pal.text
  const dark = bgs.reduce((m, b) => Math.min(m, contrastRatio(INK, b)), Infinity)
  const light = bgs.reduce((m, b) => Math.min(m, contrastRatio(WHITE, b)), Infinity)
  return dark >= light ? INK : WHITE
}

function thumbGradient(ctx: ThumbCtx): string {
  const { W, H, pad, uid, orient } = ctx
  const from = bgForText(ctx.pal.from, ctx.pal.text)
  const to = bgForText(ctx.pal.to, ctx.pal.text)
  const pal = { ...ctx.pal, from, to }
  const ink = titleColor(pal, [from, mixColors(from, to, 0.5), to], 3)
  const m = Math.min(W, H)
  let svg = `<defs>${gradientDef(`${uid}bg`, from, to)}<radialGradient id="${uid}gl" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${pal.accent}" stop-opacity="0.55"/><stop offset="1" stop-color="${pal.accent}" stop-opacity="0"/></radialGradient></defs>`
  svg += rectEl(0, 0, W, H, `url(#${uid}bg)`)
  svg += `<circle cx="${num(W * 0.9)}" cy="${num(H * 0.88)}" r="${num(m * 0.55)}" fill="url(#${uid}gl)"/>`
  svg += `<circle cx="${num(W * 0.06)}" cy="${num(H * 0.04)}" r="${num(m * 0.3)}" fill="#ffffff" opacity="0.08"/>`
  svg += rectEl(W - m * 0.34, -m * 0.08, m * 0.3, m * 0.3, "none", `rx="${num(m * 0.05)}" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3" transform="rotate(16 ${num(W - m * 0.19)} ${num(m * 0.07)})"`)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      svg += `<circle cx="${num(W - pad - c * m * 0.035)}" cy="${num(H - pad - r * m * 0.035)}" r="${num(m * 0.0055)}" fill="#ffffff" opacity="0.3"/>`
    }
  }

  const ks = kickerSize(ctx)
  let contentTop = pad
  if (ctx.kicker) {
    const kw = measureText(ctx.kicker, ks, { bold: true, spacing: 2 }) + ks * 1.6
    const kh = ks * 2
    svg += rectEl(pad, pad, kw, kh, pal.accent, `rx="${num(kh / 2)}"`)
    svg += textEl(pad + ks * 0.8, pad + kh / 2 + ks * 0.36, ctx.kicker, { size: ks, weight: 700, spacing: 2, fill: readableOn(pal.accent) })
    contentTop = pad + kh + ks
  }
  const maxW = W - pad * 2 - (orient === "landscape" ? W * 0.1 : 0)
  const ss = subtitleSize(ctx)
  const sub = subtitleLines(ctx, maxW, ss)
  const subH = sub.length ? 24 + sub.length * ss * 1.3 : 0
  const avail = H - pad - contentTop - 40 - subH
  const t = titleFit(ctx, maxW, { maxHeight: avail })
  const blockH = t.lines.length * t.lineHeight + 40 + subH
  let y = contentTop + Math.max(0, (H - pad - contentTop - blockH) / (orient === "landscape" ? 2 : 1.6))
  svg += linesEl(t.lines, pad, y + t.size * 0.86, t.lineHeight, { size: t.size, weight: 800, fill: ink, spacing: -t.size * 0.015 })
  y += t.lines.length * t.lineHeight + 18
  svg += rectEl(pad, y, Math.max(80, m * 0.12), 8, pal.accent, `rx="4"`)
  y += 8
  if (sub.length) svg += linesEl(sub, pad, y + 24 + ss, ss * 1.3, { size: ss, weight: 500, fill: ink, opacity: 0.9 })
  return svg
}

function thumbMinimal(ctx: ThumbCtx): string {
  const { W, H, pad, pal, orient } = ctx
  const bg = mixColors(pal.from, "#ffffff", 0.94)
  const ink = contrastRatio(pal.text, bg) >= 4.5 ? pal.text : "#111827"
  const muted = mixColors(ink, bg, 0.42)
  const accent = adjustForContrast(pal.from, bg, 3)
  let svg = rectEl(0, 0, W, H, bg)
  svg += rectEl(pad * 0.5, pad * 0.5, W - pad, H - pad, "none", `stroke="${ink}" stroke-opacity="0.07" stroke-width="2"`)
  const ks = kickerSize(ctx)
  svg += rectEl(pad, pad, ks * 0.75, ks * 0.75, accent, `rx="2"`)
  if (ctx.kicker) svg += textEl(pad + ks * 1.4, pad + ks * 0.72, ctx.kicker, { size: ks * 0.9, weight: 600, spacing: 3, fill: muted })
  const maxW = orient === "landscape" ? W * 0.72 : W - pad * 2
  const ss = Math.round(subtitleSize(ctx) * 0.95)
  const sub = subtitleLines(ctx, maxW, ss)
  const subH = sub.length ? 28 + sub.length * ss * 1.35 : 0
  const top = pad + ks * 3
  const bottom = H - pad - 60
  const t = titleFit(ctx, maxW, { scale: 0.86, maxHeight: bottom - top - subH, extraLines: orient === "landscape" ? 1 : 0 })
  const blockH = t.lines.length * t.lineHeight + subH
  let y = top + Math.max(0, (bottom - top - blockH) / 2)
  svg += linesEl(t.lines, pad, y + t.size * 0.86, t.lineHeight, { size: t.size, weight: 700, fill: ink, spacing: -t.size * 0.02 })
  y += t.lines.length * t.lineHeight
  if (sub.length) svg += linesEl(sub, pad, y + 28 + ss * 0.9, ss * 1.35, { size: ss, fill: muted })
  svg += rectEl(pad, H - pad - 4, 72, 4, accent, `rx="2"`)
  svg += `<circle cx="${num(W - pad - 8)}" cy="${num(H - pad - 2)}" r="8" fill="none" stroke="${accent}" stroke-width="3"/>`
  return svg
}

function thumbEditorial(ctx: ThumbCtx): string {
  const { W, H, pad, pal, orient } = ctx
  const paper = mixColors("#f7f2e7", pal.from, 0.04)
  const ink = contrastRatio(pal.text, paper) >= 4.5 ? pal.text : "#1c1917"
  const muted = "#57534e"
  const panel = pal.from
  let svg = rectEl(0, 0, W, H, paper)
  let textRight = W - pad
  let textBottom = H - pad
  if (orient === "landscape") {
    const px = W * 0.64
    svg += rectEl(px, 0, W - px, H, panel)
    const pr = (W - px) * 0.3
    svg += `<circle cx="${num(px + (W - px) / 2)}" cy="${num(H * 0.42)}" r="${num(pr)}" fill="${pal.accent}" opacity="0.9"/>`
    svg += `<circle cx="${num(px + (W - px) / 2)}" cy="${num(H * 0.42)}" r="${num(pr * 1.35)}" fill="none" stroke="${readableOn(panel)}" stroke-opacity="0.35" stroke-width="2"/>`
    svg += `<line x1="${num(px + pad * 0.6)}" y1="${num(H - pad)}" x2="${num(W - pad * 0.6)}" y2="${num(H - pad)}" stroke="${readableOn(panel)}" stroke-opacity="0.5" stroke-width="2"/>`
    textRight = px - pad * 0.9
  } else {
    const py = H * (orient === "portrait" ? 0.74 : 0.72)
    svg += rectEl(0, py, W, H - py, panel)
    const pr = (H - py) * 0.32
    svg += `<circle cx="${num(W - pad - pr)}" cy="${num(py + (H - py) / 2)}" r="${num(pr)}" fill="${pal.accent}" opacity="0.9"/>`
    textBottom = py - pad * 0.7
  }
  const ks = kickerSize(ctx)
  const textW = textRight - pad
  svg += `<line x1="${pad}" y1="${pad}" x2="${num(textRight)}" y2="${pad}" stroke="${ink}" stroke-width="3"/>`
  svg += `<line x1="${pad}" y1="${pad + 7}" x2="${num(textRight)}" y2="${pad + 7}" stroke="${ink}" stroke-width="1"/>`
  if (ctx.kicker) svg += textEl(pad, pad + 14 + ks * 1.3, ctx.kicker, { size: ks * 0.92, weight: 700, spacing: 3.5, fill: muted })
  const top = pad + 14 + ks * 2.6
  const ss = subtitleSize(ctx)
  const sub = subtitleLines(ctx, textW, ss, { font: "serif" })
  const subH = sub.length ? 26 + sub.length * ss * 1.35 : 0
  const t = titleFit(ctx, textW, {
    font: "serif",
    scale: 0.95,
    maxHeight: textBottom - top - subH,
    extraLines: orient === "landscape" ? 1 : 0,
  })
  const blockH = t.lines.length * t.lineHeight + subH
  let y = top + Math.max(0, (textBottom - top - blockH) / 2)
  svg += linesEl(t.lines, pad, y + t.size * 0.82, t.lineHeight, { size: t.size, weight: 700, font: "serif", fill: ink, spacing: -t.size * 0.01 })
  y += t.lines.length * t.lineHeight
  if (sub.length) svg += linesEl(sub, pad, y + 26 + ss * 0.85, ss * 1.35, { size: ss, font: "serif", italic: true, fill: muted })
  return svg
}

function thumbTech(ctx: ThumbCtx): string {
  const { W, H, pad, pal, uid } = ctx
  const bg = mixColors("#060912", pal.from, 0.08)
  const m = Math.min(W, H)
  const cell = Math.round(m * 0.06)
  const ink = titleColor(pal, [bg], 4.5)
  const accent = adjustForContrast(pal.accent, bg, 4.5)
  let svg = `<defs>`
  svg += `<pattern id="${uid}grid" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse"><path d="M${cell} 0 L0 0 0 ${cell}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="1"/></pattern>`
  svg += `<radialGradient id="${uid}g1" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${pal.from}" stop-opacity="0.6"/><stop offset="1" stop-color="${pal.from}" stop-opacity="0"/></radialGradient>`
  svg += `<radialGradient id="${uid}g2" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${pal.to}" stop-opacity="0.45"/><stop offset="1" stop-color="${pal.to}" stop-opacity="0"/></radialGradient>`
  svg += gradientDef(`${uid}ln`, pal.from, pal.to, 1, 0)
  svg += `</defs>`
  svg += rectEl(0, 0, W, H, bg)
  svg += `<circle cx="${num(W * 0.88)}" cy="${num(H * 0.12)}" r="${num(m * 0.62)}" fill="url(#${uid}g1)"/>`
  svg += `<circle cx="${num(W * 0.05)}" cy="${num(H * 0.98)}" r="${num(m * 0.55)}" fill="url(#${uid}g2)"/>`
  svg += rectEl(0, 0, W, H, `url(#${uid}grid)`)
  const b = pad * 0.5
  const L = m * 0.06
  for (const [x, y, dx, dy] of [
    [b, b, 1, 1],
    [W - b, b, -1, 1],
    [b, H - b, 1, -1],
    [W - b, H - b, -1, -1],
  ] as const) {
    svg += `<path d="M${num(x)} ${num(y + dy * L)} L${num(x)} ${num(y)} L${num(x + dx * L)} ${num(y)}" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.85"/>`
  }
  const ks = kickerSize(ctx)
  let top = pad + ks
  if (ctx.kicker) {
    svg += textEl(pad, pad + ks, `// ${ctx.kicker}`, { size: ks, font: "mono", weight: 700, spacing: 1, fill: accent })
    top = pad + ks * 2.6
  }
  const maxW = W - pad * 2 - (ctx.orient === "landscape" ? W * 0.08 : 0)
  const ss = subtitleSize(ctx)
  const sub = subtitleLines(ctx, maxW, ss)
  const subH = sub.length ? 30 + sub.length * ss * 1.35 : 0
  const bottom = H - pad - ks * 2
  const t = titleFit(ctx, maxW, { maxHeight: bottom - top - 36 - subH })
  const blockH = t.lines.length * t.lineHeight + 36 + subH
  let y = top + Math.max(0, (bottom - top - blockH) / 2)
  svg += linesEl(t.lines, pad, y + t.size * 0.86, t.lineHeight, { size: t.size, weight: 800, fill: ink, spacing: -t.size * 0.02 })
  y += t.lines.length * t.lineHeight + 14
  const widest = Math.max(...t.lines.map((l) => measureText(l, t.size, { bold: true })))
  svg += rectEl(pad, y, clamp(widest * 0.45, 120, maxW), 7, `url(#${uid}ln)`, `rx="3.5"`)
  y += 7
  if (sub.length) svg += linesEl(sub, pad, y + 30 + ss * 0.85, ss * 1.35, { size: ss, fill: "#cbd5e1" })
  const dots = [accent, pal.from, pal.to]
  dots.forEach((c, i) => {
    svg += `<circle cx="${num(W - pad - i * ks * 1.2)}" cy="${num(H - pad - ks * 0.3)}" r="${num(ks * 0.32)}" fill="${c}"/>`
  })
  return svg
}

function thumbPlayful(ctx: ThumbCtx): string {
  const { W, H, pad, pal, rand, orient } = ctx
  const bg = bgForText(pal.from, pal.text)
  const m = Math.min(W, H)
  const ink = titleColor(pal, [bg], 3)
  const shadow = ink === WHITE ? mixColors(bg, "#000000", 0.45) : mixColors(bg, "#ffffff", 0.55)
  let svg = rectEl(0, 0, W, H, bg)
  svg += `<circle cx="${num(W * 0.97)}" cy="${num(H * 0.06)}" r="${num(m * 0.36)}" fill="${pal.to}"/>`
  svg += `<circle cx="${num(W * 0.02)}" cy="${num(H * 1.0)}" r="${num(m * 0.28)}" fill="${pal.accent}"/>`
  svg += `<circle cx="${num(W * 0.86)}" cy="${num(H * 0.86)}" r="${num(m * 0.13)}" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="${num(m * 0.016)}"/>`
  // Confetti, kept to the edges so it never sits under the headline.
  const shapes = 16
  for (let i = 0; i < shapes; i++) {
    const edge = i % 4
    const x = edge === 0 ? rand() * W : edge === 1 ? W - rand() * W * 0.22 : edge === 2 ? rand() * W : rand() * pad * 0.8
    const y = edge === 0 ? rand() * pad * 0.8 : edge === 1 ? rand() * H : edge === 2 ? H - rand() * pad * 0.8 : rand() * H
    const color = [pal.accent, "#ffffff", pal.to][i % 3]
    const s = m * (0.012 + rand() * 0.014)
    const rot = Math.round(rand() * 180)
    const kind = i % 3
    if (kind === 0) svg += `<circle cx="${num(x)}" cy="${num(y)}" r="${num(s)}" fill="${color}" opacity="0.9"/>`
    else if (kind === 1) svg += rectEl(x - s / 2, y - s, s, s * 2.2, color, `rx="${num(s / 2)}" opacity="0.9" transform="rotate(${rot} ${num(x)} ${num(y)})"`)
    else svg += `<polygon points="${num(x)},${num(y - s)} ${num(x + s)},${num(y + s)} ${num(x - s)},${num(y + s)}" fill="${color}" opacity="0.9" transform="rotate(${rot} ${num(x)} ${num(y)})"/>`
  }
  const ks = kickerSize(ctx)
  let top = pad
  if (ctx.kicker) {
    const kw = measureText(ctx.kicker, ks, { bold: true, spacing: 1.5 }) + ks * 1.6
    const kh = ks * 2.1
    const kx = pad
    svg += `<g transform="rotate(-4 ${num(kx + kw / 2)} ${num(pad + kh / 2)})">`
    svg += rectEl(kx, pad, kw, kh, pal.accent, `rx="${num(kh / 2)}"`)
    svg += textEl(kx + ks * 0.8, pad + kh / 2 + ks * 0.36, ctx.kicker, { size: ks, weight: 800, spacing: 1.5, fill: readableOn(pal.accent) })
    svg += `</g>`
    top = pad + kh + ks
  }
  const maxW = W - pad * 2 - (orient === "landscape" ? W * 0.12 : 0)
  const ss = subtitleSize(ctx)
  const sub = subtitleLines(ctx, maxW - ss * 1.6, ss, { bold: true })
  const subH = sub.length ? 28 + sub.length * ss * 1.3 + ss * 0.9 : 0
  const bottom = H - pad
  const t = titleFit(ctx, maxW, { maxHeight: bottom - top - subH })
  const blockH = t.lines.length * t.lineHeight + subH
  let y = top + Math.max(0, (bottom - top - blockH) / 2)
  const off = Math.max(3, t.size * 0.05)
  svg += linesEl(t.lines, pad + off, y + t.size * 0.86 + off, t.lineHeight, { size: t.size, weight: 900, fill: shadow, spacing: -t.size * 0.01 })
  svg += linesEl(t.lines, pad, y + t.size * 0.86, t.lineHeight, { size: t.size, weight: 900, fill: ink, spacing: -t.size * 0.01 })
  y += t.lines.length * t.lineHeight + 28
  if (sub.length) {
    const pw = Math.max(...sub.map((l) => measureText(l, ss, { bold: true }))) + ss * 1.6
    const ph = sub.length * ss * 1.3 + ss * 0.9
    svg += `<g transform="rotate(-1.5 ${num(pad + pw / 2)} ${num(y + ph / 2)})">`
    svg += rectEl(pad, y, pw, ph, "#ffffff", `rx="${num(Math.min(ph / 2, ss))}"`)
    svg += linesEl(sub, pad + ss * 0.8, y + ss * 0.45 + ss * 0.95, ss * 1.3, { size: ss, weight: 700, fill: "#111827" })
    svg += `</g>`
  }
  return svg
}

/**
 * Render a cover image. `style` and `size` default to the original look
 * (bold gradient, 1200x630) so older callers get the same kind of output.
 */
export function renderThumbnail(input: ThumbnailSpec, options: ThumbnailRenderOptions = {}): string {
  const spec = normalizeThumbnailSpec(input) ?? { title: "Untitled" }
  const style = normalizeThumbnailStyle(options.style)
  const size = normalizeThumbnailSize(options.size)
  const { width: W, height: H } = THUMBNAIL_SIZES[size]
  const ratio = W / H
  const ctx: ThumbCtx = {
    W,
    H,
    pad: Math.round(Math.min(W, H) * 0.085),
    orient: ratio > 1.3 ? "landscape" : ratio < 0.9 ? "portrait" : "square",
    title: spec.title,
    subtitle: spec.subtitle ?? "",
    kicker: (spec.vibe ?? "").toUpperCase(),
    pal: sanitizePalette(spec.palette),
    uid: `t${hashString(JSON.stringify([spec, style, size])).toString(36)}`,
    rand: seeded(hashString(`${spec.title}|${style}|${size}`)),
  }
  let inner: string
  switch (style) {
    case "minimal":
      inner = thumbMinimal(ctx)
      break
    case "editorial":
      inner = thumbEditorial(ctx)
      break
    case "tech":
      inner = thumbTech(ctx)
      break
    case "playful":
      inner = thumbPlayful(ctx)
      break
    default:
      inner = thumbGradient(ctx)
  }
  return svgDoc(inner, W, H, { title: spec.title })
}
