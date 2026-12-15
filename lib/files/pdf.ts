/**
 * Thin, browser-only wrapper around pdf.js. Loaded lazily so the ~1MB
 * library only ships to pages that actually open a PDF.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist"

import type { PdfPageText, PdfTextItem } from "./pdf-structure"

type PdfJs = typeof import("pdfjs-dist")

let pdfjsPromise: Promise<PdfJs> | null = null

export function loadPdfjs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      if (!pdfjs.GlobalWorkerOptions.workerPort && typeof Worker !== "undefined") {
        // `new Worker(new URL(..., import.meta.url))` is the pattern webpack
        // recognises and emits as its own chunk, so the worker is served
        // from our origin rather than a CDN.
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(
          new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url),
          { type: "module" },
        )
      }
      return pdfjs
    })
    pdfjsPromise.catch(() => {
      pdfjsPromise = null
    })
  }
  return pdfjsPromise
}

export class PdfPasswordError extends Error {
  constructor(readonly incorrect: boolean) {
    super(incorrect ? "That password is not correct." : "This PDF is password protected.")
    this.name = "PdfPasswordError"
  }
}

export class PdfReadError extends Error {
  constructor(message = "This file could not be read as a PDF. It may be damaged.") {
    super(message)
    this.name = "PdfReadError"
  }
}

/**
 * Open a PDF. The bytes are copied first: pdf.js transfers the buffer to
 * its worker, which would otherwise leave the caller's copy detached and
 * unusable for a second pass (merge, split, re-render).
 */
export async function openPdf(data: ArrayBuffer | Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs()
  const bytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(data.slice(0))
  try {
    return await pdfjs.getDocument({
      data: bytes,
      password,
      useSystemFonts: true,
    }).promise
  } catch (error) {
    const e = error as { name?: string; code?: number }
    if (e?.name === "PasswordException") {
      throw new PdfPasswordError(e.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD)
    }
    throw new PdfReadError()
  }
}

/** Render a page onto a fresh canvas with a white background. */
export async function renderPage(
  page: PDFPageProxy,
  opts: { scale?: number; maxPixels?: number } = {},
): Promise<HTMLCanvasElement> {
  let scale = opts.scale ?? 2
  const base = page.getViewport({ scale: 1 })
  // Browsers cap canvas area (Safari ~16.7M px). Stay well under it.
  const maxPixels = opts.maxPixels ?? 14_000_000
  if (base.width * base.height * scale * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / (base.width * base.height))
  }
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.floor(viewport.width))
  canvas.height = Math.max(1, Math.floor(viewport.height))
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is not available in this browser.")
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport, background: "#ffffff" }).promise
  return canvas
}

/** Small preview image of a page as a data URL. */
export async function renderThumbnail(page: PDFPageProxy, width = 180): Promise<string> {
  const base = page.getViewport({ scale: 1 })
  const canvas = await renderPage(page, { scale: (width * (window.devicePixelRatio || 1)) / base.width })
  return canvas.toDataURL("image/jpeg", 0.82)
}

interface FontInfo {
  bold: boolean
  italic: boolean
}

function fontInfo(page: PDFPageProxy, fontName: string, cache: Map<string, FontInfo>): FontInfo {
  const hit = cache.get(fontName)
  if (hit) return hit
  let info: FontInfo = { bold: false, italic: false }
  try {
    if (page.commonObjs.has(fontName)) {
      const font = page.commonObjs.get(fontName) as { name?: string; bold?: boolean; italic?: boolean }
      const name = String(font?.name ?? "")
      info = {
        bold: !!font?.bold || /bold|black|heavy|semibold|demi/i.test(name),
        italic: !!font?.italic || /italic|oblique/i.test(name),
      }
    }
  } catch {
    // Font not loaded; leave it as regular.
  }
  cache.set(fontName, info)
  return info
}

export interface PageImage {
  /** Bounding box in PDF user space (origin bottom-left). */
  x: number
  y: number
  width: number
  height: number
  /** PNG bytes. */
  png: Uint8Array
  pixelWidth: number
  pixelHeight: number
}

/**
 * Positioned text (with bold/italic) for one page. Loading the operator list
 * first is what makes the font objects available, which is how we learn a
 * run's weight and style; it also lets us find embedded images.
 */
export async function getPageContent(
  page: PDFPageProxy,
  opts: { images?: boolean } = {},
): Promise<{ text: PdfPageText; images: PageImage[] }> {
  const pdfjs = await loadPdfjs()
  const opList = await page.getOperatorList()
  const content = await page.getTextContent()
  const viewport = page.getViewport({ scale: 1 })
  const cache = new Map<string, FontInfo>()
  const items: PdfTextItem[] = []
  for (const raw of content.items) {
    if (!("str" in raw)) continue
    const [a, b, c, d, e, f] = raw.transform as number[]
    const size = Math.hypot(c, d) || Math.hypot(a, b) || 10
    const style = fontInfo(page, raw.fontName, cache)
    items.push({
      str: raw.str,
      x: e,
      y: f,
      width: raw.width,
      size,
      bold: style.bold,
      italic: style.italic,
      hasEOL: raw.hasEOL,
    })
  }
  const text: PdfPageText = { width: viewport.width, height: viewport.height, items }
  if (!opts.images) return { text, images: [] }

  // Walk the operator list tracking the transform matrix so each painted
  // image gets its on-page box.
  const { OPS } = pdfjs
  const images: PageImage[] = []
  const stack: number[][] = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const multiply = (m: number[], n: number[]) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
  const seen = new Set<string>()
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i]
    const args = opList.argsArray[i] as unknown[]
    if (fn === OPS.save) stack.push(ctm)
    else if (fn === OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]
    else if (fn === OPS.transform) ctm = multiply(ctm, args as number[])
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const w = Math.hypot(ctm[0], ctm[1])
      const h = Math.hypot(ctm[2], ctm[3])
      // Skip icons, rules and bullets drawn as tiny images.
      if (w < 36 || h < 24) continue
      const x = Math.min(ctm[4], ctm[4] + ctm[0] + ctm[2])
      const y = Math.min(ctm[5], ctm[5] + ctm[1] + ctm[3])
      const id = typeof args[0] === "string" ? (args[0] as string) : null
      const key = id ? `${id}:${Math.round(x)}:${Math.round(y)}` : null
      if (key && seen.has(key)) continue
      if (key) seen.add(key)
      try {
        const obj = id
          ? await objFromPage(page, id)
          : (args[0] as ImageLike | undefined)
        const png = obj ? await imageObjToPng(obj) : null
        if (png) images.push({ x, y, width: w, height: h, ...png })
      } catch {
        // An image we can't decode shouldn't fail the whole conversion.
      }
    }
  }
  return { text, images }
}

interface ImageLike {
  width: number
  height: number
  data?: Uint8ClampedArray | Uint8Array
  bitmap?: ImageBitmap
  kind?: number
}

function objFromPage(page: PDFPageProxy, id: string): Promise<ImageLike | undefined> {
  const store = id.startsWith("g_") ? page.commonObjs : page.objs
  return new Promise((resolve) => {
    try {
      if (store.has(id)) {
        resolve(store.get(id) as ImageLike)
        return
      }
      store.get(id, (obj: unknown) => resolve(obj as ImageLike))
    } catch {
      resolve(undefined)
    }
  })
}

async function imageObjToPng(obj: ImageLike): Promise<{ png: Uint8Array; pixelWidth: number; pixelHeight: number } | null> {
  const { width, height } = obj
  if (!width || !height) return null
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  if (obj.bitmap) {
    ctx.drawImage(obj.bitmap, 0, 0)
  } else if (obj.data) {
    const pixels = width * height
    const rgba = new Uint8ClampedArray(pixels * 4)
    const src = obj.data
    if (src.length === pixels * 4) rgba.set(src)
    else if (src.length === pixels * 3) {
      for (let p = 0, q = 0; p < pixels; p++) {
        rgba[q++] = src[p * 3]
        rgba[q++] = src[p * 3 + 1]
        rgba[q++] = src[p * 3 + 2]
        rgba[q++] = 255
      }
    } else if (src.length === pixels) {
      for (let p = 0, q = 0; p < pixels; p++) {
        rgba[q++] = src[p]
        rgba[q++] = src[p]
        rgba[q++] = src[p]
        rgba[q++] = 255
      }
    } else return null
    ctx.putImageData(new ImageData(rgba, width, height), 0, 0)
  } else return null
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
  if (!blob) return null
  return { png: new Uint8Array(await blob.arrayBuffer()), pixelWidth: width, pixelHeight: height }
}

/** Plain text of every page, for "import from PDF" buttons. */
export async function pdfToPlainText(data: ArrayBuffer | Uint8Array, maxPages = 200): Promise<string> {
  const { pdfPagesToBlocks, blocksToPlainText } = await import("./pdf-structure")
  const doc = await openPdf(data)
  try {
    const pages: PdfPageText[] = []
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n)
      pages.push((await getPageContent(page)).text)
      page.cleanup()
    }
    return blocksToPlainText(pdfPagesToBlocks(pages))
  } finally {
    void doc.destroy()
  }
}

/** Parse a page range like "1-3, 5, 8-" into sorted 1-based page numbers. */
export function parsePageRange(input: string, total: number): number[] | null {
  const text = input.trim()
  if (!text) return Array.from({ length: total }, (_, i) => i + 1)
  const pages = new Set<number>()
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)?\s*(?:-|–|to)?\s*(\d+)?$/i)
    if (!m || (!m[1] && !m[2])) return null
    const hasDash = /-|–|to/i.test(part)
    const start = m[1] ? parseInt(m[1], 10) : 1
    const end = hasDash ? (m[2] ? parseInt(m[2], 10) : total) : start
    if (start < 1 || end < start || start > total) return null
    for (let p = start; p <= Math.min(end, total); p++) pages.add(p)
  }
  return [...pages].sort((a, b) => a - b)
}
