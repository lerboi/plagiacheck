"use client"

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { FileSpreadsheet, Loader2, PieChart, RotateCcw, Sparkles, Table2, Undo2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ExportActions } from "@/components/visual/ExportActions"
import { GridEditor } from "@/components/visual/GridEditor"
import { SvgPreview } from "@/components/visual/SvgPreview"
import { TokenCost, VisualNotice } from "@/components/visual/VisualNotice"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { downloadText } from "@/lib/files/download"
import {
  CHART_PALETTES,
  buildChartSvg,
  isChartSpecEmpty,
  isDataChartType,
  normalizeChartSpec,
  type ChartPalette,
  type ChartSpec,
  type ChartTheme,
  type ChartType,
  type DataChartType,
} from "@/lib/svg-templates"
import { postVisual, type VisualFailure } from "@/lib/visual/api"
import {
  SAMPLE_TABLE,
  draftToSpec,
  gridShape,
  gridToCsv,
  specToDraft,
  tableToDraft,
  type ChartDraft,
  type ChartGrid,
} from "@/lib/visual/chart-grid"
import { useImageAccount } from "@/lib/visual/use-image-account"
import { cn, sanitizeFilename } from "@/lib/utils"

const PATH = "/chart-generator"
const COST = 2
const MAX_CHARS = 10_000
const MAX_TABLE_CHARS = 200_000

type Mode = "describe" | "paste"
type Requested = "auto" | ChartType

const TYPE_OPTIONS: { value: Requested; label: string; hint: string }[] = [
  { value: "auto", label: "Pick for me", hint: "Chooses the best fit for your description" },
  { value: "bar", label: "Bar chart", hint: "Compare numbers across categories" },
  { value: "line", label: "Line chart", hint: "A trend over time or steps" },
  { value: "pie", label: "Pie chart", hint: "Parts of a whole" },
  { value: "flowchart", label: "Flowchart", hint: "Steps of a process, in order" },
  { value: "mindmap", label: "Mind map", hint: "One idea and its branches" },
  { value: "timeline", label: "Timeline", hint: "Dated events in order" },
  { value: "comparison", label: "Comparison table", hint: "Items side by side" },
]

const DATA_TYPES: { value: DataChartType; label: string }[] = [
  { value: "bar", label: "Bar" },
  { value: "line", label: "Line" },
  { value: "pie", label: "Pie" },
]

const TYPE_NAMES: Record<ChartType, string> = {
  bar: "Bar chart",
  line: "Line chart",
  pie: "Pie chart",
  flowchart: "Flowchart",
  mindmap: "Mind map",
  timeline: "Timeline",
  comparison: "Comparison table",
}

const EXAMPLES = [
  {
    label: "Revenue by quarter",
    text: "Quarterly revenue in USD. 2024: Q1 42,000, Q2 48,500, Q3 45,100, Q4 53,800. 2025: Q1 51,000, Q2 56,200, Q3 60,300, Q4 64,900.",
  },
  { label: "Survey results", text: "How 400 students get to campus: walk 38%, bus 27%, bike 15%, car 12%, train 8%." },
  {
    label: "Photosynthesis",
    text: "Steps of photosynthesis: light is absorbed by chlorophyll, water is split and oxygen is released, ATP and NADPH are made, the Calvin cycle fixes carbon dioxide, glucose is produced.",
  },
  {
    label: "World War II",
    text: "Key events of World War II: 1939 Germany invades Poland; 1940 Battle of Britain; 1941 attack on Pearl Harbor; 1942 Battle of Stalingrad begins; 1944 D-Day landings; 1945 the war ends.",
  },
  {
    label: "Compare languages",
    text: "Compare Python, JavaScript and Java on typing, main use, learning curve, speed and package manager.",
  },
]

const FAQ_ITEMS = [
  {
    question: "Which charts can I make?",
    answer:
      "Bar, line and pie charts for numbers, and flowcharts, mind maps, timelines and comparison tables for ideas. Choose a type or let the tool pick one that fits your description.",
  },
  {
    question: "Will it make up numbers?",
    answer:
      "No. It only charts numbers that appear in your description. If there are none, it draws a flowchart, mind map, timeline or comparison instead, or tells you there is nothing to chart and refunds your tokens. Check the values in the table before you share a chart.",
  },
  {
    question: "Can I change the chart after it's made?",
    answer:
      "Yes. Edit the title, labels and values in the table under the preview, add or remove rows and series, switch between bar, line and pie, and change the colors or theme. The chart redraws as you type, and edits are free.",
  },
  {
    question: "Can I chart data from a spreadsheet?",
    answer:
      "Copy the cells from Excel, Google Sheets or a CSV file and paste them under Paste data, or open a .csv file. Labels go in the first column and each other column becomes a series. This mode is free and runs in your browser.",
  },
  {
    question: "Which formats can I download?",
    answer:
      "PNG at double size for slides and documents, PNG at actual size, or SVG, which stays sharp at any size and opens in Figma, Illustrator and most editors. Copy image puts a PNG on your clipboard so you can paste it straight into a document.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Describe it uses 2 image tokens per chart. If the run fails or finds nothing to chart, the tokens are refunded automatically. Paste data and every edit afterwards are free.",
  },
]

interface ChartResponse {
  result: { svg: string; chartType: ChartType; title: string; description?: string; spec?: ChartSpec }
  remainingImageTokens?: number
  tokensUsed?: number
}

export default function ChartGeneratorPage() {
  const { user, ready, balance, balanceKnown, syncImageBalance } = useImageAccount()
  const { toast } = useToast()

  const [mode, setMode] = useState<Mode>("describe")
  const [text, setText] = useState("")
  const [requested, setRequested] = useState<Requested>("auto")
  const [table, setTable] = useState("")
  const [tableType, setTableType] = useState<DataChartType>("bar")
  const [tableTitle, setTableTitle] = useState("")
  const [tableError, setTableError] = useState<string | null>(null)
  const [tableNote, setTableNote] = useState<string | null>(null)

  const [draft, setDraft] = useState<ChartDraft | null>(null)
  const [original, setOriginal] = useState<ChartDraft | null>(null)
  const [theme, setTheme] = useState<ChartTheme>("light")
  const [palette, setPalette] = useState<ChartPalette>("vivid")
  const [showValues, setShowValues] = useState(true)

  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState<VisualFailure | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  useHandoff((t) => {
    setMode("describe")
    setText(t.slice(0, MAX_CHARS))
  })

  const deferredDraft = useDeferredValue(draft)
  const spec = useMemo(() => (deferredDraft ? draftToSpec(deferredDraft) : null), [deferredDraft])
  const svg = useMemo(
    () => (spec ? buildChartSvg(spec, { theme, palette, showValues }) : ""),
    [spec, theme, palette, showValues],
  )
  const empty = spec ? isChartSpecEmpty(spec) : false

  const showResult = (d: ChartDraft) => {
    setDraft(d)
    setOriginal(d)
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const generate = async () => {
    if (running || !text.trim()) return
    if (!user) {
      setFailure({ kind: "signin", status: 401, message: "Sign in to use this tool." })
      return
    }
    setFailure(null)
    setRunning(true)
    const controller = new AbortController()
    abortRef.current = controller
    const res = await postVisual<ChartResponse>(
      "/api/generate-image",
      {
        text: text.trim(),
        tool: "chart",
        options: { chartType: requested === "auto" ? "auto-detect" : requested, theme, palette },
      },
      controller.signal,
    )
    setRunning(false)
    if (!res.ok) {
      if (res.failure) setFailure(res.failure)
      if (res.failure?.kind === "tokens") void syncImageBalance(null)
      return
    }
    void syncImageBalance(res.data.remainingImageTokens ?? null)
    const returned = normalizeChartSpec(res.data.result.spec ?? null)
    if (!returned) {
      setFailure({ kind: "retry", status: 502, message: "The chart came back incomplete. Please try again." })
      return
    }
    showResult(specToDraft(returned))
  }

  const makeFromTable = () => {
    const out = tableToDraft(table, tableType, tableTitle.trim())
    if (!out.draft) {
      setTableError(out.error ?? "That table couldn't be read.")
      setTableNote(null)
      return
    }
    setTableError(null)
    setTableNote(out.note ?? null)
    showResult({ ...out.draft, title: out.draft.title || "Chart" })
  }

  const openCsv = async (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_TABLE_CHARS) {
      toast({ title: "File too large", description: "Open a CSV under 200 KB, or paste the rows you need.", variant: "destructive" })
      return
    }
    try {
      setTable((await file.text()).slice(0, MAX_TABLE_CHARS))
      setTableError(null)
      if (!tableTitle.trim()) setTableTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "))
    } catch {
      toast({ title: "Couldn't open that file", variant: "destructive" })
    }
  }

  const update = (patch: Partial<ChartDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const setGrid = (grid: ChartGrid) => update({ grid })

  const fileName = sanitizeFilename(draft?.title, "chart")
  const isData = draft ? isDataChartType(draft.chartType) : false
  const edited = !!draft && !!original && JSON.stringify(draft) !== JSON.stringify(original)
  const multiSeriesPie = draft?.chartType === "pie" && draft.grid.columns.length > 2

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={PieChart}
        title="Chart Generator"
        description="Describe your data or idea in plain words, or paste a table. Edit the values, switch chart types and download a PNG or SVG."
        category="Image & Visual"
        iconColor="text-teal-500"
        iconBg="bg-teal-500/10 border-teal-500/20"
        categoryColor="text-teal-600 dark:text-teal-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
          <Segmented
            label="How do you want to start?"
            hideLabel
            value={mode}
            onChange={(m) => {
              setMode(m)
              setFailure(null)
            }}
            options={[
              { value: "describe", label: "Describe it", hint: "Write what to chart. Uses 2 image tokens." },
              { value: "paste", label: "Paste data", hint: "Paste a table from a spreadsheet. Free." },
            ]}
          />

          {mode === "describe" ? (
            <div className="space-y-4">
              {ready && !user ? <ToolSignInPrompt href={`/signin?next=${encodeURIComponent(PATH)}`} /> : null}
              <div className="space-y-1.5">
                <label htmlFor="chart-text" className="text-xs font-medium text-muted-foreground">
                  What should the chart show?
                </label>
                <Textarea
                  id="chart-text"
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      void generate()
                    }
                  }}
                  placeholder="For example: Monthly website visitors in 2025: Jan 12,400, Feb 13,100, Mar 15,800, Apr 15,200, May 17,900, Jun 19,300."
                  className="min-h-[140px] resize-y text-sm leading-relaxed"
                  maxLength={MAX_CHARS}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">Try:</span>
                    {EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => setText(ex.text)}
                        className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                  <span className={cn("text-[11px] tabular-nums text-muted-foreground", text.length > MAX_CHARS * 0.95 && "text-amber-600 dark:text-amber-400")}>
                    {text.length.toLocaleString()}/{MAX_CHARS.toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="space-y-1.5 sm:w-64">
                  <label htmlFor="chart-type" className="text-xs font-medium text-muted-foreground">
                    Chart type
                  </label>
                  <Select value={requested} onValueChange={(v) => setRequested(v as Requested)}>
                    <SelectTrigger id="chart-type" className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TYPE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">{TYPE_OPTIONS.find((o) => o.value === requested)?.hint}</p>
                </div>
                <div className="flex-1 space-y-1.5 sm:max-w-xs sm:ml-auto">
                  <Button className="h-10 w-full" onClick={() => void generate()} disabled={running || !text.trim()}>
                    {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                    {running ? "Building chart..." : draft ? "Generate a new chart" : "Generate chart"}
                  </Button>
                  <TokenCost cost={COST} balance={balance} balanceKnown={balanceKnown} signedIn={!!user} />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="chart-table" className="text-xs font-medium text-muted-foreground">
                    Paste a table: labels in the first column, numbers in the next
                  </label>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setTable(SAMPLE_TABLE)}>
                      <Table2 className="mr-1 h-3.5 w-3.5" />
                      Sample
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => fileRef.current?.click()}>
                      <FileSpreadsheet className="mr-1 h-3.5 w-3.5" />
                      Open CSV
                    </Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                      className="sr-only"
                      tabIndex={-1}
                      onChange={(e) => {
                        void openCsv(e.target.files?.[0])
                        e.target.value = ""
                      }}
                    />
                  </div>
                </div>
                <Textarea
                  id="chart-table"
                  value={table}
                  onChange={(e) => {
                    setTable(e.target.value.slice(0, MAX_TABLE_CHARS))
                    setTableError(null)
                  }}
                  placeholder={"Month, Visitors\nJan, 12400\nFeb, 13100\nMar, 15800"}
                  spellCheck={false}
                  className="min-h-[140px] resize-y font-mono text-xs leading-relaxed"
                />
                <p className="text-[11px] text-muted-foreground">
                  Works with cells copied from Excel or Google Sheets, CSV, and Markdown tables. Extra columns become extra series.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <Segmented label="Chart type" value={tableType} onChange={setTableType} options={DATA_TYPES} />
                <div className="space-y-1.5 sm:w-64">
                  <label htmlFor="chart-table-title" className="text-xs font-medium text-muted-foreground">
                    Title
                  </label>
                  <Input
                    id="chart-table-title"
                    value={tableTitle}
                    onChange={(e) => setTableTitle(e.target.value)}
                    placeholder="Website visitors, 2025"
                    maxLength={90}
                    className="h-10"
                  />
                </div>
                <div className="space-y-1.5 sm:ml-auto sm:w-56">
                  <Button className="h-10 w-full" onClick={makeFromTable} disabled={!table.trim()}>
                    <Table2 className="mr-2 h-4 w-4" />
                    Make chart
                  </Button>
                  <p className="text-center text-[11px] text-muted-foreground">Free · runs in your browser</p>
                </div>
              </div>
              {tableError ? (
                <p role="alert" className="text-sm text-destructive">
                  {tableError}
                </p>
              ) : null}
            </div>
          )}
        </div>

        <VisualNotice
          failure={failure}
          path={PATH}
          onRetry={() => void generate()}
          onDismiss={() => setFailure(null)}
        />

        {running && !draft ? (
          <div className="flex aspect-[16/9] items-center justify-center rounded-xl border border-dashed border-border bg-card/40" aria-live="polite">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Reading your description and laying out the chart...
            </p>
          </div>
        ) : null}

        {draft ? (
          <div ref={resultRef} className="grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{TYPE_NAMES[draft.chartType]}</span>
                  {edited ? " · edited" : ""}
                </p>
                <div className="flex items-center gap-1">
                  {edited ? (
                    <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setDraft(original)}>
                      <Undo2 className="mr-1 h-3.5 w-3.5" />
                      Undo edits
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => {
                      setDraft(null)
                      setOriginal(null)
                      setTableNote(null)
                    }}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" />
                    Start over
                  </Button>
                </div>
              </div>

              {svg ? <SvgPreview svg={svg} alt={`${TYPE_NAMES[draft.chartType]}: ${draft.title}`} busy={running} /> : null}
              {empty ? (
                <p className="text-sm text-amber-600 dark:text-amber-400" role="status">
                  {draft.chartType === "pie"
                    ? "A pie chart needs at least one positive value in the first value column."
                    : "Nothing to draw yet. Fill in the table below."}
                </p>
              ) : null}
              {tableNote ? <p className="text-xs text-muted-foreground">{tableNote}</p> : null}

              <div className="flex flex-wrap items-center gap-2">
                <ExportActions svg={svg} fileName={fileName} />
                {isData ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 text-xs"
                    onClick={() => downloadText(gridToCsv(draft.grid), `${fileName}.csv`, "text/csv;charset=utf-8")}
                  >
                    <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                    Data as CSV
                  </Button>
                ) : null}
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-medium">Edit the data</h2>
                  <p className="text-[11px] text-muted-foreground">Changes redraw instantly and are free.</p>
                </div>
                <GridEditor
                  grid={draft.grid}
                  shape={gridShape(draft.chartType)}
                  onChange={setGrid}
                  activeColumns={draft.chartType === "pie" ? 2 : undefined}
                />
                {multiSeriesPie ? (
                  <p className="text-[11px] text-muted-foreground">
                    A pie chart shows the first value column only. Switch to bar or line to see every series.
                  </p>
                ) : null}
              </div>
            </div>

            <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1.5">
                  <label htmlFor="chart-title" className="text-xs font-medium text-muted-foreground">
                    Title
                  </label>
                  <Input id="chart-title" value={draft.title} onChange={(e) => update({ title: e.target.value })} maxLength={90} className="h-9" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="chart-subtitle" className="text-xs font-medium text-muted-foreground">
                    Subtitle
                  </label>
                  <Input
                    id="chart-subtitle"
                    value={draft.description}
                    onChange={(e) => update({ description: e.target.value })}
                    maxLength={240}
                    placeholder="Optional"
                    className="h-9"
                  />
                </div>
                {draft.chartType === "mindmap" ? (
                  <div className="space-y-1.5">
                    <label htmlFor="chart-center" className="text-xs font-medium text-muted-foreground">
                      Central idea
                    </label>
                    <Input id="chart-center" value={draft.center} onChange={(e) => update({ center: e.target.value })} maxLength={60} className="h-9" />
                  </div>
                ) : null}
                {isData ? (
                  <>
                    <Segmented
                      label="Chart type"
                      value={draft.chartType as DataChartType}
                      onChange={(t) => update({ chartType: t })}
                      options={DATA_TYPES}
                      size="sm"
                    />
                    {draft.chartType !== "pie" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1.5">
                          <label htmlFor="chart-x" className="text-xs font-medium text-muted-foreground">
                            X axis
                          </label>
                          <Input id="chart-x" value={draft.xLabel} onChange={(e) => update({ xLabel: e.target.value })} maxLength={40} placeholder="Optional" className="h-9" />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="chart-y" className="text-xs font-medium text-muted-foreground">
                            Y axis
                          </label>
                          <Input id="chart-y" value={draft.yLabel} onChange={(e) => update({ yLabel: e.target.value })} maxLength={40} placeholder="Optional" className="h-9" />
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>

              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <Segmented
                  label="Background"
                  value={theme}
                  onChange={setTheme}
                  options={[
                    { value: "light", label: "Light" },
                    { value: "dark", label: "Dark" },
                  ]}
                  size="sm"
                />
                <div className="space-y-1.5">
                  <label htmlFor="chart-palette" className="text-xs font-medium text-muted-foreground">
                    Colors
                  </label>
                  <Select value={palette} onValueChange={(v) => setPalette(v as ChartPalette)}>
                    <SelectTrigger id="chart-palette" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CHART_PALETTES) as ChartPalette[]).map((key) => (
                        <SelectItem key={key} value={key}>
                          <span className="flex items-center gap-2">
                            <span className="flex" aria-hidden="true">
                              {CHART_PALETTES[key].colors.slice(0, 5).map((c) => (
                                <span key={c} className="h-3 w-3 rounded-full border border-background" style={{ backgroundColor: c }} />
                              ))}
                            </span>
                            {CHART_PALETTES[key].label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {isData ? (
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-muted-foreground">Show values on the chart</span>
                    <input
                      type="checkbox"
                      checked={showValues}
                      onChange={(e) => setShowValues(e.target.checked)}
                      className="h-4 w-4 cursor-pointer accent-foreground"
                    />
                  </label>
                ) : null}
              </div>
            </aside>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Describe or paste", body: "Write what to chart in plain words, or paste a table from a spreadsheet." },
            { title: "Check and edit", body: "Fix any value or label in the table, switch chart types and pick colors. Edits are free." },
            { title: "Download", body: "Save a sharp PNG for slides and documents, or an SVG that scales to any size." },
          ]}
        />
        <RelatedTools className="pt-2" title="More visual tools" slugs={["infographic-generator", "thumbnail-generator", "image-to-text"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
