/**
 * Browser-only: get any image the browser (or heic2any) can open into
 * JPEG/PNG bytes that pdf-lib can embed, the right way up.
 */
import { decodeImage, drawToCanvas, imageForPdf, targetSize } from "@/lib/files/image"
import { extensionOf } from "@/lib/files/format"

import { jpegOrientation, jpegSize, orientationTurn } from "./jpeg"
import type { QuarterTurn } from "./layout"
import { canvasToBlob, releaseCanvas } from "./raster"

export interface PreparedImage {
  bytes: Uint8Array
  kind: "jpg" | "png"
  /** Clockwise turn needed to show the stored pixels upright (EXIF). */
  baseTurn: QuarterTurn
}

const MAX_DIMENSION = 3000

function isJpeg(file: File): boolean {
  const ext = extensionOf(file.name)
  return file.type === "image/jpeg" || file.type === "image/jpg" || ext === "jpg" || ext === "jpeg" || ext === "jfif"
}

/**
 * imageForPdf passes small JPEGs through untouched, but PDF ignores EXIF
 * orientation, so a phone photo stored sideways would land sideways. For
 * those we keep the original bytes and report the turn to apply (lossless),
 * or re-encode upright when the photo is mirrored or very large.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  if (isJpeg(file)) {
    // EXIF lives in the first segments; no need to read the whole photo to check.
    const head = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer())
    const orientation = jpegOrientation(head)
    if (orientation !== 1) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const turn = orientationTurn(orientation)
      const size = jpegSize(bytes)
      if (turn !== null && size && size.width <= MAX_DIMENSION && size.height <= MAX_DIMENSION) {
        return { bytes, kind: "jpg", baseTurn: turn }
      }
      return prepareImageReencoded(file)
    }
  }
  const out = await imageForPdf(file, { maxDimension: MAX_DIMENSION, quality: 0.9 })
  return { bytes: out.bytes, kind: out.kind, baseTurn: 0 }
}

/** Decode and re-encode upright as JPEG, capped at 3000 px. Also the retry path when pdf-lib rejects a file. */
export async function prepareImageReencoded(file: File): Promise<PreparedImage> {
  // decodeImage applies EXIF orientation, so the canvas comes out upright.
  const img = await decodeImage(file)
  try {
    const { width, height } = targetSize(img.width, img.height, { mode: "fit", width: MAX_DIMENSION, height: MAX_DIMENSION })
    const canvas = drawToCanvas(img, width, height, "#ffffff")
    try {
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.9)
      return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: "jpg", baseTurn: 0 }
    } finally {
      releaseCanvas(canvas)
    }
  } finally {
    img.close()
  }
}

/** Small upright preview (object URL) for files the browser can't show in <img>, such as HEIC. */
export async function makePreview(file: File, maxSide = 480): Promise<{ url: string; width: number; height: number }> {
  const img = await decodeImage(file)
  try {
    const { width, height } = targetSize(img.width, img.height, { mode: "fit", width: maxSide, height: maxSide })
    const canvas = drawToCanvas(img, width, height, "#ffffff")
    try {
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.85)
      return { url: URL.createObjectURL(blob), width: img.width, height: img.height }
    } finally {
      releaseCanvas(canvas)
    }
  } finally {
    img.close()
  }
}
