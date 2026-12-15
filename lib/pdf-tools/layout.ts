/**
 * Page layout for Image to PDF. Pure geometry so the on-screen preview and
 * the generated PDF always agree. Units are PDF points (1/72 in), origin at
 * the bottom-left, like PDF itself.
 */

export type QuarterTurn = 0 | 90 | 180 | 270
export type PageSizeOption = "fit" | "a4" | "letter"
export type OrientationOption = "auto" | "portrait" | "landscape"
export type MarginOption = "none" | "small" | "large"

export interface PageLayoutOptions {
  pageSize: PageSizeOption
  orientation: OrientationOption
  margin: MarginOption
}

export const PAGE_SIZES_PT = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
} as const

/** Margins on A4/Letter. "Fit to image" pages scale these with the image. */
export const MARGIN_PT: Record<MarginOption, number> = { none: 0, small: 20, large: 48 }

/** Screen pixels at 96 per inch, the size an image shows at 100% zoom. */
const PX_TO_PT = 0.75
/** PDF viewers refuse pages larger than 200 inches. */
const MAX_PAGE_PT = 14400

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface ImageLayout {
  pageWidth: number
  pageHeight: number
  /** Where the image appears on the page once rotated. */
  box: Rect
  /** Arguments for pdf-lib's drawImage; `rotate` is counter-clockwise degrees. */
  draw: Rect & { rotate: number }
}

export function normalizeTurn(deg: number): QuarterTurn {
  const d = (((Math.round(deg / 90) * 90) % 360) + 360) % 360
  return d as QuarterTurn
}

/**
 * Place an image of `px` pixels, turned clockwise by `rotation`, on a page.
 * The image is scaled to fit inside the margins, keeping its aspect ratio,
 * and centred.
 */
export function layoutImage(px: { width: number; height: number }, rotation: number, opts: PageLayoutOptions): ImageLayout {
  const turn = normalizeTurn(rotation)
  const sideways = turn === 90 || turn === 270
  const iw = Math.max(1, px.width)
  const ih = Math.max(1, px.height)
  // Size of the image as it will be seen, after turning.
  const vw = sideways ? ih : iw
  const vh = sideways ? iw : ih

  let pageWidth: number
  let pageHeight: number
  let margin: number

  if (opts.pageSize === "fit") {
    let cw = vw * PX_TO_PT
    let ch = vh * PX_TO_PT
    // Scale the margin with the image so it looks the same as on A4.
    margin = (MARGIN_PT[opts.margin] * Math.max(cw, ch)) / PAGE_SIZES_PT.a4.height
    const longest = Math.max(cw, ch) + 2 * margin
    if (longest > MAX_PAGE_PT) {
      const k = MAX_PAGE_PT / longest
      cw *= k
      ch *= k
      margin *= k
    }
    pageWidth = cw + 2 * margin
    pageHeight = ch + 2 * margin
  } else {
    const size = PAGE_SIZES_PT[opts.pageSize]
    const landscape = opts.orientation === "landscape" || (opts.orientation === "auto" && vw > vh)
    pageWidth = landscape ? size.height : size.width
    pageHeight = landscape ? size.width : size.height
    margin = MARGIN_PT[opts.margin]
  }

  const availW = Math.max(1, pageWidth - 2 * margin)
  const availH = Math.max(1, pageHeight - 2 * margin)
  const scale = Math.min(availW / vw, availH / vh)
  const bw = vw * scale
  const bh = vh * scale
  const box = { x: (pageWidth - bw) / 2, y: (pageHeight - bh) / 2, width: bw, height: bh }

  // Unturned image size; drawImage rotates around its bottom-left corner,
  // so shift the origin to the corner that ends up bottom-left.
  const w = iw * scale
  const h = ih * scale
  let draw: ImageLayout["draw"]
  if (turn === 90) draw = { x: box.x, y: box.y + box.height, width: w, height: h, rotate: -90 }
  else if (turn === 180) draw = { x: box.x + box.width, y: box.y + box.height, width: w, height: h, rotate: 180 }
  else if (turn === 270) draw = { x: box.x + box.width, y: box.y, width: w, height: h, rotate: 90 }
  else draw = { x: box.x, y: box.y, width: w, height: h, rotate: 0 }

  return { pageWidth, pageHeight, box, draw }
}

/**
 * Fit a page of aspect `pageAspect` (width / height) inside a frame of
 * aspect `frameAspect`, as fractions of the frame's width and height.
 */
export function fitInFrame(pageAspect: number, frameAspect: number, fill = 1): { width: number; height: number } {
  if (pageAspect >= frameAspect) return { width: fill, height: (fill * frameAspect) / pageAspect }
  return { width: (fill * pageAspect) / frameAspect, height: fill }
}
