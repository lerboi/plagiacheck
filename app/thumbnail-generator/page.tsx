"use client"

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { ImagePlus, Loader2, RotateCcw, Sparkles, Undo2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { Segmented } from "@/components/tool-kit/Segmented"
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
import {
  THUMBNAIL_DEFAULT_PALETTE,
  THUMBNAIL_SIZES,
  THUMBNAIL_STYLES,
  normalizeHex,
  normalizeThumbnailSpec,
  renderThumbnail,
  sanitizePalette,
  type ThumbnailPalette,
  type ThumbnailSize,
  type ThumbnailSpec,
  type ThumbnailStyle,
} from "@/lib/svg-templates"
import { postVisual, type VisualFailure } from "@/lib/visual/api"
import { svgDataUrl } from "@/lib/visual/export"
import { useImageAccount } from "@/lib/visual/use-image-account"
import { cn, sanitizeFilename } from "@/lib/utils"

const PATH = "/thumbnail-generator"
const COST = 2
const MAX_CHARS = 500

const SIZE_OPTIONS = (Object.keys(THUMBNAIL_SIZES) as ThumbnailSize[]).map((key) => ({
  value: key,
  label: THUMBNAIL_SIZES[key].label,
  hint: THUMBNAIL_SIZES[key].hint,
}))

const COLOR_FIELDS: { key: keyof Required<ThumbnailPalette>; label: string }[] = [
  { key: "from", label: "Main" },
  { key: "to", label: "Second" },
  { key: "text", label: "Text" },
  { key: "accent", label: "Accent" },
]

const FAQ_ITEMS = [
  {
    question: "Which sizes can I make?",
    answer:
      "Blog / OG at 1200 × 630 for link previews on blogs and social sites, YouTube at 1280 × 720, Square at 1080 × 1080 for Instagram and LinkedIn, and Portrait at 1080 × 1350 for the Instagram feed. You can switch size after generating without paying again.",
  },
  {
    question: "How are the styles different?",
    answer:
      "Bold gradient uses a saturated color blend with big type. Minimal is light and quiet with plenty of space. Editorial pairs a serif headline with a color panel, like a magazine. Dark tech puts neon accents on a dark grid. Playful uses bright colors and shapes.",
  },
  {
    question: "Can I change the text and colors after it's made?",
    answer:
      "Yes. Edit the title, subtitle, label and all four colors, and switch style or size. The preview updates as you type, and changes are free.",
  },
  {
    question: "Why does a color look slightly different from what I picked?",
    answer:
      "When a color combination would make the text hard to read, the background is darkened or lightened just enough to keep good contrast.",
  },
  {
    question: "Which file should I download?",
    answer:
      "PNG at actual size is ready to upload anywhere. JPG is smaller, which helps with upload limits such as YouTube's 2 MB. SVG stays sharp at any size and opens in Figma, Canva and Illustrator if you want to add a photo or logo.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Each generation uses 2 image tokens and is refunded automatically if it fails. Editing text and colors, and switching style or size, are free.",
  },
]

interface ThumbnailResponse {
  result: { svg: string; title: string; style: string; spec?: ThumbnailSpec }
  remainingImageTokens?: number
}

function sampleSpec(text: string): ThumbnailSpec {
  const title = text.trim().split("\n")[0]?.slice(0, 120) || "Your title goes here"
  return { title, subtitle: "A short supporting line", vibe: "GUIDE", palette: THUMBNAIL_DEFAULT_PALETTE }
}

export default function ThumbnailGeneratorPage() {
  const { user, ready, balance, balanceKnown, syncImageBalance } = useImageAccount()

  const [text, setText] = useState("")
  const [style, setStyle] = useState<ThumbnailStyle>("gradient")
  const [size, setSize] = useState<ThumbnailSize>("og")
  const [spec, setSpec] = useState<ThumbnailSpec | null>(null)
  const [original, setOriginal] = useState<ThumbnailSpec | null>(null)
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<keyof ThumbnailPalette, string>>>({})
  const [running, setRunning] = useState(false)
  const [failure, setFailure] = useState<VisualFailure | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  useHandoff((t) => setText(t.slice(0, MAX_CHARS)))

  const deferredText = useDeferredValue(text)
  const deferredSpec = useDeferredValue(spec)
  const svg = useMemo(() => (deferredSpec ? renderThumbnail(deferredSpec, { style, size }) : ""), [deferredSpec, style, size])
  // Style cards preview the current design, or the typed title before the first run.
  const cardSpec = useMemo(() => deferredSpec ?? sampleSpec(deferredText), [deferredSpec, deferredText])
  const styleCards = useMemo(
    () =>
      THUMBNAIL_STYLES.map((s) => ({
        ...s,
        src: svgDataUrl(renderThumbnail(cardSpec, { style: s.value, size: "og" })),
      })),
    [cardSpec],
  )

  const palette = sanitizePalette(spec?.palette)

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
    const res = await postVisual<ThumbnailResponse>(
      "/api/generate-image",
      { text: text.trim(), tool: "thumbnail", options: { style, size } },
      controller.signal,
    )
    setRunning(false)
    if (!res.ok) {
      if (res.failure) setFailure(res.failure)
      if (res.failure?.kind === "tokens") void syncImageBalance(null)
      return
    }
    void syncImageBalance(res.data.remainingImageTokens ?? null)
    const next = normalizeThumbnailSpec(res.data.result.spec ?? null)
    if (!next) {
      setFailure({ kind: "retry", status: 502, message: "The design came back incomplete. Please try again." })
      return
    }
    setSpec(next)
    setOriginal(next)
    setHexDrafts({})
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const update = (patch: Partial<ThumbnailSpec>) => setSpec((s) => (s ? { ...s, ...patch } : s))
  const setColor = (key: keyof ThumbnailPalette, value: string) => {
    const hex = normalizeHex(value)
    if (!hex) return
    setSpec((s) => (s ? { ...s, palette: { ...sanitizePalette(s.palette), [key]: hex } } : s))
  }

  const edited = !!spec && !!original && JSON.stringify(spec) !== JSON.stringify(original)
  const dims = THUMBNAIL_SIZES[size]
  const fileName = `${sanitizeFilename(spec?.title, "thumbnail")}-${dims.width}x${dims.height}`

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={ImagePlus}
        title="Thumbnail Generator"
        description="Type a title or topic and get a cover image for a blog post, video or social post. Pick a style and size, then fine-tune the text and colors."
        category="Image & Visual"
        iconColor="text-violet-500"
        iconBg="bg-violet-500/10 border-violet-500/20"
        categoryColor="text-violet-600 dark:text-violet-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
          {ready && !user ? <ToolSignInPrompt href={`/signin?next=${encodeURIComponent(PATH)}`} /> : null}

          <div className="space-y-1.5">
            <label htmlFor="thumb-text" className="text-xs font-medium text-muted-foreground">
              Title or topic
            </label>
            <Textarea
              id="thumb-text"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  void generate()
                }
              }}
              placeholder="10 study habits that actually raise your grades"
              className="min-h-[76px] resize-y text-base"
              maxLength={MAX_CHARS}
            />
            <p className="flex justify-between gap-2 text-[11px] text-muted-foreground">
              <span>Type the exact title to keep your wording, or describe the topic and a title is written for you.</span>
              <span className="shrink-0 tabular-nums">
                {text.length}/{MAX_CHARS}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground" id="style-label">
              Style
            </div>
            <div role="radiogroup" aria-labelledby="style-label" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {styleCards.map((s) => {
                const active = style === s.value
                return (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setStyle(s.value)}
                    className={cn(
                      "group overflow-hidden rounded-lg border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-foreground/50 ring-1 ring-foreground/30" : "border-border hover:border-foreground/25",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.src} alt="" className="block aspect-[1200/630] w-full bg-muted object-cover" />
                    <span className="block px-2 py-1.5">
                      <span className="block text-xs font-medium">{s.label}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{s.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <Segmented label="Size" value={size} onChange={setSize} options={SIZE_OPTIONS} size="sm" />
              <p className="text-[11px] text-muted-foreground">{dims.hint} pixels</p>
            </div>
            <div className="space-y-1.5 sm:w-64">
              <Button className="h-10 w-full" onClick={() => void generate()} disabled={running || !text.trim()}>
                {running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                {running ? "Designing..." : spec ? "Generate a new design" : "Generate thumbnail"}
              </Button>
              <TokenCost cost={COST} balance={balance} balanceKnown={balanceKnown} signedIn={!!user} />
            </div>
          </div>
        </div>

        <VisualNotice failure={failure} path={PATH} onRetry={() => void generate()} onDismiss={() => setFailure(null)} />

        {running && !spec ? (
          <div
            className="flex items-center justify-center rounded-xl border border-dashed border-border bg-card/40"
            style={{ aspectRatio: `${dims.width} / ${dims.height}`, maxHeight: 520 }}
            aria-live="polite"
          >
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Picking colors and setting the type...
            </p>
          </div>
        ) : null}

        {spec ? (
          <div ref={resultRef} className="grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{THUMBNAIL_STYLES.find((s) => s.value === style)?.label}</span>
                  {` · ${dims.width} × ${dims.height}`}
                  {edited ? " · edited" : ""}
                </p>
                <div className="flex items-center gap-1">
                  {edited ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => {
                        setSpec(original)
                        setHexDrafts({})
                      }}
                    >
                      <Undo2 className="mr-1 h-3.5 w-3.5" />
                      Undo edits
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => {
                      setSpec(null)
                      setOriginal(null)
                    }}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" />
                    Start over
                  </Button>
                </div>
              </div>
              <div className={cn("mx-auto", size === "portrait" ? "max-w-md" : size === "square" ? "max-w-lg" : "")}>
                {svg ? <SvgPreview svg={svg} alt={`Thumbnail: ${spec.title}`} busy={running} /> : null}
              </div>
              <ExportActions svg={svg} fileName={fileName} jpeg jpegBackground={palette.from} primaryScale={1} />
            </div>

            <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                <div className="space-y-1.5">
                  <label htmlFor="thumb-title" className="text-xs font-medium text-muted-foreground">
                    Title
                  </label>
                  <Textarea
                    id="thumb-title"
                    value={spec.title}
                    onChange={(e) => update({ title: e.target.value.slice(0, 120) })}
                    className="min-h-[64px] resize-y text-sm"
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="thumb-subtitle" className="text-xs font-medium text-muted-foreground">
                    Subtitle
                  </label>
                  <Input
                    id="thumb-subtitle"
                    value={spec.subtitle ?? ""}
                    onChange={(e) => update({ subtitle: e.target.value })}
                    maxLength={100}
                    placeholder="Optional"
                    className="h-9"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="thumb-label" className="text-xs font-medium text-muted-foreground">
                    Label
                  </label>
                  <Input
                    id="thumb-label"
                    value={spec.vibe ?? ""}
                    onChange={(e) => update({ vibe: e.target.value })}
                    maxLength={24}
                    placeholder="Optional, e.g. GUIDE"
                    className="h-9"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="text-xs font-medium text-muted-foreground">Colors</div>
                <div className="grid grid-cols-2 gap-2">
                  {COLOR_FIELDS.map(({ key, label }) => (
                    <div key={key} className="space-y-1">
                      <label htmlFor={`thumb-color-${key}`} className="text-[11px] text-muted-foreground">
                        {label}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={palette[key]}
                          onChange={(e) => {
                            setColor(key, e.target.value)
                            setHexDrafts((d) => ({ ...d, [key]: undefined }))
                          }}
                          aria-label={`${label} color picker`}
                          className="h-8 w-8 shrink-0 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
                        />
                        <Input
                          id={`thumb-color-${key}`}
                          value={hexDrafts[key] ?? palette[key]}
                          onChange={(e) => {
                            const v = e.target.value.slice(0, 9)
                            setHexDrafts((d) => ({ ...d, [key]: v }))
                            if (/^#?[0-9a-f]{6}$/i.test(v.trim())) setColor(key, v.trim())
                          }}
                          onBlur={() => setHexDrafts((d) => ({ ...d, [key]: undefined }))}
                          spellCheck={false}
                          className="h-8 px-2 font-mono text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  If text would be hard to read, the background is adjusted slightly to keep it legible.
                </p>
              </div>
            </aside>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Type a title", body: "Enter the exact title, or describe the topic and let a title be written for you." },
            { title: "Pick a look", body: "Choose one of five styles and the size for your platform. Switch freely afterwards." },
            { title: "Tweak and download", body: "Edit the text and colors, then save a PNG, JPG or SVG." },
          ]}
        />
        <RelatedTools className="pt-2" title="More visual tools" slugs={["infographic-generator", "chart-generator", "image-converter"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
