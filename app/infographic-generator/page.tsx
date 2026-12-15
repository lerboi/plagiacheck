"use client"

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { ArrowDown, ArrowUp, BarChart3, Loader2, Plus, RotateCcw, Sparkles, Trash2, Undo2, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ExportActions } from "@/components/visual/ExportActions"
import { SvgPreview } from "@/components/visual/SvgPreview"
import { TokenCost, VisualNotice } from "@/components/visual/VisualNotice"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import {
  INFOGRAPHIC_LAYOUTS,
  INFOGRAPHIC_LIMITS as L,
  INFOGRAPHIC_THEMES,
  normalizeInfographicSpec,
  renderInfographic,
  type InfographicLayout,
  type InfographicSpec,
  type InfographicTheme,
} from "@/lib/svg-templates"
import { postVisual, type VisualFailure } from "@/lib/visual/api"
import { svgDataUrl } from "@/lib/visual/export"
import { useImageAccount } from "@/lib/visual/use-image-account"
import { cn, sanitizeFilename } from "@/lib/utils"

const PATH = "/infographic-generator"
const COST = 2
const MAX_CHARS = 10_000
const MIN_CHARS = 40

type Stat = { label: string; value: string }
type Section = { heading: string; body: string }

/** Editor state: same shape as the spec, with every list present. */
interface Draft {
  title: string
  intro: string
  stats: Stat[]
  sections: Section[]
  conclusion: string
}

const SAMPLE: InfographicSpec = {
  title: "Your headline goes here",
  intro: "One or two sentences that set up the topic for the reader.",
  stats: [
    { value: "75%", label: "Key figure" },
    { value: "3x", label: "Another figure" },
    { value: "12k", label: "Third figure" },
  ],
  sections: [
    { heading: "First point", body: "A short explanation of the first idea." },
    { heading: "Second point", body: "A short explanation of the second idea." },
    { heading: "Third point", body: "A short explanation of the third idea." },
    { heading: "Fourth point", body: "A short explanation of the fourth idea." },
  ],
  conclusion: "The main takeaway in one sentence.",
}

const FAQ_ITEMS = [
  {
    question: "What text works best?",
    answer:
      "Articles, essays, reports, lecture notes or a list of facts. Factual text with clear points and a few figures gives the best sections and key numbers. Each run takes up to 10,000 characters, and you can import a .pdf, .docx or .txt file.",
  },
  {
    question: "Will it add facts or statistics that aren't in my text?",
    answer:
      "It is told to use only what your text says and to leave the key figures out when your text has none. Still, check every number against your source before you share the infographic, and fix anything in the editor.",
  },
  {
    question: "Can I edit the infographic?",
    answer:
      "Yes. Change the title, intro, key figures, sections and takeaway, reorder or remove sections, and switch layout or colors. The preview redraws as you type, and edits are free.",
  },
  {
    question: "Which layout should I choose?",
    answer:
      "Classic has a header band, figure cards and numbered sections, and suits most topics. Cards uses large figure tiles and a two-column grid, good for overviews. Steps draws a vertical path, good for processes and how-to guides.",
  },
  {
    question: "Which formats can I download?",
    answer:
      "PNG at double size for slides, posters and social posts, PNG at actual size, or SVG, which stays sharp at any size and opens in Figma, Canva and Illustrator. Copy image puts a PNG on your clipboard.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Each infographic uses 2 image tokens. If the run fails or your text doesn't have enough to work with, the tokens are refunded automatically. Edits, layout and color changes are free.",
  },
]

interface InfographicResponse {
  result: { svg: string; title: string; spec?: InfographicSpec }
  remainingImageTokens?: number
}

function toDraft(spec: InfographicSpec): Draft {
  return {
    title: spec.title,
    intro: spec.intro ?? "",
    stats: spec.stats?.map((s) => ({ ...s })) ?? [],
    sections: spec.sections?.map((s) => ({ ...s })) ?? [],
    conclusion: spec.conclusion ?? "",
  }
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export default function InfographicGeneratorPage() {
  const { user, ready, balance, balanceKnown, syncImageBalance } = useImageAccount()
  const { toast } = useToast()

  const [text, setText] = useState("")
  const [layout, setLayout] = useState<InfographicLayout>("classic")
  const [theme, setTheme] = useState<InfographicTheme>("ocean")
  const [draft, setDraft] = useState<Draft | null>(null)
  const [original, setOriginal] = useState<Draft | null>(null)
  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState<VisualFailure | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const fill = (t: string) => {
    if (t.length > MAX_CHARS) {
      toast({ title: "Text shortened", description: `Only the first ${MAX_CHARS.toLocaleString()} characters were kept.` })
    }
    setText(t.slice(0, MAX_CHARS))
  }
  useHandoff(fill)

  const deferredDraft = useDeferredValue(draft)
  const svg = useMemo(() => (deferredDraft ? renderInfographic(deferredDraft, { layout, theme }) : ""), [deferredDraft, layout, theme])
  const layoutCards = useMemo(
    () => INFOGRAPHIC_LAYOUTS.map((l) => ({ ...l, src: svgDataUrl(renderInfographic(SAMPLE, { layout: l.value, theme })) })),
    [theme],
  )

  const generate = async () => {
    if (running || text.trim().length < MIN_CHARS) return
    if (!user) {
      setFailure({ kind: "signin", status: 401, message: "Sign in to use this tool." })
      return
    }
    setFailure(null)
    setRunning(true)
    const controller = new AbortController()
    abortRef.current = controller
    const res = await postVisual<InfographicResponse>(
      "/api/generate-image",
      { text: text.trim(), tool: "infographic", options: { layout, theme } },
      controller.signal,
    )
    setRunning(false)
    if (!res.ok) {
      if (res.failure) setFailure(res.failure)
      if (res.failure?.kind === "tokens") void syncImageBalance(null)
      return
    }
    void syncImageBalance(res.data.remainingImageTokens ?? null)
    const spec = normalizeInfographicSpec(res.data.result.spec ?? null)
    if (!spec) {
      setFailure({ kind: "retry", status: 502, message: "The infographic came back incomplete. Please try again." })
      return
    }
    const d = toDraft(spec)
    setDraft(d)
    setOriginal(d)
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const update = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const setStat = (i: number, patch: Partial<Stat>) =>
    setDraft((d) => (d ? { ...d, stats: d.stats.map((s, k) => (k === i ? { ...s, ...patch } : s)) } : d))
  const setSection = (i: number, patch: Partial<Section>) =>
    setDraft((d) => (d ? { ...d, sections: d.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) } : d))

  const edited = !!draft && !!original && JSON.stringify(draft) !== JSON.stringify(original)
  const tooShort = text.trim().length > 0 && text.trim().length < MIN_CHARS
  const fileName = sanitizeFilename(draft?.title, "infographic")

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={BarChart3}
        title="Infographic Generator"
        description="Paste an article, essay or notes and get an infographic of the key points and figures. Edit any text, change the layout and colors, and download a PNG or SVG."
        category="Image & Visual"
        iconColor="text-amber-500"
        iconBg="bg-amber-500/10 border-amber-500/20"
        categoryColor="text-amber-600 dark:text-amber-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
          {ready && !user ? <ToolSignInPrompt href={`/signin?next=${encodeURIComponent(PATH)}`} /> : null}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="info-text" className="text-xs font-medium text-muted-foreground">
                Your text
              </label>
              <div className="flex items-center gap-1">
                <ImportTextButton onText={(t) => fill(t)} />
                {text ? (
                  <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setText("")}>
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>
            <Textarea
              id="info-text"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  void generate()
                }
              }}
              placeholder="Paste an article, report, essay or your notes. The key points and figures become the infographic."
              className="min-h-[180px] resize-y text-sm leading-relaxed"
              maxLength={MAX_CHARS}
            />
            <p className="flex justify-between gap-2 text-[11px] text-muted-foreground">
              <span>{tooShort ? `Add a little more text (at least ${MIN_CHARS} characters).` : "Facts and figures come only from your text."}</span>
              <span className={cn("shrink-0 tabular-nums", text.length > MAX_CHARS * 0.95 && "text-amber-600 dark:text-amber-400")}>
                {text.length.toLocaleString()}/{MAX_CHARS.toLocaleString()}
              </span>
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="space-y-1.5">
              <div id="layout-label" className="text-xs font-medium text-muted-foreground">
                Layout
              </div>
              <div role="radiogroup" aria-labelledby="layout-label" className="grid grid-cols-3 gap-2">
                {layoutCards.map((l) => {
                  const active = layout === l.value
                  return (
                    <button
                      key={l.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setLayout(l.value)}
                      title={l.hint}
                      className={cn(
                        "overflow-hidden rounded-lg border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-foreground/50 ring-1 ring-foreground/30" : "border-border hover:border-foreground/25",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={l.src} alt="" className="block aspect-[4/3] w-full bg-muted object-cover object-top" />
                      <span className="block px-2 py-1.5">
                        <span className="block text-xs font-medium">{l.label}</span>
                        <span className="hidden text-[11px] leading-snug text-muted-foreground sm:block">{l.hint}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <div id="theme-label" className="text-xs font-medium text-muted-foreground">
                Colors
              </div>
              <div role="radiogroup" aria-labelledby="theme-label" className="grid grid-cols-4 gap-2 md:grid-cols-2">
                {(Object.keys(INFOGRAPHIC_THEMES) as InfographicTheme[]).map((key) => {
                  const t = INFOGRAPHIC_THEMES[key]
                  const active = theme === key
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTheme(key)}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-row",
                        active ? "border-foreground/50 ring-1 ring-foreground/30" : "border-border hover:border-foreground/25",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="h-5 w-5 shrink-0 rounded-full border border-border"
                        style={{ background: `linear-gradient(135deg, ${t.header[0]}, ${t.header[1]} 55%, ${t.accents[1]})` }}
                      />
                      {t.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-1.5 sm:ml-auto sm:w-64">
            <Button className="h-10 w-full" onClick={() => void generate()} disabled={running || text.trim().length < MIN_CHARS}>
              {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              {running ? "Building infographic..." : draft ? "Generate a new one" : "Generate infographic"}
            </Button>
            <TokenCost cost={COST} balance={balance} balanceKnown={balanceKnown} signedIn={!!user} />
          </div>
        </div>

        <VisualNotice failure={failure} path={PATH} onRetry={() => void generate()} onDismiss={() => setFailure(null)} />

        {running && !draft ? (
          <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-border bg-card/40" aria-live="polite">
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Pulling out the key points and figures...
            </p>
          </div>
        ) : null}

        {draft ? (
          <div ref={resultRef} className="grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3 lg:sticky lg:top-20 lg:self-start">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ExportActions svg={svg} fileName={fileName} />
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
                    }}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" />
                    Start over
                  </Button>
                </div>
              </div>
              <div className="lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto lg:rounded-xl">
                {svg ? <SvgPreview svg={svg} alt={`Infographic: ${draft.title}`} busy={running} /> : null}
              </div>
            </div>

            <div className="min-w-0 space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-medium">Edit the content</h2>
                <p className="text-[11px] text-muted-foreground">Changes are free.</p>
              </div>

              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <Field label="Title" htmlFor="info-title">
                  <Input id="info-title" value={draft.title} onChange={(e) => update({ title: e.target.value })} maxLength={L.title} className="h-9" />
                </Field>
                <Field label="Intro" htmlFor="info-intro">
                  <Textarea
                    id="info-intro"
                    value={draft.intro}
                    onChange={(e) => update({ intro: e.target.value })}
                    maxLength={L.intro}
                    placeholder="Optional"
                    className="min-h-[64px] resize-y text-sm"
                  />
                </Field>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Key figures</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={draft.stats.length >= L.stats}
                    onClick={() => update({ stats: [...draft.stats, { value: "", label: "" }] })}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
                {draft.stats.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No figures. Add up to {L.stats}, such as 82% or $4.2B.</p>
                ) : (
                  <ul className="space-y-2">
                    {draft.stats.map((s, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <Input
                          value={s.value}
                          onChange={(e) => setStat(i, { value: e.target.value })}
                          maxLength={L.statValue}
                          aria-label={`Figure ${i + 1} value`}
                          placeholder="82%"
                          className="h-9 w-24 shrink-0 font-medium tabular-nums"
                        />
                        <Input
                          value={s.label}
                          onChange={(e) => setStat(i, { label: e.target.value })}
                          maxLength={L.statLabel}
                          aria-label={`Figure ${i + 1} label`}
                          placeholder="What it measures"
                          className="h-9 min-w-0 flex-1"
                        />
                        <IconButton label={`Remove figure ${i + 1}`} onClick={() => update({ stats: draft.stats.filter((_, k) => k !== i) })}>
                          <X className="h-3.5 w-3.5" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Sections</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={draft.sections.length >= L.sections}
                    onClick={() => update({ sections: [...draft.sections, { heading: "", body: "" }] })}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
                <ol className="space-y-3">
                  {draft.sections.map((s, i) => (
                    <li key={i} className="space-y-1.5 rounded-lg border border-border/70 bg-background/40 p-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 shrink-0 text-center font-mono text-[11px] text-muted-foreground">{i + 1}</span>
                        <Input
                          value={s.heading}
                          onChange={(e) => setSection(i, { heading: e.target.value })}
                          maxLength={L.heading}
                          aria-label={`Section ${i + 1} heading`}
                          placeholder="Heading"
                          className="h-8 min-w-0 flex-1 font-medium"
                        />
                        <IconButton label={`Move section ${i + 1} up`} disabled={i === 0} onClick={() => update({ sections: move(draft.sections, i, i - 1) })}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          label={`Move section ${i + 1} down`}
                          disabled={i === draft.sections.length - 1}
                          onClick={() => update({ sections: move(draft.sections, i, i + 1) })}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton label={`Remove section ${i + 1}`} onClick={() => update({ sections: draft.sections.filter((_, k) => k !== i) })}>
                          <X className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                      <Textarea
                        value={s.body}
                        onChange={(e) => setSection(i, { body: e.target.value })}
                        maxLength={L.body}
                        aria-label={`Section ${i + 1} text`}
                        className="min-h-[60px] resize-y text-sm"
                      />
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-xl border border-border bg-card p-4">
                <Field label="Takeaway" htmlFor="info-conclusion">
                  <Textarea
                    id="info-conclusion"
                    value={draft.conclusion}
                    onChange={(e) => update({ conclusion: e.target.value })}
                    maxLength={L.conclusion}
                    placeholder="Optional"
                    className="min-h-[60px] resize-y text-sm"
                  />
                </Field>
              </div>
            </div>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Paste your text", body: "An article, essay, report or notes. Import a PDF or Word file if you prefer." },
            { title: "Pick a layout", body: "Classic, Cards or Steps, in one of four color themes. Switch any time." },
            { title: "Edit and download", body: "Fix any wording or figure, then save a PNG or SVG." },
          ]}
        />
        <RelatedTools className="pt-2" title="More visual tools" slugs={["chart-generator", "thumbnail-generator", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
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
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  )
}
