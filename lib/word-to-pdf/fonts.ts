/**
 * Font layer for the PDF writer.
 *
 * By default text is set in the PDF standard fonts (Helvetica or Times),
 * which every viewer has and which add nothing to the file size. They only
 * cover the Windows-1252 ("WinAnsi") character set, so for anything else we
 * fall back, per character, to:
 *   1. a Unicode TrueType font, if one is served from this site (see below),
 *   2. the standard Symbol font (Greek letters, arrows, maths symbols),
 *   3. the standard ZapfDingbats font (check marks, stars, boxes),
 *   4. the closest WinAnsi character (accents removed, look-alike punctuation),
 *   5. "?" as a last resort.
 * Every substitution in steps 4 and 5 is recorded so the UI can say so.
 *
 * The Unicode fonts are DejaVu Sans and DejaVu Serif, served from
 * /public/fonts/ (licence in /public/fonts/DejaVu-LICENSE.txt). They cover
 * Latin (including Central European and Vietnamese), Greek, Cyrillic and
 * many symbols, and are fetched only for documents that need them. Only the
 * Regular file is required; missing styles reuse it.
 *
 * Swapping fonts: test the new font with `embedFont(bytes, { subset: true })`
 * and render the result in a second viewer first. fontkit's subsetter drops
 * glyphs from some fonts (Noto Sans, for one), which leaves gaps in the PDF.
 */
import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib"

export type Family = "sans" | "serif"

/** 0 regular, 1 bold, 2 italic, 3 bold italic. */
type Variant = 0 | 1 | 2 | 3

const variantOf = (bold: boolean, italic: boolean): Variant => ((bold ? 1 : 0) + (italic ? 2 : 0)) as Variant

const STANDARD: Record<Family, StandardFonts[]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
}

export const UNICODE_FONT_FILES: Record<Family, string[]> = {
  sans: ["/fonts/DejaVuSans.ttf", "/fonts/DejaVuSans-Bold.ttf", "/fonts/DejaVuSans-Oblique.ttf", "/fonts/DejaVuSans-BoldOblique.ttf"],
  serif: ["/fonts/DejaVuSerif.ttf", "/fonts/DejaVuSerif-Bold.ttf", "/fonts/DejaVuSerif-Italic.ttf", "/fonts/DejaVuSerif-BoldItalic.ttf"],
}

/** Returns font bytes, or null when the file isn't available. */
export type FontLoader = (path: string) => Promise<Uint8Array | null>

/** Same-origin loader for the browser. Missing files resolve to null. */
export const fetchFontLoader: FontLoader = async (path) => {
  try {
    const res = await fetch(path, { cache: "force-cache" })
    if (!res.ok) return null
    const type = res.headers.get("content-type") ?? ""
    if (type.includes("text/html")) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    // TrueType (00 01 00 00), OpenType ('OTTO') or a TrueType collection ('true').
    const sig = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]
    return sig === 0x00010000 || sig === 0x4f54544f || sig === 0x74727565 ? bytes : null
  } catch {
    return null
  }
}

let charsetsPromise: Promise<{ winAnsi: Set<number>; symbol: Set<number>; dingbats: Set<number> }> | null = null

/** Character coverage of the standard fonts, read once from pdf-lib's encodings. */
export function standardCharsets() {
  charsetsPromise ??= PDFDocument.create().then((scratch) => ({
    winAnsi: new Set(scratch.embedStandardFont(StandardFonts.Helvetica).getCharacterSet()),
    symbol: new Set(scratch.embedStandardFont(StandardFonts.Symbol).getCharacterSet()),
    dingbats: new Set(scratch.embedStandardFont(StandardFonts.ZapfDingbats).getCharacterSet()),
  }))
  return charsetsPromise
}

/** Look-alikes for characters no standard font has. */
const LOOKALIKE: Record<string, string> = {
  "‐": "-", "‑": "-", "‒": "-", "―": "—", "⁃": "-",
  "‛": "'", "‟": '"', "‵": "'", "‶": '"', "ʼ": "'", "ʹ": "'", "ʺ": '"',
  "‣": "•", "∙": "•", "◦": "o", "▪": "■", "▫": "□", "□": "❑",
  "☐": "❑", "☑": "✔", "☒": "✘", "✓": "✓",
  "Ł": "L", "ł": "l", "Đ": "D", "đ": "d", "Ħ": "H", "ħ": "h",
  "ı": "i", "ĸ": "k", "Ŀ": "L", "ŀ": "l", "ŉ": "'n", "Ŋ": "N", "ŋ": "n",
  "Ŧ": "T", "ŧ": "t", "Ə": "E", "ə": "e", "ẞ": "SS", "ȷ": "j", "ƀ": "b",
  "≤": "<=", "≥": ">=", "≠": "!=", "→": "->", "←": "<-", "⇒": "=>",
  "№": "No.", "℃": "°C", "℉": "°F", "₹": "Rs", "₽": "RUB", "₩": "W", "₺": "TL",
  "⅓": "1/3", "⅔": "2/3", "⅛": "1/8",
}

const INVISIBLE_RE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFE00-\uFE0F\uFEFF]/g
const SPACES_RE = /[\u2000-\u200A\u202F\u205F\u3000]/g

/** Strip invisible characters and normalise unusual spaces. Keeps U+00A0 (no-break space). */
export function cleanText(text: string): string {
  return text.replace(INVISIBLE_RE, "").replace(SPACES_RE, " ")
}

function isEmoji(cp: number): boolean {
  return (cp >= 0x1f000 && cp <= 0x1faff) || (cp >= 0x2600 && cp <= 0x26ff) || (cp >= 0x1f1e6 && cp <= 0x1f1ff)
}

interface Face {
  font: () => PDFFont
  has: (cp: number) => boolean
}

export interface Segment {
  text: string
  font: PDFFont
}

export class FontBook {
  /** Characters we had to simplify: original -> what was drawn instead. */
  readonly replaced = new Map<string, string>()
  private charCache: Map<string, { face: Face; out: string }[]>[] = [new Map(), new Map(), new Map(), new Map()]
  private widths = new Map<PDFFont, Map<string, number>>()

  constructor(
    private primary: Face[],
    private fallbacks: Face[],
    readonly unicode: boolean,
  ) {}

  /** Split text into pieces that each font can draw, substituting where needed. */
  segments(text: string, bold: boolean, italic: boolean): Segment[] {
    const v = variantOf(bold, italic)
    const out: Segment[] = []
    for (const ch of text) {
      for (const { face, out: drawn } of this.resolve(ch, v)) {
        const font = face.font()
        const last = out[out.length - 1]
        if (last && last.font === font) last.text += drawn
        else out.push({ text: drawn, font })
      }
    }
    return out
  }

  width(font: PDFFont, text: string, size: number): number {
    let byFont = this.widths.get(font)
    if (!byFont) {
      byFont = new Map()
      this.widths.set(font, byFont)
    }
    let w = byFont.get(text)
    if (w === undefined) {
      w = font.widthOfTextAtSize(text, 1000)
      byFont.set(text, w)
    }
    return (w * size) / 1000
  }

  /** The regular face of the main font, for page numbers and list markers. */
  regular(bold = false): PDFFont {
    return this.primary[bold ? 1 : 0].font()
  }

  private resolve(ch: string, v: Variant): { face: Face; out: string }[] {
    const cache = this.charCache[v]
    const hit = cache.get(ch)
    if (hit) return hit
    const cp = ch.codePointAt(0) ?? 0
    const direct = this.find(cp, v)
    let result: { face: Face; out: string }[]
    if (direct) result = [{ face: direct, out: ch }]
    else {
      const sub = this.substitute(ch)
      result = []
      for (const c of sub) {
        const face = this.find(c.codePointAt(0) ?? 0, v)
        result.push(face ? { face, out: c } : { face: this.primary[v], out: "?" })
      }
      this.replaced.set(ch, result.map((r) => r.out).join(""))
    }
    cache.set(ch, result)
    return result
  }

  private find(cp: number, v: Variant): Face | null {
    if (this.primary[v].has(cp)) return this.primary[v]
    for (const f of this.fallbacks) if (f.has(cp)) return f
    return null
  }

  private substitute(ch: string): string {
    const look = LOOKALIKE[ch]
    if (look !== undefined) {
      // A look-alike may itself need a look-alike (e.g. a box drawn with ZapfDingbats).
      return [...look].every((c) => this.find(c.codePointAt(0) ?? 0, 0)) ? look : (LOOKALIKE[look] ?? look)
    }
    if (isEmoji(ch.codePointAt(0) ?? 0)) return ""
    const stripped = ch.normalize("NFKD").replace(/[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g, "")
    if (stripped && stripped !== ch) return stripped
    return "?"
  }
}

export interface FontBookOptions {
  /** True when the text has characters outside WinAnsi, so a Unicode font is worth trying. */
  needsUnicode: boolean
  /** Which of regular / bold / italic / bold-italic the document uses. */
  variants: boolean[]
  loadFont?: FontLoader
}

let unicodeCache: Partial<Record<Family, Promise<(Uint8Array | null)[]>>> = {}

/** Forget cached Unicode font downloads (tests, or after adding fonts). */
export function resetFontCache(): void {
  unicodeCache = {}
}

async function loadUnicode(family: Family, loader: FontLoader): Promise<(Uint8Array | null)[]> {
  unicodeCache[family] ??= (async () => {
    let files = UNICODE_FONT_FILES[family]
    let regular = await loader(files[0])
    // No serif Unicode font served: borrow the sans one for the characters
    // the standard fonts lack, rather than dropping them.
    if (!regular && family === "serif") {
      files = UNICODE_FONT_FILES.sans
      regular = await loader(files[0])
    }
    if (!regular) return [null, null, null, null]
    const rest = await Promise.all(files.slice(1).map((f) => loader(f)))
    return [regular, ...rest]
  })()
  return unicodeCache[family]!
}

export async function createFontBook(doc: PDFDocument, family: Family, opts: FontBookOptions): Promise<FontBook> {
  const sets = await standardCharsets()
  const lazy = (make: () => PDFFont) => {
    let f: PDFFont | null = null
    return () => (f ??= make())
  }
  const standard: Face[] = STANDARD[family].map((name) => ({
    font: lazy(() => doc.embedStandardFont(name)),
    has: (cp: number) => sets.winAnsi.has(cp),
  }))
  const symbol: Face = { font: lazy(() => doc.embedStandardFont(StandardFonts.Symbol)), has: (cp) => sets.symbol.has(cp) }
  const dingbats: Face = { font: lazy(() => doc.embedStandardFont(StandardFonts.ZapfDingbats)), has: (cp) => sets.dingbats.has(cp) }

  if (opts.needsUnicode && opts.loadFont) {
    try {
      const files = await loadUnicode(family, opts.loadFont)
      if (files[0]) {
        const fontkit = await import("@pdf-lib/fontkit")
        type Fontkit = Parameters<PDFDocument["registerFontkit"]>[0]
        doc.registerFontkit(((fontkit as { default?: Fontkit }).default ?? fontkit) as Fontkit)
        const embedded: (PDFFont | null)[] = [null, null, null, null]
        for (let v = 0; v < 4; v++) {
          const bytes = files[v]
          if (bytes && (opts.variants[v] || v === 0)) {
            try {
              embedded[v] = await doc.embedFont(bytes, { subset: true })
            } catch {
              embedded[v] = null
            }
          }
        }
        const regular = embedded[0]
        if (regular) {
          const faces: Face[] = embedded.map((f) => {
            const font = f ?? regular
            const set = new Set(font.getCharacterSet())
            return { font: () => font, has: (cp: number) => set.has(cp) }
          })
          // Standard fonts stay as a fallback for anything the Unicode font lacks.
          return new FontBook(faces, [standard[0], symbol, dingbats], true)
        }
      }
    } catch (error) {
      console.warn("Unicode font unavailable, using standard fonts", error)
    }
  }
  return new FontBook(standard, [symbol, dingbats], false)
}
