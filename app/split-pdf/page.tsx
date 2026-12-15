"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { AlertTriangle, ArrowRight, Check, Download, Loader2, Lock, RotateCcw, RotateCw, Scissors, Trash2, Undo2 } from "lucide-react"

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
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob, zipFiles } from "@/lib/files/download"
import { baseName, formatBytes, uniqueNames } from "@/lib/files/format"
import { normalizeTurn } from "@/lib/pdf-tools/layout"
import type { OpenForCopy } from "@/lib/pdf-tools/pdf-build"
import { compressRanges, parseRangeGroups, planSplit, type SplitMode, type SplitPart } from "@/lib/pdf-tools/ranges"
import { cn } from "@/lib/utils"

interface PageState {
  /** Running clockwise total (0, 90 ... 450) so turns animate forwards. */
  rotation: number
  removed: boolean
}

interface OutFile {
  name: string
  pages: number
  blob: Blob
}

interface Result {
  files: OutFile[]
  key: string
  /** Why pages were saved as pictures, if they were. */
  pictured: "encrypted" | "unreadable" | null
}

const MAX_SIZE = 100 * 1024 * 1024
const PICTURE_SCALE = 2

const MODES: { value: SplitMode; label: string; help: string }[] = [
  { value: "extract", label: "Extract", help: "Save the selected pages as one new PDF, in page order." },
  { value: "single", label: "Each page", help: "Save every page as its own PDF, downloaded together as a zip." },
  { value: "every", label: "Every N", help: "Cut the document into files with the same number of pages." },
  { value: "ranges", label: "Ranges", help: "Make one PDF for each range you type, such as chapters." },
]

const PART_STYLES = [
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
]

const FAQ_ITEMS = [
  {
    question: "Is my PDF uploaded?",
    answer: "No. Pages are copied into new files inside your browser, so confidential documents never leave your device.",
  },
  {
    question: "What are the different split modes?",
    answer:
      "Extract saves the pages you select as one PDF. Each page makes a separate PDF for every page. Every N cuts the document into equal parts, for example every 10 pages. Ranges makes one PDF per range you type, so 1-3, 4-8, 9- gives three files, the last one running to the end.",
  },
  {
    question: "Can I rotate or delete pages?",
    answer:
      "Yes. Use the buttons under each page to turn it a quarter turn clockwise or remove it. Removed pages are left out of every file and can be restored with one click. To save the whole document with your changes, choose Extract with all pages selected.",
  },
  {
    question: "Do the new files keep text and quality?",
    answer:
      "Yes. Pages are copied as they are, not re-rendered, so text stays selectable, links keep working and images keep their full quality. The page numbers in file names refer to the original document.",
  },
  {
    question: "What about password-protected PDFs?",
    answer:
      "Enter the password to open the file; it's only used in your browser. Protected PDFs can't be copied page by page, so their pages are saved as high-resolution pictures instead. They look and print the same, but the text can't be selected.",
  },
  {
    question: "Is there a size limit?",
    answer: `PDFs up to ${formatBytes(MAX_SIZE)}. Long documents are fine: page previews load as you scroll.`,
  },
]

export default function SplitPdfPage() {
  const { toast } = useToast()
  const [pages, setPages] = useState<PageState[]>([])
  const [mode, setMode] = useState<SplitMode>("extract")
  const [everyText, setEveryText] = useState("2")
  const [rangesText, setRangesText] = useState("")
  const [running, setRunning] = useState(false)
  const [zipping, setZipping] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, label: "" })
  const [result, setResult] = useState<Result | null>(null)
  /** Bumped to cancel: a run stops as soon as its id is no longer current. */
  const runRef = useRef(0)
  const sourceRef = useRef<{ doc: PDFDocumentProxy; promise: Promise<OpenForCopy> } | null>(null)
  const sel = usePageSelection()

  const pdf = useSinglePdf({
    maxSize: MAX_SIZE,
    wrongTypeHint: "Choose a .pdf file. To combine files, use Merge PDF.",
    onOpened: (doc) => {
      sourceRef.current = null
      setResult(null)
      setPages(Array.from({ length: doc.numPages }, () => ({ rotation: 0, removed: false })))
      sel.reset(doc.numPages, "all")
      setRangesText(doc.numPages > 1 ? `1-${Math.ceil(doc.numPages / 2)}, ${Math.ceil(doc.numPages / 2) + 1}-` : "1")
    },
  })
  const { doc, file } = pdf

  useEffect(
    () => () => {
      runRef.current++
      sourceRef.current = null
    },
    [],
  )

  const numPages = doc?.numPages ?? 0
  const base = file ? baseName(file.name) || "document" : "document"
  const kept = useMemo(() => pages.flatMap((p, i) => (p.removed ? [] : [i + 1])), [pages])
  const everyN = parseInt(everyText, 10)
  const groups = useMemo(() => (rangesText.trim() ? parseRangeGroups(rangesText, numPages) : null), [rangesText, numPages])
  const parts: SplitPart[] = useMemo(
    () => planSplit(mode, { base, kept, selected: sel.selected, everyN, groups }),
    [mode, base, kept, sel.selected, everyN, groups],
  )
  const partOf = useMemo(() => {
    const map = new Map<number, number>()
    parts.forEach((p, i) =>
      p.pages.forEach((n) => {
        if (!map.has(n)) map.set(n, i)
      }),
    )
    return map
  }, [parts])
  const changed = pages.some((p) => p.removed || normalizeTurn(p.rotation) !== 0)
  const settingsKey = JSON.stringify(parts.map((p) => [p.name, p.pages.map((n) => [n, normalizeTurn(pages[n - 1]?.rotation ?? 0)])]))
  const fresh = result && result.key === settingsKey ? result : null
  const unitTotal = parts.reduce((n, p) => n + p.pages.length, 0)

  const blocker = !kept.length
    ? "Every page is removed. Restore some to continue."
    : mode === "extract" && sel.invalid
      ? "Fix the page numbers first."
      : mode === "extract" && !parts.length
        ? "Select the pages to extract."
        : mode === "every" && !(everyN >= 1)
          ? "Enter how many pages go in each file."
          : mode === "ranges" && !groups
            ? "Type ranges like 1-3, 4-8, 9-."
            : !parts.length
              ? "None of those pages are left to save."
              : null

  const closeFile = () => {
    runRef.current++
    setRunning(false)
    setResult(null)
    setPages([])
    sourceRef.current = null
    pdf.reset()
  }

  const rotatePage = (n: number) => setPages((prev) => prev.map((p, i) => (i === n - 1 ? { ...p, rotation: p.rotation + 90 } : p)))
  const toggleRemoved = (n: number) => setPages((prev) => prev.map((p, i) => (i === n - 1 ? { ...p, removed: !p.removed } : p)))
  const rotateAll = () => setPages((prev) => prev.map((p) => (p.removed ? p : { ...p, rotation: p.rotation + 90 })))
  // Round rotations up to a full turn so they spin forward back to upright.
  const resetPages = () => setPages((prev) => prev.map((p) => ({ rotation: Math.ceil(p.rotation / 360) * 360, removed: false })))

  const run = async () => {
    const current = pdf.docRef.current
    if (!current || !file || running || blocker) return
    const plan = parts
    const turns = pages.map((p) => normalizeTurn(p.rotation))
    const key = settingsKey
    const runId = ++runRef.current
    setRunning(true)
    setResult(null)
    setProgress({ done: 0, total: unitTotal, label: "Reading the PDF" })
    const stillOpen = () => runId === runRef.current
    try {
      const [{ newPdf, openForCopy, appendPages, appendPictureOfPage, savePdf, pdfBlob }, { pagePicture }] = await Promise.all([
        import("@/lib/pdf-tools/pdf-build"),
        import("@/lib/pdf-tools/raster"),
      ])
      if (sourceRef.current?.doc !== current) {
        sourceRef.current = {
          doc: current,
          promise: file
            .arrayBuffer()
            .then((buf) => openForCopy(buf))
            .catch((): OpenForCopy => ({ ok: false, reason: "unreadable" })),
        }
      }
      const src = await sourceRef.current.promise
      if (!stillOpen()) return
      const files: OutFile[] = []
      let done = 0
      for (let i = 0; i < plan.length; i++) {
        if (!stillOpen()) return
        const part = plan[i]
        setProgress({ done, total: unitTotal, label: plan.length === 1 ? "Building your PDF" : `Making file ${i + 1} of ${plan.length}` })
        const out = await newPdf()
        if (src.ok) {
          await appendPages(
            out,
            src.doc,
            part.pages.map((n) => ({ index: n - 1, rotate: turns[n - 1] })),
          )
          done += part.pages.length
        } else {
          for (const n of part.pages) {
            if (!stillOpen()) return
            const page = await current.getPage(n)
            const picture = await pagePicture(page, PICTURE_SCALE)
            page.cleanup()
            await appendPictureOfPage(out, picture, picture.size, turns[n - 1])
            done++
            setProgress({ done, total: unitTotal, label: `Drawing page ${n}` })
            await new Promise((r) => setTimeout(r, 0))
          }
        }
        files.push({ name: part.name, pages: part.pages.length, blob: pdfBlob(await savePdf(out)) })
        setProgress((p) => ({ ...p, done }))
        await new Promise((r) => setTimeout(r, 0))
      }
      if (!stillOpen()) return
      const names = uniqueNames(files.map((f) => f.name))
      setResult({ files: files.map((f, i) => ({ ...f, name: names[i] })), key, pictured: src.ok ? null : src.reason })
    } catch (error) {
      console.error(error)
      if (runId === runRef.current) {
        toast({
          title: "Couldn't split this PDF",
          description: "Something went wrong while building the files. Try again.",
          variant: "destructive",
        })
      }
    } finally {
      if (runId === runRef.current) setRunning(false)
    }
  }

  const downloadAll = async () => {
    if (!fresh) return
    if (fresh.files.length === 1) {
      downloadBlob(fresh.files[0].blob, fresh.files[0].name)
      return
    }
    setZipping(true)
    try {
      const zip = await zipFiles(fresh.files.map((f) => ({ name: f.name, data: f.blob })))
      downloadBlob(zip, `${base}-split.zip`)
    } catch {
      toast({ title: "Couldn't build the zip", description: "Save the files one by one from the list instead.", variant: "destructive" })
    } finally {
      setZipping(false)
    }
  }

  const modeMeta = MODES.find((m) => m.value === mode)!
  const actionLabel =
    mode === "extract"
      ? unitTotal
        ? `Extract ${unitTotal} page${unitTotal === 1 ? "" : "s"}`
        : "Extract pages"
      : parts.length
        ? `Split into ${parts.length} file${parts.length === 1 ? "" : "s"}`
        : "Split PDF"

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Scissors}
        title="Split PDF"
        description="Pull pages out of a PDF or split it into several files. Rotate or remove pages first if you need to."
        category="Convert & PDF"
        iconColor="text-pink-600"
        iconBg="bg-pink-600/10 border-pink-600/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {pdf.phase === "idle" ? (
          <FileDropzone
            accept=".pdf,application/pdf"
            onFiles={pdf.onFiles}
            title="Drop a PDF to split"
            hint={`One PDF up to ${formatBytes(MAX_SIZE)} · password-protected files supported`}
            icon={Scissors}
            hue={333}
          />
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

        {pdf.phase === "ready" && doc && file && pages.length === numPages ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <FileBar file={file} pages={numPages} locked={pdf.encrypted} onClose={closeFile} disabled={running} />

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

              {mode === "extract" ? (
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
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {kept.length === numPages ? (
                    <>
                      All <span className="font-medium text-foreground">{numPages}</span> pages kept
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-foreground">{kept.length}</span> of {numPages} pages kept
                    </>
                  )}
                </p>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={rotateAll} disabled={running}>
                    <RotateCw className="mr-1 h-3 w-3" />
                    Rotate all
                  </Button>
                  {changed ? (
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={resetPages} disabled={running}>
                      <Undo2 className="mr-1 h-3 w-3" />
                      Undo changes
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* On small screens the grid scrolls in place so the settings below stay close. */}
              <div className="max-h-[65vh] overflow-y-auto p-0.5 lg:max-h-none lg:overflow-visible lg:p-0">
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5" aria-label="Pages">
                  {pages.map((p, i) => (
                    <SplitTile
                      key={i + 1}
                      doc={doc}
                      n={i + 1}
                      page={p}
                      mode={mode}
                      selected={sel.selected.has(i + 1)}
                      part={partOf.get(i + 1)}
                      disabled={running}
                      onToggle={(extend) => sel.toggle(i + 1, extend)}
                      onRotate={() => rotatePage(i + 1)}
                      onRemove={() => toggleRemoved(i + 1)}
                    />
                  ))}
                </ul>
              </div>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1.5">
                  <Segmented label="Split mode" value={mode} onChange={setMode} options={MODES} />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{modeMeta.help}</p>
                </div>

                {mode === "every" ? (
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-muted-foreground">Pages per file</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Math.max(1, kept.length)}
                      value={everyText}
                      onChange={(e) => setEveryText(e.target.value.replace(/[^\d]/g, ""))}
                      className={cn("h-8 w-24 font-mono text-sm", !(everyN >= 1) && "border-destructive")}
                      aria-invalid={!(everyN >= 1) || undefined}
                      disabled={running}
                    />
                  </label>
                ) : null}

                {mode === "ranges" ? (
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-muted-foreground">Ranges</span>
                    <Input
                      value={rangesText}
                      onChange={(e) => setRangesText(e.target.value)}
                      placeholder="1-3, 4-8, 9-"
                      className={cn("h-8 font-mono text-sm", rangesText.trim() && !groups && "border-destructive")}
                      aria-invalid={(rangesText.trim() !== "" && !groups) || undefined}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={running}
                    />
                    <span className={cn("block text-[11px]", rangesText.trim() && !groups ? "text-destructive" : "text-muted-foreground")}>
                      {rangesText.trim() && !groups
                        ? `Use pages 1-${numPages}, separated by commas.`
                        : "Each comma starts a new file. 9- means page 9 to the end."}
                    </span>
                  </label>
                ) : null}

                {parts.length > 0 && !blocker ? (
                  <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
                    {mode === "extract" ? (
                      <>
                        One PDF with pages <span className="font-mono text-foreground/80">{compressRanges(parts[0].pages)}</span>
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-foreground">{parts.length}</span> PDF{parts.length === 1 ? "" : "s"}
                        {parts.length <= 6 ? (
                          <>
                            : <span className="font-mono text-foreground/80">{parts.map((p) => compressRanges(p.pages)).join(" | ")}</span>
                          </>
                        ) : (
                          `, ${unitTotal} pages in total`
                        )}
                      </>
                    )}
                  </p>
                ) : null}

                {pdf.encrypted ? (
                  <p className="flex gap-1.5 rounded-lg bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      This PDF is protected. If its pages can&apos;t be copied, they&apos;ll be saved as pictures and the text won&apos;t be
                      selectable.
                    </span>
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                {fresh && !running ? (
                  <>
                    <Button className="h-11 w-full" onClick={() => void downloadAll()} disabled={zipping}>
                      {zipping ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                      {fresh.files.length === 1
                        ? "Download PDF"
                        : zipping
                          ? "Preparing zip…"
                          : `Download ${fresh.files.length} PDFs (.zip)`}
                    </Button>
                    {fresh.pictured ? (
                      <p className="flex gap-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        {fresh.pictured === "encrypted"
                          ? "Pages were saved as pictures because this PDF is protected, so their text isn't selectable."
                          : "This PDF couldn't be copied page by page, so pages were saved as pictures and their text isn't selectable."}
                      </p>
                    ) : null}
                    <ul
                      className="max-h-60 divide-y divide-border overflow-auto rounded-lg border border-border text-xs"
                      aria-label="Files"
                    >
                      {fresh.files.map((f) => (
                        <li key={f.name} className="flex items-center gap-2 px-2.5 py-1.5">
                          <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate" title={f.name}>
                              {f.name}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {f.pages} page{f.pages === 1 ? "" : "s"} · {formatBytes(f.blob.size)}
                            </span>
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 shrink-0 px-2 text-xs"
                            onClick={() => downloadBlob(f.blob, f.name)}
                            aria-label={`Save ${f.name}`}
                          >
                            Save
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <Button variant="outline" className="w-full text-xs" onClick={closeFile}>
                      Split another PDF
                    </Button>
                  </>
                ) : (
                  <>
                    <Button className="h-11 w-full" onClick={() => void run()} disabled={running || !!blocker}>
                      {running ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Working…
                        </>
                      ) : result ? (
                        <>
                          <RotateCcw className="mr-2 h-4 w-4" />
                          {mode === "extract" ? "Extract again with changes" : "Split again with changes"}
                        </>
                      ) : (
                        <>
                          {actionLabel}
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
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your PDF", body: "Drop it in. Page previews load as you scroll, even for long documents." },
            {
              title: "Choose pages",
              body: "Select, rotate or remove pages, then pick how to split: extract, each page, every N or by range.",
            },
            { title: "Download", body: "Get one PDF or a zip of files. Everything happens in your browser." },
          ]}
        />
        <RelatedTools
          className="pt-2"
          title="More PDF tools"
          slugs={["merge-pdf", "pdf-to-image", "image-to-pdf", "pdf-to-word", "word-to-pdf", "image-converter"]}
        />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function SplitTile({
  doc,
  n,
  page,
  mode,
  selected,
  part,
  disabled,
  onToggle,
  onRotate,
  onRemove,
}: {
  doc: PDFDocumentProxy
  n: number
  page: PageState
  mode: SplitMode
  selected: boolean
  /** Index of the output file this page goes into, if any. */
  part?: number
  disabled: boolean
  onToggle: (extend: boolean) => void
  onRotate: () => void
  onRemove: () => void
}) {
  const { removed } = page
  const included = !removed && (mode === "extract" ? selected : part !== undefined)
  const extract = mode === "extract"

  const thumb = (
    <span
      className={cn(
        "block transition-opacity",
        removed ? "opacity-20" : !included && "opacity-50",
        extract && !removed && !included && "group-hover:opacity-80",
      )}
    >
      <PdfThumb doc={doc} pageNumber={n} rotation={page.rotation} renderWidth={140} />
    </span>
  )

  const overlays = (
    <>
      {extract && !removed ? (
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
      ) : null}
      {!extract && !removed && part !== undefined ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute left-2.5 top-2.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium shadow-sm backdrop-blur",
            PART_STYLES[part % PART_STYLES.length],
          )}
        >
          File {part + 1}
        </span>
      ) : null}
      {removed ? (
        <span aria-hidden="true" className="absolute inset-x-1.5 top-[40%] text-center text-[11px] font-medium text-muted-foreground">
          Removed
        </span>
      ) : null}
    </>
  )

  const status = removed ? ", removed" : !extract ? (part !== undefined ? `, in file ${part + 1}` : ", not included") : ""

  return (
    <li
      className={cn(
        "relative rounded-lg border p-1.5 transition-colors",
        extract && included ? "border-foreground/35 bg-foreground/[0.04]" : "border-border",
        removed && "border-dashed",
      )}
    >
      {extract ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected && !removed}
          aria-label={`Page ${n}${status}`}
          onClick={(e) => onToggle(e.shiftKey)}
          disabled={disabled || removed}
          className="group block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
        >
          {thumb}
          {overlays}
        </button>
      ) : (
        <div role="img" aria-label={`Page ${n}${status}`}>
          {thumb}
          {overlays}
        </div>
      )}
      <div className="mt-1 flex h-6 items-center justify-between">
        <span className="px-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">{n}</span>
        <span className="flex items-center">
          <button
            type="button"
            onClick={onRotate}
            disabled={disabled || removed}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
            aria-label={`Rotate page ${n} clockwise`}
            title="Rotate"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
            aria-label={removed ? `Restore page ${n}` : `Remove page ${n}`}
            title={removed ? "Restore" : "Remove"}
          >
            {removed ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
          </button>
        </span>
      </div>
    </li>
  )
}
