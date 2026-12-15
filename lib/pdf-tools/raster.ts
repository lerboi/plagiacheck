/**
 * Browser-only: turn a pdf.js page into image bytes. Used for PDF to Image
 * and as the fallback for protected PDFs that pdf-lib can't copy.
 */
import type { PDFPageProxy } from "pdfjs-dist"

import { renderPage } from "@/lib/files/pdf"

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("This browser couldn't create the image."))), mime, quality)
  })
}

/** Let go of a canvas's pixel memory straight away instead of waiting for GC. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}

/** Render a page and encode it as an image Blob. */
export async function pageToImage(
  page: PDFPageProxy,
  opts: { scale: number; mime: string; quality?: number; maxPixels?: number },
): Promise<{ blob: Blob; width: number; height: number }> {
  const canvas = await renderPage(page, { scale: opts.scale, maxPixels: opts.maxPixels })
  try {
    const blob = await canvasToBlob(canvas, opts.mime, opts.quality)
    return { blob, width: canvas.width, height: canvas.height }
  } finally {
    releaseCanvas(canvas)
  }
}

/**
 * A JPEG of the page plus its size in points (as displayed, so rotated
 * pages come out the right way round), ready for appendPictureOfPage.
 */
export async function pagePicture(
  page: PDFPageProxy,
  scale = 2,
): Promise<{ bytes: Uint8Array; kind: "jpg"; size: { width: number; height: number } }> {
  const vp = page.getViewport({ scale: 1 })
  const { blob } = await pageToImage(page, { scale, mime: "image/jpeg", quality: 0.88 })
  return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: "jpg", size: { width: vp.width, height: vp.height } }
}
