"use client"

import { useEffect, useState } from "react"
import { Check, ChevronDown, Code2, Copy, Download, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/hooks/use-toast"
import { copyToClipboard, downloadBlob } from "@/lib/files/download"
import { canCopyImage, copySvgAsPng, svgBlob, svgSize, svgToRaster, type RasterFormat } from "@/lib/visual/export"
import { cn, sanitizeFilename } from "@/lib/utils"

interface ExportActionsProps {
  svg: string
  /** File name without extension. */
  fileName: string
  /** Offer JPG too (thumbnails). */
  jpeg?: boolean
  /** Fill for JPG, which has no transparency. */
  jpegBackground?: string
  /** Scale of the main "Download PNG" button: 2 for charts, 1 for exact-size covers. */
  primaryScale?: 1 | 2
  className?: string
}

/** Download as PNG (2x), JPG or SVG, and copy the image or the SVG code. */
export function ExportActions({
  svg,
  fileName,
  jpeg = false,
  jpegBackground = "#ffffff",
  primaryScale = 2,
  className,
}: ExportActionsProps) {
  const { toast } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [clipboardImages, setClipboardImages] = useState(false)
  const name = sanitizeFilename(fileName, "image")
  const { width, height } = svgSize(svg)

  useEffect(() => setClipboardImages(canCopyImage()), [])

  const raster = async (format: RasterFormat, scale: number) => {
    setBusy(format + scale)
    try {
      const blob = await svgToRaster(svg, format, { scale, background: jpegBackground })
      downloadBlob(blob, `${name}${scale === 1 ? "" : `@${scale}x`}.${format === "jpeg" ? "jpg" : "png"}`)
    } catch (error) {
      toast({
        title: "Download failed",
        description: error instanceof Error ? error.message : "Try the SVG download instead.",
        variant: "destructive",
      })
    } finally {
      setBusy(null)
    }
  }

  const copyImage = async () => {
    setBusy("copy")
    const ok = await copySvgAsPng(svg)
    setBusy(null)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } else {
      toast({ title: "Copy failed", description: "Your browser blocked it. Download the PNG instead.", variant: "destructive" })
    }
  }

  const copyCode = async () => {
    const ok = await copyToClipboard(svg)
    toast(ok ? { title: "SVG code copied" } : { title: "Copy failed", variant: "destructive" })
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="inline-flex">
        <Button size="sm" className="h-9 rounded-r-none" onClick={() => void raster("png", primaryScale)} disabled={!!busy}>
          {busy === `png${primaryScale}` ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
          Download PNG
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              className="h-9 rounded-l-none border-l border-background/20 px-2"
              aria-label="More download formats"
              disabled={!!busy}
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Download as</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => void raster("png", 2)}>
              PNG, high resolution
              <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                {width * 2}×{height * 2}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void raster("png", 1)}>
              PNG, actual size
              <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                {width}×{height}
              </span>
            </DropdownMenuItem>
            {jpeg ? (
              <DropdownMenuItem onSelect={() => void raster("jpeg", 1)}>
                JPG
                <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                  {width}×{height}
                </span>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => downloadBlob(svgBlob(svg), `${name}.svg`)}>
              SVG, scales to any size
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void copyCode()}>
              <Code2 className="mr-2 h-4 w-4" />
              Copy SVG code
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {clipboardImages ? (
        <Button size="sm" variant="outline" className="h-9" onClick={() => void copyImage()} disabled={!!busy}>
          {copied ? (
            <Check className="mr-1.5 h-4 w-4" />
          ) : busy === "copy" ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Copy className="mr-1.5 h-4 w-4" />
          )}
          {copied ? "Copied" : "Copy image"}
        </Button>
      ) : null}
    </div>
  )
}
