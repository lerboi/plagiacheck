/**
 * Browser-side image decoding and encoding for the converters.
 *
 * Decoding leans on the browser (createImageBitmap / <img>) for everything it
 * supports, and adds HEIC/HEIF (iPhone photos) through heic2any, loaded only
 * when such a file shows up. Encoding uses canvas for PNG/JPEG/WebP/AVIF and
 * small hand-written encoders for BMP and ICO, which canvas can't produce.
 */
import { extensionOf } from "./format"
import { jpegOrientation } from "@/lib/pdf-tools/jpeg"

export type OutputFormat = "png" | "jpeg" | "webp" | "avif" | "bmp" | "ico"

export const OUTPUT_FORMATS: { value: OutputFormat; label: string; ext: string; mime: string; lossy: boolean; alpha: boolean }[] = [
  { value: "png", label: "PNG", ext: "png", mime: "image/png", lossy: false, alpha: true },
  { value: "jpeg", label: "JPG", ext: "jpg", mime: "image/jpeg", lossy: true, alpha: false },
  { value: "webp", label: "WebP", ext: "webp", mime: "image/webp", lossy: true, alpha: true },
  { value: "avif", label: "AVIF", ext: "avif", mime: "image/avif", lossy: true, alpha: true },
  { value: "bmp", label: "BMP", ext: "bmp", mime: "image/bmp", lossy: false, alpha: false },
  { value: "ico", label: "ICO", ext: "ico", mime: "image/x-icon", lossy: false, alpha: true },
]

export const IMAGE_ACCEPT =
  "image/*,.heic,.heif,.avif,.webp,.bmp,.ico,.svg,.tif,.tiff,.jfif,.pjpeg,.pjp"

const HEIC_EXT = new Set(["heic", "heif"])

export function isHeic(file: File): boolean {
  return HEIC_EXT.has(extensionOf(file.name)) || /image\/hei[cf]/.test(file.type)
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true
  return ["heic", "heif", "avif", "webp", "bmp", "ico", "svg", "tif", "tiff", "jfif", "png", "jpg", "jpeg", "gif"].includes(
    extensionOf(file.name),
  )
}

/** Human label for the input format ("HEIC", "JPG"). */
export function formatLabel(file: File): string {
  const ext = extensionOf(file.name)
  if (ext === "jpeg" || ext === "jfif" || ext === "jpg") return "JPG"
  if (ext) return ext.toUpperCase()
  return (file.type.split("/")[1] ?? "image").toUpperCase()
}

export interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  close(): void
}

function loadViaImg(blob: Blob): Promise<DecodedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.decoding = "async"
    img.onload = () => {
      // SVGs without intrinsic size report 0; give them a sensible default.
      const width = img.naturalWidth || 1024
      const height = img.naturalHeight || 1024
      resolve({ source: img, width, height, close: () => URL.revokeObjectURL(url) })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("decode"))
    }
    img.src = url
  })
}

export class UnsupportedImageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UnsupportedImageError"
  }
}

export async function decodeImage(file: Blob & { name?: string }): Promise<DecodedImage> {
  let blob: Blob = file
  const named = file as File
  if (named.name && isHeic(named)) {
    const heic2any = (await import("heic2any")).default
    try {
      const out = await heic2any({ blob: file, toType: "image/png" })
      blob = Array.isArray(out) ? out[0] : out
    } catch {
      throw new UnsupportedImageError("This HEIC photo could not be decoded.")
    }
  }
  const isSvg = blob.type === "image/svg+xml" || (named.name ? extensionOf(named.name) === "svg" : false)
  if (!isSvg && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
    } catch {
      // Fall back to <img>, which handles a few formats createImageBitmap rejects.
    }
  }
  try {
    return await loadViaImg(isSvg && !blob.type ? new Blob([blob], { type: "image/svg+xml" }) : blob)
  } catch {
    const ext = named.name ? extensionOf(named.name) : ""
    if (ext === "tif" || ext === "tiff") {
      throw new UnsupportedImageError("TIFF images only open in Safari. Try Safari, or export the image as PNG first.")
    }
    throw new UnsupportedImageError("This file isn't an image your browser can open.")
  }
}

const encodeSupport = new Map<string, boolean>()

/** Whether this browser's canvas can write the given type (AVIF varies). */
export async function canEncode(format: OutputFormat): Promise<boolean> {
  if (format === "bmp" || format === "ico" || format === "png" || format === "jpeg") return true
  const mime = OUTPUT_FORMATS.find((f) => f.value === format)!.mime
  if (encodeSupport.has(mime)) return encodeSupport.get(mime)!
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 2
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, 0.8))
  const ok = !!blob && blob.type === mime
  encodeSupport.set(mime, ok)
  return ok
}

export interface ResizeOptions {
  mode: "none" | "percent" | "width" | "height" | "fit"
  percent?: number
  width?: number
  height?: number
}

export function targetSize(w: number, h: number, resize: ResizeOptions): { width: number; height: number } {
  let width = w
  let height = h
  if (resize.mode === "percent" && resize.percent) {
    width = (w * resize.percent) / 100
    height = (h * resize.percent) / 100
  } else if (resize.mode === "width" && resize.width) {
    width = resize.width
    height = (h * resize.width) / w
  } else if (resize.mode === "height" && resize.height) {
    height = resize.height
    width = (w * resize.height) / h
  } else if (resize.mode === "fit" && (resize.width || resize.height)) {
    const scale = Math.min(resize.width ? resize.width / w : Infinity, resize.height ? resize.height / h : Infinity, 1)
    width = w * scale
    height = h * scale
  }
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
}

/** Draw a decoded image to a canvas at the given size, with an optional fill. */
export function drawToCanvas(img: DecodedImage, width: number, height: number, background?: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is not available in this browser.")
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img.source, 0, 0, width, height)
  return canvas
}

function bmpFromCanvas(canvas: HTMLCanvasElement): Blob {
  const { width, height } = canvas
  const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data
  const rowSize = Math.ceil((width * 3) / 4) * 4
  const size = 54 + rowSize * height
  const buf = new ArrayBuffer(size)
  const v = new DataView(buf)
  v.setUint8(0, 0x42)
  v.setUint8(1, 0x4d)
  v.setUint32(2, size, true)
  v.setUint32(10, 54, true)
  v.setUint32(14, 40, true)
  v.setInt32(18, width, true)
  v.setInt32(22, height, true)
  v.setUint16(26, 1, true)
  v.setUint16(28, 24, true)
  v.setUint32(34, rowSize * height, true)
  v.setInt32(38, 2835, true)
  v.setInt32(42, 2835, true)
  const out = new Uint8Array(buf)
  for (let y = 0; y < height; y++) {
    const row = 54 + (height - 1 - y) * rowSize
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const o = row + x * 3
      out[o] = data[i + 2]
      out[o + 1] = data[i + 1]
      out[o + 2] = data[i]
    }
  }
  return new Blob([buf], { type: "image/bmp" })
}

/** ICO with PNG-compressed entries (supported by every modern OS/browser). */
async function icoFromImage(img: DecodedImage, sizes: number[]): Promise<Blob> {
  const pngs: Uint8Array[] = []
  for (const s of sizes) {
    // Fit inside the square, keeping the aspect ratio, centred on transparency.
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = s
    const ctx = canvas.getContext("2d")!
    const scale = Math.min(s / img.width, s / img.height)
    const w = img.width * scale
    const h = img.height * scale
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(img.source, (s - w) / 2, (s - h) / 2, w, h)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
    pngs.push(new Uint8Array(await blob!.arrayBuffer()))
  }
  const header = 6 + 16 * sizes.length
  const total = header + pngs.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  const v = new DataView(out.buffer)
  v.setUint16(2, 1, true)
  v.setUint16(4, sizes.length, true)
  let offset = header
  sizes.forEach((s, i) => {
    const e = 6 + i * 16
    out[e] = s >= 256 ? 0 : s
    out[e + 1] = s >= 256 ? 0 : s
    v.setUint16(e + 4, 1, true)
    v.setUint16(e + 6, 32, true)
    v.setUint32(e + 8, pngs[i].length, true)
    v.setUint32(e + 12, offset, true)
    out.set(pngs[i], offset)
    offset += pngs[i].length
  })
  return new Blob([out], { type: "image/x-icon" })
}

export interface ConvertOptions {
  format: OutputFormat
  /** 0-1, for lossy formats. */
  quality: number
  resize: ResizeOptions
  /** Fill for formats without transparency. */
  background: string
  icoSizes?: number[]
}

export async function convertImage(file: File, opts: ConvertOptions): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await decodeImage(file)
  try {
    if (opts.format === "ico") {
      const sizes = (opts.icoSizes?.length ? opts.icoSizes : [16, 32, 48, 256]).filter((s) => s <= 256)
      return { blob: await icoFromImage(img, sizes), width: Math.max(...sizes), height: Math.max(...sizes) }
    }
    const { width, height } = targetSize(img.width, img.height, opts.resize)
    const meta = OUTPUT_FORMATS.find((f) => f.value === opts.format)!
    const canvas = drawToCanvas(img, width, height, meta.alpha ? undefined : opts.background)
    if (opts.format === "bmp") return { blob: bmpFromCanvas(canvas), width, height }
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, meta.mime, meta.lossy ? opts.quality : undefined))
    if (!blob) throw new Error("This browser could not create that format.")
    if (blob.type !== meta.mime) throw new UnsupportedImageError(`This browser can't save ${meta.label} files. Try Chrome, or pick another format.`)
    return { blob, width, height }
  } finally {
    img.close()
  }
}

/** Decode, then re-encode as JPEG or PNG bytes for embedding in a PDF. */
export async function imageForPdf(
  file: File,
  opts: { maxDimension?: number; quality?: number } = {},
): Promise<{ bytes: Uint8Array; kind: "jpg" | "png"; width: number; height: number }> {
  const ext = extensionOf(file.name)
  const max = opts.maxDimension ?? 3000
  const isJpeg = file.type === "image/jpeg" || ext === "jpg" || ext === "jpeg" || ext === "jfif"
  // PDF ignores EXIF orientation, so a phone photo stored sideways must be
  // re-encoded upright rather than passed through.
  const sideways = isJpeg && jpegOrientation(new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer())) !== 1
  // JPEGs and PNGs that are already a sane size go in untouched (no quality loss).
  if (!sideways && (isJpeg || file.type === "image/png" || ext === "png")) {
    const img = await decodeImage(file)
    const { width, height } = img
    if (width <= max && height <= max) {
      img.close()
      return {
        bytes: new Uint8Array(await file.arrayBuffer()),
        kind: file.type === "image/png" || ext === "png" ? "png" : "jpg",
        width,
        height,
      }
    }
    img.close()
  }
  const img = await decodeImage(file)
  try {
    const { width, height } = targetSize(img.width, img.height, { mode: "fit", width: max, height: max })
    // Keep transparency as PNG; photos as JPEG to keep the PDF small.
    const hasAlpha = file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif" || ext === "svg"
    const canvas = drawToCanvas(img, width, height, hasAlpha ? undefined : "#ffffff")
    const mime = hasAlpha ? "image/png" : "image/jpeg"
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, opts.quality ?? 0.9))
    if (!blob) throw new Error("Could not prepare this image.")
    return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: hasAlpha ? "png" : "jpg", width, height }
  } finally {
    img.close()
  }
}
