"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { AlertCircle, ArrowRight, Check, Download, FileImage, Loader2, RotateCcw, Trash2, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone, matchesAccept } from "@/components/files/FileDropzone"
import { Nav } from "@/components/nav"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob, zipFiles } from "@/lib/files/download"
import { formatBytes, percentChange, uniqueNames, withExtension } from "@/lib/files/format"
import {
  IMAGE_ACCEPT,
  OUTPUT_FORMATS,
  canEncode,
  convertImage,
  formatLabel,
  isHeic,
  isImageFile,
  type OutputFormat,
  type ResizeOptions,
} from "@/lib/files/image"
import { cn } from "@/lib/utils"

type Status = "ready" | "working" | "done" | "error"

interface Item {
  id: string
  file: File
  preview: string | null
  status: Status
  error?: string
  result?: { blob: Blob; url: string; name: string; width: number; height: number }
  /** Settings key the result was made with; differs => result is stale. */
  madeWith?: string
}

type ResizeMode = "none" | "percent" | "fit"

const MAX_FILES = 100
const MAX_SIZE = 60 * 1024 * 1024

const PRESETS: { from: string; to: OutputFormat; label: string }[] = [
  { from: "HEIC", to: "jpeg", label: "HEIC to JPG" },
  { from: "PNG", to: "webp", label: "PNG to WebP" },
  { from: "WebP", to: "png", label: "WebP to PNG" },
  { from: "JPG", to: "png", label: "JPG to PNG" },
  { from: "PNG", to: "jpeg", label: "PNG to JPG" },
  { from: "PNG", to: "ico", label: "PNG to ICO" },
  { from: "JPG", to: "avif", label: "JPG to AVIF" },
]

const FAQ_ITEMS = [
  {
    question: "Are my images uploaded anywhere?",
    answer:
      "No. Conversion happens inside your browser using its built-in image engine. Your images never leave your device, which also means it works for private photos and is fast even on large batches.",
  },
  {
    question: "Which formats can I convert?",
    answer:
      "You can open PNG, JPG, WebP, AVIF, GIF (first frame), BMP, SVG, ICO and HEIC/HEIF (iPhone photos). TIFF opens in Safari only. You can save as PNG, JPG, WebP, BMP and ICO in every modern browser, and AVIF in browsers that support writing it.",
  },
  {
    question: "How do I make images smaller?",
    answer:
      "Pick WebP or JPG and lower the quality slider; 75-85% is usually indistinguishable from the original. Shrinking the dimensions with Resize helps the most for big phone photos. The list shows the before and after size of every file.",
  },
  {
    question: "What happens to transparency?",
    answer:
      "PNG, WebP, AVIF and ICO keep transparent areas. JPG and BMP have no transparency, so transparent pixels are filled with the background colour you choose (white by default).",
  },
  {
    question: "Can I make a favicon?",
    answer:
      "Yes. Choose ICO and the converter builds a multi-size icon (16, 32, 48 and 256 px by default) from your image, centred on a transparent square.",
  },
  {
    question: "Is there a limit?",
    answer: `Up to ${MAX_FILES} images at a time, ${formatBytes(MAX_SIZE)} each. Very large images (over ~40 megapixels) may be slow on phones.`,
  },
]

function newId() {
  return Math.random().toString(36).slice(2, 10)
}

export default function ImageConverterPage() {
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const [items, setItems] = useState<Item[]>([])
  const [format, setFormat] = useState<OutputFormat>("webp")
  const [quality, setQuality] = useState(82)
  const [resizeMode, setResizeMode] = useState<ResizeMode>("none")
  const [percent, setPercent] = useState(50)
  const [maxW, setMaxW] = useState("1920")
  const [maxH, setMaxH] = useState("")
  const [background, setBackground] = useState("#ffffff")
  const [icoSizes, setIcoSizes] = useState<number[]>([16, 32, 48, 256])
  const [avifOk, setAvifOk] = useState(true)
  const [webpOk, setWebpOk] = useState(true)
  const [running, setRunning] = useState(false)
  const itemsRef = useRef(items)
  itemsRef.current = items

  // Preselect the target from links like /image-converter?to=png
  useEffect(() => {
    const to = searchParams.get("to")?.toLowerCase()
    const match = OUTPUT_FORMATS.find((f) => f.value === to || f.ext === to)
    if (match) setFormat(match.value)
  }, [searchParams])

  useEffect(() => {
    void canEncode("avif").then(setAvifOk)
    void canEncode("webp").then(setWebpOk)
  }, [])

  // Free object URLs when leaving the page.
  useEffect(
    () => () => {
      for (const it of itemsRef.current) {
        if (it.preview) URL.revokeObjectURL(it.preview)
        if (it.result) URL.revokeObjectURL(it.result.url)
      }
    },
    [],
  )

  const meta = OUTPUT_FORMATS.find((f) => f.value === format)!

  const resize: ResizeOptions = useMemo(() => {
    if (resizeMode === "percent") return { mode: "percent", percent }
    if (resizeMode === "fit") return { mode: "fit", width: parseInt(maxW, 10) || undefined, height: parseInt(maxH, 10) || undefined }
    return { mode: "none" }
  }, [resizeMode, percent, maxW, maxH])

  const settingsKey = JSON.stringify({ format, quality: meta.lossy ? quality : 0, resize, background: meta.alpha ? null : background, icoSizes: format === "ico" ? icoSizes : null })

  const addFiles = useCallback(
    (files: File[]) => {
      const accepted: Item[] = []
      let rejected = 0
      for (const file of files) {
        if (!isImageFile(file) && !matchesAccept(file, IMAGE_ACCEPT)) {
          rejected++
          continue
        }
        if (file.size > MAX_SIZE) {
          rejected++
          continue
        }
        // Browsers can't preview HEIC; show a format tile instead.
        const preview = isHeic(file) ? null : URL.createObjectURL(file)
        accepted.push({ id: newId(), file, preview, status: "ready" })
      }
      setItems((prev) => {
        const room = MAX_FILES - prev.length
        if (accepted.length > room) {
          toast({ title: `Only ${MAX_FILES} images at a time`, description: `${accepted.length - room} were left out.` })
        }
        return [...prev, ...accepted.slice(0, Math.max(0, room))]
      })
      if (rejected) {
        toast({
          title: `${rejected} file${rejected === 1 ? "" : "s"} skipped`,
          description: `Only images up to ${formatBytes(MAX_SIZE)} can be converted.`,
          variant: "destructive",
        })
      }
    },
    [toast],
  )

  const remove = (id: string) => {
    setItems((prev) => {
      const it = prev.find((p) => p.id === id)
      if (it?.preview) URL.revokeObjectURL(it.preview)
      if (it?.result) URL.revokeObjectURL(it.result.url)
      return prev.filter((p) => p.id !== id)
    })
  }

  const clearAll = () => {
    for (const it of items) {
      if (it.preview) URL.revokeObjectURL(it.preview)
      if (it.result) URL.revokeObjectURL(it.result.url)
    }
    setItems([])
  }

  const convertAll = async () => {
    if (running) return
    setRunning(true)
    const key = settingsKey
    const opts = { format, quality: quality / 100, resize, background, icoSizes }
    const todo = itemsRef.current.filter((it) => it.madeWith !== key || it.status !== "done")
    for (const it of todo) {
      setItems((prev) => prev.map((p) => (p.id === it.id ? { ...p, status: "working", error: undefined } : p)))
      try {
        const { blob, width, height } = await convertImage(it.file, opts)
        const url = URL.createObjectURL(blob)
        setItems((prev) =>
          prev.map((p) => {
            if (p.id !== it.id) return p
            if (p.result) URL.revokeObjectURL(p.result.url)
            return {
              ...p,
              status: "done",
              madeWith: key,
              result: { blob, url, width, height, name: withExtension(it.file.name, meta.ext) },
            }
          }),
        )
      } catch (error) {
        setItems((prev) =>
          prev.map((p) =>
            p.id === it.id
              ? { ...p, status: "error", error: error instanceof Error ? error.message : "Conversion failed." }
              : p,
          ),
        )
      }
      // Yield so the list repaints between large images.
      await new Promise((r) => setTimeout(r, 0))
    }
    setRunning(false)
  }

  const done = items.filter((it) => it.status === "done" && it.madeWith === settingsKey && it.result)
  const stale = items.some((it) => it.status === "done" && it.madeWith !== settingsKey)
  const failed = items.filter((it) => it.status === "error").length
  const totalBefore = done.reduce((n, it) => n + it.file.size, 0)
  const totalAfter = done.reduce((n, it) => n + (it.result?.blob.size ?? 0), 0)
  const allDone = items.length > 0 && done.length === items.length

  const downloadAll = async () => {
    if (done.length === 1) {
      downloadBlob(done[0].result!.blob, done[0].result!.name)
      return
    }
    const names = uniqueNames(done.map((it) => it.result!.name))
    const zip = await zipFiles(done.map((it, i) => ({ name: names[i], data: it.result!.blob })))
    downloadBlob(zip, `converted-${meta.ext}-images.zip`)
  }

  const formatOptions = OUTPUT_FORMATS.map((f) => ({
    value: f.value,
    label: f.label,
    disabled: (f.value === "avif" && !avifOk) || (f.value === "webp" && !webpOk),
    hint: f.value === "avif" && !avifOk ? "Your browser can't save AVIF" : undefined,
  }))

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileImage}
        title="Image Converter"
        description="Convert PNG, JPG, WebP, AVIF, HEIC and more in one go. Resize, compress, and download everything as a zip."
        category="Convert & PDF"
        iconColor="text-red-500"
        iconBg="bg-red-500/10 border-red-500/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {items.length === 0 ? (
          <div className="space-y-5">
            <FileDropzone
              accept={IMAGE_ACCEPT}
              multiple
              acceptPaste
              onFiles={addFiles}
              title="Drop images to convert"
              hint="PNG, JPG, WebP, AVIF, HEIC, GIF, BMP, SVG, ICO · up to 100 files"
              icon={FileImage}
              hue={0}
            />
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="mr-1 text-xs text-muted-foreground">Popular:</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setFormat(p.to)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition-colors",
                    format === p.to
                      ? "border-foreground/30 bg-foreground/5 text-foreground"
                      : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            {/* File list */}
            <div className="min-w-0 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{items.length}</span> image{items.length === 1 ? "" : "s"}
                  {done.length > 0 && totalBefore > 0 ? (
                    <>
                      {" · "}
                      {formatBytes(totalBefore)} <ArrowRight className="inline h-3 w-3" /> {formatBytes(totalAfter)}
                      <SizeDelta before={totalBefore} after={totalAfter} />
                    </>
                  ) : null}
                </p>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearAll} disabled={running}>
                  <Trash2 className="mr-1 h-3 w-3" />
                  Clear all
                </Button>
              </div>

              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/40">
                {items.map((it) => {
                  const fresh = it.status === "done" && it.madeWith === settingsKey
                  return (
                    <li key={it.id} className="flex items-center gap-3 px-3 py-2.5">
                      <Thumb item={it} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" title={it.file.name}>
                          {it.file.name}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          <span className="font-mono">{formatLabel(it.file)}</span>
                          <ArrowRight className="h-3 w-3" />
                          <span className="font-mono text-foreground/80">{meta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(it.file.size)}</span>
                          {fresh && it.result ? (
                            <>
                              <ArrowRight className="h-3 w-3" />
                              <span className="text-foreground/80">{formatBytes(it.result.blob.size)}</span>
                              <SizeDelta before={it.file.size} after={it.result.blob.size} />
                              <span aria-hidden="true">·</span>
                              <span>
                                {it.result.width}×{it.result.height}
                              </span>
                            </>
                          ) : null}
                        </p>
                        {it.status === "error" ? (
                          <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            {it.error}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {it.status === "working" ? (
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Converting" />
                        ) : fresh && it.result ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => downloadBlob(it.result!.blob, it.result!.name)}
                          >
                            <Download className="mr-1 h-3 w-3" />
                            Save
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground"
                          onClick={() => remove(it.id)}
                          disabled={it.status === "working"}
                          aria-label={`Remove ${it.file.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>

              <FileDropzone accept={IMAGE_ACCEPT} multiple acceptPaste compact onFiles={addFiles} title="" disabled={running} />
            </div>

            {/* Settings */}
            <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <Segmented label="Convert to" value={format} onChange={setFormat} options={formatOptions} />

                {meta.lossy ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted-foreground">Quality</span>
                      <span className="font-mono tabular-nums">{quality}%</span>
                    </div>
                    <Slider value={[quality]} min={10} max={100} step={1} onValueChange={(v) => setQuality(v[0])} aria-label="Quality" />
                    <p className="text-[11px] text-muted-foreground">Lower is smaller. 75-85% looks the same to most eyes.</p>
                  </div>
                ) : null}

                {format === "ico" ? (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">Icon sizes</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[16, 24, 32, 48, 64, 128, 256].map((s) => {
                        const on = icoSizes.includes(s)
                        return (
                          <button
                            key={s}
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                              setIcoSizes((prev) => (on ? (prev.length > 1 ? prev.filter((x) => x !== s) : prev) : [...prev, s].sort((a, b) => a - b)))
                            }
                            className={cn(
                              "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                              on ? "border-foreground/30 bg-foreground/5" : "border-border text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {s}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <Segmented
                      label="Resize"
                      value={resizeMode}
                      onChange={setResizeMode}
                      size="sm"
                      options={[
                        { value: "none", label: "Original" },
                        { value: "percent", label: "Scale %" },
                        { value: "fit", label: "Max size" },
                      ]}
                    />
                    {resizeMode === "percent" ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Scale</span>
                          <span className="font-mono tabular-nums">{percent}%</span>
                        </div>
                        <Slider value={[percent]} min={5} max={200} step={5} onValueChange={(v) => setPercent(v[0])} aria-label="Scale percent" />
                      </div>
                    ) : null}
                    {resizeMode === "fit" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1 text-[11px] text-muted-foreground">
                          Max width (px)
                          <Input inputMode="numeric" value={maxW} onChange={(e) => setMaxW(e.target.value.replace(/\D/g, ""))} className="h-8 text-sm" placeholder="Any" />
                        </label>
                        <label className="space-y-1 text-[11px] text-muted-foreground">
                          Max height (px)
                          <Input inputMode="numeric" value={maxH} onChange={(e) => setMaxH(e.target.value.replace(/\D/g, ""))} className="h-8 text-sm" placeholder="Any" />
                        </label>
                        <p className="col-span-2 text-[11px] text-muted-foreground">Keeps the aspect ratio and never enlarges.</p>
                      </div>
                    ) : null}
                  </div>
                )}

                {!meta.alpha ? (
                  <label className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-muted-foreground">Background for transparent areas</span>
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">{background}</span>
                      <input
                        type="color"
                        value={background}
                        onChange={(e) => setBackground(e.target.value)}
                        className="h-7 w-7 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
                        aria-label="Background colour"
                      />
                    </span>
                  </label>
                ) : null}
              </div>

              <div className="space-y-2">
                {allDone && !stale ? (
                  <Button className="h-11 w-full" onClick={() => void downloadAll()}>
                    <Download className="mr-2 h-4 w-4" />
                    {done.length === 1 ? `Download ${meta.label}` : `Download all (${done.length}) as .zip`}
                  </Button>
                ) : (
                  <Button className="h-11 w-full" onClick={() => void convertAll()} disabled={running || !items.length}>
                    {running ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Converting {items.filter((i) => i.status === "done" && i.madeWith === settingsKey).length + 1} of {items.length}
                      </>
                    ) : stale ? (
                      <>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Re-convert with new settings
                      </>
                    ) : (
                      <>
                        Convert {items.length} to {meta.label}
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                )}
                {allDone && !stale && done.length > 1 ? (
                  <p className="text-center text-[11px] text-muted-foreground">Or save files one by one from the list.</p>
                ) : null}
                {failed > 0 && !running ? (
                  <p className="text-center text-[11px] text-destructive">
                    {failed} file{failed === 1 ? "" : "s"} couldn&apos;t be converted.
                  </p>
                ) : null}
              </div>
            </aside>
          </div>
        )}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add images", body: "Drop, browse or paste. Mix formats freely, including iPhone HEIC photos." },
            { title: "Pick a format", body: "Choose PNG, JPG, WebP, AVIF, BMP or ICO, and optionally resize or compress." },
            { title: "Download", body: "Save files one by one or grab everything in a single zip. Nothing is uploaded." },
          ]}
        />
        <RelatedTools className="pt-2" title="More converters" slugs={["image-to-pdf", "pdf-to-image", "pdf-to-word"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function SizeDelta({ before, after }: { before: number; after: number }) {
  const pct = percentChange(before, after)
  if (!Number.isFinite(pct) || pct === 0) return null
  return (
    <span className={cn("ml-1 font-mono text-[11px]", pct < 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
      {pct > 0 ? "+" : ""}
      {pct}%
    </span>
  )
}

function Thumb({ item }: { item: Item }) {
  const src = item.result?.url && item.status === "done" ? item.result.url : item.preview
  return (
    <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-[repeating-conic-gradient(hsl(var(--muted))_0%_25%,transparent_0%_50%)] bg-[length:10px_10px]">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="font-mono text-[10px] font-medium text-muted-foreground">{formatLabel(item.file)}</span>
      )}
      {item.status === "done" ? (
        <span className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white">
          <Check className="h-2.5 w-2.5" strokeWidth={3} />
        </span>
      ) : null}
    </span>
  )
}
