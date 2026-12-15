/**
 * Browser-side export helpers for the SVG tools: rasterise an SVG to PNG or
 * JPG through a canvas, and copy it to the clipboard as an image.
 *
 * The SVGs come from lib/svg-templates.ts, use only system fonts and have no
 * external references, so drawing them onto a canvas never taints it.
 */

export type RasterFormat = "png" | "jpeg"

/** Browsers cap canvas area (Safari around 16.7M pixels). Stay below it. */
const MAX_CANVAS_PIXELS = 16_000_000

/** Read the width and height from the root <svg> element. */
export function svgSize(svg: string): { width: number; height: number } {
  const open = svg.match(/<svg\b[^>]*>/i)?.[0] ?? ""
  const attr = (name: string) => {
    const m = open.match(new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`, "i"))
    return m ? parseFloat(m[1]) : NaN
  }
  let width = attr("width")
  let height = attr("height")
  if (!(width > 0 && height > 0)) {
    const vb = open.match(/viewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/i)
    if (vb) {
      width = parseFloat(vb[1])
      height = parseFloat(vb[2])
    }
  }
  return width > 0 && height > 0 ? { width, height } : { width: 1200, height: 630 }
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = "async"
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("The image could not be drawn in this browser."))
    img.src = svgDataUrl(svg)
  })
}

/** Draw the SVG onto a canvas at `scale` times its own size. */
export async function svgToCanvas(svg: string, scale = 2, background?: string): Promise<HTMLCanvasElement> {
  const { width, height } = svgSize(svg)
  let s = scale
  if (width * height * s * s > MAX_CANVAS_PIXELS) s = Math.sqrt(MAX_CANVAS_PIXELS / (width * height))
  const img = await loadSvgImage(svg)
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(width * s))
  canvas.height = Math.max(1, Math.round(height * s))
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas is not available in this browser.")
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image could not be encoded."))), type, quality)
  })
}

/** PNG or JPG of the SVG. JPG has no transparency, so it gets a solid background. */
export async function svgToRaster(
  svg: string,
  format: RasterFormat = "png",
  { scale = 2, quality = 0.92, background = "#ffffff" }: { scale?: number; quality?: number; background?: string } = {},
): Promise<Blob> {
  const canvas = await svgToCanvas(svg, scale, format === "jpeg" ? background : undefined)
  return canvasToBlob(canvas, format === "jpeg" ? "image/jpeg" : "image/png", format === "jpeg" ? quality : undefined)
}

export function svgBlob(svg: string): Blob {
  return new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
}

/** Whether this browser can put an image on the clipboard. */
export function canCopyImage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.ClipboardItem !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.clipboard &&
    typeof navigator.clipboard.write === "function"
  )
}

/**
 * Copy the SVG as a PNG image. The ClipboardItem gets a promise so Safari
 * keeps the user gesture while the PNG is being drawn.
 */
export async function copySvgAsPng(svg: string, scale = 2): Promise<boolean> {
  if (!canCopyImage()) return false
  try {
    const item = new ClipboardItem({ "image/png": svgToRaster(svg, "png", { scale }) })
    await navigator.clipboard.write([item])
    return true
  } catch {
    return false
  }
}
