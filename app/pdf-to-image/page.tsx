"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { ArrowRight, Check, Download, ImageDown, Loader2, RotateCcw } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone } from "@/components/files/FileDropzone"
import { PdfPasswordPrompt } from "@/components/files/PdfPasswordPrompt"
import { Nav } from "@/components/nav"
import { FileBar } from "@/components/pdf-tools/FileBar"
import { PageSelectionBar } from "@/components/pdf-tools/PageSelectionBar"
import { PdfThumb } from "@/components/pdf-tools/PdfThumb"
import { ProgressPanel } from "@/components/pdf-tools/ProgressPanel"
import { usePageSelection } from "@/components/pdf-tools/use-page-selection"
import { useSinglePdf } from "@/components/pdf-tools/use-single-pdf"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob, zipFiles } from "@/lib/files/download"
import { baseName, formatBytes } from "@/lib/files/format"
import { canEncode } from "@/lib/files/image"
import { cn } from "@/lib/utils"

type Format = "png" | "jpeg" | "webp"
type Dpi = "72" | "150" | "300"

const FORMATS: { value: Format; label: string; ext: string; mime: string; lossy: boolean }[] = [
  { value: "png", label: "PNG", ext: "png", mime: "image/png", lossy: false },
  { value: "jpeg", label: "JPG", ext: "jpg", mime: "image/jpeg", lossy: true },
  { value: "webp", label: "WebP", ext: "webp", mime: "image/webp", lossy: true },
]

const DPI_OPTIONS: { value: Dpi; label: string; hint: string }[] = [
  { value: "72", label: "72 DPI", hint: "Screen size, smallest files" },
  { value: "150", label: "150 DPI", hint: "Sharp on screen, fine for slides" },
  { value: "300", label: "300 DPI", hint: "Print quality, large files" },
]

const MAX_SIZE = 100 * 1024 * 1024
/** Browsers cap canvas area (Safari ~16.7M px); very large pages are scaled to fit. */
const MAX_PIXELS = 14_000_000

const FAQ_ITEMS = [
  {
    question: "Is my PDF uploaded?",
    answer:
      "No. Pages are drawn and saved as images inside your browser, so private documents never leave your device. It also keeps working if your connection drops once the page has loaded.",
  },
  {
    question: "Which format should I pick?",
    answer:
      "PNG keeps text and line art perfectly sharp and is the safe choice for documents and slides. JPG makes much smaller files and suits pages that are mostly photos. WebP is smaller still at the same quality and works in all modern browsers and apps.",
  },
  {
    question: "What resolution do I need?",
    answer:
      "72 DPI matches a page at 100% zoom on screen. 150 DPI is crisp on most displays and good for presentations. 300 DPI is print quality: an A4 or Letter page comes out around 2500 × 3300 pixels. Very large pages are scaled down slightly to stay within what browsers can draw.",
  },
  {
    question: "Can I convert only some pages?",
    answer:
      "Yes. Click pages to select them, Shift+click to select a run, or type a range such as 1-3, 8, 10- into the Pages box. Only the selected pages are converted.",
  },
  {
    question: "How do I download the images?",
    answer:
      "One page downloads as a single image. Several pages download together as a zip, with files named after your PDF and page number, for example report-page-3.png. After converting you can also save any page on its own from the grid.",
  },
  {
    question: "Does it work with password-protected PDFs?",
    answer: `Yes. You'll be asked for the password, which is only used in your browser to open the file. Files up to ${formatBytes(MAX_SIZE)} are supported.`,
  },
]

interface PageResult {
  blob: Blob
  name: string
  width: number
  height: number
  /** Settings the image was made with; differs from the current ones => stale. */
  key: string
}

function outputPixels(size: { width: number; height: number }, scale: number) {
  let s = scale
  if (size.width * size.height * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (size.width * size.height))
  return { width: Math.max(1, Math.floor(size.width * s)), height: Math.max(1, Math.floor(size.height * s)) }
}

export default function PdfToImagePage() {
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const [format, setFormat] = useState<Format>("png")
  const [dpi, setDpi] = useState<Dpi>("150")
  const [quality, setQuality] = useState(90)
  const [webpOk, setWebpOk] = useState(true)
  const [firstPage, setFirstPage] = useState<{ width: number; height: number } | null>(null)
  const [results, setResults] = useState<Map<number, PageResult>>(() => new Map())
  const [running, setRunning] = useState(false)
  const [zipping, setZipping] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  /** Bumped to cancel: a run stops as soon as its id is no longer current. */
  const runRef = useRef(0)
  const sel = usePageSelection()

  const pdf = useSinglePdf({
    maxSize: MAX_SIZE,
    wrongTypeHint: "Choose a .pdf file. To turn images into a PDF, use Image to PDF.",
    onOpened: (doc) => {
      setResults(new Map())
      sel.reset(doc.numPages, "all")
      void doc.getPage(1).then(
        (p) => {
          const vp = p.getViewport({ scale: 1 })
          setFirstPage({ width: vp.width, height: vp.height })
        },
        () => setFirstPage(null),
      )
    },
  })
  const { doc, file } = pdf

  // Preselect the format from links like /pdf-to-image?to=jpg
  useEffect(() => {
    const to = searchParams.get("to")?.toLowerCase()
    const match = FORMATS.find((f) => f.value === to || f.ext === to)
    if (match) setFormat(match.value)
  }, [searchParams])

  useEffect(() => {
    void canEncode("webp").then((ok) => {
      setWebpOk(ok)
      if (!ok) setFormat((f) => (f === "webp" ? "png" : f))
    })
  }, [])

  // Stop a running conversion when leaving the page.
  useEffect(
    () => () => {
      runRef.current++
    },
    [],
  )

  const meta = FORMATS.find((f) => f.value === format)!
  const scale = Number(dpi) / 72
  const settingsKey = `${format}|${dpi}|${meta.lossy ? quality : 0}`
  const base = file ? baseName(file.name) || "document" : "document"
  const numPages = doc?.numPages ?? 0
  const selectedList = useMemo(() => [...sel.selected].sort((a, b) => a - b), [sel.selected])
  const fresh = selectedList.filter((n) => results.get(n)?.key === settingsKey)
  const stale = selectedList.some((n) => {
    const r = results.get(n)
    return r && r.key !== settingsKey
  })
  const allFresh = selectedList.length > 0 && fresh.length === selectedList.length
  const freshBytes = fresh.reduce((sum, n) => sum + (results.get(n)?.blob.size ?? 0), 0)
  const pixels = firstPage ? outputPixels(firstPage, scale) : null

  const closeFile = () => {
    runRef.current++
    setRunning(false)
    setResults(new Map())
    setFirstPage(null)
    pdf.reset()
  }

  const convert = async () => {
    const current = pdf.docRef.current
    if (!current || running) return
    const key = settingsKey
    const todo = selectedList.filter((n) => results.get(n)?.key !== key)
    if (!todo.length) return
    const runId = ++runRef.current
    setRunning(true)
    setProgress({ done: 0, total: todo.length })
    let failed = 0
    try {
      const { pageToImage } = await import("@/lib/pdf-tools/raster")
      for (let i = 0; i < todo.length; i++) {
        if (runId !== runRef.current) return
        const n = todo[i]
        try {
          const page = await current.getPage(n)
          let out: Awaited<ReturnType<typeof pageToImage>>
          try {
            out = await pageToImage(page, {
              scale,
              mime: meta.mime,
              quality: meta.lossy ? quality / 100 : undefined,
              maxPixels: MAX_PIXELS,
            })
          } finally {
            page.cleanup()
          }
          if (out.blob.type !== meta.mime) throw new Error(`This browser can't save ${meta.label} images.`)
          if (runId !== runRef.current) return
          const result: PageResult = { blob: out.blob, width: out.width, height: out.height, key, name: `${base}-page-${n}.${meta.ext}` }
          setResults((prev) => new Map(prev).set(n, result))
        } catch (error) {
          if (runId !== runRef.current) return
          failed++
          console.error(error)
        }
        setProgress({ done: i + 1, total: todo.length })
        // Let the grid repaint between pages.
        await new Promise((r) => setTimeout(r, 0))
      }
      if (failed) {
        toast({
          title: `${failed} page${failed === 1 ? "" : "s"} couldn't be converted`,
          description:
            failed < todo.length
              ? "The rest are ready to download."
              : format === "webp"
                ? "Try PNG or JPG instead."
                : "Try a lower resolution.",
          variant: "destructive",
        })
      }
    } finally {
      if (runId === runRef.current) setRunning(false)
    }
  }

  const downloadAll = async () => {
    const items = fresh.map((n) => results.get(n)!)
    if (!items.length) return
    if (items.length === 1) {
      downloadBlob(items[0].blob, items[0].name)
      return
    }
    setZipping(true)
    try {
      const zip = await zipFiles(items.map((r) => ({ name: r.name, data: r.blob })))
      downloadBlob(zip, `${base}-${meta.ext}.zip`)
    } catch {
      toast({ title: "Couldn't build the zip", description: "Save the pages one by one from the grid instead.", variant: "destructive" })
    } finally {
      setZipping(false)
    }
  }

  const formatOptions = FORMATS.map((f) => ({
    value: f.value,
    label: f.label,
    disabled: f.value === "webp" && !webpOk,
    hint: f.value === "webp" && !webpOk ? "Your browser can't save WebP" : undefined,
  }))

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={ImageDown}
        title="PDF to Image"
        description="Save PDF pages as PNG, JPG or WebP images. Pick the pages and the resolution, then download one image or a zip of them all."
        category="Convert & PDF"
        iconColor="text-orange-500"
        iconBg="bg-orange-500/10 border-orange-500/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {pdf.phase === "idle" ? (
          <div className="space-y-5">
            <FileDropzone
              accept=".pdf,application/pdf"
              onFiles={pdf.onFiles}
              title="Drop a PDF to turn into images"
              hint={`One PDF up to ${formatBytes(MAX_SIZE)} · password-protected files supported`}
              icon={ImageDown}
              hue={24}
            />
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="mr-1 text-xs text-muted-foreground">Save as:</span>
              {FORMATS.filter((f) => f.value !== "webp" || webpOk).map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFormat(f.value)}
                  aria-pressed={format === f.value}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition-colors",
                    format === f.value
                      ? "border-foreground/30 bg-foreground/5 text-foreground"
                      : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                  )}
                >
                  PDF to {f.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {pdf.phase === "opening" ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card/40 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Opening {file?.name}…
          </div>
        ) : null}

        {pdf.phase === "password" && file ? (
          <PdfPasswordPrompt
            fileName={file.name}
            incorrect={pdf.wrongPassword}
            busy={pdf.unlocking}
            onSubmit={pdf.unlock}
            onCancel={closeFile}
          />
        ) : null}

        {pdf.phase === "ready" && doc && file ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <FileBar file={file} pages={numPages} locked={pdf.encrypted} onClose={closeFile} disabled={running} />

              {running ? (
                <ProgressPanel
                  label={`Converting page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`}
                  done={progress.done}
                  total={progress.total}
                  onCancel={() => {
                    runRef.current++
                    setRunning(false)
                  }}
                />
              ) : null}

              <PageSelectionBar
                rangeText={sel.rangeText}
                onRangeText={sel.onRangeText}
                invalid={sel.invalid}
                selectedCount={sel.selected.size}
                total={numPages}
                onAll={sel.selectAll}
                onNone={sel.selectNone}
                disabled={running}
              />

              {/* On small screens the grid scrolls in place so the settings below stay close. */}
              <div className="max-h-[65vh] overflow-y-auto p-0.5 lg:max-h-none lg:overflow-visible lg:p-0">
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5" aria-label="Pages">
                  {Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
                    <PageTile
                      key={n}
                      doc={doc}
                      n={n}
                      selected={sel.selected.has(n)}
                      result={results.get(n)?.key === settingsKey ? results.get(n) : undefined}
                      formatLabel={meta.label}
                      disabled={running}
                      onToggle={(extend) => sel.toggle(n, extend)}
                    />
                  ))}
                </ul>
              </div>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <Segmented label="Image format" value={format} onChange={setFormat} options={formatOptions} />
                <div className="space-y-1.5">
                  <Segmented label="Resolution" value={dpi} onChange={setDpi} options={DPI_OPTIONS} />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {DPI_OPTIONS.find((d) => d.value === dpi)!.hint}
                    {pixels ? (
                      <>
                        . Page 1 will be{" "}
                        <span className="font-mono tabular-nums text-foreground/80">
                          {pixels.width} × {pixels.height}
                        </span>{" "}
                        px.
                      </>
                    ) : (
                      "."
                    )}
                  </p>
                </div>
                {meta.lossy ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted-foreground">Quality</span>
                      <span className="font-mono tabular-nums">{quality}%</span>
                    </div>
                    <Slider
                      value={[quality]}
                      min={40}
                      max={100}
                      step={1}
                      onValueChange={(v) => setQuality(v[0])}
                      aria-label="Quality"
                      disabled={running}
                    />
                    <p className="text-[11px] text-muted-foreground">Lower is smaller. Keep it high for pages with small text.</p>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                {allFresh && !running ? (
                  <Button className="h-11 w-full" onClick={() => void downloadAll()} disabled={zipping}>
                    {zipping ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                    {fresh.length === 1 ? `Download ${meta.label}` : zipping ? "Preparing zip…" : `Download ${fresh.length} images (.zip)`}
                  </Button>
                ) : (
                  <Button className="h-11 w-full" onClick={() => void convert()} disabled={running || !selectedList.length || sel.invalid}>
                    {running ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Converting {Math.min(progress.done + 1, progress.total)} of {progress.total}
                      </>
                    ) : !selectedList.length ? (
                      "Select pages to convert"
                    ) : stale && fresh.length === 0 ? (
                      <>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Re-convert with new settings
                      </>
                    ) : (
                      <>
                        Convert {selectedList.length - fresh.length === selectedList.length ? "" : "remaining "}
                        {selectedList.length - fresh.length} page{selectedList.length - fresh.length === 1 ? "" : "s"} to {meta.label}
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                )}
                {allFresh && !running ? (
                  <>
                    <p className="text-center text-[11px] text-muted-foreground">
                      {formatBytes(freshBytes)} in total{fresh.length > 1 ? ". You can also save single pages from the grid." : "."}
                    </p>
                    <Button variant="outline" className="w-full text-xs" onClick={closeFile}>
                      Convert another PDF
                    </Button>
                  </>
                ) : null}
              </div>
            </aside>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your PDF", body: "Drop it in. Password-protected PDFs work too; the password stays on your device." },
            { title: "Pick pages and format", body: "Select the pages you need, then choose PNG, JPG or WebP and a resolution." },
            { title: "Download", body: "Get one image, or every page in a single zip. Nothing is uploaded." },
          ]}
        />
        <RelatedTools
          className="pt-2"
          title="More converters"
          slugs={["image-to-pdf", "split-pdf", "image-converter", "pdf-to-word", "merge-pdf", "word-to-pdf"]}
        />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function PageTile({
  doc,
  n,
  selected,
  result,
  formatLabel,
  disabled,
  onToggle,
}: {
  doc: PDFDocumentProxy
  n: number
  selected: boolean
  result?: PageResult
  formatLabel: string
  disabled: boolean
  onToggle: (extend: boolean) => void
}) {
  return (
    <li className="relative">
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Page ${n}${result ? ", converted" : ""}`}
        onClick={(e) => onToggle(e.shiftKey)}
        disabled={disabled}
        className={cn(
          "group block w-full rounded-lg border p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
          selected ? "border-foreground/35 bg-foreground/[0.04]" : "border-border hover:border-foreground/20",
        )}
      >
        <span className={cn("block transition-opacity", !selected && "opacity-50 group-hover:opacity-80")}>
          <PdfThumb doc={doc} pageNumber={n} renderWidth={140} />
        </span>
        <span className="flex h-6 items-center gap-1 px-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
          {n}
          {result ? <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" strokeWidth={3} aria-hidden="true" /> : null}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "absolute left-2.5 top-2.5 inline-flex h-4 w-4 items-center justify-center rounded border shadow-sm transition-colors",
            selected
              ? "border-foreground bg-foreground text-background"
              : "border-neutral-300 bg-white/90 dark:border-neutral-600 dark:bg-neutral-900/80",
          )}
        >
          {selected ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
        </span>
      </button>
      {result ? (
        <button
          type="button"
          onClick={() => downloadBlob(result.blob, result.name)}
          className="absolute bottom-1.5 right-1.5 inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Save page ${n} as ${formatLabel} (${formatBytes(result.blob.size)})`}
          title={`${result.width} × ${result.height} px · ${formatBytes(result.blob.size)}`}
        >
          <Download className="h-3 w-3" />
          <span className="hidden sm:inline">Save</span>
        </button>
      ) : null}
    </li>
  )
}
