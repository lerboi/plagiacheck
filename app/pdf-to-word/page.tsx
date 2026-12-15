"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { AlertTriangle, ArrowRight, Download, FileText, FileType, Loader2, RotateCcw, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { BlocksPreview } from "@/components/files/BlocksPreview"
import { FileDropzone } from "@/components/files/FileDropzone"
import { PdfPasswordPrompt } from "@/components/files/PdfPasswordPrompt"
import { Nav } from "@/components/nav"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useToast } from "@/hooks/use-toast"
import type { Block } from "@/lib/files/doc-model"
import { downloadBlob, downloadText } from "@/lib/files/download"
import { formatBytes, withExtension } from "@/lib/files/format"
import { cn } from "@/lib/utils"

type Mode = "editable" | "exact"
type Phase = "idle" | "opening" | "password" | "ready" | "converting" | "done"

const MAX_SIZE = 80 * 1024 * 1024
const MAX_PAGES = 300

const FAQ_ITEMS = [
  {
    question: "Is my PDF uploaded?",
    answer:
      "No. The PDF is read and converted entirely inside your browser, so confidential files such as transcripts, contracts or unpublished work never leave your device.",
  },
  {
    question: "What's the difference between Editable and Exact layout?",
    answer:
      "Editable rebuilds the document as real Word text: headings, paragraphs, bullet and numbered lists, bold and italic, and embedded pictures. It's what you want when you need to edit or reuse the content. Exact layout places each page as a picture in Word, so it looks identical to the PDF but the text can't be edited.",
  },
  {
    question: "Why does my converted document look different from the PDF?",
    answer:
      "PDFs store positioned letters, not paragraphs. Editable mode reconstructs the structure from the layout, which works very well for essays, reports and articles. Complex layouts with many columns, text boxes or tables may need a little tidying in Word. Use Exact layout when appearance matters more than editing.",
  },
  {
    question: "My PDF is a scan. Will it work?",
    answer:
      "Scanned PDFs are photos of pages and contain no text to extract. Exact layout will still give you a Word file that looks right. To get editable text from a scan, run the pages through our Image to Text tool, which reads text from images with AI.",
  },
  {
    question: "Can I convert password-protected PDFs?",
    answer: "Yes. You'll be asked for the password, which is only used locally to open the file.",
  },
  {
    question: "Is there a size limit?",
    answer: `Files up to ${formatBytes(MAX_SIZE)} and ${MAX_PAGES} pages. Large documents take a little longer because every page is analysed on your device.`,
  },
]

export default function PdfToWordPage() {
  const { toast } = useToast()
  const [phase, setPhase] = useState<Phase>("idle")
  const [file, setFile] = useState<File | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [thumb, setThumb] = useState<string | null>(null)
  const [wrongPassword, setWrongPassword] = useState(false)
  const [mode, setMode] = useState<Mode>("editable")
  const [includeImages, setIncludeImages] = useState(true)
  const [pageBreaks, setPageBreaks] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<{ blob: Blob; blocks: Block[]; text: string; mode: Mode; scanned: boolean } | null>(null)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const cancelRef = useRef(false)

  useEffect(
    () => () => {
      cancelRef.current = true
      void docRef.current?.destroy()
    },
    [],
  )

  const reset = () => {
    cancelRef.current = true
    void docRef.current?.destroy()
    docRef.current = null
    setFile(null)
    setThumb(null)
    setResult(null)
    setNumPages(0)
    setWrongPassword(false)
    setPhase("idle")
  }

  const open = async (f: File, password?: string) => {
    setPhase("opening")
    const { openPdf, renderThumbnail, PdfPasswordError } = await import("@/lib/files/pdf")
    try {
      const doc = await openPdf(await f.arrayBuffer(), password)
      void docRef.current?.destroy()
      docRef.current = doc
      setNumPages(doc.numPages)
      setWrongPassword(false)
      setPhase("ready")
      const first = await doc.getPage(1)
      setThumb(await renderThumbnail(first, 160))
    } catch (error) {
      if (error instanceof PdfPasswordError) {
        setWrongPassword(error.incorrect)
        setPhase("password")
        return
      }
      toast({ title: "Couldn't open this PDF", description: error instanceof Error ? error.message : undefined, variant: "destructive" })
      reset()
    }
  }

  const onFiles = (files: File[]) => {
    const f = files[0]
    if (!f) return
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      toast({ title: "That's not a PDF", description: "Choose a .pdf file. For Word to PDF, use the Word to PDF tool.", variant: "destructive" })
      return
    }
    if (f.size > MAX_SIZE) {
      toast({ title: "File too large", description: `PDFs up to ${formatBytes(MAX_SIZE)} are supported.`, variant: "destructive" })
      return
    }
    setFile(f)
    setResult(null)
    void open(f)
  }

  const convert = async () => {
    const doc = docRef.current
    if (!doc || !file) return
    cancelRef.current = false
    setPhase("converting")
    const total = Math.min(doc.numPages, MAX_PAGES)
    setProgress({ done: 0, total })
    try {
      const pdf = await import("@/lib/files/pdf")
      const { pdfPagesToBlocks, blocksToPlainText } = await import("@/lib/files/pdf-structure")
      const { blocksToDocx } = await import("@/lib/files/docx-build")
      let blocks: Block[] = []
      let scanned = false
      let firstPageSize = { widthPt: 612, heightPt: 792 }

      if (mode === "exact") {
        for (let n = 1; n <= total; n++) {
          if (cancelRef.current) return
          const page = await doc.getPage(n)
          const vp = page.getViewport({ scale: 1 })
          if (n === 1) firstPageSize = { widthPt: vp.width, heightPt: vp.height }
          const canvas = await pdf.renderPage(page, { scale: 2 })
          const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9))
          if (jpeg) {
            blocks.push({
              type: "image",
              data: new Uint8Array(await jpeg.arrayBuffer()),
              mime: "image/jpeg",
              width: (vp.width * 96) / 72,
              height: (vp.height * 96) / 72,
            })
          }
          page.cleanup()
          setProgress({ done: n, total })
        }
      } else {
        const pages = []
        let chars = 0
        let imageCount = 0
        for (let n = 1; n <= total; n++) {
          if (cancelRef.current) return
          const page = await doc.getPage(n)
          const { text, images } = await pdf.getPageContent(page, { images: includeImages })
          chars += text.items.reduce((c, it) => c + it.str.trim().length, 0)
          imageCount += images.length
          pages.push({
            ...text,
            images: images.map((img) => ({
              top: img.y + img.height,
              block: {
                type: "image" as const,
                data: img.png,
                mime: "image/png" as const,
                width: (img.width * 96) / 72,
                height: (img.height * 96) / 72,
              },
            })),
          })
          page.cleanup()
          setProgress({ done: n, total })
        }
        blocks = pdfPagesToBlocks(pages, { pageBreaks })
        // Barely any text but pictures on the pages: almost certainly a scan.
        scanned = chars < total * 20 && (imageCount > 0 || !includeImages)
      }

      const blob = await blocksToDocx(blocks, {
        title: file.name.replace(/\.pdf$/i, ""),
        page: mode === "exact" ? { ...firstPageSize, marginPt: 0 } : undefined,
      })
      setResult({ blob, blocks, text: mode === "editable" ? blocksToPlainText(blocks) : "", mode, scanned })
      setPhase("done")
    } catch (error) {
      console.error(error)
      toast({ title: "Conversion failed", description: "This PDF couldn't be converted. Try Exact layout mode.", variant: "destructive" })
      setPhase("ready")
    }
  }

  const outName = file ? withExtension(file.name, "docx") : "document.docx"
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileType}
        title="PDF to Word"
        description="Turn a PDF into an editable Word document. Headings, paragraphs, lists, bold text and pictures come across, and nothing is uploaded."
        category="Convert & PDF"
        iconColor="text-blue-600"
        iconBg="bg-blue-600/10 border-blue-600/20"
        categoryColor="text-red-600 dark:text-red-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {phase === "idle" ? (
          <FileDropzone
            accept=".pdf,application/pdf"
            onFiles={onFiles}
            title="Drop a PDF to convert to Word"
            hint={`One PDF up to ${formatBytes(MAX_SIZE)} · password-protected files supported`}
            icon={FileType}
            hue={221}
          />
        ) : null}

        {phase === "opening" ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card/40 py-20 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Opening {file?.name}…
          </div>
        ) : null}

        {phase === "password" && file ? (
          <PdfPasswordPrompt fileName={file.name} incorrect={wrongPassword} onSubmit={(pw) => void open(file, pw)} onCancel={reset} />
        ) : null}

        {(phase === "ready" || phase === "converting" || phase === "done") && file ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <div className="flex items-center gap-4 rounded-xl border border-border bg-card/40 p-3">
                <div className="flex h-[92px] w-[70px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="First page" className="h-full w-full object-contain" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {numPages} page{numPages === 1 ? "" : "s"} · {formatBytes(file.size)}
                    {numPages > MAX_PAGES ? ` · first ${MAX_PAGES} pages will be converted` : ""}
                  </p>
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={reset} disabled={phase === "converting"} aria-label="Remove file">
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {phase === "converting" ? (
                <div className="space-y-2 rounded-xl border border-border bg-card/40 p-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {progress.done < progress.total ? `Reading page ${progress.done + 1} of ${progress.total}` : "Building your Word document"}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                </div>
              ) : null}

              {phase === "done" && result ? (
                <div className="space-y-3">
                  {result.scanned ? (
                    <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                      <div className="space-y-1">
                        <p className="font-medium">This looks like a scanned PDF</p>
                        <p className="text-muted-foreground">
                          It has little or no selectable text, so there was almost nothing to make editable. Use{" "}
                          <button type="button" className="underline underline-offset-4" onClick={() => setMode("exact")}>
                            Exact layout
                          </button>{" "}
                          for a faithful copy, or read the text with{" "}
                          <Link href="/image-to-text" className="underline underline-offset-4">
                            Image to Text
                          </Link>
                          .
                        </p>
                      </div>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium">Preview</h2>
                    <span className="text-xs text-muted-foreground">{result.mode === "exact" ? "Pages as pictures" : `${result.blocks.length} blocks`}</span>
                  </div>
                  <div className="max-h-[640px] overflow-auto rounded-xl bg-muted/40 p-3 sm:p-5">
                    <BlocksPreview blocks={result.blocks} limit={result.mode === "exact" ? 6 : 250} />
                  </div>
                </div>
              ) : null}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <Segmented
                  label="Conversion"
                  value={mode}
                  onChange={(m) => setMode(m)}
                  options={[
                    { value: "editable", label: "Editable text" },
                    { value: "exact", label: "Exact layout" },
                  ]}
                />
                <p className="-mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  {mode === "editable"
                    ? "Rebuilds headings, paragraphs and lists as real Word text you can edit."
                    : "Each page becomes a picture in Word. Looks identical, but text isn't editable."}
                </p>
                {mode === "editable" ? (
                  <div className="space-y-2.5">
                    <Toggle checked={includeImages} onChange={setIncludeImages} label="Include pictures" />
                    <Toggle checked={pageBreaks} onChange={setPageBreaks} label="Keep page breaks" />
                  </div>
                ) : null}
              </div>

              {phase === "done" && result && result.mode === mode ? (
                <div className="space-y-2">
                  <Button className="h-11 w-full" onClick={() => downloadBlob(result.blob, outName)}>
                    <Download className="mr-2 h-4 w-4" />
                    Download .docx
                  </Button>
                  <div className="flex gap-2">
                    {result.text ? (
                      <Button variant="outline" className="flex-1 text-xs" onClick={() => downloadText(result.text, withExtension(file.name, "txt"))}>
                        <FileText className="mr-1.5 h-3.5 w-3.5" />
                        Text only (.txt)
                      </Button>
                    ) : null}
                    <Button variant="outline" className="flex-1 text-xs" onClick={reset}>
                      Convert another
                    </Button>
                  </div>
                  <p className="text-center text-[11px] text-muted-foreground">{formatBytes(result.blob.size)} Word document</p>
                </div>
              ) : (
                <Button className="h-11 w-full" onClick={() => void convert()} disabled={phase !== "ready" && phase !== "done"}>
                  {phase === "converting" ? (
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
                      Convert to Word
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
            { title: "Add your PDF", body: "Drop it in. Password-protected PDFs work too; the password stays on your device." },
            { title: "Choose a mode", body: "Editable text rebuilds real paragraphs and lists. Exact layout keeps the look." },
            { title: "Download .docx", body: "Open it in Word, Google Docs or Pages and keep working." },
          ]}
        />
        <RelatedTools className="pt-2" title="More PDF tools" slugs={["word-to-pdf", "merge-pdf", "split-pdf"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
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
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
