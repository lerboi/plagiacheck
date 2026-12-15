"use client"

import { useMemo } from "react"

import { svgDataUrl, svgSize } from "@/lib/visual/export"
import { cn } from "@/lib/utils"

interface SvgPreviewProps {
  svg: string
  /** Describes the image for screen readers. */
  alt: string
  className?: string
  /** Faded while a new version is being drawn. */
  busy?: boolean
}

/**
 * Shows a generated SVG as an <img>, so its ids and styles can't clash with
 * the page and nothing inside it can run.
 */
export function SvgPreview({ svg, alt, className, busy }: SvgPreviewProps) {
  const src = useMemo(() => svgDataUrl(svg), [svg])
  const { width, height } = useMemo(() => svgSize(svg), [svg])
  return (
    <figure
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-[repeating-conic-gradient(hsl(var(--muted))_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] transition-opacity",
        busy && "opacity-60",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={width} height={height} className="block h-auto w-full" />
    </figure>
  )
}
