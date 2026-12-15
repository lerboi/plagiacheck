"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import { FileEdit, Loader2, PenLine, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AudioSourcePanel, type TranscriptionResult } from "@/components/voice/AudioSourcePanel"
import { ApiErrorNotice, AutoTextarea, CostNote, LanguageSelect, OptionSelect, Switch } from "@/components/voice/controls"
import { useHandoff } from "@/hooks/use-handoff"
import { useTokenStore } from "@/lib/store"
import { postTool, toToolError, type ToolApiError } from "@/lib/voice/api"
import { textTokenCost } from "@/lib/voice/cost"
import { AUTO_LANGUAGE } from "@/lib/voice/languages"
import { countWords } from "@/lib/voice/text-stats"
import { useSessionUser } from "@/lib/voice/use-session-user"

const PATH = "/voice-to-essay"
const SIGN_IN = `/signin?next=${encodeURIComponent(PATH)}`
const MAX_NOTES = 50_000
const MIN_WORDS = 15

type Mode = "record" | "upload" | "paste"
type EssayType = "auto" | "argumentative" | "expository" | "persuasive" | "compare" | "narrative" | "descriptive" | "reflective" | "report"
type Tone = "match" | "academic" | "formal" | "neutral" | "conversational"
type Length = "match" | "short" | "medium" | "long"
type Level = "auto" | "high-school" | "undergraduate" | "postgraduate"

const ESSAY_TYPES: { value: EssayType; label: string }[] = [
  { value: "auto", label: "Best fit for my notes" },
  { value: "argumentative", label: "Argumentative" },
  { value: "expository", label: "Expository" },
  { value: "persuasive", label: "Persuasive" },
  { value: "compare", label: "Compare and contrast" },
  { value: "narrative", label: "Narrative" },
  { value: "descriptive", label: "Descriptive" },
  { value: "reflective", label: "Reflective" },
  { value: "report", label: "Report" },
]
const TONES: { value: Tone; label: string }[] = [
  { value: "match", label: "Like my notes" },
  { value: "academic", label: "Academic" },
  { value: "formal", label: "Formal" },
  { value: "neutral", label: "Neutral" },
  { value: "conversational", label: "Conversational" },
]
const LENGTHS: { value: Length; label: string }[] = [
  { value: "match", label: "Based on my notes" },
  { value: "short", label: "Short (about 350 words)" },
  { value: "medium", label: "Medium (about 700 words)" },
  { value: "long", label: "Long (about 1,200 words)" },
]
const LEVELS: { value: Level; label: string }[] = [
  { value: "auto", label: "Any" },
  { value: "high-school", label: "High school" },
  { value: "undergraduate", label: "University" },
  { value: "postgraduate", label: "Postgraduate" },
]

const FAQ_ITEMS = [
  {
    question: "How does Voice to Essay work?",
    answer:
      "Talk through your ideas, upload a recording, or paste notes. The recording is transcribed, then your points are organised into an essay with an introduction, body paragraphs and a conclusion, in the type, tone and length you choose.",
  },
  {
    question: "Will it add facts I didn't mention?",
    answer:
      "It is told to build only on what you said: no invented statistics, quotes or sources. It may add linking sentences and explanation. Always check the draft before you hand it in, and follow your course's rules on AI assistance.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Transcribing audio costs about 30 text tokens per minute. Writing the essay costs 1 token per 6 characters of notes. Both costs are shown before you start, and failed runs are refunded.",
  },
  {
    question: "What should I say when recording?",
    answer:
      "Say the question you're answering, your main points and the examples or evidence for each. It doesn't need to be tidy: false starts and repeats are fine. You can pause during breaks and edit the transcript before writing.",
  },
  {
    question: "Can I edit the essay?",
    answer:
      "Yes. The title and text are editable. Download it as Word, text or Markdown, or send it to the Grammar Checker or Paraphraser for another pass.",
  },
]

interface Essay {
  title: string
  essay: string
  source: string
}

function joinNotes(base: string, addition: string): string {
  const a = base.trim()
  const b = addition.trim()
  return a && b ? `${a}\n\n${b}` : a || b
}

function fileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return slug || "essay"
}

export default function VoiceToEssayPage() {
  const { user } = useSessionUser()
  const remainingWords = useTokenStore((s) => s.remainingWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)

  const [mode, setMode] = useState<Mode>("record")
  const [language, setLanguage] = useState(AUTO_LANGUAGE)
  const [notes, setNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const baseRef = useRef("")

  const [essayType, setEssayType] = useState<EssayType>("auto")
  const [tone, setTone] = useState<Tone>("match")
  const [length, setLength] = useState<Length>("match")
  const [level, setLevel] = useState<Level>("auto")
  const [headings, setHeadings] = useState(false)
  const [question, setQuestion] = useState("")

  const [writing, setWriting] = useState(false)
  const [error, setError] = useState<ToolApiError | null>(null)
  const [needSignIn, setNeedSignIn] = useState(false)
  const [result, setResult] = useState<Essay | null>(null)

  useHandoff((text) => {
    setNotes(text)
    setMode("paste")
  })

  const settings = useMemo(() => ({ language }), [language])

  const notesRef = useRef(notes)
  notesRef.current = notes
  const lastSourceRef = useRef<string | null>(null)

  // New transcripts are added after whatever notes were there before. Running
  // the same recording again replaces its earlier transcript instead.
  const onStart = useCallback((sourceId: string) => {
    if (lastSourceRef.current !== sourceId) baseRef.current = notesRef.current
    lastSourceRef.current = sourceId
  }, [])

  const onTranscript = useCallback((r: TranscriptionResult) => {
    setNotes(joinNotes(baseRef.current, r.text))
  }, [])

  const words = useMemo(() => countWords(notes), [notes])
  const cost = textTokenCost(notes.trim())
  const tooLong = notes.length > MAX_NOTES
  const tooShort = words < MIN_WORDS

  const write = async () => {
    const text = notes.trim()
    if (!text || writing || busy || tooLong) return
    if (!user) {
      setNeedSignIn(true)
      return
    }
    setNeedSignIn(false)
    setWriting(true)
    setError(null)
    try {
      const data = await postTool<{ result?: { essay?: unknown; title?: unknown }; remainingTokens?: unknown }>(
        "/api/voice-tools",
        {
          text,
          tool: "voice-to-essay",
          options: { essayType, tone, length, level, headings, prompt: question.trim() },
        },
      )
      const essay = typeof data.result?.essay === "string" ? data.result.essay.trim() : ""
      if (!essay) throw new Error("empty")
      const title = typeof data.result?.title === "string" && data.result.title.trim() ? data.result.title.trim() : "Essay"
      setResult({ title, essay, source: text })
      void syncWordBalance(typeof data.remainingTokens === "number" ? data.remainingTokens : undefined)
    } catch (e) {
      const err = toToolError(e)
      if (err.kind !== "aborted") setError(err)
      if (err.kind === "tokens") void syncWordBalance()
    } finally {
      setWriting(false)
    }
  }

  const essayWords = useMemo(
    () => (result ? countWords(result.essay.replace(/^#{1,6}\s.*$/gm, "")) : 0),
    [result],
  )
  const essayMarkdown = !!result && /^#{1,6}\s/m.test(result.essay)
  const exportText = result ? (essayMarkdown ? `# ${result.title}\n\n${result.essay}` : result.essay) : ""

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileEdit}
        title="Voice to Essay"
        description="Talk through your ideas or upload a recording, and get a structured essay draft built from what you said."
        category="Voice & Audio"
        iconColor="text-sky-600"
        iconBg="bg-sky-600/10 border-sky-600/20"
        categoryColor="text-sky-700 dark:text-sky-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-4">
            <Segmented
              label="Input"
              hideLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: "record", label: "Record", disabled: busy && mode !== "record" },
                { value: "upload", label: "Upload audio", disabled: busy && mode !== "upload" },
                { value: "paste", label: "Paste notes", disabled: busy },
              ]}
            />

            {mode !== "paste" ? (
              <AudioSourcePanel
                mode={mode}
                settings={settings}
                user={user}
                signInHref={SIGN_IN}
                onTranscript={onTranscript}
                onStart={onStart}
                onBusyChange={setBusy}
                onSwitchMode={setMode}
                hue={200}
                resultNote="The transcript is added to your notes below."
              />
            ) : null}

            <div className="rounded-xl border border-border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-sm font-medium">{mode === "paste" ? "Your notes" : "Transcript and notes"}</h2>
                  <span className="text-xs text-muted-foreground">{words.toLocaleString()} words</span>
                </div>
                <div className="flex items-center gap-1">
                  <ImportTextButton onText={(t) => setNotes((n) => joinNotes(n, t))} disabled={busy} />
                  {notes ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-muted-foreground"
                      onClick={() => {
                        setNotes("")
                        baseRef.current = ""
                        lastSourceRef.current = null
                      }}
                      disabled={busy}
                    >
                      <X className="mr-1 h-3.5 w-3.5" />
                      Clear
                    </Button>
                  ) : null}
                </div>
              </div>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                readOnly={busy}
                placeholder={
                  mode === "paste"
                    ? "Paste lecture notes, bullet points or a rough transcript. Include the question you're answering and your main points."
                    : "Your transcript appears here. Edit it, or add notes of your own before writing."
                }
                aria-label="Notes for the essay"
                className="min-h-[220px] resize-y rounded-none border-0 bg-transparent px-4 py-3 leading-relaxed shadow-none focus-visible:ring-0"
              />
              {tooLong ? (
                <p className="border-t border-border px-4 py-2 text-[11px] text-amber-600 dark:text-amber-400">
                  Notes can be up to {MAX_NOTES.toLocaleString()} characters. Remove {(notes.length - MAX_NOTES).toLocaleString()} to continue.
                </p>
              ) : null}
            </div>
          </div>

          <aside className="h-fit space-y-4 rounded-xl border border-border bg-card p-4">
            {mode !== "paste" ? (
              <LanguageSelect label="Spoken language" value={language} onChange={setLanguage} disabled={busy} />
            ) : null}
            <OptionSelect label="Essay type" value={essayType} onChange={setEssayType} options={ESSAY_TYPES} />
            <OptionSelect label="Tone" value={tone} onChange={setTone} options={TONES} />
            <OptionSelect label="Length" value={length} onChange={setLength} options={LENGTHS} />
            <OptionSelect label="Level" value={level} onChange={setLevel} options={LEVELS} />
            <Switch checked={headings} onChange={setHeadings} label="Section headings" hint="Useful for reports and longer essays." />
            <div className="space-y-1.5">
              <label htmlFor="essay-question" className="text-xs font-medium text-muted-foreground">
                Essay question <span className="font-normal">(optional)</span>
              </label>
              <Input
                id="essay-question"
                value={question}
                onChange={(e) => setQuestion(e.target.value.slice(0, 600))}
                placeholder="e.g. Should cities ban cars?"
                className="h-9"
              />
            </div>
            <div className="space-y-2 border-t border-border pt-4">
              <Button className="h-11 w-full" onClick={() => void write()} disabled={!notes.trim() || tooShort || tooLong || writing || busy}>
                {writing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PenLine className="mr-2 h-4 w-4" />}
                {writing ? "Writing…" : result ? "Write again" : "Write essay"}
              </Button>
              {notes.trim() && !tooLong ? (
                tooShort ? (
                  <p className="text-[11px] text-muted-foreground">Add a few more sentences first ({MIN_WORDS} words or more).</p>
                ) : (
                  <CostNote tokens={cost} balance={remainingWords} signedIn={!!user} />
                )
              ) : (
                <p className="text-[11px] text-muted-foreground">Costs 1 text token per 6 characters of notes.</p>
              )}
            </div>
          </aside>
        </div>

        {needSignIn && !user ? <ToolSignInPrompt href={SIGN_IN} /> : null}
        {error ? <ApiErrorNotice message={error.message} kind={error.kind} signInHref={SIGN_IN} onRetry={() => void write()} /> : null}

        {writing && !result ? (
          <div className="flex min-h-[160px] items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="h-4 w-4 animate-spin" />
            Writing your essay. This takes up to a minute for long notes.
          </div>
        ) : null}

        {result ? (
          <div className={`rounded-xl border border-border bg-card transition-opacity ${writing ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
              <span className="text-xs text-muted-foreground">{essayWords.toLocaleString()} words</span>
              <ResultActions
                text={exportText}
                fileName={fileSlug(result.title)}
                markdown={essayMarkdown}
                docTitle={essayMarkdown ? undefined : result.title}
                excludeTargets={["/voice-to-essay"]}
              />
            </div>
            <div className="space-y-3 p-4 sm:p-6">
              <Input
                value={result.title}
                onChange={(e) => setResult((r) => (r ? { ...r, title: e.target.value } : r))}
                aria-label="Essay title"
                className="h-auto border-0 bg-transparent px-0 text-lg font-semibold shadow-none focus-visible:ring-0 sm:text-xl"
              />
              <AutoTextarea
                value={result.essay}
                onChange={(e) => setResult((r) => (r ? { ...r, essay: e.target.value } : r))}
                aria-label="Essay"
                className="bg-transparent text-base leading-7 focus-visible:outline-none sm:text-[15px]"
              />
            </div>
            <details className="border-t border-border px-4 py-3 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                Built from these notes ({countWords(result.source).toLocaleString()} words)
              </summary>
              <div className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                {result.source}
              </div>
            </details>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Say it or paste it", body: "Record your ideas, upload a lecture or voice note, or paste rough notes." },
            { title: "Choose the essay", body: "Pick the type, tone, length and level, and add the question if you have one." },
            { title: "Edit and export", body: "Refine the draft, then download it as Word or send it to the Grammar Checker." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["essay-outliner", "grammar-checker", "speech-to-text", "paraphraser"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
