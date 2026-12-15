"use client"

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { Check, FileAudio, Loader2, ListChecks, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { AudioSourcePanel, type TranscriptionResult } from "@/components/voice/AudioSourcePanel"
import { ApiErrorNotice, CostNote, LanguageSelect, OptionSelect, Switch } from "@/components/voice/controls"
import { useHandoff } from "@/hooks/use-handoff"
import { useTokenStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { postTool, toToolError, type ToolApiError } from "@/lib/voice/api"
import { textTokenCost } from "@/lib/voice/cost"
import { AUTO_LANGUAGE } from "@/lib/voice/languages"
import { countWords } from "@/lib/voice/text-stats"
import { useSessionUser } from "@/lib/voice/use-session-user"

const PATH = "/audio-summarizer"
const SIGN_IN = `/signin?next=${encodeURIComponent(PATH)}`
const MAX_TRANSCRIPT = 120_000
const MIN_WORDS = 30

type Mode = "record" | "upload" | "paste"
type ContentType = "auto" | "lecture" | "interview" | "meeting" | "podcast" | "speech" | "other"
type Detail = "brief" | "standard" | "detailed"

const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: "auto", label: "Work it out" },
  { value: "lecture", label: "Lecture or class" },
  { value: "meeting", label: "Meeting or group work" },
  { value: "interview", label: "Interview" },
  { value: "podcast", label: "Podcast" },
  { value: "speech", label: "Talk or speech" },
  { value: "other", label: "Something else" },
]

const TYPE_LABELS: Record<string, string> = {
  lecture: "Lecture",
  interview: "Interview",
  meeting: "Meeting",
  podcast: "Podcast",
  speech: "Talk",
  other: "Recording",
}

const FAQ_ITEMS = [
  {
    question: "What can I summarise?",
    answer:
      "Lectures, seminars, meetings, interviews and podcasts. Record live, upload an audio or video file up to 90 minutes long, or paste a transcript you already have.",
  },
  {
    question: "What do I get back?",
    answer:
      "An overview, the key points and a detailed summary, plus action items and decisions, questions raised and topics covered. Turn on study notes for key terms with definitions and self-test questions. Each section can be switched off.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Transcribing audio costs about 30 text tokens per minute. Summarising costs 1 token per 6 characters of transcript, so an hour-long lecture costs about 1,800 tokens to transcribe and about 8,000 to summarise. Costs are shown before you start, and failed runs are refunded.",
  },
  {
    question: "Is the recording stored?",
    answer:
      "No. Audio is prepared in your browser and sent in short parts for transcription only. Your history keeps a short preview of the text, not the audio.",
  },
  {
    question: "Which languages work?",
    answer:
      "Most widely spoken languages. The summary is written in the same language as the transcript. Pick the spoken language if detection gets it wrong.",
  },
]

interface KeyTerm {
  term: string
  definition: string
}

interface Summary {
  title: string
  overview: string
  contentType: string
  keyPoints: string[]
  detailedSummary: string
  actionItems: string[]
  decisions: string[]
  questions: string[]
  topics: string[]
  keyTerms: KeyTerm[]
  reviewQuestions: string[]
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])

/** Accept only what we can render; anything malformed becomes empty. */
function readSummary(raw: unknown): Summary | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const keyTerms = Array.isArray(r.keyTerms)
    ? r.keyTerms
        .map((k) => (k && typeof k === "object" ? k : {}) as Record<string, unknown>)
        .map((k) => ({ term: str(k.term), definition: str(k.definition) }))
        .filter((k) => k.term)
    : []
  const summary: Summary = {
    title: str(r.title) || "Summary",
    overview: str(r.overview),
    contentType: str(r.contentType),
    keyPoints: list(r.keyPoints),
    detailedSummary: str(r.detailedSummary),
    actionItems: list(r.actionItems),
    decisions: list(r.decisions),
    questions: list(r.questions),
    topics: list(r.topics),
    keyTerms,
    reviewQuestions: list(r.reviewQuestions),
  }
  return summary.overview || summary.keyPoints.length || summary.detailedSummary ? summary : null
}

function toMarkdown(s: Summary, done: Set<number>): string {
  const out: string[] = [`# ${s.title}`]
  if (TYPE_LABELS[s.contentType]) out.push(`*${TYPE_LABELS[s.contentType]}*`)
  const section = (title: string, body: string) => {
    if (body.trim()) out.push(`## ${title}\n\n${body}`)
  }
  section("Overview", s.overview)
  section("Key points", s.keyPoints.map((p) => `- ${p}`).join("\n"))
  section("Action items", s.actionItems.map((a, i) => `- [${done.has(i) ? "x" : " "}] ${a}`).join("\n"))
  section("Decisions", s.decisions.map((d) => `- ${d}`).join("\n"))
  section("Questions raised", s.questions.map((q) => `- ${q}`).join("\n"))
  section("Topics covered", s.topics.map((t) => `- ${t}`).join("\n"))
  section("Key terms", s.keyTerms.map((k) => `- **${k.term}**${k.definition ? `: ${k.definition}` : ""}`).join("\n"))
  section("Review questions", s.reviewQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n"))
  section("Detailed summary", s.detailedSummary)
  return out.join("\n\n")
}

function fileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return slug ? `${slug}-summary` : "summary"
}

function joinText(base: string, addition: string): string {
  const a = base.trim()
  const b = addition.trim()
  return a && b ? `${a}\n\n${b}` : a || b
}

function Block({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-2", className)}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-sm leading-relaxed">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-orange-500" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

export default function AudioSummarizerPage() {
  const { user } = useSessionUser()
  const remainingWords = useTokenStore((s) => s.remainingWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)

  const [mode, setMode] = useState<Mode>("record")
  const [language, setLanguage] = useState(AUTO_LANGUAGE)
  const [speakers, setSpeakers] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [busy, setBusy] = useState(false)
  const baseRef = useRef("")
  const transcriptRef = useRef(transcript)
  transcriptRef.current = transcript
  const lastSourceRef = useRef<string | null>(null)

  const [contentType, setContentType] = useState<ContentType>("auto")
  const [detail, setDetail] = useState<Detail>("standard")
  const [actions, setActions] = useState(true)
  const [questions, setQuestions] = useState(true)
  const [studyNotes, setStudyNotes] = useState(false)

  const [summarizing, setSummarizing] = useState(false)
  const [error, setError] = useState<ToolApiError | null>(null)
  const [needSignIn, setNeedSignIn] = useState(false)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [done, setDone] = useState<Set<number>>(() => new Set())

  useHandoff((text) => {
    setTranscript(text)
    setMode("paste")
  })

  const settings = useMemo(() => ({ language, speakers }), [language, speakers])

  const onStart = useCallback((sourceId: string) => {
    if (lastSourceRef.current !== sourceId) baseRef.current = transcriptRef.current
    lastSourceRef.current = sourceId
  }, [])

  const onTranscript = useCallback((r: TranscriptionResult) => {
    setTranscript(joinText(baseRef.current, r.text))
  }, [])

  const words = useMemo(() => countWords(transcript), [transcript])
  const cost = textTokenCost(transcript.trim())
  const tooLong = transcript.length > MAX_TRANSCRIPT
  const tooShort = words < MIN_WORDS

  const summarize = async () => {
    const text = transcript.trim()
    if (!text || summarizing || busy || tooLong) return
    if (!user) {
      setNeedSignIn(true)
      return
    }
    setNeedSignIn(false)
    setSummarizing(true)
    setError(null)
    try {
      const data = await postTool<{ result?: unknown; remainingTokens?: unknown }>("/api/voice-tools", {
        text,
        tool: "audio-summarize",
        options: { contentType, detail, sections: { actions, questions, studyNotes } },
      })
      const parsed = readSummary(data.result)
      if (!parsed) throw new Error("empty")
      setSummary(parsed)
      setDone(new Set())
      void syncWordBalance(typeof data.remainingTokens === "number" ? data.remainingTokens : undefined)
    } catch (e) {
      const err = toToolError(e)
      if (err.kind !== "aborted") setError(err)
      if (err.kind === "tokens") void syncWordBalance()
    } finally {
      setSummarizing(false)
    }
  }

  const toggleDone = (i: number) =>
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  const markdown = useMemo(() => (summary ? toMarkdown(summary, done) : ""), [summary, done])

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={FileAudio}
        title="Audio Summarizer"
        description="Turn lectures, meetings and podcasts into key points, action items and study notes. Record, upload or paste a transcript."
        category="Voice & Audio"
        iconColor="text-orange-600"
        iconBg="bg-orange-600/10 border-orange-600/20"
        categoryColor="text-orange-700 dark:text-orange-400"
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
                { value: "upload", label: "Upload audio or video", disabled: busy && mode !== "upload" },
                { value: "paste", label: "Paste transcript", disabled: busy },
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
                hue={21}
                resultNote="The transcript appears below, ready to summarise."
              />
            ) : null}

            <div className="rounded-xl border border-border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-sm font-medium">Transcript</h2>
                  <span className="text-xs text-muted-foreground">{words.toLocaleString()} words</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <ImportTextButton onText={(t) => setTranscript((x) => joinText(x, t))} disabled={busy} />
                  {transcript.trim() && !busy ? (
                    <>
                      <ResultActions text={transcript} fileName="transcript" docTitle="Transcript" excludeTargets={["/audio-summarizer"]} />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground"
                        onClick={() => {
                          setTranscript("")
                          baseRef.current = ""
                          lastSourceRef.current = null
                        }}
                      >
                        <X className="mr-1 h-3 w-3" />
                        Clear
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
              <Textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                readOnly={busy}
                placeholder={
                  mode === "paste"
                    ? "Paste a transcript or lecture notes. Captions from a video platform work too."
                    : "The transcript appears here as each part is done. You can edit it before summarising."
                }
                aria-label="Transcript"
                className="min-h-[220px] resize-y rounded-none border-0 bg-transparent px-4 py-3 leading-relaxed shadow-none focus-visible:ring-0"
              />
              {tooLong ? (
                <p className="border-t border-border px-4 py-2 text-[11px] text-amber-600 dark:text-amber-400">
                  Transcripts can be up to {MAX_TRANSCRIPT.toLocaleString()} characters (about two hours of speech). Remove{" "}
                  {(transcript.length - MAX_TRANSCRIPT).toLocaleString()} to continue.
                </p>
              ) : null}
            </div>
          </div>

          <aside className="h-fit space-y-4 rounded-xl border border-border bg-card p-4">
            {mode !== "paste" ? (
              <>
                <LanguageSelect label="Spoken language" value={language} onChange={setLanguage} disabled={busy} />
                <Switch
                  checked={speakers}
                  onChange={setSpeakers}
                  label="Label speakers"
                  hint="Helps with meetings and interviews."
                  disabled={busy}
                />
              </>
            ) : null}
            <OptionSelect label="Recording type" value={contentType} onChange={setContentType} options={CONTENT_TYPES} />
            <Segmented
              label="Detail"
              size="sm"
              value={detail}
              onChange={setDetail}
              options={[
                { value: "brief", label: "Brief" },
                { value: "standard", label: "Standard" },
                { value: "detailed", label: "Detailed" },
              ]}
            />
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Include</p>
              <Switch checked={actions} onChange={setActions} label="Action items and decisions" />
              <Switch checked={questions} onChange={setQuestions} label="Questions and topics" />
              <Switch
                checked={studyNotes}
                onChange={setStudyNotes}
                label="Study notes"
                hint="Key terms with definitions and self-test questions."
              />
            </div>
            <div className="space-y-2 border-t border-border pt-4">
              <Button
                className="h-11 w-full"
                onClick={() => void summarize()}
                disabled={!transcript.trim() || tooShort || tooLong || summarizing || busy}
              >
                {summarizing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ListChecks className="mr-2 h-4 w-4" />}
                {summarizing ? "Summarising…" : summary ? "Summarise again" : "Summarise"}
              </Button>
              {transcript.trim() && !tooLong ? (
                tooShort ? (
                  <p className="text-[11px] text-muted-foreground">Add more of the transcript first ({MIN_WORDS} words or more).</p>
                ) : (
                  <CostNote tokens={cost} balance={remainingWords} signedIn={!!user} />
                )
              ) : (
                <p className="text-[11px] text-muted-foreground">Costs 1 text token per 6 characters of transcript.</p>
              )}
            </div>
          </aside>
        </div>

        {needSignIn && !user ? <ToolSignInPrompt href={SIGN_IN} /> : null}
        {error ? (
          <ApiErrorNotice message={error.message} kind={error.kind} signInHref={SIGN_IN} onRetry={() => void summarize()} />
        ) : null}

        {summarizing && !summary ? (
          <div className="flex min-h-[160px] items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="h-4 w-4 animate-spin" />
            Summarising. Long transcripts take up to a minute.
          </div>
        ) : null}

        {summary ? (
          <article className={cn("rounded-xl border border-border bg-card transition-opacity", summarizing && "opacity-60")}>
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-semibold leading-snug">{summary.title}</h2>
                {TYPE_LABELS[summary.contentType] ? (
                  <span className="inline-flex rounded-full border border-orange-600/20 bg-orange-600/10 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:text-orange-400">
                    {TYPE_LABELS[summary.contentType]}
                  </span>
                ) : null}
              </div>
              <ResultActions text={markdown} fileName={fileSlug(summary.title)} markdown excludeTargets={["/audio-summarizer"]} />
            </header>

            <div className="space-y-6 px-4 py-5 sm:px-6">
              {summary.overview ? <p className="text-[15px] leading-relaxed">{summary.overview}</p> : null}

              {summary.keyPoints.length ? (
                <Block title="Key points">
                  <Bullets items={summary.keyPoints} />
                </Block>
              ) : null}

              {summary.actionItems.length || summary.decisions.length ? (
                <div className="grid gap-6 sm:grid-cols-2">
                  {summary.actionItems.length ? (
                    <Block title="Action items">
                      <ul className="space-y-1.5 text-sm">
                        {summary.actionItems.map((item, i) => {
                          const checked = done.has(i)
                          return (
                            <li key={i}>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={checked}
                                onClick={() => toggleDone(i)}
                                className="flex w-full items-start gap-2 rounded-md p-1 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span
                                  className={cn(
                                    "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                    checked ? "border-foreground bg-foreground text-background" : "border-muted-foreground/50",
                                  )}
                                >
                                  {checked ? <Check className="h-3 w-3" /> : null}
                                </span>
                                <span className={cn("leading-relaxed", checked && "text-muted-foreground line-through")}>{item}</span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </Block>
                  ) : null}
                  {summary.decisions.length ? (
                    <Block title="Decisions">
                      <Bullets items={summary.decisions} />
                    </Block>
                  ) : null}
                </div>
              ) : null}

              {summary.questions.length || summary.topics.length ? (
                <div className="grid gap-6 sm:grid-cols-2">
                  {summary.questions.length ? (
                    <Block title="Questions raised">
                      <Bullets items={summary.questions} />
                    </Block>
                  ) : null}
                  {summary.topics.length ? (
                    <Block title="Topics covered">
                      <ol className="space-y-1 text-sm leading-relaxed">
                        {summary.topics.map((t, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="w-5 shrink-0 text-right font-mono text-xs leading-6 text-muted-foreground">{i + 1}</span>
                            <span>{t}</span>
                          </li>
                        ))}
                      </ol>
                    </Block>
                  ) : null}
                </div>
              ) : null}

              {summary.keyTerms.length ? (
                <Block title="Key terms">
                  <dl className="divide-y divide-border rounded-lg border border-border text-sm">
                    {summary.keyTerms.map((k, i) => (
                      <div key={i} className="grid gap-1 px-3 py-2 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-3">
                        <dt className="font-medium">{k.term}</dt>
                        <dd className="leading-relaxed text-muted-foreground">{k.definition}</dd>
                      </div>
                    ))}
                  </dl>
                </Block>
              ) : null}

              {summary.reviewQuestions.length ? (
                <Block title="Test yourself">
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
                    {summary.reviewQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ol>
                </Block>
              ) : null}

              {summary.detailedSummary ? (
                <Block title="Detailed summary">
                  <div className="space-y-3 text-sm leading-relaxed">
                    {summary.detailedSummary
                      .split(/\n{2,}/)
                      .map((p) => p.trim())
                      .filter(Boolean)
                      .map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                  </div>
                </Block>
              ) : null}
            </div>
          </article>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add the recording", body: "Record a class or meeting, upload a file up to 90 minutes, or paste a transcript." },
            { title: "Choose what you need", body: "Pick the level of detail and the sections: action items, questions, study notes." },
            { title: "Review and export", body: "Tick off action items, then download as Word or Markdown or turn it into flashcards." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["flashcards", "quiz-generator", "summarizer", "speech-to-text"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
