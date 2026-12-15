"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  AlertCircle,
  ArrowDownAZ,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  GripVertical,
  Loader2,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
} from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone, matchesAccept } from "@/components/files/FileDropzone"
import { Nav } from "@/components/nav"
import { ProgressPanel } from "@/components/pdf-tools/ProgressPanel"
import { useReorder } from "@/components/pdf-tools/use-reorder"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob, zipFiles } from "@/lib/files/download"
import { baseName, formatBytes, uniqueNames, withExtension } from "@/lib/files/format"
import { IMAGE_ACCEPT, isHeic, isImageFile } from "@/lib/files/image"
import {
  fitInFrame,
  layoutImage,
  normalizeTurn,
  type MarginOption,
  type OrientationOption,
  type PageLayoutOptions,
  type PageSizeOption,
} from "@/lib/pdf-tools/layout"
import type { PreparedImage } from "@/lib/pdf-tools/prepare-image"
import { cn } from "@/lib/utils"

type Output = "single" | "each"

interface Item {
  id: string
  file: File
  /** Object URL for the card; null until a HEIC preview is ready. */
  preview: string | null
  /** Upright pixel size, once the preview has loaded. */
  size: { width: number; height: number } | null
  /** Running clockwise total (0, 90, ... 450) so the turn animates forwards. */
  rotation: number
  status: "loading" | "ready" | "error"
  error?: string
}

interface Result {
  blob: Blob
  name: string
  pages: number
  key: string
}

const MAX_FILES = 100
const MAX_SIZE = 60 * 1024 * 1024
const FRAME_ASPECT = 4 / 5

const FAQ_ITEMS = [
  {
    question: "Are my images uploaded?",
    answer: "No. The PDF is put together inside your browser, so photos of documents, IDs or notes never leave your device.",
  },
  {
    question: "Which image types can I use?",
    answer:
      "JPG, PNG, WebP, GIF (first frame), BMP, AVIF, SVG and HEIC/HEIF photos from iPhones. TIFF opens in Safari only. You can mix types in one PDF.",
  },
  {
    question: "How do I change the page order?",
    answer:
      "Drag the cards into place, or use the arrow buttons on each card, which also work with the keyboard. Sort by name puts files like scan-1, scan-2, scan-10 in natural order.",
  },
  {
    question: "What do the page size options do?",
    answer:
      "Fit to image makes every page exactly the shape of its picture, with no white border unless you add a margin. A4 and US Letter put each image on a standard sheet, scaled to fit and centred, which is best for printing or submitting. Auto orientation turns the sheet sideways for wide images.",
  },
  {
    question: "Will my photos lose quality?",
    answer:
      "JPG and PNG files up to 3000 pixels go into the PDF untouched. Larger images and other formats are converted once at high quality and capped at 3000 pixels on the long side, which keeps the PDF a sensible size while staying sharp when printed.",
  },
  {
    question: "Why was my phone photo sideways in other tools?",
    answer:
      "Phones often save photos sideways and add a note saying which way is up. PDF ignores that note, so we read it and turn the image for you. If a picture still needs turning, use the rotate button on its card.",
  },
]

/** Everything that changes the output; a result made with another key is stale. */
function outputKey(list: Item[], opts: PageLayoutOptions, output: Output): string {
  return JSON.stringify({
    order: list.map((it) => [it.id, normalizeTurn(it.rotation)]),
    pageSize: opts.pageSize,
    orientation: opts.pageSize === "fit" ? null : opts.orientation,
    margin: opts.margin,
    output,
  })
}

function newId() {
  return Math.random().toString(36).slice(2, 10)
}

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

export default function ImageToPdfPage() {
  const { toast } = useToast()
  const [items, setItems] = useState<Item[]>([])
  const [pageSize, setPageSize] = useState<PageSizeOption>("a4")
  const [orientation, setOrientation] = useState<OrientationOption>("auto")
  const [margin, setMargin] = useState<MarginOption>("small")
  const [output, setOutput] = useState<Output>("single")
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const prepared = useRef(new Map<string, PreparedImage>())
  const decodeQueue = useRef(Promise.resolve())
  /** Items already sent through the decoder, so a broken preview can't loop. */
  const decoded = useRef(new Set<string>())
  /** Bumped to cancel: a run stops as soon as its id is no longer current. */
  const runRef = useRef(0)

  // Free object URLs and stop work when leaving the page.
  useEffect(
    () => () => {
      runRef.current++
      for (const it of itemsRef.current) if (it.preview) URL.revokeObjectURL(it.preview)
    },
    [],
  )

  const patch = useCallback((id: string, change: Partial<Item>) => {
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)))
  }, [])

  /** Build a preview through the image decoder (HEIC, or anything <img> refused). */
  const decodePreview = useCallback(
    (id: string, file: File) => {
      if (decoded.current.has(id)) {
        patch(id, { status: "error", error: "This image couldn't be read." })
        return
      }
      decoded.current.add(id)
      // One at a time: HEIC decoding is heavy.
      decodeQueue.current = decodeQueue.current.then(async () => {
        if (!itemsRef.current.some((p) => p.id === id)) return
        try {
          const { makePreview } = await import("@/lib/pdf-tools/prepare-image")
          const out = await makePreview(file)
          if (!itemsRef.current.some((p) => p.id === id)) {
            URL.revokeObjectURL(out.url)
            return
          }
          setItems((prev) =>
            prev.map((p) => {
              if (p.id !== id) return p
              if (p.preview) URL.revokeObjectURL(p.preview)
              return { ...p, preview: out.url, size: { width: out.width, height: out.height }, status: "ready" }
            }),
          )
        } catch (error) {
          patch(id, { status: "error", error: error instanceof Error ? error.message : "This image couldn't be read." })
        }
      })
    },
    [patch],
  )

  const addFiles = useCallback(
    (files: File[]) => {
      const accepted: Item[] = []
      let rejected = 0
      for (const file of files) {
        if ((!isImageFile(file) && !matchesAccept(file, IMAGE_ACCEPT)) || file.size > MAX_SIZE) {
          rejected++
          continue
        }
        const heic = isHeic(file)
        accepted.push({
          id: newId(),
          file,
          preview: heic ? null : URL.createObjectURL(file),
          size: null,
          rotation: 0,
          status: heic ? "loading" : "ready",
        })
      }
      const room = Math.max(0, MAX_FILES - itemsRef.current.length)
      const kept = accepted.slice(0, room)
      for (const it of accepted.slice(room)) if (it.preview) URL.revokeObjectURL(it.preview)
      if (accepted.length > room) {
        toast({ title: `Only ${MAX_FILES} images at a time`, description: `${accepted.length - room} were left out.` })
      }
      if (rejected) {
        toast({
          title: `${rejected} file${rejected === 1 ? "" : "s"} skipped`,
          description: `Only images up to ${formatBytes(MAX_SIZE)} can be added.`,
          variant: "destructive",
        })
      }
      if (!kept.length) return
      setItems((prev) => [...prev, ...kept])
      for (const it of kept) if (it.status === "loading") decodePreview(it.id, it.file)
    },
    [decodePreview, toast],
  )

  const remove = (id: string) => {
    prepared.current.delete(id)
    setItems((prev) => {
      const it = prev.find((p) => p.id === id)
      if (it?.preview) URL.revokeObjectURL(it.preview)
      return prev.filter((p) => p.id !== id)
    })
  }

  const clearAll = () => {
    runRef.current++
    for (const it of items) if (it.preview) URL.revokeObjectURL(it.preview)
    prepared.current.clear()
    setItems([])
    setResult(null)
    setRunning(false)
  }

  const rotate = (id: string) => setItems((prev) => prev.map((p) => (p.id === id ? { ...p, rotation: p.rotation + 90 } : p)))

  const sortByName = () => setItems((prev) => [...prev].sort((a, b) => nameCollator.compare(a.file.name, b.file.name)))

  const reorder = useReorder({
    items,
    onChange: setItems,
    describe: (it) => it.file.name,
    disabled: running,
    onFilesDropped: addFiles,
  })

  const opts: PageLayoutOptions = { pageSize, orientation, margin }
  const usable = items.filter((it) => it.status !== "error")
  const broken = items.length - usable.length
  const pendingPreviews = items.some((it) => it.status === "loading")
  const settingsKey = outputKey(usable, opts, output)
  const fresh = result && result.key === settingsKey ? result : null
  const totalInput = items.reduce((n, it) => n + it.file.size, 0)

  const build = async () => {
    if (running || !usable.length) return
    const list = usable
    const layout = { ...opts }
    const mode = output
    const runId = ++runRef.current
    setRunning(true)
    setResult(null)
    setProgress({ done: 0, total: list.length })
    const failed = new Set<string>()
    try {
      const [{ newPdf, appendImagePage, savePdf, pdfBlob }, { prepareImage, prepareImageReencoded }] = await Promise.all([
        import("@/lib/pdf-tools/pdf-build"),
        import("@/lib/pdf-tools/prepare-image"),
      ])
      const single = mode === "single" ? await newPdf(list.length === 1 ? baseName(list[0].file.name) : undefined) : null
      const files: { name: string; blob: Blob }[] = []
      let pages = 0
      for (let i = 0; i < list.length; i++) {
        if (runId !== runRef.current) return
        const it = list[i]
        try {
          const target = single ?? (await newPdf(baseName(it.file.name)))
          let prep = prepared.current.get(it.id)
          if (!prep) {
            prep = await prepareImage(it.file)
            prepared.current.set(it.id, prep)
          }
          try {
            await appendImagePage(target, prep, prep.baseTurn + normalizeTurn(it.rotation), layout)
          } catch {
            // pdf-lib rejects a few unusual JPEG/PNG variants; re-encode and retry once.
            prep = await prepareImageReencoded(it.file)
            prepared.current.set(it.id, prep)
            await appendImagePage(target, prep, prep.baseTurn + normalizeTurn(it.rotation), layout)
          }
          pages++
          if (!single) files.push({ name: withExtension(it.file.name, "pdf"), blob: pdfBlob(await savePdf(target)) })
        } catch (error) {
          console.error(error)
          failed.add(it.id)
          patch(it.id, { status: "error", error: "This image couldn't be added." })
        }
        setProgress({ done: i + 1, total: list.length })
        await new Promise((r) => setTimeout(r, 0))
      }
      if (runId !== runRef.current) return
      if (!pages) {
        toast({ title: "Couldn't create the PDF", description: "None of the images could be read.", variant: "destructive" })
        return
      }
      // Failed images are now marked as errors, so key the result on the rest.
      const finalKey = outputKey(
        list.filter((it) => !failed.has(it.id)),
        layout,
        mode,
      )
      if (single) {
        const blob = pdfBlob(await savePdf(single))
        setResult({ blob, pages, key: finalKey, name: list.length === 1 ? withExtension(list[0].file.name, "pdf") : "images.pdf" })
      } else if (files.length === 1) {
        setResult({ blob: files[0].blob, pages, key: finalKey, name: files[0].name })
      } else {
        const names = uniqueNames(files.map((f) => f.name))
        const zip = await zipFiles(files.map((f, i) => ({ name: names[i], data: f.blob })))
        setResult({ blob: zip, pages, key: finalKey, name: "images-pdf.zip" })
      }
      if (failed.size) {
        toast({
          title: `${failed.size} image${failed.size === 1 ? "" : "s"} left out`,
          description: "They couldn't be read. The rest are in your PDF.",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error(error)
      if (runId !== runRef.current) return
      toast({
        title: "Couldn't create the PDF",
        description: "Something went wrong while building the file. Try again.",
        variant: "destructive",
      })
    } finally {
      if (runId === runRef.current) setRunning(false)
    }
  }

  const buildLabel = output === "single" || usable.length === 1 ? "Create PDF" : `Create ${usable.length} PDFs`

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FilePlus2}
        title="Image to PDF"
        description="Turn photos, scans and screenshots into one PDF. Put the pages in order, rotate any that need it and pick a page size."
        category="Convert & PDF"
        iconColor="text-amber-600"
        iconBg="bg-amber-600/10 border-amber-600/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {items.length === 0 ? (
          <FileDropzone
            accept={IMAGE_ACCEPT}
            multiple
            acceptPaste
            onFiles={addFiles}
            title="Drop images to make a PDF"
            hint={`JPG, PNG, HEIC, WebP, GIF, BMP, AVIF, SVG · up to ${MAX_FILES} images`}
            icon={FilePlus2}
            hue={32}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{items.length}</span> image{items.length === 1 ? "" : "s"} ·{" "}
                  {formatBytes(totalInput)}
                </p>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={sortByName} disabled={running || items.length < 2}>
                    <ArrowDownAZ className="mr-1 h-3 w-3" />
                    Sort by name
                  </Button>
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearAll} disabled={running}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear all
                  </Button>
                </div>
              </div>

              {running ? (
                <ProgressPanel
                  label={`Adding image ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`}
                  done={progress.done}
                  total={progress.total}
                  onCancel={() => {
                    runRef.current++
                    setRunning(false)
                  }}
                />
              ) : null}

              {/* On small screens the grid scrolls in place so the settings below stay close. */}
              <div className="max-h-[65vh] overflow-y-auto p-0.5 lg:max-h-none lg:overflow-visible lg:p-0">
                <ul
                  className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4"
                  aria-label="Pages in order"
                  {...reorder.containerProps}
                >
                  {items.map((it, i) => (
                    <li
                      key={it.id}
                      {...reorder.itemProps(it.id)}
                      className={cn(
                        "group relative rounded-xl border border-border bg-card/40 p-2 transition-[opacity,border-color]",
                        !running && "cursor-grab active:cursor-grabbing",
                        "data-[dragging]:border-foreground/40 data-[dragging]:opacity-50",
                      )}
                    >
                      <div className="relative overflow-hidden rounded-lg bg-muted/50" style={{ aspectRatio: FRAME_ASPECT }}>
                        {it.status === "error" ? (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-3 text-center">
                            <AlertCircle className="h-4 w-4 text-destructive" />
                            <p className="text-[11px] leading-snug text-muted-foreground">{it.error}</p>
                          </div>
                        ) : (
                          <PagePreview
                            item={it}
                            opts={opts}
                            onSize={(size) => patch(it.id, { size })}
                            onBroken={() => decodePreview(it.id, it.file)}
                          />
                        )}
                        <span className="absolute left-1.5 top-1.5 rounded-md bg-background/90 px-1.5 py-0.5 font-mono text-[10px] tabular-nums shadow-sm">
                          {i + 1}
                        </span>
                        <GripVertical
                          className="absolute right-1.5 top-1.5 hidden h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 md:block"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-2 truncate px-0.5 text-xs" title={it.file.name}>
                        {it.file.name}
                      </p>
                      <div className="mt-1 flex items-center justify-between">
                        <div className="flex items-center">
                          <IconButton
                            label={`Move ${it.file.name} earlier`}
                            onClick={() => reorder.move(it.id, -1)}
                            disabled={running || i === 0}
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </IconButton>
                          <IconButton
                            label={`Move ${it.file.name} later`}
                            onClick={() => reorder.move(it.id, 1)}
                            disabled={running || i === items.length - 1}
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                        <div className="flex items-center">
                          <IconButton
                            label={`Rotate ${it.file.name} clockwise`}
                            onClick={() => rotate(it.id)}
                            disabled={running || it.status === "error"}
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </IconButton>
                          <IconButton label={`Remove ${it.file.name}`} onClick={() => remove(it.id)} disabled={running}>
                            <X className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="sr-only" aria-live="polite">
                {reorder.announcement}
              </p>

              <FileDropzone accept={IMAGE_ACCEPT} multiple acceptPaste compact onFiles={addFiles} title="" disabled={running} />
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <Segmented
                  label="Page size"
                  value={pageSize}
                  onChange={setPageSize}
                  options={[
                    { value: "fit", label: "Fit image" },
                    { value: "a4", label: "A4" },
                    { value: "letter", label: "US Letter" },
                  ]}
                />
                {pageSize !== "fit" ? (
                  <Segmented
                    label="Orientation"
                    value={orientation}
                    onChange={setOrientation}
                    size="sm"
                    options={[
                      { value: "auto", label: "Auto", hint: "Landscape for wide images, portrait for tall ones" },
                      { value: "portrait", label: "Portrait" },
                      { value: "landscape", label: "Landscape" },
                    ]}
                  />
                ) : null}
                <Segmented
                  label="Margin"
                  value={margin}
                  onChange={setMargin}
                  size="sm"
                  options={[
                    { value: "none", label: "None" },
                    { value: "small", label: "Small" },
                    { value: "large", label: "Large" },
                  ]}
                />
                <div className="space-y-1.5">
                  <Segmented
                    label="Output"
                    value={output}
                    onChange={setOutput}
                    size="sm"
                    options={[
                      { value: "single", label: "One PDF" },
                      { value: "each", label: "PDF per image" },
                    ]}
                  />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {output === "single"
                      ? "Every image becomes a page, in the order shown."
                      : "Each image becomes its own PDF, downloaded together as a zip."}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {fresh && !running ? (
                  <>
                    <Button className="h-11 w-full" onClick={() => downloadBlob(fresh.blob, fresh.name)}>
                      <Download className="mr-2 h-4 w-4" />
                      {fresh.name.endsWith(".zip") ? "Download .zip" : "Download PDF"}
                    </Button>
                    <p className="text-center text-[11px] text-muted-foreground">
                      {fresh.name} · {fresh.pages} page{fresh.pages === 1 ? "" : "s"} · {formatBytes(fresh.blob.size)}
                    </p>
                    <Button variant="outline" className="w-full text-xs" onClick={clearAll}>
                      Start over
                    </Button>
                  </>
                ) : (
                  <Button className="h-11 w-full" onClick={() => void build()} disabled={running || !usable.length}>
                    {running ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Adding {Math.min(progress.done + 1, progress.total)} of {progress.total}
                      </>
                    ) : result ? (
                      <>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Update PDF with changes
                      </>
                    ) : (
                      <>
                        {buildLabel}
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                )}
                {broken > 0 && !running ? (
                  <p className="text-center text-[11px] text-destructive">
                    {broken} image{broken === 1 ? "" : "s"} can&apos;t be read and will be left out.
                  </p>
                ) : pendingPreviews && !running ? (
                  <p className="text-center text-[11px] text-muted-foreground">Preparing previews of HEIC photos…</p>
                ) : null}
              </div>
            </aside>
          </div>
        )}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add images", body: "Drop, browse or paste. iPhone HEIC photos and screenshots work too." },
            { title: "Arrange the pages", body: "Drag to reorder, rotate any that are sideways, and choose a page size and margin." },
            { title: "Download the PDF", body: "Everything is built in your browser. Nothing is uploaded." },
          ]}
        />
        <RelatedTools
          className="pt-2"
          title="More converters"
          slugs={["merge-pdf", "pdf-to-image", "image-converter", "split-pdf", "word-to-pdf", "pdf-to-word"]}
        />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7 text-muted-foreground hover:text-foreground"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </Button>
  )
}

/** The image placed on its page exactly as it will be in the PDF. */
function PagePreview({
  item,
  opts,
  onSize,
  onBroken,
}: {
  item: Item
  opts: PageLayoutOptions
  onSize: (size: { width: number; height: number }) => void
  onBroken: () => void
}) {
  const size = item.size ?? { width: 3, height: 4 }
  const layout = layoutImage(size, item.rotation, opts)
  const page = fitInFrame(layout.pageWidth / layout.pageHeight, FRAME_ASPECT, 0.88)
  const { box } = layout
  const sideways = normalizeTurn(item.rotation) % 180 !== 0
  const boxAspect = box.width / box.height

  return (
    <div
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[3px] bg-white shadow-sm ring-1 ring-black/5 transition-[width,height] duration-200 ease-out motion-reduce:transition-none dark:ring-white/10"
      style={{ width: `${page.width * 100}%`, height: `${page.height * 100}%` }}
    >
      <div
        className="absolute"
        style={{
          left: `${(box.x / layout.pageWidth) * 100}%`,
          top: `${((layout.pageHeight - box.y - box.height) / layout.pageHeight) * 100}%`,
          width: `${(box.width / layout.pageWidth) * 100}%`,
          height: `${(box.height / layout.pageHeight) * 100}%`,
        }}
      >
        {item.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.preview}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
            onLoad={(e) => {
              const img = e.currentTarget
              if (!item.size && img.naturalWidth) onSize({ width: img.naturalWidth, height: img.naturalHeight })
              // SVGs without a size report 0 here; give them a square.
              else if (!item.size) onSize({ width: 1024, height: 1024 })
            }}
            onError={onBroken}
            className="absolute left-1/2 top-1/2 max-w-none select-none object-fill transition-transform duration-200 ease-out motion-reduce:transition-none"
            style={{
              width: sideways ? `${100 / boxAspect}%` : "100%",
              height: sideways ? `${100 * boxAspect}%` : "100%",
              transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
            }}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center bg-muted">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </span>
        )}
      </div>
    </div>
  )
}
