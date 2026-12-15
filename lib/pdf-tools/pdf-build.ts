/**
 * pdf-lib helpers for merging, splitting and building PDFs. No DOM, so it
 * runs in tests too. Pages import this module lazily, which keeps pdf-lib
 * out of the initial bundle.
 */
import { EncryptedPDFError, PDFDocument, degrees } from "pdf-lib"

import { layoutImage, normalizeTurn, type PageLayoutOptions } from "./layout"

export interface EmbeddableImage {
  bytes: Uint8Array
  kind: "jpg" | "png"
}

export async function newPdf(title?: string): Promise<PDFDocument> {
  const doc = await PDFDocument.create()
  doc.setProducer("Plagiacheck")
  doc.setCreator("Plagiacheck")
  if (title) doc.setTitle(title)
  return doc
}

export type OpenForCopy = { ok: true; doc: PDFDocument } | { ok: false; reason: "encrypted" | "unreadable" }

/**
 * Open a PDF for copying pages. pdf-lib can't decrypt, so protected files
 * (including ones with only an owner password) come back as "encrypted" and
 * callers fall back to rendering those pages as images.
 */
export async function openForCopy(bytes: Uint8Array | ArrayBuffer): Promise<OpenForCopy> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    return { ok: true, doc }
  } catch (error) {
    // pdf-lib's error class doesn't survive its ES5 build, so check the message too.
    if (error instanceof EncryptedPDFError || /encrypted/i.test(String((error as Error)?.message))) {
      return { ok: false, reason: "encrypted" }
    }
    return { ok: false, reason: "unreadable" }
  }
}

export interface PagePick {
  /** 0-based page index in the source. */
  index: number
  /** Extra clockwise turn on top of the page's own rotation. */
  rotate?: number
}

/** Copy pages from `src` to the end of `out`, applying extra rotation. */
export async function appendPages(out: PDFDocument, src: PDFDocument, picks: PagePick[]): Promise<void> {
  if (!picks.length) return
  const copied = await out.copyPages(
    src,
    picks.map((p) => p.index),
  )
  copied.forEach((page, i) => {
    const extra = picks[i].rotate ?? 0
    if (extra % 360) page.setRotation(degrees(normalizeTurn(page.getRotation().angle + extra)))
    out.addPage(page)
  })
}

async function embed(out: PDFDocument, image: EmbeddableImage) {
  return image.kind === "png" ? out.embedPng(image.bytes) : out.embedJpg(image.bytes)
}

/**
 * Add a page that is just a picture of an original page (fallback for
 * protected PDFs). `size` is the original page size in points as seen,
 * so the copy prints at the same size.
 */
export async function appendPictureOfPage(
  out: PDFDocument,
  image: EmbeddableImage,
  size: { width: number; height: number },
  rotate = 0,
): Promise<void> {
  const img = await embed(out, image)
  const page = out.addPage([size.width, size.height])
  page.drawImage(img, { x: 0, y: 0, width: size.width, height: size.height })
  if (rotate % 360) page.setRotation(degrees(normalizeTurn(rotate)))
}

/** Add one page holding an image, laid out by layoutImage. */
export async function appendImagePage(out: PDFDocument, image: EmbeddableImage, rotation: number, opts: PageLayoutOptions): Promise<void> {
  const img = await embed(out, image)
  const layout = layoutImage({ width: img.width, height: img.height }, rotation, opts)
  const page = out.addPage([layout.pageWidth, layout.pageHeight])
  page.drawImage(img, {
    x: layout.draw.x,
    y: layout.draw.y,
    width: layout.draw.width,
    height: layout.draw.height,
    rotate: degrees(layout.draw.rotate),
  })
}

export async function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save({ useObjectStreams: true })
}

export function pdfBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as BlobPart], { type: "application/pdf" })
}
