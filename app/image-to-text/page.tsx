"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  AlertCircle,
  Check,
  Eye,
  FileText,
  Languages,
  Loader2,
  Pencil,
  RotateCcw,
  ScanText,
  Square,
  Trash2,
  X,
} from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone, matchesAccept } from "@/components/files/FileDropzone"
import { PdfPasswordPrompt } from "@/components/files/PdfPasswordPrompt"
import { Nav } from "@/components/nav"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { MarkdownPreview } from "@/components/visual/MarkdownPreview"
import { UploadDropzone } from "@/components/visual/UploadDropzone"
import { TokenCost, VisualNotice } from "@/components/visual/VisualNotice"
import { useToast } from "@/hooks/use-toast"
import { baseName, formatBytes } from "@/lib/files/format"
import { IMAGE_ACCEPT, isImageFile } from "@/lib/files/image"
import { parsePageRange } from "@/lib/files/pdf"
import { cn } from "@/lib/utils"
import { postVisual, type VisualFailure } from "@/lib/visual/api"
import { ILLEGIBLE_MARK, OCR_LANGUAGES, OCR_MODE_OPTIONS, type OcrMode } from "@/lib/visual/ocr-options"
import { canvasToOcrImage, imageThumbnail, prepareImageForOcr, type OcrImage } from "@/lib/visual/prepare-image"
import { useImageAccount } from "@/lib/visual/use-image-account"

const PATH = "/image-to-text"
const ACCEPT = `${IMAGE_ACCEPT},application/pdf,.pdf`
const MAX_FILES = 20
const MAX_IMAGE_BYTES = 40 * 1024 * 1024
const MAX_PDF_BYTES = 100 * 1024 * 1024
const MAX_PDF_PAGES = 50
/** Long side of a rendered PDF page. Sharp enough for small print. */
const PDF_RENDER_SIDE = 2200
const NO_TRANSLATION = "none"

type Status = "loading" | "ready" | "queued" | "working" | "done" | "empty" | "error" | "stopped" | "locked"

interface Settings {
  mode: OcrMode
  translateTo: string
}

interface PageText {
  text: string
  translation: string
  noText: boolean
  illegible: number
  language?: string
}

interface Item {
  id: string
  file: File
  kind: "image" | "pdf"
  thumb: string | null
  status: Status
  error?: string
  /** The file itself can't be opened; nothing to retry. */
  broken?: boolean
  pageCount?: number
  range: string
  password?: string
  wrongPassword?: boolean
  hasTextLayer?: boolean
  progress?: { done: number; total: number }
  /** Settings the saved pages were read with; a resumed run keeps them. */
  settings?: Settings
  pageTexts: Record<number, PageText>
  text: string
  translation: string
  view: "original" | "translation"
  preview: boolean
}

interface OcrResponse {
  result: {
    extractedText?: string
    noText?: boolean
    translation?: string
    language?: string
    illegibleCount?: number
  }
  remainingImageTokens?: number
}

const FAQ_ITEMS = [
  {
    question: "What can it read?",
    answer:
      "Printed pages, handwriting, screenshots, slides, whiteboards, receipts, forms and tables, in most languages. Add PNG, JPG, WebP or HEIC photos, or a PDF of scanned pages. Clear, well-lit photos taken straight on give the best results.",
  },
  {
    question: "What do the output options do?",
    answer:
      "Plain text joins lines into normal paragraphs, which is best for pasting into an essay. Keep layout keeps the original line breaks, indentation and columns. Markdown keeps headings, lists and tables as Markdown, which you can preview here and download as a Word file.",
  },
  {
    question: "How accurate is it, and what does [illegible] mean?",
    answer:
      "Clear print is usually transcribed exactly. Where a word can't be read, for example messy handwriting or a blurred corner, it is marked [illegible] rather than guessed, and the result tells you how many spots were marked. Always check names, numbers and quotes against the original.",
  },
  {
    question: "Can it translate the text?",
    answer:
      "Yes. Choose a language under Translate to and you get both the original transcription and a translation, each editable and downloadable. Translation is included in the same token.",
  },
  {
    question: "How are PDFs handled?",
    answer:
      "Each page you choose is turned into an image in your browser and read like a photo, so scanned PDFs work. Pick pages with a range such as 1-3, 5. If the PDF already has selectable text, PDF to Word gets it out for free.",
  },
  {
    question: "How much does it cost?",
    answer:
      "One image token per image or PDF page. If a page fails or turns out to have no text, its token is refunded automatically. You can stop a long run at any time and continue it, without paying again for pages already read.",
  },
  {
    question: "Are my images stored?",
    answer:
      "No. Each image is sent securely to be read and is not saved. Large photos are resized in your browser before upload. The extracted text appears in your history so you can find it later.",
  },
]

let nextId = 0
const newId = () => `f${Date.now().toString(36)}${(nextId++).toString(36)}`

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name)
}

function pageHeading(page: number, mode: OcrMode): string {
  return mode === "markdown" ? `## Page ${page}` : `[Page ${page}]`
}

/** Join the pages read so far, in page order, with a heading per page when there are several. */
function joinPages(pages: Record<number, PageText>, order: number[], mode: OcrMode, key: "text" | "translation"): string {
  const read = order.filter((p) => pages[p] && !pages[p].noText)
  if (order.length <= 1) return read.length ? pages[read[0]][key] : ""
  return read.map((p) => `${pageHeading(p, mode)}\n\n${pages[p][key]}`).join("\n\n")
}

function selectedPages(it: Item): number[] | null {
  if (it.kind === "image") return [1]
  if (!it.pageCount) return null
  return parsePageRange(it.range, it.pageCount)
}

function pendingPages(it: Item): number {
  const pages = selectedPages(it)
  if (!pages) return 0
  return pages.filter((p) => !it.pageTexts[p]).length
}

function settingsKey(s?: Settings): string {
  return s ? `${s.mode}|${s.translateTo}` : ""
}

export default function ImageToTextPage() {
  const { user, ready, balance, balanceKnown, syncImageBalance } = useImageAccount()
  const { toast } = useToast()

  const [items, setItems] = useState<Item[]>([])
  const itemsRef = useRef(items)
  itemsRef.current = items
  const [mode, setMode] = useState<OcrMode>("layout")
  const [translateTo, setTranslateTo] = useState(NO_TRANSLATION)
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [failure, setFailure] = useState<VisualFailure | null>(null)
  const stopRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const thumbQueue = useRef<Promise<void>>(Promise.resolve())
  const [unlocking, setUnlocking] = useState(false)

  useEffect(() => () => abortRef.current?.abort(), [])

  const patch = useCallback((id: string, p: Partial<Item> | ((it: Item) => Partial<Item>)) => {
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...(typeof p === "function" ? p(it) : p) } : it)))
  }, [])

  // ---------------------------------------------------------------- adding files

  const inspectPdf = useCallback(
    async (id: string, file: File, password?: string) => {
      const { openPdf, renderThumbnail, PdfPasswordError } = await import("@/lib/files/pdf")
      try {
        const doc = await openPdf(await file.arrayBuffer(), password)
        try {
          const first = await doc.getPage(1)
          const thumb = await renderThumbnail(first, 72)
          let chars = 0
          for (let p = 1; p <= Math.min(3, doc.numPages); p++) {
            const page = p === 1 ? first : await doc.getPage(p)
            const content = await page.getTextContent()
            for (const item of content.items) if ("str" in item) chars += item.str.trim().length
          }
          patch(id, {
            status: "ready",
            thumb,
            pageCount: doc.numPages,
            password,
            wrongPassword: false,
            hasTextLayer: chars > 200,
            error: undefined,
          })
        } finally {
          void doc.destroy()
        }
      } catch (error) {
        if (error instanceof PdfPasswordError) {
          patch(id, { status: "locked", wrongPassword: !!password })
        } else {
          patch(id, { status: "error", broken: true, error: "This PDF couldn't be opened. It may be damaged." })
        }
      }
    },
    [patch],
  )

  const addFiles = useCallback(
    (files: File[]) => {
      const room = MAX_FILES - itemsRef.current.length
      const accepted: Item[] = []
      const rejected: string[] = []
      for (const file of files) {
        const pdf = isPdf(file)
        if (!pdf && !(isImageFile(file) || matchesAccept(file, IMAGE_ACCEPT))) {
          rejected.push(`${file.name}: not an image or PDF`)
          continue
        }
        if (file.size > (pdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES)) {
          rejected.push(`${file.name}: larger than ${pdf ? "100" : "40"} MB`)
          continue
        }
        if (accepted.length >= room) {
          rejected.push(`${file.name}: up to ${MAX_FILES} files at a time`)
          continue
        }
        accepted.push({
          id: newId(),
          file,
          kind: pdf ? "pdf" : "image",
          thumb: null,
          status: pdf ? "loading" : "ready",
          range: "",
          pageTexts: {},
          text: "",
          translation: "",
          view: "original",
          preview: false,
        })
      }
      if (rejected.length) {
        toast({
          title: rejected.length === 1 ? "One file was skipped" : `${rejected.length} files were skipped`,
          description: rejected.slice(0, 3).join(". ") + (rejected.length > 3 ? "." : ""),
          variant: "destructive",
        })
      }
      if (!accepted.length) return
      setItems((list) => [...list, ...accepted])
      // One file at a time, so a batch of large photos doesn't exhaust memory.
      for (const it of accepted) {
        thumbQueue.current = thumbQueue.current.then(() =>
          it.kind === "pdf"
            ? inspectPdf(it.id, it.file)
            : imageThumbnail(it.file, 72)
                .then((thumb) => patch(it.id, { thumb }))
                .catch(() =>
                  patch(it.id, {
                    status: "error",
                    broken: true,
                    error: "This image couldn't be opened. Try saving it as PNG or JPG.",
                  }),
                ),
        )
      }
    },
    [inspectPdf, patch, toast],
  )

  const removeItem = (id: string) => setItems((list) => list.filter((it) => it.id !== id))

  // ---------------------------------------------------------------- running

  const settingsNow = (): Settings => ({ mode, translateTo: translateTo === NO_TRANSLATION ? "" : translateTo })

  const ocr = (img: OcrImage, s: Settings, signal: AbortSignal) =>
    postVisual<OcrResponse>(
      "/api/image-to-text",
      { imageBase64: img.base64, mimeType: img.mimeType, mode: s.mode, ...(s.translateTo ? { translateTo: s.translateTo } : {}) },
      signal,
    )

  const toPageText = (r: OcrResponse["result"]): PageText => ({
    text: r.extractedText ?? "",
    translation: r.translation ?? "",
    noText: !!r.noText || !(r.extractedText ?? "").trim(),
    illegible: r.illegibleCount ?? 0,
    language: r.language,
  })

  /** Rebuild an item's text from its pages. */
  const compose = (pages: Record<number, PageText>, order: number[], s: Settings) => ({
    text: joinPages(pages, order, s.mode, "text"),
    translation: s.translateTo ? joinPages(pages, order, s.mode, "translation") : "",
  })

  /** Returns "halt" when the whole run must stop (signed out, out of tokens). */
  const handleFailure = (id: string, f: VisualFailure | null, partial: Partial<Item>): "halt" | "next" => {
    if (!f) {
      patch(id, { ...partial, status: "stopped", error: undefined, progress: undefined })
      return "halt"
    }
    if (f.kind === "signin" || f.kind === "tokens") {
      setFailure(f)
      if (f.kind === "tokens") void syncImageBalance(null)
      patch(id, { ...partial, status: "stopped", error: f.kind === "tokens" ? "Out of image tokens" : undefined, progress: undefined })
      return "halt"
    }
    patch(id, { ...partial, status: "error", error: f.message, progress: undefined })
    return "next"
  }

  const processItem = async (id: string, controller: AbortController, fresh: boolean): Promise<"halt" | "next"> => {
    const found = itemsRef.current.find((i) => i.id === id)
    if (!found) return "next"
    const item: Item = fresh ? { ...found, pageTexts: {}, settings: undefined } : found
    const s = item.settings && Object.keys(item.pageTexts).length ? item.settings : settingsNow()
    const order = selectedPages(item)
    if (!order || !order.length) {
      patch(id, { status: "error", error: "Check the page range." })
      return "next"
    }
    if (order.length > MAX_PDF_PAGES) {
      patch(id, { status: "error", error: `Choose up to ${MAX_PDF_PAGES} pages at a time.` })
      return "next"
    }
    const pages: Record<number, PageText> = { ...item.pageTexts }
    const todo = order.filter((p) => !pages[p])
    patch(id, { status: "working", error: undefined, settings: s, progress: { done: order.length - todo.length, total: order.length } })

    const record = (p: number, r: OcrResponse["result"]) => {
      pages[p] = toPageText(r)
      patch(id, { pageTexts: { ...pages }, progress: { done: order.filter((q) => pages[q]).length, total: order.length } })
    }

    if (item.kind === "image") {
      let img: OcrImage
      try {
        img = await prepareImageForOcr(item.file)
      } catch (error) {
        patch(id, { status: "error", error: error instanceof Error ? error.message : "This image couldn't be opened." })
        return "next"
      }
      const res = await ocr(img, s, controller.signal)
      if (!res.ok) return handleFailure(id, res.failure, {})
      void syncImageBalance(res.data.remainingImageTokens ?? null)
      record(1, res.data.result)
    } else {
      const pdf = await import("@/lib/files/pdf")
      let doc: Awaited<ReturnType<typeof pdf.openPdf>>
      try {
        doc = await pdf.openPdf(await item.file.arrayBuffer(), item.password)
      } catch {
        patch(id, { status: "error", error: "This PDF couldn't be opened.", progress: undefined })
        return "next"
      }
      try {
        for (const p of todo) {
          if (stopRef.current) {
            patch(id, { status: "stopped", progress: undefined, ...compose(pages, order, s) })
            return "halt"
          }
          let img: OcrImage
          try {
            const page = await doc.getPage(p)
            const base = page.getViewport({ scale: 1 })
            const scale = Math.min(4, PDF_RENDER_SIDE / Math.max(base.width, base.height))
            const canvas = await pdf.renderPage(page, { scale, maxPixels: 6_000_000 })
            page.cleanup()
            img = await canvasToOcrImage(canvas)
            canvas.width = canvas.height = 0
          } catch {
            patch(id, { status: "error", error: `Page ${p} couldn't be drawn.`, progress: undefined, ...compose(pages, order, s) })
            return "next"
          }
          const res = await ocr(img, s, controller.signal)
          if (!res.ok) {
            const partial = compose(pages, order, s)
            const outcome = handleFailure(id, res.failure, partial)
            if (res.failure?.kind === "retry" || res.failure?.kind === "input") {
              patch(id, { error: `Page ${p}: ${res.failure.message}` })
            }
            return outcome
          }
          void syncImageBalance(res.data.remainingImageTokens ?? null)
          record(p, res.data.result)
        }
      } finally {
        void doc.destroy()
      }
    }

    const anyText = order.some((p) => pages[p] && !pages[p].noText)
    patch(id, {
      status: anyText ? "done" : "empty",
      progress: undefined,
      view: "original",
      ...compose(pages, order, s),
    })
    return "next"
  }

  const runQueue = async (ids: string[], { fresh = false }: { fresh?: boolean } = {}) => {
    if (running || !ids.length) return
    if (!user) {
      setFailure({ kind: "signin", status: 401, message: "Sign in to use this tool." })
      return
    }
    setFailure(null)
    stopRef.current = false
    setRunning(true)
    setItems((list) => list.map((it) => (ids.includes(it.id) ? { ...it, status: "queued", error: undefined } : it)))
    const controller = new AbortController()
    abortRef.current = controller
    for (const id of ids) {
      if (stopRef.current) break
      const outcome = await processItem(id, controller, fresh)
      if (outcome === "halt") break
    }
    setItems((list) =>
      list.map((it) => (it.status === "queued" ? { ...it, status: Object.keys(it.pageTexts).length ? "stopped" : "ready" } : it)),
    )
    setRunning(false)
    setStopping(false)
  }

  const runnable = items.filter(
    (it) =>
      !it.broken &&
      (it.status === "ready" || it.status === "error" || it.status === "stopped") &&
      (selectedPages(it)?.length ?? Infinity) <= MAX_PDF_PAGES &&
      pendingPages(it) > 0,
  )
  const cost = runnable.reduce((sum, it) => sum + pendingPages(it), 0)

  const runAll = () => void runQueue(runnable.map((it) => it.id))

  const redo = (id: string) => {
    patch(id, { pageTexts: {}, settings: undefined, text: "", translation: "" })
    void runQueue([id], { fresh: true })
  }

  const stop = () => {
    stopRef.current = true
    setStopping(true)
  }

  const unlock = async (id: string, password: string) => {
    setUnlocking(true)
    const it = itemsRef.current.find((i) => i.id === id)
    if (it) await inspectPdf(id, it.file, password)
    setUnlocking(false)
  }

  // ---------------------------------------------------------------- results

  const withText = items.filter((it) => (it.status === "done" || it.status === "stopped" || it.status === "error") && it.text.trim())
  const current = settingsNow()
  const combined = (() => {
    if (withText.length < 2) return null
    const md = withText.every((it) => it.settings?.mode === "markdown")
    const pick = (it: Item) => (it.view === "translation" && it.translation ? it.translation : it.text)
    return {
      markdown: md,
      text: withText
        .map((it) => (md ? `# ${it.file.name}\n\n${pick(it)}` : `${it.file.name}\n${"=".repeat(Math.min(40, it.file.name.length))}\n\n${pick(it)}`))
        .join("\n\n"),
    }
  })()

  const locked = items.find((it) => it.status === "locked")
  const settingsChanged = items.some((it) => it.status === "done" && settingsKey(it.settings) !== settingsKey(current))
  const busyLoading = items.some((it) => it.status === "loading")

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={ScanText}
        title="Image to Text"
        description="Get editable text from photos, screenshots, handwritten notes and scanned PDFs. Keep the layout or tables, translate it, and download it as Word or text."
        category="Image & Visual"
        iconColor="text-rose-500"
        iconBg="bg-rose-500/10 border-rose-500/20"
        categoryColor="text-rose-600 dark:text-rose-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {ready && !user ? <ToolSignInPrompt href={`/signin?next=${encodeURIComponent(PATH)}`} /> : null}

        {items.length === 0 ? (
          <UploadDropzone
            accept={ACCEPT}
            onFiles={addFiles}
            acceptPaste
            title="Drop images or a PDF"
            hint={`PNG, JPG, WebP, HEIC or PDF · up to ${MAX_FILES} files · 1 image token per image or page`}
            note="Images are sent securely to be read and aren't stored. Large photos are resized in your browser first."
            icon={ScanText}
            hue={350}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              {locked ? (
                <PdfPasswordPrompt
                  key={locked.id}
                  fileName={locked.file.name}
                  incorrect={locked.wrongPassword}
                  busy={unlocking}
                  onSubmit={(pw) => void unlock(locked.id, pw)}
                  onCancel={() => removeItem(locked.id)}
                />
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{items.length}</span> file{items.length === 1 ? "" : "s"}
                </p>
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setItems([])} disabled={running}>
                  <Trash2 className="mr-1 h-3 w-3" />
                  Clear all
                </Button>
              </div>

              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/40">
                {items.map((it) => (
                  <FileRow
                    key={it.id}
                    item={it}
                    running={running}
                    onRange={(range) => patch(it.id, { range })}
                    onRemove={() => removeItem(it.id)}
                    onRetry={() => void runQueue([it.id])}
                    onRedo={() => redo(it.id)}
                  />
                ))}
              </ul>
              <FileDropzone accept={ACCEPT} multiple compact acceptPaste onFiles={addFiles} title="Add more" disabled={running} />
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1">
                  <Segmented label="Output" value={mode} onChange={setMode} options={OCR_MODE_OPTIONS} size="sm" />
                  <p className="text-[11px] text-muted-foreground">{OCR_MODE_OPTIONS.find((o) => o.value === mode)?.hint}</p>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ocr-translate" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Languages className="h-3.5 w-3.5" />
                    Translate to
                  </label>
                  <Select value={translateTo} onValueChange={setTranslateTo}>
                    <SelectTrigger id="ocr-translate" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value={NO_TRANSLATION}>Don&apos;t translate</SelectItem>
                      {OCR_LANGUAGES.map((l) => (
                        <SelectItem key={l} value={l}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">You get the original text and the translation.</p>
                </div>
                {settingsChanged ? (
                  <p className="rounded-lg bg-muted/60 px-2.5 py-2 text-[11px] text-muted-foreground">
                    New settings apply to files you add or redo. Finished files keep their text.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                {running ? (
                  <Button variant="outline" className="h-11 w-full" onClick={stop} disabled={stopping}>
                    {stopping ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Square className="mr-2 h-3.5 w-3.5 fill-current" />}
                    {stopping ? "Stopping after this page..." : "Stop"}
                  </Button>
                ) : (
                  <Button className="h-11 w-full" onClick={runAll} disabled={!runnable.length || busyLoading || !!locked}>
                    <ScanText className="mr-2 h-4 w-4" />
                    {runnable.length ? `Extract text (${cost} page${cost === 1 ? "" : "s"})` : "Extract text"}
                  </Button>
                )}
                <TokenCost
                  cost={cost}
                  balance={balance}
                  balanceKnown={balanceKnown}
                  signedIn={!!user}
                  label={cost ? `Uses ${cost} image token${cost === 1 ? "" : "s"}` : "1 image token per image or page"}
                />
              </div>
            </aside>
          </div>
        )}

        <VisualNotice failure={failure} path={PATH} onRetry={runAll} onDismiss={() => setFailure(null)} />

        {items.some((it) => it.text.trim() || it.status === "empty") ? (
          <div className="space-y-4">
            <h2 className="text-sm font-medium">Extracted text</h2>
            {items
              .filter((it) => it.text.trim() || it.status === "empty")
              .map((it) => (
                <ResultCard key={it.id} item={it} onChange={(p) => patch(it.id, p)} />
              ))}
            {combined ? (
              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-medium">All files together</h3>
                    <p className="text-[11px] text-muted-foreground">Each file under its name, using your edits.</p>
                  </div>
                  <ResultActions text={combined.text} fileName="extracted-text" markdown={combined.markdown} docTitle="Extracted text" />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add images or a PDF", body: "Drop, browse or paste photos, screenshots or scanned pages. iPhone HEIC photos work too." },
            { title: "Choose the output", body: "Plain text, the original layout, or Markdown with tables. Translate it if you like." },
            { title: "Edit and export", body: "Fix anything in place, then copy it, download a Word or text file, or send it to another tool." },
          ]}
        />
        <RelatedTools className="pt-2" title="Related tools" slugs={["pdf-to-word", "summarizer", "grammar-checker"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

// ------------------------------------------------------------------ file row

const STATUS_LABEL: Partial<Record<Status, string>> = {
  loading: "Opening...",
  queued: "Waiting",
  working: "Reading...",
  done: "Done",
  empty: "No text found",
  stopped: "Stopped",
  locked: "Password needed",
}

function FileRow({
  item,
  running,
  onRange,
  onRemove,
  onRetry,
  onRedo,
}: {
  item: Item
  running: boolean
  onRange: (range: string) => void
  onRemove: () => void
  onRetry: () => void
  onRedo: () => void
}) {
  const pages = selectedPages(item)
  const editable = !running && (item.status === "ready" || item.status === "error" || item.status === "stopped")
  const pending = pendingPages(item)
  const partial = Object.keys(item.pageTexts).length > 0
  return (
    <li className="space-y-2 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
          {item.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.thumb} alt="" className="h-full w-full object-cover" />
          ) : item.kind === "pdf" ? (
            <FileText className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
          )}
          {item.status === "done" ? (
            <span className="absolute bottom-0.5 right-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white">
              <Check className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
          ) : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={item.file.name}>
            {item.file.name}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span>{formatBytes(item.file.size)}</span>
            {item.kind === "pdf" && item.pageCount ? (
              <span>
                · {item.pageCount} page{item.pageCount === 1 ? "" : "s"}
              </span>
            ) : null}
            {STATUS_LABEL[item.status] ? (
              <span className={cn(item.status === "done" && "text-emerald-600 dark:text-emerald-400")}>· {STATUS_LABEL[item.status]}</span>
            ) : null}
            {item.status === "empty" ? <span>(token refunded)</span> : null}
          </p>
          {item.error ? (
            <p className="mt-1 flex items-start gap-1 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
              {item.error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {item.status === "working" ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Reading" /> : null}
          {!running && !item.broken && (item.status === "error" || item.status === "stopped") && pending > 0 && pages && pages.length <= MAX_PDF_PAGES ? (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onRetry}>
              <RotateCcw className="mr-1 h-3 w-3" />
              {partial ? "Continue" : "Retry"} · {pending} token{pending === 1 ? "" : "s"}
            </Button>
          ) : null}
          {!running && (item.status === "done" || item.status === "empty") && pages ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={onRedo}
              title="Read again with the current settings"
            >
              <RotateCcw className="mr-1 h-3 w-3" />
              Redo · {pages.length} token{pages.length === 1 ? "" : "s"}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground"
            onClick={onRemove}
            disabled={running && (item.status === "working" || item.status === "queued")}
            aria-label={`Remove ${item.file.name}`}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {item.progress && item.progress.total > 1 ? (
        <div className="flex items-center gap-2 pl-14">
          <Progress value={(item.progress.done / item.progress.total) * 100} className="h-1.5" aria-label="Pages read" />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
            {item.progress.done}/{item.progress.total}
          </span>
        </div>
      ) : null}

      {item.kind === "pdf" && item.pageCount && item.pageCount > 1 && editable ? (
        <div className="flex flex-wrap items-center gap-2 pl-14">
          <label htmlFor={`range-${item.id}`} className="text-[11px] text-muted-foreground">
            Pages
          </label>
          <Input
            id={`range-${item.id}`}
            value={item.range}
            onChange={(e) => onRange(e.target.value)}
            placeholder={`All (1-${item.pageCount})`}
            className={cn("h-7 w-36 px-2 text-xs", !pages && "border-destructive")}
            aria-invalid={!pages || undefined}
          />
          <span className={cn("text-[11px]", pages ? "text-muted-foreground" : "text-destructive")}>
            {!pages
              ? "Use a range like 1-3, 5"
              : pages.length > MAX_PDF_PAGES
                ? `${pages.length} pages; choose up to ${MAX_PDF_PAGES}`
                : `${pending} page${pending === 1 ? "" : "s"} to read`}
          </span>
        </div>
      ) : null}

      {item.kind === "pdf" && item.hasTextLayer && item.status === "ready" ? (
        <p className="pl-14 text-[11px] text-muted-foreground">
          This PDF already has selectable text.{" "}
          <Link href="/pdf-to-word" className="font-medium text-foreground underline underline-offset-2">
            PDF to Word
          </Link>{" "}
          extracts it for free. Use this tool for scanned pages.
        </p>
      ) : null}
    </li>
  )
}

// ------------------------------------------------------------------ result card

function ResultCard({ item, onChange }: { item: Item; onChange: (p: Partial<Item>) => void }) {
  const mode = item.settings?.mode ?? "layout"
  const hasTranslation = !!item.settings?.translateTo && !!item.translation.trim()
  const showingTranslation = hasTranslation && item.view === "translation"
  const value = showingTranslation ? item.translation : item.text
  const pageValues = Object.values(item.pageTexts)
  const illegible = pageValues.reduce((n, p) => n + p.illegible, 0)
  const language = pageValues.find((p) => p.language)?.language
  const words = value.split(/\s+/).filter(Boolean).length
  const name = baseName(item.file.name)

  if (item.status === "empty") {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-sm">
        <p className="font-medium">{item.file.name}</p>
        <p className="mt-1 text-muted-foreground">
          {item.kind === "pdf"
            ? "None of the selected pages had readable text. Your tokens were refunded."
            : "No readable text was found. Your token was refunded."}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium" title={item.file.name}>
            {item.file.name}
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {words.toLocaleString()} words
            {language ? ` · ${language}` : ""}
            {" · "}
            {illegible === 0 ? (
              "Everything was readable"
            ) : (
              <span className="text-amber-600 dark:text-amber-400">
                {illegible} unreadable spot{illegible === 1 ? "" : "s"} marked {ILLEGIBLE_MARK}
              </span>
            )}
            {item.status !== "done" ? " · partial" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasTranslation ? (
            <Segmented
              label="Show"
              hideLabel
              size="sm"
              value={item.view}
              onChange={(view) => onChange({ view })}
              options={[
                { value: "original", label: "Original" },
                { value: "translation", label: item.settings?.translateTo ?? "Translation" },
              ]}
            />
          ) : null}
          {mode === "markdown" ? (
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => onChange({ preview: !item.preview })} aria-pressed={item.preview}>
              {item.preview ? <Pencil className="mr-1 h-3.5 w-3.5" /> : <Eye className="mr-1 h-3.5 w-3.5" />}
              {item.preview ? "Edit" : "Preview"}
            </Button>
          ) : null}
        </div>
      </div>

      {mode === "markdown" && item.preview ? (
        <div className="max-h-[32rem] overflow-y-auto rounded-lg border border-border bg-background p-3">
          <MarkdownPreview content={value} />
        </div>
      ) : (
        <Textarea
          value={value}
          onChange={(e) => onChange(showingTranslation ? { translation: e.target.value } : { text: e.target.value })}
          aria-label={`${showingTranslation ? "Translation" : "Text"} from ${item.file.name}`}
          className={cn("min-h-[180px] resize-y text-sm leading-relaxed", mode !== "plain" && "font-mono text-[13px]")}
          spellCheck={false}
        />
      )}

      <ResultActions
        text={value}
        fileName={`${name}${showingTranslation ? `-${(item.settings?.translateTo ?? "translation").toLowerCase().replace(/[^a-z]+/g, "-")}` : "-text"}`}
        markdown={mode === "markdown"}
        docTitle={name}
      />
    </div>
  )
}
