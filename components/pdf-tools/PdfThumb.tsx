"use client"

import { useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { AlertCircle } from "lucide-react"

import { fitInFrame, normalizeTurn } from "@/lib/pdf-tools/layout"
import { cn } from "@/lib/utils"

import { cachedThumb, requestThumb, type Thumb } from "./thumbs"

interface PdfThumbProps {
  doc: PDFDocumentProxy
  pageNumber: number
  /**
   * Extra clockwise turn on top of the page's own rotation. Pass the running
   * total (360, 450...) rather than a normalized angle so the turn animates
   * the short way round.
   */
  rotation?: number
  /** Width the page is rendered at, in CSS pixels. */
  renderWidth?: number
  /** Width / height of the frame the page sits in. */
  frameAspect?: number
  /** How much of the frame the page may fill (0-1). */
  fill?: number
  /** Page shape to assume until the page has loaded. */
  fallbackAspect?: number
  alt?: string
  className?: string
}

/**
 * A PDF page drawn as a sheet of paper inside a fixed-shape frame. Renders
 * only once it scrolls near the viewport, so long documents stay smooth.
 */
export function PdfThumb({
  doc,
  pageNumber,
  rotation = 0,
  renderWidth = 160,
  frameAspect = 3 / 4,
  fill = 0.9,
  fallbackAspect = 1 / Math.SQRT2,
  alt = "",
  className,
}: PdfThumbProps) {
  const ref = useRef<HTMLDivElement>(null)
  const key = `${pageNumber}@${renderWidth}`
  const [state, setState] = useState<{ doc: PDFDocumentProxy; key: string; thumb?: Thumb; failed?: boolean } | null>(null)
  const own = state && state.doc === doc && state.key === key ? state : null
  const thumb = cachedThumb(doc, pageNumber, renderWidth) ?? own?.thumb
  const failed = !!own?.failed

  useEffect(() => {
    if (cachedThumb(doc, pageNumber, renderWidth)) return
    const el = ref.current
    if (!el) return
    let alive = true
    let req: ReturnType<typeof requestThumb> | null = null
    const start = () => {
      if (req) return
      req = requestThumb(doc, pageNumber, renderWidth)
      req.promise.then(
        (t) => {
          if (alive) setState({ doc, key, thumb: t })
        },
        () => {
          if (alive) setState({ doc, key, failed: true })
        },
      )
    }
    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver === "undefined") start()
    else {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io?.disconnect()
            start()
          }
        },
        { rootMargin: "400px 0px" },
      )
      io.observe(el)
    }
    return () => {
      alive = false
      io?.disconnect()
      req?.cancel()
    }
  }, [doc, pageNumber, renderWidth, key])

  const pageAspect = thumb ? thumb.width / thumb.height : fallbackAspect
  const sideways = normalizeTurn(rotation) % 180 !== 0
  const seenAspect = sideways ? 1 / pageAspect : pageAspect
  const fit = fitInFrame(seenAspect, frameAspect, fill)
  // The sheet keeps the page's own shape and is turned with CSS, so its
  // unturned size swaps width and height when it ends up sideways.
  const width = sideways ? fit.height / frameAspect : fit.width
  const height = sideways ? fit.width * frameAspect : fit.height

  return (
    <div ref={ref} className={cn("relative w-full", className)} style={{ aspectRatio: frameAspect }}>
      <div
        className={cn(
          "absolute left-1/2 top-1/2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/5 transition-[transform,width,height] duration-200 ease-out motion-reduce:transition-none dark:ring-white/10",
          !thumb && !failed && "animate-pulse bg-neutral-200 dark:bg-neutral-700",
        )}
        style={{
          width: `${width * 100}%`,
          height: `${height * 100}%`,
          transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        }}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb.src} alt={alt} draggable={false} className="h-full w-full select-none object-fill" />
        ) : failed ? (
          <span
            className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground"
            title="This page couldn't be previewed"
          >
            <AlertCircle className="h-4 w-4" />
          </span>
        ) : null}
      </div>
    </div>
  )
}
