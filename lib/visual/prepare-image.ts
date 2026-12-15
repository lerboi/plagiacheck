/**
 * Browser-side image preparation for Image to Text.
 *
 * Each request must stay under the hosting body limit, so large photos are
 * downscaled and re-encoded here. Text stays sharp at 3000 px on the long
 * side, which is plenty for a phone photo of a page. HEIC photos are decoded
 * in the browser and sent as JPG.
 */

import { OCR_MAX_BASE64_CHARS } from "./ocr-options"

export interface OcrImage {
  /** Raw base64, no data: prefix. */
  base64: string
  mimeType: "image/png" | "image/jpeg" | "image/webp"
  width: number
  height: number
}

/** Long side we never exceed. */
const MAX_SIDE = 3072
const DIRECT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"])

function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result ?? "")
      resolve(url.slice(url.indexOf(",") + 1))
    }
    reader.onerror = () => reject(new Error("The file could not be read."))
    reader.readAsDataURL(blob)
  })
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image could not be encoded."))), "image/jpeg", quality)
  })
}

/**
 * Encode any drawable source as a JPEG that fits the request limit,
 * stepping quality down first and then the size.
 */
async function encodeForOcr(source: CanvasImageSource, width: number, height: number): Promise<OcrImage> {
  let scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  let quality = 0.9
  for (let attempt = 0; attempt < 10; attempt++) {
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas is not available in this browser.")
    // Transparent areas become white, which is what a page looks like.
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(source, 0, 0, w, h)
    const blob = await toJpeg(canvas, quality)
    canvas.width = canvas.height = 0
    if (base64Length(blob.size) <= OCR_MAX_BASE64_CHARS) {
      return { base64: await blobToBase64(blob), mimeType: "image/jpeg", width: w, height: h }
    }
    if (quality > 0.72) quality -= 0.1
    else scale *= 0.8
  }
  throw new Error("This image is too large to process. Crop or resize it and try again.")
}

/** Prepare an uploaded image (any format the browser or heic2any can open). */
export async function prepareImageForOcr(file: File): Promise<OcrImage> {
  const { decodeImage } = await import("@/lib/files/image")
  const decoded = await decodeImage(file)
  try {
    const { width, height } = decoded
    const type = file.type.toLowerCase()
    // Send the original bytes when they are already small and in a format the reader takes.
    if (DIRECT_TYPES.has(type) && Math.max(width, height) <= MAX_SIDE && base64Length(file.size) <= OCR_MAX_BASE64_CHARS) {
      return {
        base64: await blobToBase64(file),
        mimeType: type as OcrImage["mimeType"],
        width,
        height,
      }
    }
    return await encodeForOcr(decoded.source, width, height)
  } finally {
    decoded.close()
  }
}

/** Prepare a canvas, such as a rendered PDF page. */
export function canvasToOcrImage(canvas: HTMLCanvasElement): Promise<OcrImage> {
  return encodeForOcr(canvas, canvas.width, canvas.height)
}

/** Small JPEG data URL for list thumbnails (works for HEIC too). */
export async function imageThumbnail(file: File, size = 160): Promise<string> {
  const { decodeImage } = await import("@/lib/files/image")
  const decoded = await decodeImage(file)
  try {
    const scale = Math.min(1, (size * 2) / Math.max(decoded.width, decoded.height))
    const w = Math.max(1, Math.round(decoded.width * scale))
    const h = Math.max(1, Math.round(decoded.height * scale))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) return ""
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(decoded.source, 0, 0, w, h)
    return canvas.toDataURL("image/jpeg", 0.8)
  } finally {
    decoded.close()
  }
}
