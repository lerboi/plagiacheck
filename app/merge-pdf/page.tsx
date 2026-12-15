"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownAZ,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Combine,
  Download,
  FileText,
  GripVertical,
  Loader2,
  Lock,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone } from "@/components/files/FileDropzone"
import { Nav } from "@/components/nav"
import { InlineUnlock } from "@/components/pdf-tools/InlineUnlock"
import { PdfThumb } from "@/components/pdf-tools/PdfThumb"
import { ProgressPanel } from "@/components/pdf-tools/ProgressPanel"
import { useReorder } from "@/components/pdf-tools/use-reorder"
import { isPdfFile } from "@/components/pdf-tools/use-single-pdf"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob } from "@/lib/files/download"
import { formatBytes } from "@/lib/files/format"
import { parsePageRange } from "@/lib/files/pdf"
import { cn } from "@/lib/utils"

interface Item {
  id: string
  file: File
  status: "opening" | "ready" | "locked" | "error"
  doc: PDFDocumentProxy | null
  pages: number
  /** Optional page range typed by the user; empty means every page. */
  range: string
  /** Opened with a password: pdf-lib can't copy it, so pages go in as pictures. */
  needsPassword: boolean
  /** Has an /Encrypt entry (often edit restrictions only); copying will likely fall back to pictures. */
  restricted: boolean
  wrongPassword?: boolean
  unlocking?: boolean
  error?: string
}

interface Result {
  blob: Blob
  pages: number
  key: string
  /** Files whose pages went in as pictures. */
  pictured: string[]
}

const MAX_FILES = 50
const MAX_SIZE = 100 * 1024 * 1024
/** Pages from protected files are drawn at 144 DPI. */
const PICTURE_SCALE = 2

const FAQ_ITEMS = [
  {
    question: "Are my PDFs uploaded?",
    answer:
      "No. The files are combined inside your browser, so contracts, transcripts and other private documents never leave your device.",
  },
  {
    question: "How do I change the order?",
    answer:
      "Drag files up or down the list, or use the arrow buttons next to each one, which also work with the keyboard. Sort by name puts files like chapter-2 before chapter-10. Files are joined from top to bottom.",
  },
  {
    question: "Can I merge only some pages of a file?",
    answer:
      "Yes. Type the pages you want in the Pages box under a file, for example 1-3, 7 or 5- for page 5 to the end. Leave it empty to include every page.",
  },
  {
    question: "Does merging keep links and selectable text?",
    answer:
      "Yes. Pages are copied as they are, so text stays selectable and searchable, and images keep their quality. Bookmarks and form fields from the original files are not carried over.",
  },
  {
    question: "What happens with password-protected PDFs?",
    answer:
      "Unlock the file with its password, which is only used in your browser. Protected PDFs can't be copied page by page, so their pages are added as high-resolution pictures instead: they look the same and print well, but their text can't be selected. The same applies to PDFs that are locked against editing.",
  },
  {
    question: "Is there a limit?",
    answer: `Up to ${MAX_FILES} files at a time, ${formatBytes(MAX_SIZE)} each. Very large merges can take a little while on phones because everything happens on your device.`,
  },
]

function newId() {
  return Math.random().toString(36).slice(2, 10)
}

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

/** Pages picked from an item, or null when its range text is invalid. */
function pickedPages(it: Item): number[] | null {
  if (it.status !== "ready") return null
  return parsePageRange(it.range, it.pages)
}

export default function MergePdfPage() {
  const { toast } = useToast()
  const [items, setItems] = useState<Item[]>([])
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, label: "" })
  const [result, setResult] = useState<Result | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const openQueue = useRef(Promise.resolve())
  /** Bumped to cancel: a run stops as soon as its id is no longer current. */
  const runRef = useRef(0)

  // Close every pdf.js document when leaving the page.
  useEffect(
    () => () => {
      runRef.current++
      for (const it of itemsRef.current) void it.doc?.destroy()
    },
    [],
  )

  const patch = useCallback((id: string, change: Partial<Item>) => {
    setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)))
  }, [])

  const openItem = useCallback(
    async (id: string, file: File, password?: string) => {
      const [{ openPdf, PdfPasswordError }, { looksEncrypted }] = await Promise.all([
        import("@/lib/files/pdf"),
        import("@/lib/pdf-tools/sniff"),
      ])
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const doc = await openPdf(bytes, password)
        if (!itemsRef.current.some((p) => p.id === id)) {
          void doc.destroy()
          return
        }
        patch(id, {
          status: "ready",
          doc,
          pages: doc.numPages,
          needsPassword: !!password,
          restricted: looksEncrypted(bytes),
          wrongPassword: false,
          unlocking: false,
          error: undefined,
        })
      } catch (error) {
        if (error instanceof PdfPasswordError) patch(id, { status: "locked", wrongPassword: error.incorrect, unlocking: false })
        else patch(id, { status: "error", error: error instanceof Error ? error.message : "This file couldn't be opened." })
      }
    },
    [patch],
  )

  const addFiles = useCallback(
    (files: File[]) => {
      const accepted: Item[] = []
      let rejected = 0
      for (const file of files) {
        if (!isPdfFile(file) || file.size > MAX_SIZE) {
          rejected++
          continue
        }
        accepted.push({ id: newId(), file, status: "opening", doc: null, pages: 0, range: "", needsPassword: false, restricted: false })
      }
      const room = Math.max(0, MAX_FILES - itemsRef.current.length)
      const kept = accepted.slice(0, room)
      if (accepted.length > room)
        toast({ title: `Only ${MAX_FILES} files at a time`, description: `${accepted.length - room} were left out.` })
      if (rejected) {
        toast({
          title: `${rejected} file${rejected === 1 ? "" : "s"} skipped`,
          description: `Only PDF files up to ${formatBytes(MAX_SIZE)} can be merged.`,
          variant: "destructive",
        })
      }
      if (!kept.length) return
      setItems((prev) => [...prev, ...kept])
      // Open one after another so a big batch doesn't swamp the browser.
      for (const it of kept) openQueue.current = openQueue.current.then(() => openItem(it.id, it.file))
    },
    [openItem, toast],
  )

  const unlock = (it: Item, password: string) => {
    patch(it.id, { unlocking: true })
    void openItem(it.id, it.file, password)
  }

  const remove = (id: string) => {
    setItems((prev) => {
      const it = prev.find((p) => p.id === id)
      void it?.doc?.destroy()
      return prev.filter((p) => p.id !== id)
    })
  }

  const clearAll = () => {
    runRef.current++
    for (const it of items) void it.doc?.destroy()
    setItems([])
    setResult(null)
    setRunning(false)
  }

  const sortByName = () => setItems((prev) => [...prev].sort((a, b) => nameCollator.compare(a.file.name, b.file.name)))

  const reorder = useReorder({
    items,
    onChange: setItems,
    describe: (it) => it.file.name,
    disabled: running,
    onFilesDropped: addFiles,
  })

  const plan = items.map((it) => ({ item: it, pages: pickedPages(it) }))
  const totalPages = plan.reduce((n, p) => n + (p.pages?.length ?? 0), 0)
  const opening = items.filter((it) => it.status === "opening").length
  const locked = items.filter((it) => it.status === "locked")
  const broken = items.filter((it) => it.status === "error")
  const badRange = plan.find((p) => p.item.status === "ready" && !p.pages)
  const pictured = items.filter((it) => it.status === "ready" && (it.needsPassword || it.restricted))
  const settingsKey = JSON.stringify(plan.map((p) => [p.item.id, p.pages]))
  const fresh = result && result.key === settingsKey ? result : null
  const totalBytes = items.reduce((n, it) => n + it.file.size, 0)

  const blocker = opening
    ? "Opening files…"
    : locked.length
      ? `Unlock or remove ${locked.length} protected file${locked.length === 1 ? "" : "s"} first.`
      : broken.length
        ? `Remove ${broken.length === 1 ? "the file" : "files"} that couldn't be opened.`
        : badRange
          ? `Check the page numbers for ${badRange.item.file.name}.`
          : items.length < 2
            ? "Add at least one more PDF to merge."
            : !totalPages
              ? "No pages selected."
              : null

  const merge = async () => {
    if (running || blocker) return
    const steps = plan.map((p) => ({ item: p.item, pages: p.pages! }))
    const key = settingsKey
    const runId = ++runRef.current
    setRunning(true)
    setResult(null)
    setProgress({ done: 0, total: totalPages, label: "Starting…" })
    try {
      const [{ newPdf, openForCopy, appendPages, appendPictureOfPage, savePdf, pdfBlob }, { pagePicture }] = await Promise.all([
        import("@/lib/pdf-tools/pdf-build"),
        import("@/lib/pdf-tools/raster"),
      ])
      const out = await newPdf()
      const asPictures: string[] = []
      let done = 0
      for (let s = 0; s < steps.length; s++) {
        if (runId !== runRef.current) return
        const { item, pages } = steps[s]
        const name = item.file.name
        setProgress({ done, total: totalPages, label: `Adding ${name} (${s + 1} of ${steps.length})` })
        await new Promise((r) => setTimeout(r, 0))
        // A file opened with a password can't be copied, so don't spend time parsing it.
        const src = item.needsPassword ? null : await openForCopy(await item.file.arrayBuffer())
        if (src?.ok) {
          await appendPages(
            out,
            src.doc,
            pages.map((n) => ({ index: n - 1 })),
          )
          done += pages.length
          continue
        }
        if (!item.doc) throw new Error(`${name} is not open.`)
        asPictures.push(name)
        for (let i = 0; i < pages.length; i++) {
          if (runId !== runRef.current) return
          setProgress({ done, total: totalPages, label: `Drawing page ${i + 1} of ${pages.length} from ${name}` })
          const page = await item.doc.getPage(pages[i])
          const picture = await pagePicture(page, PICTURE_SCALE)
          page.cleanup()
          await appendPictureOfPage(out, picture, picture.size)
          done++
          await new Promise((r) => setTimeout(r, 0))
        }
      }
      if (runId !== runRef.current) return
      setProgress({ done, total: totalPages, label: "Saving merged.pdf" })
      await new Promise((r) => setTimeout(r, 0))
      const blob = pdfBlob(await savePdf(out))
      if (runId !== runRef.current) return
      setResult({ blob, pages: done, key, pictured: asPictures })
    } catch (error) {
      console.error(error)
      if (runId !== runRef.current) return
      toast({
        title: "Merge failed",
        description: "One of the files couldn't be read. Try removing it and merging again.",
        variant: "destructive",
      })
    } finally {
      if (runId === runRef.current) setRunning(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Combine}
        title="Merge PDF"
        description="Combine several PDFs into one file. Put them in order, choose pages if you only need part of a file, and download the result."
        category="Convert & PDF"
        iconColor="text-rose-600"
        iconBg="bg-rose-600/10 border-rose-600/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {items.length === 0 ? (
          <FileDropzone
            accept=".pdf,application/pdf"
            multiple
            onFiles={addFiles}
            title="Drop PDFs to merge"
            hint={`Two or more PDFs · up to ${MAX_FILES} files, ${formatBytes(MAX_SIZE)} each`}
            icon={Combine}
            hue={347}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{items.length}</span> file{items.length === 1 ? "" : "s"} ·{" "}
                  {formatBytes(totalBytes)}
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
                  label={progress.label}
                  done={progress.done}
                  total={progress.total}
                  onCancel={() => {
                    runRef.current++
                    setRunning(false)
                  }}
                />
              ) : null}

              {fresh && fresh.pictured.length > 0 && !running ? (
                <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Pages from {fresh.pictured.length === 1 ? fresh.pictured[0] : `${fresh.pictured.length} files`} were added as
                      pictures.
                    </span>{" "}
                    Protected or damaged PDFs can&apos;t be copied page by page, so their text isn&apos;t selectable in the merged file.
                  </p>
                </div>
              ) : null}

              <ul
                className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/40"
                aria-label="Files in merge order"
                {...reorder.containerProps}
              >
                {items.map((it, i) => {
                  const pages = pickedPages(it)
                  return (
                    <li
                      key={it.id}
                      {...reorder.itemProps(it.id)}
                      className={cn(
                        "flex items-start gap-3 px-3 py-3 transition-colors data-[dragging]:bg-muted/70 data-[dragging]:opacity-60",
                        !running && "cursor-grab active:cursor-grabbing",
                      )}
                    >
                      <GripVertical className="mt-4 hidden h-4 w-4 shrink-0 text-muted-foreground/60 sm:block" aria-hidden="true" />
                      <div className="w-11 shrink-0">
                        {it.doc ? (
                          <PdfThumb doc={it.doc} pageNumber={pages?.[0] ?? 1} renderWidth={64} fill={1} />
                        ) : (
                          <span className="flex aspect-[3/4] w-full items-center justify-center rounded-[3px] border border-border bg-background">
                            {it.status === "opening" ? (
                              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            ) : it.status === "locked" ? (
                              <Lock className="h-4 w-4 text-muted-foreground" />
                            ) : it.status === "error" ? (
                              <AlertCircle className="h-4 w-4 text-destructive" />
                            ) : (
                              <FileText className="h-4 w-4 text-muted-foreground" />
                            )}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium" title={it.file.name}>
                              {it.file.name}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                              {it.status === "ready" ? (
                                <span>
                                  {it.pages} page{it.pages === 1 ? "" : "s"}
                                </span>
                              ) : it.status === "opening" ? (
                                <span>Opening…</span>
                              ) : it.status === "locked" ? (
                                <span>Password needed</span>
                              ) : (
                                <span className="text-destructive">Couldn&apos;t open</span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{formatBytes(it.file.size)}</span>
                              {it.status === "ready" && (it.needsPassword || it.restricted) ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"
                                    title="Pages are added as pictures"
                                  >
                                    <Lock className="h-3 w-3" />
                                    Protected
                                  </span>
                                </>
                              ) : null}
                            </p>
                          </div>
                          <div className="-mr-1 flex shrink-0 items-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground"
                              onClick={() => reorder.move(it.id, -1)}
                              disabled={running || i === 0}
                              aria-label={`Move ${it.file.name} up`}
                              title="Move up"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground"
                              onClick={() => reorder.move(it.id, 1)}
                              disabled={running || i === items.length - 1}
                              aria-label={`Move ${it.file.name} down`}
                              title="Move down"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground"
                              onClick={() => remove(it.id)}
                              disabled={running}
                              aria-label={`Remove ${it.file.name}`}
                              title="Remove"
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        {it.status === "ready" ? (
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <label htmlFor={`range-${it.id}`} className="text-[11px] font-medium text-muted-foreground">
                              Pages
                            </label>
                            <Input
                              id={`range-${it.id}`}
                              value={it.range}
                              onChange={(e) => patch(it.id, { range: e.target.value })}
                              placeholder={it.pages > 1 ? `All (1-${it.pages})` : "All"}
                              className={cn(
                                "h-7 w-36 font-mono text-xs md:text-xs",
                                !pages && "border-destructive focus-visible:ring-destructive",
                              )}
                              aria-invalid={!pages || undefined}
                              aria-describedby={`range-${it.id}-hint`}
                              disabled={running}
                              autoComplete="off"
                              spellCheck={false}
                            />
                            <span
                              id={`range-${it.id}-hint`}
                              className={cn("text-[11px]", pages ? "text-muted-foreground" : "text-destructive")}
                            >
                              {pages
                                ? pages.length === it.pages
                                  ? "every page"
                                  : `${pages.length} of ${it.pages}`
                                : `Use pages 1-${it.pages}, like 1-3, 7`}
                            </span>
                          </div>
                        ) : null}

                        {it.status === "locked" ? (
                          <InlineUnlock
                            className="mt-2"
                            fileName={it.file.name}
                            incorrect={it.wrongPassword}
                            busy={it.unlocking}
                            onSubmit={(pw) => unlock(it, pw)}
                          />
                        ) : null}

                        {it.status === "error" ? (
                          <p className="mt-1.5 flex items-center gap-1 text-xs text-destructive">
                            <AlertCircle className="h-3 w-3 shrink-0" />
                            {it.error}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
              <p className="sr-only" aria-live="polite">
                {reorder.announcement}
              </p>

              <FileDropzone accept=".pdf,application/pdf" multiple compact onFiles={addFiles} title="" disabled={running} />
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="text-xs font-medium text-muted-foreground">Merged file</div>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Files</dt>
                    <dd className="font-mono tabular-nums">{items.filter((it) => it.status === "ready").length}</dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-muted-foreground">Pages</dt>
                    <dd className="font-mono tabular-nums">{totalPages}</dd>
                  </div>
                </dl>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Files are joined from top to bottom. Drag to reorder, and type page numbers under a file to include only part of it.
                </p>
                {pictured.length ? (
                  <p className="flex gap-1.5 rounded-lg bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      {pictured.length === 1 ? "1 file is" : `${pictured.length} files are`} protected. Their pages will be added as
                      pictures, so their text won&apos;t be selectable.
                    </span>
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                {fresh && !running ? (
                  <>
                    <Button className="h-11 w-full" onClick={() => downloadBlob(fresh.blob, "merged.pdf")}>
                      <Download className="mr-2 h-4 w-4" />
                      Download merged.pdf
                    </Button>
                    <p className="text-center text-[11px] text-muted-foreground">
                      {fresh.pages} page{fresh.pages === 1 ? "" : "s"} · {formatBytes(fresh.blob.size)}
                    </p>
                    <Button variant="outline" className="w-full text-xs" onClick={clearAll}>
                      Start over
                    </Button>
                  </>
                ) : (
                  <>
                    <Button className="h-11 w-full" onClick={() => void merge()} disabled={running || !!blocker}>
                      {running ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Merging…
                        </>
                      ) : result ? (
                        <>
                          <RotateCcw className="mr-2 h-4 w-4" />
                          Merge again with changes
                        </>
                      ) : (
                        <>
                          Merge {items.length > 1 ? `${items.length} PDFs` : "PDFs"}
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>
                    {blocker && !running ? <p className="text-center text-[11px] text-muted-foreground">{blocker}</p> : null}
                  </>
                )}
              </div>
            </aside>
          </div>
        )}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add PDFs", body: "Drop in two or more files. Protected PDFs can be unlocked with their password." },
            { title: "Set the order", body: "Drag files into place and pick page ranges if you only need part of a file." },
            { title: "Download", body: "Get one merged PDF, built in your browser. Nothing is uploaded." },
          ]}
        />
        <RelatedTools
          className="pt-2"
          title="More PDF tools"
          slugs={["split-pdf", "image-to-pdf", "pdf-to-image", "word-to-pdf", "pdf-to-word", "image-converter"]}
        />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
