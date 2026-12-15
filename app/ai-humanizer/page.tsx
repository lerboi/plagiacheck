"use client"

import { useMemo, useState } from "react"
import { Trash2, Wand2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { DiffView } from "@/components/tool-kit/DiffView"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { KeepTermsField } from "@/components/writing/KeepTermsField"
import { ToolNotice } from "@/components/writing/ToolNotice"
import { EmptyResult, InputStats, Pane, RunButton, ShortcutHint } from "@/components/writing/ToolShell"
import { useDraft, useRunShortcut } from "@/components/writing/use-input-helpers"
import { useWritingTool } from "@/components/writing/use-writing-tool"
import { useHandoff } from "@/hooks/use-handoff"
import { changedPercent, diffWords } from "@/lib/text-diff"
import { parseTerms } from "@/lib/writing/terms"
import { countWords, estimateTokens, MAX_INPUT_CHARS } from "@/lib/writing/text-stats"
import type { HumanizeResult, HumanizeTone } from "@/lib/writing/types"

const PATH = "/ai-humanizer"

const TONES: { value: HumanizeTone; label: string; hint: string }[] = [
  { value: "casual", label: "Casual", hint: "Conversational, everyday words" },
  { value: "professional", label: "Professional", hint: "Clear and confident, no slang" },
  { value: "academic", label: "Academic", hint: "Precise, measured, no contractions" },
  { value: "friendly", label: "Friendly", hint: "Warm and encouraging" },
  { value: "persuasive", label: "Persuasive", hint: "Confident, benefit-led" },
  { value: "creative", label: "Creative", hint: "Vivid, varied rhythm" },
]

type Intensity = "light" | "balanced" | "strong"
const INTENSITY: { value: Intensity; label: string; hint: string; level: number }[] = [
  { value: "light", label: "Light", hint: "Fix stiff phrasing, keep the sentence structure", level: 25 },
  { value: "balanced", label: "Balanced", hint: "Also vary sentence length and flow", level: 50 },
  { value: "strong", label: "Strong", hint: "Restructure freely within each paragraph", level: 80 },
]
const intensityFor = (level: number): Intensity => (level <= 30 ? "light" : level <= 65 ? "balanced" : "strong")

const FAQ_ITEMS = [
  {
    question: "What does the AI Humanizer do?",
    answer:
      "It rewrites stiff, formulaic text so it reads naturally: it cuts stock phrases and filler, varies sentence length, prefers plain and specific words, and keeps your meaning, facts, numbers, names and citations. It works on any text that sounds robotic, whether a person or a tool drafted it.",
  },
  {
    question: "What do Tone and Intensity change?",
    answer:
      "Tone sets the vocabulary and register, from casual to academic. Intensity sets how much the structure changes: Light only fixes stiff phrasing, Balanced also reshapes sentences for flow, and Strong reorganizes freely within each paragraph.",
  },
  {
    question: "Is this a way to get past AI detectors?",
    answer:
      "No, and it isn't built for that. It's for making writing clearer and more natural to read. Rewording doesn't change whose ideas they are. If your school or course has rules about AI tools, follow them and disclose AI help where it's required.",
  },
  {
    question: "Will it change my meaning?",
    answer:
      "It's instructed to keep every fact and claim, but Strong intensity takes more freedom with structure. Use the Changes view to see exactly what was edited and proofread the result before you use it.",
  },
  {
    question: "How is \"words changed\" calculated?",
    answer:
      "The result is compared with your original word by word. The percentage is the share of your original words that were replaced or removed, so it reflects real edits rather than a rough estimate.",
  },
  {
    question: "How much does it cost, and is there a limit?",
    answer:
      "One text token per 6 characters of input, up to 50,000 characters per run. If a run fails or comes back empty, the tokens are refunded automatically.",
  },
]

interface Result {
  input: string
  output: string
  tone: HumanizeTone
  level: number
  missingTerms: string[]
}

export default function AiHumanizerPage() {
  const { user, remaining, failure, clearFailure, call } = useWritingTool()
  const [text, setText] = useState("")
  const [tone, setTone] = useState<HumanizeTone>("professional")
  const [intensity, setIntensity] = useState<Intensity>("balanced")
  const [keep, setKeep] = useState("")
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [view, setView] = useState<"clean" | "changes">("clean")

  useDraft("ai-humanizer", text, setText)
  useHandoff((t) => {
    setText(t)
    setResult(null)
  })

  const cost = estimateTokens(text)
  const tooLong = text.length > MAX_INPUT_CHARS
  const canRun = !!text.trim() && !tooLong && !running

  const run = async () => {
    if (!canRun) return
    const source = text
    const level = INTENSITY.find((i) => i.value === intensity)!.level
    setRunning(true)
    const res = await call<HumanizeResult>("humanize", source, { tone, level, keep: parseTerms(keep) })
    setRunning(false)
    if (!res.ok) return
    const r = res.data.result
    setResult({ input: source, output: r.humanizedText, tone: r.tone, level: r.level, missingTerms: r.missingTerms ?? [] })
  }

  useRunShortcut(() => void run())

  const ops = useMemo(() => (result ? diffWords(result.input, result.output) : []), [result])
  const changed = result ? changedPercent(result.input, result.output, ops) : 0
  const toneLabel = (t: HumanizeTone) => TONES.find((x) => x.value === t)?.label ?? t
  const intensityLabel = (level: number) => INTENSITY.find((i) => i.value === intensityFor(level))?.label ?? ""

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Wand2}
        title="AI Humanizer"
        description="Make stiff, formulaic writing read naturally. Choose a tone and how much to change, keep key terms exactly, and see every edit."
        category="Writing Tools"
        iconColor="text-pink-500"
        iconBg="bg-pink-500/10 border-pink-500/20"
        categoryColor="text-pink-600 dark:text-pink-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
          <div className="space-y-4">
            <Segmented label="Tone" value={tone} onChange={setTone} options={TONES} size="sm" />
            <div className="space-y-1">
              <Segmented label="Intensity" value={intensity} onChange={setIntensity} options={INTENSITY} size="sm" />
              <p className="text-[11px] text-muted-foreground">{INTENSITY.find((i) => i.value === intensity)?.hint}.</p>
            </div>
          </div>
          <KeepTermsField id="humanize-keep" value={keep} onChange={setKeep} />
        </div>

        <ToolNotice failure={failure} path={PATH} onRetry={() => void run()} onDismiss={clearFailure} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            className="focus-within:border-foreground/25"
            title={<label htmlFor="humanize-input">Your text</label>}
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
                  <RunButton label="Humanize" runningLabel="Rewriting..." running={running} disabled={!canRun} onClick={() => void run()} />
                </div>
              </div>
            }
          >
            <Textarea
              id="humanize-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste text that sounds stiff or robotic, such as a draft, an email or notes."
              className="min-h-[340px] resize-y rounded-none border-0 bg-transparent px-3 py-3 text-base leading-relaxed shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:text-[15px]"
            />
          </Pane>

          <Pane
            title={
              result ? (
                <span className="flex flex-wrap items-center gap-x-1.5">
                  Rewritten
                  <span className="font-normal text-muted-foreground">
                    · {toneLabel(result.tone)}, {intensityLabel(result.level).toLowerCase()}
                  </span>
                </span>
              ) : (
                "Rewritten"
              )
            }
            actions={
              result ? (
                <Segmented
                  label="View"
                  hideLabel
                  size="sm"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "clean", label: "Clean" },
                    { value: "changes", label: "Changes" },
                  ]}
                />
              ) : null
            }
            footer={
              result ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      <span className="tabular-nums text-foreground">{countWords(result.input).toLocaleString()}</span> to{" "}
                      <span className="tabular-nums text-foreground">{countWords(result.output).toLocaleString()}</span> words ·{" "}
                      <span className="tabular-nums text-foreground">{changed}%</span> of words changed
                    </p>
                    <ResultActions text={result.output} fileName="rewritten" docTitle="Rewritten text" excludeTargets={[PATH]} />
                  </div>
                  {result.missingTerms.length ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Not kept exactly: {result.missingTerms.join(", ")}. Check these in the result.
                    </p>
                  ) : null}
                  {changed === 0 ? (
                    <p className="text-xs text-muted-foreground">No words changed. Try Balanced or Strong intensity for a bigger rewrite.</p>
                  ) : null}
                </div>
              ) : null
            }
          >
            {result ? (
              <div className="max-h-[560px] min-h-[340px] overflow-y-auto px-3 py-3 text-base leading-relaxed md:text-[15px]">
                {view === "changes" ? (
                  <DiffView before={result.input} after={result.output} ops={ops} className="text-base md:text-[15px]" />
                ) : (
                  <div className="whitespace-pre-wrap break-words">{result.output}</div>
                )}
              </div>
            ) : (
              <EmptyResult icon={Wand2} busy={running}>
                {running ? "Rewriting your text..." : "The rewritten text appears here."}
              </EmptyResult>
            )}
          </Pane>
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your text", body: "Paste it or import a .docx, .pdf or .txt file. List any terms that must stay exactly as written." },
            { title: "Choose tone and intensity", body: "Pick the register you need and how much the sentences may change." },
            { title: "Review every edit", body: "Switch to Changes to see what was reworded, then copy, download or send it on." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["paraphraser", "grammar-checker", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
