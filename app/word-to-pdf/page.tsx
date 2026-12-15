"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, ArrowRight, Download, ExternalLink, FileDown, FileText, Loader2, RotateCcw, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { FileDropzone } from "@/components/files/FileDropzone"
import { Nav } from "@/components/nav"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob } from "@/lib/files/download"
import { baseName, extensionOf, formatBytes, withExtension } from "@/lib/files/format"
import { cn } from "@/lib/utils"
import type { PdfSettings } from "@/lib/word-to-pdf/layout"
import { modelStats, type DocModel } from "@/lib/word-to-pdf/model"

type Phase = "idle" | "opening" | "ready" | "converting" | "done"

interface Result {
  blob: Blob
  url: string
  pages: number
  key: string
  pageSize: PdfSettings["pageSize"]
  replaced: [string, string][]
  skippedImages: number
}

const MAX_SIZE = 50 * 1024 * 1024
const PREVIEW_PAGES = 6
const ACCEPT = ".docx,.doc,.txt,.md,.markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
const PAGE_RATIO = { letter: "612 / 792", a4: "595 / 842" } as const

const FAQ_ITEMS = [
  {
    question: "Is my document uploaded?",
    answer:
      "No. The file is read and turned into a PDF entirely inside your browser, so essays, reports and anything confidential never leave your device.",
  },
  {
    question: "What carries over from Word?",
    answer:
      "Headings, bold, italic, underline, strikethrough, superscript and subscript, paragraph alignment, indents, line and paragraph spacing, bulleted and numbered lists with Word's numbering, tables including merged cells, pictures, links, page breaks and section breaks. Footnotes and endnotes are placed together at the end as notes.",
  },
  {
    question: "What doesn't carry over?",
    answer:
      "Headers and footers, text boxes, shapes, charts and SmartArt, comments, multi-column layouts, and table shading or custom borders. Tracked changes are converted as if they were accepted. Use the page numbers option if you need numbered pages.",
  },
  {
    question: "Why does the text look slightly different from Word?",
    answer:
      "The PDF uses the standard Helvetica (Sans) or Times (Serif) fonts that every PDF reader has, rather than the exact fonts on your computer. Pick Serif for documents written in Times New Roman, Georgia or Cambria. Because letter widths differ a little, lines can break in different places and the page count may change by a page or so.",
  },
  {
    question: "Can I convert .doc, .txt or Markdown files?",
    answer:
      "Plain text (.txt) and Markdown (.md) files work. Older .doc files and password-protected documents can't be read in the browser: open them in Word, Google Docs or LibreOffice, remove any password, and save as .docx first.",
  },
  {
    question: "Why were some characters replaced?",
    answer:
      "The built-in PDF fonts cover Western European languages plus Greek letters and common maths symbols. Accented letters outside that set are shown without the accent, and scripts such as Cyrillic, Arabic or Chinese aren't supported yet. You'll see a note after converting listing exactly which characters were replaced.",
  },
]

function defaultPageSize(): PdfSettings["pageSize"] {
  if (typeof navigator === "undefined") return "letter"
  const locale = navigator.language || "en-US"
  return /-(US|CA|MX|PH)$/i.test(locale) ? "letter" : "a4"
}

const keyOf = (s: PdfSettings) => `${s.pageSize}|${s.margins}|${s.font}|${s.pageNumbers}`

export default function WordToPdfPage() {
  const { toast } = useToast()
  const [phase, setPhase] = useState<Phase>("idle")
  const [file, setFile] = useState<File | null>(null)
  const [stats, setStats] = useState<{ words: number; images: number; tables: number } | null>(null)
  const [matched, setMatched] = useState<string | null>(null)
  const [settings, setSettings] = useState<PdfSettings>({ pageSize: "letter", margins: "normal", font: "sans", pageNumbers: true })
  const [progress, setProgress] = useState({ label: "", pct: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const [previews, setPreviews] = useState<string[]>([])
  const modelRef = useRef<DocModel | null>(null)
  const runRef = useRef(0)
  const urlRef = useRef<string | null>(null)

  useEffect(() => {
    setSettings((s) => ({ ...s, pageSize: defaultPageSize() }))
    // Counters and object URLs, not DOM nodes: reading them at unmount is intended.
    const runs = runRef
    const urls = urlRef
    return () => {
      runs.current++
      if (urls.current) URL.revokeObjectURL(urls.current)
    }
  }, [])

  const set = <K extends keyof PdfSettings>(key: K, value: PdfSettings[K]) => setSettings((s) => ({ ...s, [key]: value }))

  const clearResult = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = null
    setResult(null)
    setPreviews([])
  }

  const reset = () => {
    runRef.current++
    modelRef.current = null
    clearResult()
    setFile(null)
    setStats(null)
    setMatched(null)
    setPhase("idle")
  }

  const open = async (f: File) => {
    const run = ++runRef.current
    setPhase("opening")
    try {
      const ext = extensionOf(f.name)
      let model: DocModel
      if (ext === "txt" || ext === "md" || ext === "markdown") {
        const { markdownToModel, plainTextToModel } = await import("@/lib/word-to-pdf/text-input")
        const text = await f.text()
        model = ext === "txt" ? plainTextToModel(text) : markdownToModel(text)
      } else {
        const { readDocx } = await import("@/lib/word-to-pdf/read-docx")
        model = await readDocx(await f.arrayBuffer())
        const { prepareImages } = await import("@/lib/word-to-pdf/images")
        await prepareImages(model)
      }
      if (run !== runRef.current) return
      const s = modelStats(model)
      if (!s.words && !s.images) {
        toast({ title: "This document looks empty", description: "There's no text or pictures to put in a PDF.", variant: "destructive" })
        reset()
        return
      }
      modelRef.current = model
      setStats(s)
      const { pageSize, font, narrowMargins } = model.meta
      setMatched(pageSize && font ? "Page size and font are" : pageSize ? "Page size is" : font ? "Font is" : null)
      setSettings((cur) => ({
        ...cur,
        pageSize: pageSize ?? cur.pageSize,
        font: font ?? cur.font,
        margins: narrowMargins ? "narrow" : cur.margins,
      }))
      setPhase("ready")
    } catch (error) {
      if (run !== runRef.current) return
      console.error(error)
      const message = error instanceof Error && error.name === "DocxReadError" ? error.message : "This file couldn't be read. It may be damaged."
      toast({ title: "Couldn't open this document", description: message, variant: "destructive" })
      reset()
    }
  }

  const onFiles = (files: File[]) => {
    const f = files[0]
    if (!f) return
    const ext = extensionOf(f.name)
    if (ext === "doc") {
      toast({
        title: "Older .doc files aren't supported",
        description: "Open it in Word, Google Docs or LibreOffice and save it as .docx, then try again.",
        variant: "destructive",
      })
      return
    }
    const known = ["docx", "txt", "md", "markdown"].includes(ext) || f.type.includes("wordprocessingml")
    if (!known) {
      toast({ title: "That's not a Word document", description: "Choose a .docx file. Plain text (.txt) and Markdown (.md) work too.", variant: "destructive" })
      return
    }
    if (f.size > MAX_SIZE) {
      toast({ title: "File too large", description: `Documents up to ${formatBytes(MAX_SIZE)} are supported.`, variant: "destructive" })
      return
    }
    clearResult()
    setFile(f)
    void open(f)
  }

  const renderPreviews = async (bytes: Uint8Array, run: number) => {
    try {
      const { openPdf, renderThumbnail } = await import("@/lib/files/pdf")
      const doc = await openPdf(bytes)
      try {
        const urls: string[] = []
        for (let n = 1; n <= Math.min(doc.numPages, PREVIEW_PAGES); n++) {
          if (run !== runRef.current) return
          const page = await doc.getPage(n)
          urls.push(await renderThumbnail(page, 240))
          page.cleanup()
          if (run === runRef.current) setPreviews([...urls])
        }
      } finally {
        void doc.destroy()
      }
    } catch (error) {
      // The PDF is fine to download even if the preview can't be drawn.
      console.error(error)
    }
  }

  const convert = async () => {
    const model = modelRef.current
    if (!model || !file) return
    const run = ++runRef.current
    const used = { ...settings }
    clearResult()
    setPhase("converting")
    setProgress({ label: "Laying out text", pct: 2 })
    try {
      const { renderPdf } = await import("@/lib/word-to-pdf/layout")
      const { fetchFontLoader } = await import("@/lib/word-to-pdf/fonts")
      const res = await renderPdf(model, {
        ...used,
        title: baseName(file.name),
        loadFont: fetchFontLoader,
        isCancelled: () => run !== runRef.current,
        onProgress: ({ stage, fraction, pages }) => {
          if (run !== runRef.current) return
          if (stage === "layout") setProgress({ label: "Laying out text", pct: 2 + fraction * 43 })
          else if (stage === "pages") setProgress({ label: pages > 1 ? `Placing pages · ${pages} so far` : "Placing pages", pct: 45 + fraction * 45 })
          else setProgress({ label: "Saving PDF", pct: 90 + fraction * 8 })
        },
      })
      if (run !== runRef.current) return
      const blob = new Blob([res.bytes as BlobPart], { type: "application/pdf" })
      const url = URL.createObjectURL(blob)
      urlRef.current = url
      setResult({ blob, url, pages: res.pages, key: keyOf(used), pageSize: used.pageSize, replaced: res.replaced, skippedImages: res.skippedImages })
      setPhase("done")
      void renderPreviews(res.bytes, run)
    } catch (error) {
      if (run !== runRef.current) return
      console.error(error)
      toast({ title: "Conversion failed", description: "Something in this document couldn't be laid out. Try the other font or page size.", variant: "destructive" })
      setPhase("ready")
    }
  }

  const outName = file ? withExtension(file.name, "pdf") : "document.pdf"
  const current = result && result.key === keyOf(settings)
  const busy = phase === "converting"

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileDown}
        title="Word to PDF"
        description="Turn a Word document into a clean PDF. Headings, lists, tables and pictures keep their layout, and nothing is uploaded."
        category="Convert & PDF"
        iconColor="text-sky-600"
        iconBg="bg-sky-600/10 border-sky-600/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {phase === "idle" ? (
          <FileDropzone
            accept={ACCEPT}
            onFiles={onFiles}
            title="Drop a Word document to convert to PDF"
            hint={`One .docx up to ${formatBytes(MAX_SIZE)} · .txt and .md work too`}
            icon={FileDown}
            hue={204}
          />
        ) : null}

        {phase === "opening" ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card/40 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Reading {file?.name}…
          </div>
        ) : null}

        {(phase === "ready" || phase === "converting" || phase === "done") && file && stats ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-border bg-card/40 p-3">
                <div className="relative flex h-[92px] w-[70px] shrink-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-md border border-border bg-white">
                  <FileText className="h-6 w-6 text-sky-600" strokeWidth={1.5} />
                  <span className="font-mono text-[9px] font-medium uppercase tracking-wider text-neutral-500">{extensionOf(file.name) || "docx"}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {stats.words.toLocaleString()} word{stats.words === 1 ? "" : "s"}
                    {stats.images ? ` · ${stats.images} picture${stats.images === 1 ? "" : "s"}` : ""}
                    {stats.tables ? ` · ${stats.tables} table${stats.tables === 1 ? "" : "s"}` : ""} · {formatBytes(file.size)}
                  </p>
                  {result ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      <ArrowRight className="mr-1 inline h-3 w-3 align-[-2px]" />
                      {result.pages} page{result.pages === 1 ? "" : "s"} · {formatBytes(result.blob.size)} PDF
                    </p>
                  ) : null}
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={reset} disabled={busy} aria-label="Remove file">
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {phase === "converting" ? (
                <div className="space-y-2 rounded-xl border border-border bg-card/40 p-5" role="status" aria-live="polite">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {progress.label}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">{Math.round(progress.pct)}%</span>
                  </div>
                  <Progress value={progress.pct} className="h-1.5" />
                </div>
              ) : null}

              {phase === "ready" && !result ? (
                <div className="rounded-xl border border-dashed border-border px-5 py-10 text-center text-sm text-muted-foreground">
                  Check the page settings, then convert. A preview of the pages appears here.
                </div>
              ) : null}

              {phase === "done" && result ? (
                <div className="space-y-3">
                  {result.replaced.length ? <ReplacedNotice replaced={result.replaced} /> : null}
                  {result.skippedImages ? (
                    <Notice title={`${result.skippedImages} picture${result.skippedImages === 1 ? " was" : "s were"} left out`}>
                      {result.skippedImages === 1 ? "It's" : "They're"} in a format browsers can&apos;t draw, usually old Windows clip art (.emf or .wmf). In Word, right-click the picture, save it as PNG, insert it again and convert once more.
                    </Notice>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium">Preview</h2>
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Open full PDF
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="rounded-xl bg-muted/40 p-3 sm:p-5">
                    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                      {Array.from({ length: Math.min(result.pages, PREVIEW_PAGES) }, (_, i) => (
                        <li key={i}>
                          <a
                            href={`${result.url}#page=${i + 1}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={`Open page ${i + 1}`}
                          >
                            <div
                              className="overflow-hidden rounded-md border border-border bg-white shadow-sm transition-shadow group-hover:shadow-md"
                              style={{ aspectRatio: PAGE_RATIO[result.pageSize] }}
                            >
                              {previews[i] ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={previews[i]} alt={`Page ${i + 1}`} className="h-full w-full object-contain" />
                              ) : (
                                <div className="flex h-full items-center justify-center">
                                  <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
                                </div>
                              )}
                            </div>
                            <p className="mt-1.5 text-center text-[11px] tabular-nums text-muted-foreground">{i + 1}</p>
                          </a>
                        </li>
                      ))}
                    </ol>
                    {result.pages > PREVIEW_PAGES ? (
                      <p className="mt-3 text-center text-xs text-muted-foreground">
                        Showing the first {PREVIEW_PAGES} of {result.pages} pages. The download has everything.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <fieldset disabled={busy} className="space-y-5 rounded-xl border border-border bg-card p-4 disabled:opacity-70">
                <legend className="sr-only">PDF settings</legend>
                <Segmented
                  label="Page size"
                  value={settings.pageSize}
                  onChange={(v) => set("pageSize", v)}
                  options={[
                    { value: "letter", label: "Letter", hint: "8.5 × 11 in" },
                    { value: "a4", label: "A4", hint: "210 × 297 mm" },
                  ]}
                />
                <div className="space-y-1.5">
                  <Segmented
                    label="Margins"
                    value={settings.margins}
                    onChange={(v) => set("margins", v)}
                    options={[
                      { value: "normal", label: "Normal" },
                      { value: "narrow", label: "Narrow" },
                    ]}
                  />
                  <p className="text-[11px] text-muted-foreground">{settings.margins === "normal" ? "1 inch on every side" : "Half an inch on every side"}</p>
                </div>
                <div className="space-y-1.5">
                  <Segmented
                    label="Font"
                    value={settings.font}
                    onChange={(v) => set("font", v)}
                    options={[
                      { value: "sans", label: "Sans" },
                      { value: "serif", label: "Serif" },
                    ]}
                  />
                  <p className="text-[11px] text-muted-foreground">{settings.font === "sans" ? "Clean, like Arial or Calibri" : "Classic, like Times New Roman"}</p>
                </div>
                <Toggle checked={settings.pageNumbers} onChange={(v) => set("pageNumbers", v)} label="Page numbers" />
                {matched ? <p className="-mt-1 text-[11px] leading-relaxed text-muted-foreground">{matched} matched to your document.</p> : null}
              </fieldset>

              {phase === "done" && result && current ? (
                <div className="space-y-2">
                  <Button className="h-11 w-full" onClick={() => downloadBlob(result.blob, outName)}>
                    <Download className="mr-2 h-4 w-4" />
                    Download PDF
                  </Button>
                  <Button variant="outline" className="w-full text-xs" onClick={reset}>
                    Convert another
                  </Button>
                  <p className="text-center text-[11px] text-muted-foreground">
                    {result.pages} page{result.pages === 1 ? "" : "s"} · {formatBytes(result.blob.size)}
                  </p>
                </div>
              ) : (
                <Button className="h-11 w-full" onClick={() => void convert()} disabled={phase !== "ready" && phase !== "done"}>
                  {busy ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Converting…
                    </>
                  ) : phase === "done" ? (
                    <>
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Convert again
                    </>
                  ) : (
                    <>
                      Convert to PDF
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              )}
            </aside>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your document", body: "Drop in a .docx file. Plain text and Markdown files work too." },
            { title: "Pick page settings", body: "Letter or A4, margins, font and page numbers. We match your document where we can." },
            { title: "Download the PDF", body: "Check the page previews, then save a PDF that opens the same everywhere." },
          ]}
        />
        <RelatedTools className="pt-2" title="More PDF tools" slugs={["pdf-to-word", "merge-pdf", "image-to-pdf"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </div>
  )
}

function ReplacedNotice({ replaced }: { replaced: [string, string][] }) {
  const unknown = replaced.filter(([, to]) => to.includes("?")).length
  const shown = replaced.slice(0, 12)
  return (
    <Notice title="Some characters were simplified">
      <p>
        The built-in PDF fonts don&apos;t include {replaced.length === 1 ? "one character" : `${replaced.length} characters`} in this document.
        {unknown ? " Ones with no close match, such as Cyrillic or Chinese letters, show as ?." : " They were swapped for the closest match."}
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Replaced characters">
        {shown.map(([from, to]) => (
          <li key={from} className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
            {from} <span className="text-muted-foreground">→</span> {to || <span className="text-muted-foreground">removed</span>}
          </li>
        ))}
        {replaced.length > shown.length ? <li className="px-1 py-0.5 text-[11px]">+{replaced.length - shown.length} more</li> : null}
      </ul>
    </Notice>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
          checked ? "border-transparent bg-foreground" : "border-border bg-muted",
        )}
      >
        <span
          className={cn(
            "inline-block h-3.5 w-3.5 rounded-full bg-background shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-[3px]",
          )}
        />
      </button>
    </label>
  )
}
