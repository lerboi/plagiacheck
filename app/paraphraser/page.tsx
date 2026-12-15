"use client"

import { useMemo, useState } from "react"
import { Loader2, RefreshCw, TextCursorInput, Trash2, X } from "lucide-react"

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
import { SentenceSpans } from "@/components/writing/SentenceSpans"
import { ToolNotice } from "@/components/writing/ToolNotice"
import { EmptyResult, InputStats, Pane, RunButton, ShortcutHint } from "@/components/writing/ToolShell"
import { useDraft, useRunShortcut } from "@/components/writing/use-input-helpers"
import { useWritingTool } from "@/components/writing/use-writing-tool"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { changedPercent, diffWords } from "@/lib/text-diff"
import { splitSentences } from "@/lib/writing/sentences"
import { parseTerms } from "@/lib/writing/terms"
import { countWords, estimateTokens, MAX_INPUT_CHARS } from "@/lib/writing/text-stats"
import type { ParaphraseLength, ParaphraseMode, ParaphraseResult } from "@/lib/writing/types"

const PATH = "/paraphraser"

const MODES: { value: ParaphraseMode; label: string; hint: string }[] = [
  { value: "standard", label: "Standard", hint: "Balanced rewrite in the same register" },
  { value: "fluency", label: "Fluency", hint: "Smoother, clearer phrasing" },
  { value: "formal", label: "Formal", hint: "More formal vocabulary, no contractions" },
  { value: "simple", label: "Simple", hint: "Short sentences and common words" },
  { value: "creative", label: "Creative", hint: "Freer wording and rhythm" },
  { value: "academic", label: "Academic", hint: "Scholarly tone, measured claims" },
]

const LENGTHS: { value: ParaphraseLength; label: string; hint: string }[] = [
  { value: "shorter", label: "Shorter", hint: "About 70-85% of the original length" },
  { value: "same", label: "Same", hint: "Within about 10% of the original length" },
  { value: "longer", label: "Longer", hint: "About 115-135% of the original length" },
]

const modeLabel = (m: ParaphraseMode) => MODES.find((x) => x.value === m)?.label ?? m

const FAQ_ITEMS = [
  {
    question: "What do the modes do?",
    answer:
      "Standard rewrites in the same register. Fluency smooths awkward phrasing. Formal raises the register and drops contractions. Simple uses short sentences and common words. Creative takes more freedom with wording and rhythm. Academic aims for a scholarly tone with measured claims.",
  },
  {
    question: "What does the Length setting do?",
    answer:
      "Shorter aims for about 70-85% of your word count by cutting repetition, Same stays within about 10%, and Longer aims for about 115-135% by spelling out links between ideas. It never adds new facts. The result shows the actual word counts so you can check.",
  },
  {
    question: "Can I paraphrase just part of my text?",
    answer:
      "Yes. Select a passage in the input box and choose Paraphrase selection. Only that passage is rewritten and charged; the rest of your text stays exactly as it was, and the result shows the whole document with the change highlighted in Changes view.",
  },
  {
    question: "How do I keep certain words the same?",
    answer:
      "List them under Keep unchanged, separated by commas, such as names, technical terms or a quote. The rewrite is asked to copy them exactly, and if any of them doesn't come through unchanged, the result tells you which.",
  },
  {
    question: "Can I see other ways to phrase one sentence?",
    answer:
      "Click any sentence in the result, then Get alternatives. You'll see up to three rewrites of that sentence and can swap one in. This costs tokens for that sentence only.",
  },
  {
    question: "Do I still need to cite a paraphrased source?",
    answer:
      "Yes. Rewording someone else's ideas doesn't make them yours, so cite the original source. The Citation Generator can format the reference for you.",
  },
  {
    question: "How much does it cost, and is there a limit?",
    answer:
      "One text token per 6 characters of the text being paraphrased (only the selection, if you paraphrase a selection). The limit is 50,000 characters per run. If a run fails, the tokens are refunded automatically.",
  },
]

interface Result {
  /** Input as it was when the run started. */
  input: string
  /** Full document after the rewrite (the whole text, or the text with the selection replaced). */
  output: string
  mode: ParaphraseMode
  length: ParaphraseLength
  missingTerms: string[]
  partial: boolean
}

interface Alternatives {
  index: number
  status: "idle" | "loading" | "done" | "error"
  options: string[]
  error?: string
}

function trimRange(text: string, start: number, end: number) {
  let a = start
  let b = end
  while (a < b && /\s/.test(text[a])) a++
  while (b > a && /\s/.test(text[b - 1])) b--
  return b > a ? { start: a, end: b } : null
}

export default function ParaphraserPage() {
  const { toast } = useToast()
  const { user, remaining, failure, clearFailure, call } = useWritingTool()
  const [text, setText] = useState("")
  const [mode, setMode] = useState<ParaphraseMode>("standard")
  const [length, setLength] = useState<ParaphraseLength>("same")
  const [keep, setKeep] = useState("")
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null)
  const [running, setRunning] = useState<null | "all" | "selection">(null)
  const [result, setResult] = useState<Result | null>(null)
  const [view, setView] = useState<"clean" | "changes">("clean")
  const [alts, setAlts] = useState<Alternatives | null>(null)
  const [lastRun, setLastRun] = useState<"all" | "selection">("all")

  useDraft("paraphraser", text, setText)
  useHandoff((t) => {
    setText(t)
    setSelection(null)
    setResult(null)
  })

  const selected = selection ? text.slice(selection.start, selection.end) : ""
  const target = selection ? selected : text
  const cost = estimateTokens(target)
  const tooLong = text.length > MAX_INPUT_CHARS
  const canRun = !!target.trim() && !tooLong && !running

  const run = async (scope: "all" | "selection") => {
    const sel = scope === "selection" ? selection : null
    const source = text
    const piece = sel ? source.slice(sel.start, sel.end) : source
    if (!piece.trim() || source.length > MAX_INPUT_CHARS || running) return
    setLastRun(scope)
    setRunning(scope)
    setAlts(null)
    const options: Record<string, unknown> = { mode, length, keep: parseTerms(keep) }
    if (sel) {
      options.contextBefore = source.slice(Math.max(0, sel.start - 400), sel.start)
      options.contextAfter = source.slice(sel.end, sel.end + 400)
    }
    const res = await call<ParaphraseResult>("paraphrase", piece, options)
    setRunning(null)
    if (!res.ok) return
    const r = res.data.result
    const rewritten = r.paraphrasedText
    setResult({
      input: source,
      output: sel ? source.slice(0, sel.start) + rewritten + source.slice(sel.end) : rewritten,
      mode: r.mode,
      length: r.length,
      missingTerms: r.missingTerms ?? [],
      partial: !!sel,
    })
    if (sel) setView("changes")
  }

  useRunShortcut(() => void run(selection ? "selection" : "all"))

  const syncSelection = (el: HTMLTextAreaElement) => {
    setSelection(el.selectionEnd > el.selectionStart ? trimRange(el.value, el.selectionStart, el.selectionEnd) : null)
  }

  const outputSentences = useMemo(() => (result ? splitSentences(result.output) : []), [result])
  const ops = useMemo(() => (result ? diffWords(result.input, result.output) : []), [result])
  const changed = result ? changedPercent(result.input, result.output, ops) : 0
  const activeSentence = alts ? outputSentences[alts.index] : undefined

  const fetchAlternatives = async () => {
    if (!result || !alts || !activeSentence) return
    const index = alts.index
    const sentence = activeSentence.text
    setAlts({ index, status: "loading", options: [] })
    const res = await call<ParaphraseResult>(
      "paraphrase",
      sentence,
      {
        mode: result.mode,
        length: "same",
        keep: parseTerms(keep),
        variants: 3,
        contextBefore: result.output.slice(Math.max(0, activeSentence.start - 300), activeSentence.start),
        contextAfter: result.output.slice(activeSentence.end, activeSentence.end + 300),
      },
      { quiet: true },
    )
    setAlts((cur) => {
      if (!cur || cur.index !== index) return cur
      if (!res.ok) return { index, status: "error", options: [], error: res.failure?.message ?? "Couldn't get alternatives." }
      const options = res.data.result.alternatives ?? [res.data.result.paraphrasedText]
      return { index, status: "done", options }
    })
    if (!res.ok && res.failure?.kind === "signin") toast({ title: "Sign in to get alternatives", variant: "destructive" })
  }

  const applyAlternative = (option: string) => {
    if (!result || !activeSentence) return
    const output = result.output.slice(0, activeSentence.start) + option + result.output.slice(activeSentence.end)
    setResult({ ...result, output })
    setAlts(null)
    toast({ title: "Sentence replaced", description: "Switch to Changes to compare with your original." })
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={RefreshCw}
        title="Paraphraser"
        description="Reword text in six styles while keeping its meaning. Rewrite all of it or just a selection, keep key terms exactly, and compare every change."
        category="Writing Tools"
        iconColor="text-cyan-500"
        iconBg="bg-cyan-500/10 border-cyan-500/20"
        categoryColor="text-cyan-600 dark:text-cyan-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
          <div className="space-y-4">
            <Segmented label="Mode" value={mode} onChange={setMode} options={MODES} size="sm" />
            <Segmented label="Length" value={length} onChange={setLength} options={LENGTHS} size="sm" />
          </div>
          <KeepTermsField id="paraphrase-keep" value={keep} onChange={setKeep} />
        </div>

        <ToolNotice failure={failure} path={PATH} onRetry={() => void run(lastRun)} onDismiss={clearFailure} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Pane
            className="focus-within:border-foreground/25"
            title={<label htmlFor="paraphrase-input">Your text</label>}
            actions={
              <>
                <ImportTextButton
                  onText={(t) => {
                    setText(t)
                    setSelection(null)
                  }}
                  disabled={!!running}
                />
                {text ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      setText("")
                      setSelection(null)
                    }}
                    disabled={!!running}
                  >
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear
                  </Button>
                ) : null}
              </>
            }
            footer={
              <div className="space-y-2">
                {selection ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
                    <TextCursorInput className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      {countWords(selected).toLocaleString()} selected word{countWords(selected) === 1 ? "" : "s"}. Only this part will be rewritten.
                    </span>
                    <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setSelection(null)}>
                      <X className="mr-1 h-3 w-3" />
                      Whole text
                    </Button>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <InputStats text={text} cost={cost} remaining={user ? remaining : null} />
                  <div className="flex items-center gap-2">
                    <ShortcutHint />
                    <RunButton
                      label={selection ? "Paraphrase selection" : "Paraphrase"}
                      runningLabel="Rewriting..."
                      running={!!running}
                      disabled={!canRun}
                      onClick={() => void run(selection ? "selection" : "all")}
                    />
                  </div>
                </div>
              </div>
            }
          >
            <Textarea
              id="paraphrase-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setSelection(null)
              }}
              onSelect={(e) => syncSelection(e.currentTarget)}
              onMouseUp={(e) => syncSelection(e.currentTarget)}
              onKeyUp={(e) => syncSelection(e.currentTarget)}
              placeholder="Paste or type the text to paraphrase. Select part of it to rewrite only that passage."
              className="min-h-[340px] resize-y rounded-none border-0 bg-transparent px-3 py-3 text-base leading-relaxed shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:text-[15px]"
            />
          </Pane>

          <Pane
            title={
              result ? (
                <span className="flex flex-wrap items-center gap-x-1.5">
                  Paraphrased
                  <span className="font-normal text-muted-foreground">
                    · {modeLabel(result.mode)}, {result.length === "same" ? "same length" : result.length}
                    {result.partial ? ", selection" : ""}
                  </span>
                </span>
              ) : (
                "Paraphrased"
              )
            }
            actions={
              result ? (
                <>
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
                </>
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
                    <ResultActions text={result.output} fileName="paraphrased" docTitle="Paraphrased text" excludeTargets={[PATH]} />
                  </div>
                  {result.missingTerms.length ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Not kept exactly: {result.missingTerms.join(", ")}. Check these in the result.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        setText(result.output)
                        setSelection(null)
                        setResult(null)
                        setAlts(null)
                      }}
                    >
                      Use as input
                    </Button>
                  </div>
                </div>
              ) : null
            }
          >
            {result ? (
              <div className="max-h-[560px] min-h-[340px] overflow-y-auto px-3 py-3 text-base leading-relaxed md:text-[15px]">
                {view === "changes" ? (
                  <DiffView before={result.input} after={result.output} ops={ops} className="text-base md:text-[15px]" />
                ) : (
                  <>
                    <p className="mb-2 text-[11px] text-muted-foreground">Click a sentence to see other ways to say it.</p>
                    <SentenceSpans
                      text={result.output}
                      spans={outputSentences}
                      active={alts?.index ?? null}
                      onActivate={(i) => setAlts((cur) => (cur?.index === i ? cur : { index: i, status: "idle", options: [] }))}
                      classFor={(i) => (alts?.index === i ? "bg-cyan-500/15" : "hover:bg-muted")}
                      ariaLabel="Paraphrased text. Use the arrow keys to move between sentences."
                    />
                  </>
                )}
              </div>
            ) : (
              <EmptyResult icon={RefreshCw} busy={!!running}>
                {running ? "Rewriting your text..." : "The paraphrase appears here."}
              </EmptyResult>
            )}
          </Pane>
        </div>

        {result && alts && activeSentence && view === "clean" ? (
          <div className="space-y-3 rounded-xl border border-border bg-card p-4" aria-live="polite">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Sentence {alts.index + 1}</p>
                <p className="text-sm">{activeSentence.text}</p>
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => setAlts(null)} aria-label="Close alternatives">
                <X className="h-4 w-4" />
              </Button>
            </div>
            {alts.status === "idle" || alts.status === "error" ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => void fetchAlternatives()}>
                  Get alternatives ({estimateTokens(activeSentence.text)} token{estimateTokens(activeSentence.text) === 1 ? "" : "s"})
                </Button>
                {alts.status === "error" ? <p className="text-xs text-destructive">{alts.error}</p> : null}
              </div>
            ) : null}
            {alts.status === "loading" ? (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Writing alternatives...
              </p>
            ) : null}
            {alts.status === "done" ? (
              <ul className="space-y-2">
                {alts.options.map((option, i) => (
                  <li key={i} className="flex items-start gap-3 rounded-lg border border-border px-3 py-2.5">
                    <p className="min-w-0 flex-1 text-sm">{option}</p>
                    <Button size="sm" className="h-7 shrink-0 text-xs" onClick={() => applyAlternative(option)}>
                      Use
                    </Button>
                  </li>
                ))}
                <li>
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => void fetchAlternatives()}>
                    More options ({estimateTokens(activeSentence.text)} tokens)
                  </Button>
                </li>
              </ul>
            ) : null}
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your text", body: "Paste it, import a .docx, .pdf or .txt file, or select just the passage you want reworded." },
            { title: "Pick a mode and length", body: "Choose the style, how long it should be, and any terms that must stay exactly as written." },
            { title: "Compare and refine", body: "Check what changed, click a sentence for alternatives, then copy, download or send it to another tool." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["grammar-checker", "summarizer", "citation-generator"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

