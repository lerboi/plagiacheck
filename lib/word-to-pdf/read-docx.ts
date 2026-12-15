/**
 * .docx -> layout model, entirely in the browser.
 *
 * mammoth does the heavy lifting (runs, lists, tables, links, pictures,
 * footnotes) and gives us HTML. Its HTML has no paragraph formatting, so
 * before conversion we walk mammoth's document tree and plant invisible
 * markers (see html-to-model.ts) carrying the formatting that docx-props.ts
 * read straight from the file's XML.
 */
import { readDocxInfo, textKey, type DocxInfo, type PPr } from "./docx-props"
import { htmlToBlocks, MARK, type DomNode, type ImageRef } from "./html-to-model"
import type { Align, DocModel, ParaProps } from "./model"

type MammothModule = typeof import("mammoth")

export class DocxReadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DocxReadError"
  }
}

// Mammoth's document tree is untyped; only the fields we touch are listed.
interface MNode {
  type: string
  children?: MNode[]
  value?: string
  styleId?: string | null
  alignment?: string | null
  indent?: { start?: string | null; end?: string | null; firstLine?: string | null; hanging?: string | null }
  fontSize?: number | null
  isAllCaps?: boolean
  isSmallCaps?: boolean
  breakType?: string
  __w2p?: number
}

const STYLE_MAP = [
  "u => u",
  "p[style-name='Title'] => h1:fresh",
  "r[style-name='Emphasis'] => em",
  "r[style-name='Intense Emphasis'] => strong > em",
  "r[style-name='Book Title'] => strong > em",
]

const tw = (v: number | undefined) => (v === undefined ? undefined : Math.round((v / 20) * 100) / 100)

function alignOf(jc: string | null | undefined): Align | undefined {
  switch (jc) {
    case "center":
      return "center"
    case "right":
    case "end":
      return "right"
    case "both":
    case "distribute":
    case "lowKashida":
    case "mediumKashida":
    case "highKashida":
    case "thaiDistribute":
      return "justify"
    case "left":
    case "start":
      return "left"
    default:
      return undefined
  }
}

function textRun(value: string): MNode {
  return {
    type: "run",
    children: [{ type: "text", value }],
    styleId: null,
    styleName: null,
    isBold: false,
    isUnderline: false,
    isItalic: false,
    isStrikethrough: false,
    isAllCaps: false,
    isSmallCaps: false,
    verticalAlignment: "baseline",
    font: null,
    fontSize: null,
    highlight: null,
  } as MNode
}

function paragraphText(node: MNode): string {
  let out = ""
  for (const c of node.children ?? []) {
    if (c.type === "text") out += c.value ?? ""
    else if (c.type !== "paragraph") out += paragraphText(c)
  }
  return out
}

function propsFor(p: MNode, info: DocxInfo | null, match: { pPr: PPr; label?: string; breakAfter?: boolean } | undefined): ParaProps {
  const style = info?.resolveStyle(p.styleId) ?? { pPr: {} as PPr, rPr: {}, known: false }
  const pPr: PPr = { ...style.pPr }
  if (match) {
    for (const [k, v] of Object.entries(match.pPr)) if (v !== undefined) (pPr as Record<string, unknown>)[k] = v
  } else {
    // No XML match: fall back to what mammoth itself read.
    if (p.alignment) pPr.jc = p.alignment
    const ind = p.indent
    const n = (v: string | null | undefined) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined)
    if (n(ind?.start) !== undefined) pPr.left = n(ind?.start)
    if (n(ind?.end) !== undefined) pPr.right = n(ind?.end)
    if (n(ind?.hanging) !== undefined) pPr.first = -(n(ind?.hanging) as number)
    else if (n(ind?.firstLine) !== undefined) pPr.first = n(ind?.firstLine)
  }
  const props: ParaProps = {
    align: alignOf(pPr.jc),
    left: tw(pPr.left),
    right: tw(pPr.right),
    firstLine: tw(pPr.first),
    before: tw(pPr.before),
    after: tw(pPr.after),
    size: style.rPr.size,
    bold: style.rPr.bold,
    italic: style.rPr.italic,
    color: style.rPr.color,
    caps: style.rPr.caps,
    keepNext: pPr.keepNext,
    breakBefore: pPr.pageBreakBefore,
    breakAfter: match?.breakAfter,
    contextual: pPr.contextual,
    styleId: p.styleId ?? undefined,
    styled: style.known || undefined,
    label: match?.label,
  }
  if (pPr.line !== undefined && pPr.line > 0) {
    if (pPr.lineRule === "exact") props.lineExact = pPr.line / 20
    else if (pPr.lineRule === "atLeast") props.lineAtLeast = pPr.line / 20
    else props.lineMultiple = Math.max(0.5, Math.min(5, pPr.line / 240))
  }
  return props
}

/**
 * Walk mammoth's tree in document order, matching each paragraph to the one
 * docx-props found in the XML (by its letters and digits), and plant markers.
 * Returns how many body pictures were seen so their sizes can be lined up.
 */
function plantMarkers(doc: MNode, info: DocxInfo | null): number {
  const paras = info?.paragraphs ?? []
  let cursor = 0
  let images = 0

  const visit = (node: MNode) => {
    if (node.type === "paragraph") {
      const key = textKey(paragraphText(node))
      let match: (typeof paras)[number] | undefined
      const window = key ? 80 : 4
      for (let k = cursor; k < Math.min(paras.length, cursor + window); k++) {
        if (paras[k].key === key) {
          match = paras[k]
          cursor = k + 1
          break
        }
      }
      const props = propsFor(node, info, match)
      const json = JSON.stringify(props)
      if (json !== "{}") (node.children ??= []).unshift(textRun(`${MARK.PARA_OPEN}${json}${MARK.PARA_CLOSE}`))
    } else if (node.type === "run" && node.children) {
      const kids: MNode[] = []
      for (const c of node.children) {
        if (c.type === "break" && c.breakType === "page") kids.push({ type: "text", value: MARK.PAGE_BREAK })
        else if (c.type === "text" && (node.isAllCaps || node.isSmallCaps)) kids.push({ ...c, value: (c.value ?? "").toUpperCase() })
        else kids.push(c)
      }
      if (node.fontSize && node.fontSize > 0) {
        kids.unshift({ type: "text", value: `${MARK.SIZE_OPEN}${node.fontSize}${MARK.SIZE_CLOSE}` })
        kids.push({ type: "text", value: `${MARK.SIZE_OPEN}${MARK.SIZE_CLOSE}` })
      }
      node.children = kids
    } else if (node.type === "image") {
      node.__w2p = images++
    }
    node.children?.forEach(visit)
  }
  visit(doc)
  return images
}

function guessFamily(font: string | undefined): "sans" | "serif" | undefined {
  if (!font) return undefined
  if (/gothic|sans|grotesk/i.test(font)) return "sans"
  if (/times|georgia|garamond|cambria|antiqua|palatino|baskerville|century|bookman|serif|minion|caslon|constantia|charter|merriweather|didot|bodoni/i.test(font)) return "serif"
  return "sans"
}

function pageMeta(info: DocxInfo | null): Pick<DocModel["meta"], "pageSize" | "narrowMargins"> {
  const page = info?.page
  if (!page) return {}
  const short = Math.min(page.width, page.height)
  const long = Math.max(page.width, page.height)
  const pageSize = Math.abs(short - 612) < 12 && Math.abs(long - 792) < 12 ? "letter" : Math.abs(short - 595) < 12 && Math.abs(long - 842) < 12 ? "a4" : undefined
  const narrowMargins = Math.max(page.left, page.right, page.top, page.bottom) <= 40 || undefined
  return { pageSize, narrowMargins }
}

export interface ReadDocxOptions {
  /** Injected for tests; the browser uses a dynamic import. */
  mammoth?: MammothModule
  /** Injected for tests; the browser uses DOMParser. */
  parseHtml?: (html: string) => DomNode
}

function browserParseHtml(html: string): DomNode {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html")
  return doc.body as unknown as DomNode
}

export async function readDocx(data: ArrayBuffer, opts: ReadDocxOptions = {}): Promise<DocModel> {
  const bytes = new Uint8Array(data)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    // OLE container: an old .doc renamed to .docx, or an encrypted .docx.
    throw new DocxReadError("This document is password protected or in the older .doc format. Open it in Word, remove any password, and save it as .docx.")
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new DocxReadError("This file isn't a valid .docx document.")
  }
  let info: DocxInfo | null = null
  try {
    info = readDocxInfo(bytes)
  } catch (error) {
    console.warn("Could not read document formatting", error)
  }

  const imported = opts.mammoth ?? (await import("mammoth"))
  const mammoth = ((imported as { default?: MammothModule }).default ?? imported) as MammothModule

  const images: ImageRef[] = []
  let bodyImages = -1
  let html: string
  try {
    const result = await mammoth.convertToHtml(
      // `arrayBuffer` is read by the browser build, `buffer` by the Node build.
      { arrayBuffer: data, buffer: data } as unknown as { arrayBuffer: ArrayBuffer },
      {
        styleMap: STYLE_MAP,
        ignoreEmptyParagraphs: false,
        transformDocument: (doc: MNode) => {
          try {
            bodyImages = plantMarkers(doc, info)
          } catch (error) {
            console.warn("Could not read paragraph formatting", error)
          }
          return doc
        },
        convertImage: mammoth.images.imgElement(async (image) => {
          const el = image as unknown as MNode & { contentType: string }
          const raw = await image.readAsArrayBuffer()
          const extentIndex = el.__w2p
          const extent =
            info && extentIndex !== undefined && bodyImages === info.extents.length ? info.extents[extentIndex] : null
          const ref: ImageRef = { data: new Uint8Array(raw), mime: (el.contentType || "").toLowerCase() }
          if (extent) {
            ref.width = extent.width
            ref.height = extent.height
          }
          images.push(ref)
          return { src: `w2p:${images.length - 1}` }
        }),
      },
    )
    html = result.value
  } catch (error) {
    console.error(error)
    throw new DocxReadError("This Word file couldn't be read. It may be damaged or password protected.")
  }

  const root = (opts.parseHtml ?? browserParseHtml)(html)
  const blocks = htmlToBlocks(root, images)
  return {
    blocks,
    meta: { ...pageMeta(info), font: guessFamily(info?.bodyFont) },
  }
}
