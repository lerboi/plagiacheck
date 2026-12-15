"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Captions, Loader2, Mic, Sparkles } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { AudioSourcePanel, type SourceMode, type TranscriptionResult } from "@/components/voice/AudioSourcePanel"
import { ApiErrorNotice, AutoTextarea, CostNote, LanguageSelect, Switch } from "@/components/voice/controls"
import { TranscriptEditor } from "@/components/voice/TranscriptEditor"
import { downloadText } from "@/lib/files/download"
import { useTokenStore } from "@/lib/store"
import { postTool, toToolError, type ToolApiError } from "@/lib/voice/api"
import { textTokenCost } from "@/lib/voice/cost"
import { AUTO_LANGUAGE, speechTagFor } from "@/lib/voice/languages"
import { countWords } from "@/lib/voice/text-stats"
import { buildSrt, formatDurationWords, segmentsToText, type TranscriptSegment } from "@/lib/voice/transcript"
import { useSessionUser } from "@/lib/voice/use-session-user"

const PATH = "/speech-to-text"
const SIGN_IN = `/signin?next=${encodeURIComponent(PATH)}`
const PREFS_KEY = "plagiacheck:speech-to-text:prefs"
const TIDY_LIMIT = 50_000

type TidyAction = "clean" | "format"

const FAQ_ITEMS = [
  {
    question: "What can I transcribe?",
    answer:
      "Record from your microphone, or upload an audio or video file: MP3, M4A, WAV, WebM, OGG, FLAC, MP4 or MOV. Recordings up to 90 minutes are transcribed in one go, which covers most lectures.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Transcription costs 1 text token for every 2 seconds of audio (about 30 tokens a minute, minimum 5 per part). The exact cost is shown before you start. Parts with no speech are refunded, and so is any part that fails.",
  },
  {
    question: "Which browsers work?",
    answer:
      "Recording and uploads work in current versions of Chrome, Edge, Firefox and Safari, on desktop and mobile. The free live preview needs Chrome, Edge or Safari; transcription itself doesn't depend on it.",
  },
  {
    question: "Is my audio stored?",
    answer:
      "No. Your file is converted to plain speech audio in your browser and sent in short parts for transcription. We keep a short preview of the transcript in your history, not the audio.",
  },
  {
    question: "Can it handle other languages and several speakers?",
    answer:
      "Yes. Pick the spoken language or let it detect it, and turn on speaker labels for interviews and seminars. You can also get the transcript translated into another language.",
  },
  {
    question: "What does Tidy up do?",
    answer:
      "Clean up removes filler words, false starts and repeats and fixes punctuation, keeping your words and meaning. Format also adds paragraphs and headings where the topic changes. It costs 1 token per 6 characters of transcript.",
  },
]

interface Prefs {
  language: string
  output: string
  speakers: boolean
  preview: boolean
}

function readPrefs(): Partial<Prefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    return raw ? (JSON.parse(raw) as Partial<Prefs>) : {}
  } catch {
    return {}
  }
}

export default function SpeechToTextPage() {
  const { user } = useSessionUser()
  const remainingWords = useTokenStore((s) => s.remainingWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)

  const [mode, setMode] = useState<SourceMode>("record")
  const [language, setLanguage] = useState(AUTO_LANGUAGE)
  const [output, setOutput] = useState(AUTO_LANGUAGE)
  const [speakers, setSpeakers] = useState(false)
  const [preview, setPreview] = useState(false)
  const [previewSupported, setPreviewSupported] = useState(false)
  const [prefsLoaded, setPrefsLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  // Transcript: timed paragraphs from the AI, or free text (typed, pasted, or the live preview).
  const [view, setView] = useState<"segments" | "plain">("plain")
  const [segments, setSegments] = useState<TranscriptSegment[]>([])
  const [plain, setPlain] = useState("")
  const [totalSec, setTotalSec] = useState(0)
  const [runInfo, setRunInfo] = useState<{ seconds: number; tokens: number } | null>(null)
  const [showTimestamps, setShowTimestamps] = useState(true)
  const receivedRef = useRef(0)

  // Playback, so timestamps can seek.
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [transcriptSourceId, setTranscriptSourceId] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState<number | null>(null)

  // Tidy up.
  const [tidyAction, setTidyAction] = useState<TidyAction>("clean")
  const [tidying, setTidying] = useState(false)
  const [tidy, setTidy] = useState<{ text: string; changes: number } | null>(null)
  const [tidyError, setTidyError] = useState<ToolApiError | null>(null)
  const [tidyNeedsSignIn, setTidyNeedsSignIn] = useState(false)

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>
    const supported = !!(w.SpeechRecognition || w.webkitSpeechRecognition)
    setPreviewSupported(supported)
    const prefs = readPrefs()
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false
    if (typeof prefs.language === "string") setLanguage(prefs.language)
    if (typeof prefs.output === "string") setOutput(prefs.output)
    if (typeof prefs.speakers === "boolean") setSpeakers(prefs.speakers)
    // On phones the preview competes with the recorder for the microphone, so it starts off there.
    setPreview(supported && (typeof prefs.preview === "boolean" ? prefs.preview : !coarse))
    setPrefsLoaded(true)
  }, [])

  useEffect(() => {
    if (!prefsLoaded) return
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ language, output, speakers, preview } satisfies Prefs))
    } catch {
      // Storage full or blocked: preferences just won't persist.
    }
  }, [language, output, speakers, preview, prefsLoaded])

  useEffect(() => {
    const el = audioRef.current
    setCurrentTime(null)
    if (!el) return
    const update = () => setCurrentTime(el.currentTime > 0 || !el.paused ? el.currentTime : null)
    el.addEventListener("timeupdate", update)
    el.addEventListener("seeked", update)
    return () => {
      el.removeEventListener("timeupdate", update)
      el.removeEventListener("seeked", update)
    }
  }, [sourceId])

  const settings = useMemo(
    () => ({ language, translateTo: output === AUTO_LANGUAGE ? undefined : output, speakers }),
    [language, output, speakers],
  )
  const previewLang = useMemo(
    () => speechTagFor(language, typeof navigator !== "undefined" ? navigator.language : "en-US"),
    [language],
  )

  const onStart = useCallback((id: string) => {
    receivedRef.current = 0
    setSegments([])
    setView("segments")
    setTranscriptSourceId(id)
    setRunInfo(null)
    setTidy(null)
    setTidyError(null)
  }, [])

  const onTranscript = useCallback((result: TranscriptionResult) => {
    const fresh = result.segments.slice(receivedRef.current)
    receivedRef.current = result.segments.length
    if (fresh.length) setSegments((prev) => prev.concat(fresh))
    setTotalSec(result.totalSec)
    setRunInfo({ seconds: result.durationSec, tokens: result.tokensUsed })
  }, [])

  const onUsePreview = useCallback((text: string) => {
    setView("plain")
    setPlain(text.trim())
    setSegments([])
    setRunInfo(null)
    setTranscriptSourceId(null)
  }, [])

  const hours = totalSec >= 3600
  const canSeek = !!sourceId && sourceId === transcriptSourceId
  const seek = useCallback((sec: number) => {
    const el = audioRef.current
    if (!el) return
    el.currentTime = sec
    void el.play().catch(() => undefined)
  }, [])

  const timed = view === "segments" && segments.some((s) => s.start !== null)
  const transcriptText = view === "segments" ? segmentsToText(segments) : plain
  const exportText = view === "segments" ? segmentsToText(segments, { timestamps: showTimestamps, hours }) : plain
  const words = useMemo(() => countWords(transcriptText), [transcriptText])
  const tidyCost = textTokenCost(transcriptText)
  const tooLongToTidy = transcriptText.length > TIDY_LIMIT

  const downloadSrt = () => {
    const srt = buildSrt(segments, totalSec)
    if (srt) downloadText(srt, "transcript.srt", "application/x-subrip;charset=utf-8")
  }

  const runTidy = async () => {
    if (!transcriptText.trim() || tidying) return
    if (!user) {
      setTidyNeedsSignIn(true)
      return
    }
    setTidyNeedsSignIn(false)
    setTidying(true)
    setTidyError(null)
    try {
      const data = await postTool<{ result?: { cleanedText?: unknown; changes?: unknown }; remainingTokens?: unknown }>(
        "/api/speech-to-text",
        { transcript: transcriptText, action: tidyAction },
      )
      const text = typeof data.result?.cleanedText === "string" ? data.result.cleanedText.trim() : ""
      if (!text) throw new Error("empty")
      setTidy({ text, changes: typeof data.result?.changes === "number" ? data.result.changes : 0 })
      void syncWordBalance(typeof data.remainingTokens === "number" ? data.remainingTokens : undefined)
    } catch (error) {
      const err = toToolError(error)
      if (err.kind !== "aborted") setTidyError(err)
      if (err.kind === "tokens") void syncWordBalance()
    } finally {
      setTidying(false)
    }
  }

  const clearTranscript = () => {
    setSegments([])
    setPlain("")
    setView("plain")
    setRunInfo(null)
    setTidy(null)
    setTidyError(null)
    receivedRef.current = 0
  }

  const hasTranscript = !!transcriptText.trim()

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Mic}
        title="Speech to Text"
        description="Transcribe lectures, interviews and voice notes. Record or upload up to 90 minutes, then edit, tidy up and export."
        category="Voice & Audio"
        iconColor="text-indigo-500"
        iconBg="bg-indigo-500/10 border-indigo-500/20"
        categoryColor="text-indigo-600 dark:text-indigo-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 space-y-4">
            <Segmented
              label="Audio source"
              hideLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: "record", label: "Record", disabled: busy && mode !== "record" },
                { value: "upload", label: "Upload audio or video", disabled: busy && mode !== "upload" },
              ]}
            />
            <AudioSourcePanel
              mode={mode}
              settings={settings}
              user={user}
              signInHref={SIGN_IN}
              onTranscript={onTranscript}
              onStart={onStart}
              onBusyChange={setBusy}
              onSourceChange={setSourceId}
              audioRef={audioRef}
              livePreview={{ enabled: preview, lang: previewLang }}
              onUsePreview={onUsePreview}
              onSwitchMode={setMode}
              hue={239}
            />
          </div>

          <aside className="h-fit space-y-5 rounded-xl border border-border bg-card p-4">
            <LanguageSelect label="Spoken language" value={language} onChange={setLanguage} disabled={busy} />
            <LanguageSelect
              label="Transcript language"
              value={output}
              onChange={setOutput}
              autoLabel="Same as spoken"
              disabled={busy}
            />
            <Switch
              checked={speakers}
              onChange={setSpeakers}
              label="Label speakers"
              hint="For interviews and seminars with more than one voice."
              disabled={busy}
            />
            <Switch
              checked={preview}
              onChange={setPreview}
              label="Live preview"
              hint={
                previewSupported
                  ? "Rough text while you record, from your browser's speech service. Free."
                  : "Not available in this browser."
              }
              disabled={!previewSupported || busy || mode !== "record"}
            />
            <p className="border-t border-border pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Transcription costs about 30 text tokens per minute of audio. Changes here apply to the next run.
            </p>
          </aside>
        </div>

        <div className="rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="text-sm font-medium">Transcript</h2>
              <span className="truncate text-xs text-muted-foreground">
                {words.toLocaleString()} words
                {runInfo && runInfo.seconds > 0 ? ` · ${formatDurationWords(runInfo.seconds)} of audio` : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {timed ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setShowTimestamps((v) => !v)}
                    aria-pressed={showTimestamps}
                  >
                    {showTimestamps ? "Hide times" : "Show times"}
                  </Button>
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={downloadSrt} disabled={busy}>
                    <Captions className="mr-1 h-3 w-3" />
                    Subtitles (.srt)
                  </Button>
                </>
              ) : null}
              <ResultActions text={exportText} fileName="transcript" docTitle="Transcript" />
              {hasTranscript && !busy ? (
                <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={clearTranscript}>
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          <div className="p-2 sm:p-3">
            {view === "segments" && segments.length ? (
              <div className="max-h-[70vh] overflow-y-auto">
                <TranscriptEditor
                  segments={segments}
                  onSegmentsChange={setSegments}
                  showTimestamps={showTimestamps}
                  hours={hours}
                  currentTime={canSeek ? currentTime : null}
                  onSeek={canSeek ? seek : undefined}
                />
                {busy ? (
                  <p className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    More text is on the way…
                  </p>
                ) : null}
              </div>
            ) : view === "segments" && busy ? (
              <p className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                The first part of the transcript will appear here.
              </p>
            ) : (
              <Textarea
                value={plain}
                onChange={(e) => {
                  setView("plain")
                  setPlain(e.target.value)
                }}
                placeholder="Your transcript appears here. You can also paste or type text to tidy it up."
                aria-label="Transcript"
                className="min-h-[200px] resize-y border-0 bg-transparent leading-relaxed shadow-none focus-visible:ring-0"
              />
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Tidy up mode"
                hideLabel
                size="sm"
                value={tidyAction}
                onChange={setTidyAction}
                options={[
                  { value: "clean", label: "Clean up", hint: "Remove fillers and repeats, fix punctuation" },
                  { value: "format", label: "Format", hint: "Add punctuation and paragraphs, keep every word" },
                ]}
              />
              {hasTranscript ? (
                tooLongToTidy ? (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    Tidy up works on up to {TIDY_LIMIT.toLocaleString()} characters. Shorten the transcript first.
                  </p>
                ) : (
                  <CostNote tokens={tidyCost} balance={remainingWords} signedIn={!!user} />
                )
              ) : null}
            </div>
            <Button
              variant="outline"
              className="h-9 shrink-0"
              onClick={() => void runTidy()}
              disabled={!hasTranscript || tidying || busy || tooLongToTidy}
            >
              {tidying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              {tidying ? "Tidying…" : "Tidy up"}
            </Button>
          </div>
        </div>

        {tidyNeedsSignIn && !user ? <ToolSignInPrompt href={SIGN_IN} /> : null}
        {tidyError ? (
          <ApiErrorNotice message={tidyError.message} kind={tidyError.kind} signInHref={SIGN_IN} onRetry={() => void runTidy()} />
        ) : null}

        {tidy ? (
          <div className="rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm font-medium">Tidied transcript</h2>
                <span className="text-xs text-muted-foreground">
                  {countWords(tidy.text).toLocaleString()} words
                  {tidy.changes ? ` · about ${tidy.changes} change${tidy.changes === 1 ? "" : "s"}` : ""}
                </span>
              </div>
              <ResultActions text={tidy.text} fileName="transcript-tidied" markdown docTitle="Transcript" />
            </div>
            <div className="p-3 sm:p-4">
              <AutoTextarea
                value={tidy.text}
                onChange={(e) => setTidy((t) => (t ? { ...t, text: e.target.value } : t))}
                aria-label="Tidied transcript"
                className="min-h-[160px] bg-transparent text-base leading-relaxed focus-visible:outline-none sm:text-sm"
              />
            </div>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            {
              title: "Record or upload",
              body: "Use your microphone, or add an audio or video file. Long recordings are split into parts in your browser.",
            },
            {
              title: "Transcribe",
              body: "Each part is transcribed with punctuation and paragraphs, in the spoken language or translated.",
            },
            {
              title: "Edit and export",
              body: "Fix any word, click a time to hear that moment, tidy up, then download Word, text or subtitles.",
            },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["audio-summarizer", "voice-to-essay", "summarizer", "flashcards"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
