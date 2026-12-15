"use client"

import { useState } from "react"
import { FileText, Trash2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LabeledSlider } from "@/components/writing/LabeledSlider"
import { ToolNotice } from "@/components/writing/ToolNotice"
import { EmptyResult, InputStats, Pane, RunButton, ShortcutHint } from "@/components/writing/ToolShell"
import { useDraft, useRunShortcut } from "@/components/writing/use-input-helpers"
import { useWritingTool } from "@/components/writing/use-writing-tool"
import { useHandoff } from "@/hooks/use-handoff"
import { cn } from "@/lib/utils"
import { countWords, estimateTokens, formatMinutes, MAX_INPUT_CHARS, readingMinutes } from "@/lib/writing/text-stats"
import type { SummaryFormat, SummaryResult } from "@/lib/writing/types"

const PATH = "/summarizer"

const FORMATS: { value: SummaryFormat; label: string; hint: string }[] = [
  { value: "paragraph", label: "Paragraph", hint: "Flowing prose" },
  { value: "bullets", label: "Bullet points", hint: "One point per bullet, most important first" },
  { value: "takeaways", label: "Takeaways", hint: "A one-line TL;DR plus key takeaways" },
  { value: "notes", label: "Study notes", hint: "Headings, bullets and key terms" },
  { value: "outline", label: "Outline", hint: "Numbered sections following the text's structure" },
]

const FOCUS_PRESETS = ["main argument", "methods", "findings", "key terms", "dates and events", "causes and effects"]

const FAQ_ITEMS = [
  {
    question: "How does the length slider work?",
    answer:
      "It sets the summary's target length as a share of your text, and shows that target in words before you run. The result reports the actual word count. If the first draft lands far from the target, it's automatically redone once to get closer.",
  },
  {
    question: "Which format should I use?",
    answer:
      "Paragraph reads as prose, good for abstracts. Bullet points list one idea per line. Takeaways gives a one-line TL;DR plus the key points. Study notes groups points under headings and pulls out key terms with definitions. Outline follows the text's own structure with numbered sections and sub-points.",
  },
  {
    question: "What does Focus do?",
    answer:
      "It tells the summary what to prioritize, such as methods, findings or key terms. Leave it empty for a general summary. If the text says little about your focus, the summary says so instead of inventing detail.",
  },
  {
    question: "Will the summary add anything that isn't in my text?",
    answer:
      "It's instructed to use only what your text says and to keep names, numbers and dates exactly. Still, check anything you plan to quote or rely on against the original.",
  },
  {
    question: "How long can the input be?",
    answer:
      "Up to 50,000 characters per run, roughly 8,000 words. For longer material, such as a whole book, summarize it chapter by chapter.",
  },
  {
    question: "How much does a summary cost?",
    answer:
      "One text token per 6 characters of the text you paste, whatever the summary length. If a run fails, the tokens are refunded automatically.",
  },
]

function targetFor(words: number, percent: number): number {
  return Math.max(Math.min(12, words), Math.round((words * percent) / 100))
}

export default function SummarizerPage() {
  const { user, remaining, failure, clearFailure, call } = useWritingTool()
  const [text, setText] = useState("")
  const [format, setFormat] = useState<SummaryFormat>("paragraph")
  const [percent, setPercent] = useState(25)
  const [focus, setFocus] = useState("")
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<SummaryResult | null>(null)

  useDraft("summarizer", text, setText)
  useHandoff((t) => {
    setText(t)
    setResult(null)
  })

  const words = countWords(text)
  const target = targetFor(words, percent)
  const cost = estimateTokens(text)
  const tooLong = text.length > MAX_INPUT_CHARS
  const canRun = !!text.trim() && !tooLong && !running

  const run = async () => {
    if (!canRun) return
    setRunning(true)
    const res = await call<SummaryResult>("summarize", text, { format, length: percent, focus: focus.trim() })
    setRunning(false)
    if (res.ok) setResult(res.data.result)
  }

  useRunShortcut(() => void run())

  const ratio = result ? Math.round((result.wordCount / Math.max(1, result.inputWords)) * 100) : 0

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileText}
        title="Summarizer"
        description="Condense articles, readings and notes to the length you choose, as a paragraph, bullet points, takeaways, study notes or an outline."
        category="Writing Tools"
        iconColor="text-green-500"
        iconBg="bg-green-500/10 border-green-500/20"
        categoryColor="text-green-600 dark:text-green-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-5 rounded-xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
          <div className="space-y-1">
            <Segmented label="Format" value={format} onChange={setFormat} options={FORMATS} size="sm" />
            <p className="text-[11px] text-muted-foreground">{FORMATS.find((f) => f.value === format)?.hint}.</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Length</span>
              <span className="tabular-nums text-muted-foreground">
                {percent}% of the text{words ? <span className="text-foreground"> · about {target.toLocaleString()} words</span> : null}
              </span>
            </div>
            <LabeledSlider
              min={5}
              max={90}
              step={5}
              value={percent}
              onChange={setPercent}
              label="Summary length"
              valueText={`${percent}% of the text${words ? `, about ${target} words` : ""}`}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="summary-focus" className="text-xs font-medium text-muted-foreground">
              Focus <span className="font-normal">(optional)</span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                id="summary-focus"
                value={focus}
                onChange={(e) => setFocus(e.target.value.slice(0, 120))}
                placeholder="e.g. methods and findings"
                className="h-8 text-sm sm:max-w-xs"
                autoComplete="off"
              />
              <div className="flex flex-wrap gap-1.5">
                {FOCUS_PRESETS.map((p) => {
                  const on = focus.trim().toLowerCase() === p
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setFocus(on ? "" : p)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-foreground/30 bg-foreground/5 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {p}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <ToolNotice failure={failure} path={PATH} onRetry={() => void run()} onDismiss={clearFailure} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            className="focus-within:border-foreground/25"
            title={<label htmlFor="summary-input">Text to summarize</label>}
            actions={
              <>
                <ImportTextButton onText={(t) => setText(t)} disabled={running} />
                {text ? (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setText("")} disabled={running}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear
                  </Button>
                ) : null}
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2">
                <InputStats text={text} cost={cost} remaining={user ? remaining : null} />
                <div className="flex items-center gap-2">
                  <ShortcutHint />
                  <RunButton label="Summarize" runningLabel="Summarizing..." running={running} disabled={!canRun} onClick={() => void run()} />
                </div>
              </div>
            }
          >
            <Textarea
              id="summary-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste an article, a reading, lecture notes or a chapter. Headings help the summary follow the structure."
              className="min-h-[340px] resize-y rounded-none border-0 bg-transparent px-3 py-3 text-base leading-relaxed shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:text-[15px]"
            />
          </Pane>

          <Pane
            title={
              result ? (
                <span className="flex flex-wrap items-center gap-x-1.5">
                  Summary
                  <span className="font-normal text-muted-foreground">
                    · {FORMATS.find((f) => f.value === result.format)?.label}
                    {result.focus ? `, focus: ${result.focus}` : ""}
                  </span>
                </span>
              ) : (
                "Summary"
              )
            }
            actions={result ? <ResultActions text={result.markdown} markdown fileName="summary" docTitle="Summary" excludeTargets={[PATH]} /> : null}
            footer={
              result ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                  <Stat label="Words" value={`${result.wordCount.toLocaleString()} of ${result.inputWords.toLocaleString()}`} />
                  <Stat label="Target" value={`${result.targetWords.toLocaleString()} (${result.lengthPercent}%)`} />
                  <Stat label="Compressed to" value={`${ratio}% of the original`} />
                  <Stat
                    label="Reading time"
                    value={`${formatMinutes(readingMinutes(result.inputWords))} to ${formatMinutes(readingMinutes(result.wordCount))}`}
                  />
                </dl>
              ) : null
            }
          >
            {result ? (
              <div className="max-h-[600px] min-h-[340px] overflow-y-auto px-4 py-3">
                <SummaryView result={result} />
              </div>
            ) : (
              <EmptyResult icon={FileText} busy={running}>
                {running ? "Reading and summarizing..." : "Your summary appears here."}
              </EmptyResult>
            )}
          </Pane>
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your text", body: "Paste it or import a .docx, .pdf or .txt file, up to 50,000 characters." },
            { title: "Pick a format and length", body: "Set the length, choose prose, bullets, takeaways, study notes or an outline, and an optional focus." },
            { title: "Use it", body: "Copy it, download a Word file, or turn it into flashcards or a quiz." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["flashcards", "quiz-generator", "paraphraser"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function SummaryView({ result }: { result: SummaryResult }) {
  const prose = "text-base leading-relaxed md:text-[15px]"
  switch (result.format) {
    case "paragraph":
      return (
        <div className={cn("space-y-3", prose)}>
          {result.summary
            .split(/\n\s*\n/)
            .filter((p) => p.trim())
            .map((p, i) => (
              <p key={i}>{p.trim()}</p>
            ))}
        </div>
      )
    case "bullets":
      return (
        <ul className={cn("list-disc space-y-2 pl-5 marker:text-muted-foreground", prose)}>
          {result.bulletPoints.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>
      )
    case "takeaways":
      return (
        <div className={cn("space-y-4", prose)}>
          {result.tldr ? (
            <p className="rounded-lg border border-border bg-muted/40 px-3 py-2.5">
              <span className="mr-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">TL;DR</span>
              {result.tldr}
            </p>
          ) : null}
          {result.bulletPoints.length ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Key takeaways</h3>
              <ol className="list-decimal space-y-2 pl-5 marker:text-muted-foreground">
                {result.bulletPoints.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      )
    case "notes":
    case "outline":
      return (
        <div className={cn("space-y-5", prose)}>
          {(result.sections ?? []).map((s, i) => (
            <div key={i} className="space-y-1.5">
              <h3 className="text-sm font-semibold">
                {result.format === "outline" ? `${i + 1}. ` : ""}
                {s.heading}
              </h3>
              <ul className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
                {s.items.map((it, j) => (
                  <li key={j}>
                    {it.text}
                    {it.sub.length ? (
                      <ul className="mt-1 list-[circle] space-y-1 pl-5 text-muted-foreground">
                        {it.sub.map((x, k) => (
                          <li key={k}>{x}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {result.keyTerms?.length ? (
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold">Key terms</h3>
              <dl className="space-y-1.5">
                {result.keyTerms.map((k, i) => (
                  <div key={i}>
                    <dt className="inline font-medium">{k.term}: </dt>
                    <dd className="inline text-muted-foreground">{k.definition}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      )
  }
}
