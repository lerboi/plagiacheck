"use client"

import { useCallback, useEffect, useRef, useState, type RefObject } from "react"
import type { User } from "@supabase/auth-helpers-nextjs"
import {
  AlertTriangle,
  Check,
  Download,
  FileAudio,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Square,
  Upload,
  X,
} from "lucide-react"

import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useToast } from "@/hooks/use-toast"
import { downloadBlob } from "@/lib/files/download"
import { formatBytes } from "@/lib/files/format"
import { useTokenStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { type ToolApiError, toToolError } from "@/lib/voice/api"
import { AudioPrepError, MAX_SOURCE_BYTES, isMediaFile, prepareAudio, type PreparedAudio } from "@/lib/voice/audio-prep"
import { MAX_TRANSCRIBE_SECONDS } from "@/lib/voice/chunks"
import { TRANSCRIBE_SECONDS_PER_TOKEN } from "@/lib/voice/cost"
import { transcribePart, type PartTranscript, type TranscribeSettings } from "@/lib/voice/transcribe-client"
import {
  formatClock,
  formatDurationWords,
  offsetSegments,
  segmentsToText,
  type TranscriptSegment,
} from "@/lib/voice/transcript"
import { useLivePreview } from "@/lib/voice/use-live-preview"
import { recordingExtension, useRecorder } from "@/lib/voice/use-recorder"

import { AudioDropzone } from "./AudioDropzone"
import { ApiErrorNotice, CostNote } from "./controls"

export type SourceMode = "record" | "upload"

export interface TranscriptionResult {
  /** Identifies the recording or file the transcript came from. */
  sourceId: string
  /** Transcript without timestamps (speaker labels included). */
  text: string
  /** Paragraphs with start times measured from the beginning of the recording. */
  segments: TranscriptSegment[]
  /** Seconds transcribed so far. */
  durationSec: number
  /** Length being transcribed. */
  totalSec: number
  partsDone: number
  partsTotal: number
  tokensUsed: number
}

interface Source {
  id: string
  blob: Blob
  name: string
  url: string
  kind: "recording" | "file"
}

type Prep =
  | { status: "idle" }
  | { status: "preparing" }
  | { status: "ready"; audio: PreparedAudio }
  | { status: "error"; message: string }

interface Job {
  status: "idle" | "running" | "done" | "stopped" | "error"
  current: number
  doneParts: number
  doneSeconds: number
  tokensUsed: number
  error: ToolApiError | null
  runStartedAt: number
  partsThisRun: number
}

const IDLE_JOB: Job = {
  status: "idle",
  current: 0,
  doneParts: 0,
  doneSeconds: 0,
  tokensUsed: 0,
  error: null,
  runStartedAt: 0,
  partsThisRun: 0,
}

function stampName(ext: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `recording-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`
}

interface AudioSourcePanelProps {
  mode: SourceMode
  settings: TranscribeSettings
  user: User | null
  /** Sign-in link that returns to this page. */
  signInHref: string
  /** Called after every finished part with everything transcribed so far. */
  onTranscript: (result: TranscriptionResult, done: boolean) => void
  /** A fresh transcription is starting (not a resume). */
  onStart?: (sourceId: string) => void
  onBusyChange?: (busy: boolean) => void
  onSourceChange?: (sourceId: string | null) => void
  /** Attached to the player, so the page can seek from timestamps. */
  audioRef?: RefObject<HTMLAudioElement | null>
  /** Free browser preview while recording. */
  livePreview?: { enabled: boolean; lang: string }
  /** Offer the preview text as a free alternative to paid transcription. */
  onUsePreview?: (text: string) => void
  onSwitchMode?: (mode: SourceMode) => void
  hue?: number
  /** Note under the transcribe button, e.g. what happens to the result. */
  resultNote?: string
}

/**
 * Record from the microphone or pick an audio/video file, then transcribe
 * it with the AI in parts, showing progress. Handles microphone
 * permissions, unsupported browsers, sign-in, token shortfalls, retries,
 * cancelling and resuming.
 */
export function AudioSourcePanel({
  mode,
  settings,
  user,
  signInHref,
  onTranscript,
  onStart,
  onBusyChange,
  onSourceChange,
  audioRef,
  livePreview,
  onUsePreview,
  onSwitchMode,
  hue = 239,
  resultNote,
}: AudioSourcePanelProps) {
  const { toast } = useToast()
  const remainingWords = useTokenStore((s) => s.remainingWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)
  const recorder = useRecorder({ maxMs: MAX_TRANSCRIBE_SECONDS * 1000 })
  const resetRecorder = recorder.reset
  const {
    supported: previewSupported,
    active: previewActive,
    finalText: previewFinal,
    interim: previewInterim,
    error: previewError,
    start: startPreview,
    stop: stopPreview,
    reset: resetPreview,
  } = useLivePreview()

  const [source, setSource] = useState<Source | null>(null)
  const [prep, setPrep] = useState<Prep>({ status: "idle" })
  const [job, setJob] = useState<Job>(IDLE_JOB)
  const [needSignIn, setNeedSignIn] = useState(false)
  const [micBlocked, setMicBlocked] = useState(false)

  const resultsRef = useRef<(PartTranscript | null)[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const prepTokenRef = useRef(0)
  const runIdRef = useRef("")
  const sourceRef = useRef<Source | null>(null)
  sourceRef.current = source
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const onTranscriptRef = useRef(onTranscript)
  onTranscriptRef.current = onTranscript

  const recording = recorder.status === "requesting" || recorder.status === "recording" || recorder.status === "paused"
  const running = job.status === "running"
  const busy = recording || prep.status === "preparing" || running

  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  useEffect(() => {
    onSourceChange?.(source?.id ?? null)
  }, [source?.id, onSourceChange])

  // Microphone already blocked for this site? Say so before the first click.
  useEffect(() => {
    let status: PermissionStatus | null = null
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s
        setMicBlocked(s.state === "denied")
        s.onchange = () => setMicBlocked(s.state === "denied")
      })
      .catch(() => undefined)
    return () => {
      if (status) status.onchange = null
    }
  }, [])

  // Live preview follows the recorder: on while recording, off while paused or stopped.
  const previewWanted = !!livePreview?.enabled && previewSupported
  const previewLang = livePreview?.lang ?? "en-US"
  useEffect(() => {
    if (previewWanted && recorder.status === "recording") startPreview(previewLang)
    else stopPreview()
  }, [previewWanted, previewLang, recorder.status, startPreview, stopPreview])

  // Warn before leaving mid-recording or mid-transcription.
  useEffect(() => {
    if (!recording && !running) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [recording, running])

  // Free the object URL and stop work when leaving the page.
  useEffect(
    () => () => {
      abortRef.current?.abort()
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url)
    },
    [],
  )

  const loadSource = useCallback(async (blob: Blob, name: string, kind: Source["kind"]) => {
    const id = Math.random().toString(36).slice(2, 10)
    const url = URL.createObjectURL(blob)
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return { id, blob, name, url, kind }
    })
    resultsRef.current = []
    setJob(IDLE_JOB)
    setNeedSignIn(false)
    const token = ++prepTokenRef.current
    setPrep({ status: "preparing" })
    try {
      const audio = await prepareAudio(blob)
      if (token !== prepTokenRef.current) return
      setPrep({ status: "ready", audio })
    } catch (error) {
      if (token !== prepTokenRef.current) return
      setPrep({
        status: "error",
        message: error instanceof AudioPrepError ? error.message : "This file couldn't be prepared for transcription.",
      })
    }
  }, [])

  // A finished recording becomes the source.
  useEffect(() => {
    const rec = recorder.recording
    if (rec) void loadSource(rec.blob, stampName(recordingExtension(rec.mimeType)), "recording")
  }, [recorder.recording, loadSource])

  const clearSource = useCallback(() => {
    prepTokenRef.current++
    abortRef.current?.abort()
    abortRef.current = null
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
    resultsRef.current = []
    setPrep({ status: "idle" })
    setJob(IDLE_JOB)
    setNeedSignIn(false)
    resetRecorder()
    resetPreview()
  }, [resetPreview, resetRecorder])

  // Switching between Record and Upload starts over.
  const lastMode = useRef(mode)
  useEffect(() => {
    if (lastMode.current === mode) return
    lastMode.current = mode
    clearSource()
  }, [mode, clearSource])

  const onFile = (file: File) => {
    if (!isMediaFile(file)) {
      toast({
        title: "That isn't an audio or video file",
        description: "Choose an MP3, M4A, WAV, WebM, OGG, FLAC, MP4 or MOV file.",
        variant: "destructive",
      })
      return
    }
    if (file.size > MAX_SOURCE_BYTES) {
      toast({
        title: "File too large",
        description: `Files up to ${formatBytes(MAX_SOURCE_BYTES)} can be opened. For a long video, save just the audio as MP3 or M4A.`,
        variant: "destructive",
      })
      return
    }
    void loadSource(file, file.name, "file")
  }

  const emit = (audio: PreparedAudio, src: Source, done: boolean) => {
    let segments: TranscriptSegment[] = []
    let tokens = 0
    let parts = 0
    let seconds = 0
    resultsRef.current.forEach((r, i) => {
      if (!r) return
      parts++
      tokens += r.tokensUsed
      seconds += audio.parts[i].durationSec
      segments = segments.concat(offsetSegments(r.segments, audio.parts[i].startSec))
    })
    onTranscriptRef.current(
      {
        sourceId: src.id,
        text: segmentsToText(segments),
        segments,
        durationSec: seconds,
        totalSec: audio.durationSec,
        partsDone: parts,
        partsTotal: audio.parts.length,
        tokensUsed: tokens,
      },
      done,
    )
  }

  const transcribe = async (resume: boolean) => {
    const src = sourceRef.current
    if (prep.status !== "ready" || !src || running) return
    const audio = prep.audio
    if (!user) {
      setNeedSignIn(true)
      return
    }
    setNeedSignIn(false)
    if (!resume || resultsRef.current.length !== audio.parts.length || !runIdRef.current) {
      resultsRef.current = new Array<PartTranscript | null>(audio.parts.length).fill(null)
      runIdRef.current = Math.random().toString(36).slice(2, 12)
    }
    const first = resultsRef.current.findIndex((r) => r === null)
    if (first < 0) return
    if (!resume) onStart?.(src.id)

    const controller = new AbortController()
    abortRef.current = controller
    const tally = () => {
      let doneParts = 0
      let doneSeconds = 0
      let tokensUsed = 0
      resultsRef.current.forEach((r, i) => {
        if (!r) return
        doneParts++
        doneSeconds += audio.parts[i].durationSec
        tokensUsed += r.tokensUsed
      })
      return { doneParts, doneSeconds, tokensUsed }
    }
    let partsThisRun = 0
    setJob({ ...IDLE_JOB, ...tally(), status: "running", current: first, runStartedAt: performance.now() })

    for (let i = first; i < audio.parts.length; i++) {
      setJob((j) => ({ ...j, current: i }))
      const previous = resultsRef.current[i - 1]
      try {
        const result = await transcribePart(audio, i, settingsRef.current, {
          context: previous?.text ? previous.text.slice(-400) : undefined,
          runId: runIdRef.current,
          signal: controller.signal,
        })
        resultsRef.current[i] = result
        partsThisRun++
        if (result.remainingTokens !== null) void syncWordBalance(result.remainingTokens)
        emit(audio, src, i === audio.parts.length - 1)
        setJob((j) => ({ ...j, ...tally(), partsThisRun }))
      } catch (error) {
        const err = toToolError(error)
        if (abortRef.current === controller) abortRef.current = null
        if (err.kind === "aborted") {
          if (sourceRef.current?.id === src.id) setJob((j) => ({ ...j, status: "stopped" }))
          return
        }
        if (err.kind === "tokens" || err.kind === "auth") void syncWordBalance()
        setJob((j) => ({ ...j, status: "error", error: err }))
        return
      }
    }
    abortRef.current = null
    setJob((j) => ({ ...j, status: "done" }))
    const heard = resultsRef.current.some((r) => r?.text.trim())
    if (!heard) {
      toast({ title: "No speech found", description: "Nothing was charged for the silent parts. Check the recording and try again." })
    }
  }

  const cancel = () => abortRef.current?.abort()

  const audio = prep.status === "ready" ? prep.audio : null
  const remainingCost = audio
    ? audio.parts.reduce((n, p, i) => n + (resultsRef.current[i] ? 0 : p.cost), 0)
    : 0
  const pct = audio && audio.durationSec ? Math.round((job.doneSeconds / audio.durationSec) * 100) : 0
  const eta = (() => {
    if (!audio || job.partsThisRun < 1) return "Working out how long this takes…"
    const perPart = (performance.now() - job.runStartedAt) / job.partsThisRun
    const left = ((audio.parts.length - job.doneParts) * perPart) / 1000
    if (left < 60) return "Less than a minute left"
    return `About ${Math.round(left / 60)} min left`
  })()
  const affordableMinutes = Math.floor((remainingWords * TRANSCRIBE_SECONDS_PER_TOKEN) / 60)

  const previewText = previewFinal || previewInterim
  const showPreview = mode === "record" && !!livePreview?.enabled && previewSupported && (recording || !!previewText)

  return (
    <div className="space-y-4">
      {!source ? (
        mode === "record" ? (
          <RecorderView
            recorder={recorder}
            micBlocked={micBlocked}
            hue={hue}
            previewNote={
              livePreview?.enabled && !previewSupported
                ? "Live preview isn't available in this browser. Your recording will still be transcribed."
                : null
            }
            onUpload={onSwitchMode ? () => onSwitchMode("upload") : undefined}
          />
        ) : (
          <AudioDropzone onFile={onFile} hue={hue} />
        )
      ) : (
        <div className="space-y-3 rounded-xl border border-border bg-card/40 p-3 sm:p-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
              {source.kind === "recording" ? <Mic className="h-4 w-4" /> : <FileAudio className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={source.name}>
                {source.name}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {audio ? (
                  <>
                    {formatClock(audio.sourceDurationSec)} · {formatBytes(source.blob.size)}
                    {audio.parts.length > 1 ? ` · ${audio.parts.length} parts` : ""}
                  </>
                ) : prep.status === "preparing" ? (
                  "Preparing audio…"
                ) : (
                  formatBytes(source.blob.size)
                )}
              </p>
            </div>
            {source.kind === "recording" ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground"
                onClick={() => downloadBlob(source.blob, source.name)}
                aria-label="Download recording"
                title="Download recording"
              >
                <Download className="h-4 w-4" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              onClick={clearSource}
              disabled={running}
              aria-label={source.kind === "recording" ? "Discard recording" : "Remove file"}
              title={source.kind === "recording" ? "Discard and record again" : "Choose a different file"}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <audio ref={audioRef} src={source.url} controls preload="metadata" className="h-10 w-full" />

          {prep.status === "preparing" ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Reading the audio and splitting it into parts. Long files take a few seconds.
            </p>
          ) : null}

          {prep.status === "error" ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div className="space-y-2">
                <p>{prep.message}</p>
                <Button size="sm" variant="outline" className="h-8" onClick={clearSource}>
                  {source.kind === "recording" ? "Record again" : "Choose another file"}
                </Button>
              </div>
            </div>
          ) : null}

          {audio ? (
            <>
              {audio.truncated ? (
                <p className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  This recording is {formatDurationWords(audio.sourceDurationSec)} long. Only the first 90 minutes will be transcribed.
                </p>
              ) : null}
              {audio.silent ? (
                <p className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  This audio sounds silent. Play it back to check before transcribing; the microphone may have been muted.
                </p>
              ) : null}

              {job.status === "running" ? null : job.status === "done" ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Transcribed {formatDurationWords(job.doneSeconds)}
                    {job.tokensUsed ? ` · ${job.tokensUsed.toLocaleString()} tokens` : ""}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => void transcribe(false)}
                    title={`Transcribe again with the current settings (${audio.totalCost.toLocaleString()} tokens)`}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    Run again
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <CostNote tokens={remainingCost} balance={remainingWords} signedIn={!!user} />
                    {user && remainingWords < remainingCost && remainingWords > 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        Your balance covers about {affordableMinutes} min. Transcription stops there and you can resume after topping up.
                      </p>
                    ) : null}
                    {resultNote ? <p className="text-[11px] text-muted-foreground">{resultNote}</p> : null}
                  </div>
                  <Button className="h-10 shrink-0 px-5" onClick={() => void transcribe(job.status === "stopped" || job.status === "error")}>
                    {job.status === "stopped" || job.status === "error" ? (
                      <>
                        <Play className="mr-2 h-4 w-4" />
                        Resume from part {job.doneParts + 1}
                      </>
                    ) : (
                      <>Transcribe {formatClock(audio.durationSec)}</>
                    )}
                  </Button>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {needSignIn && !user ? <ToolSignInPrompt href={signInHref} /> : null}

      {running && audio ? (
        <div className="space-y-2 rounded-xl border border-border bg-card/40 p-4">
          <div className="flex items-center justify-between gap-3 text-sm" aria-live="polite">
            <span className="flex min-w-0 items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span className="truncate">
                {audio.parts.length > 1 ? `Transcribing part ${job.current + 1} of ${audio.parts.length}` : "Transcribing"}
              </span>
            </span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
          </div>
          <Progress value={pct} className="h-1.5" aria-label="Transcription progress" />
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>{audio.parts.length > 1 ? `${eta}. Text appears below as each part finishes.` : "This usually takes under a minute."}</span>
            <Button variant="ghost" size="sm" className="h-7 shrink-0 text-xs" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {job.status === "stopped" && audio ? (
        <p className="text-xs text-muted-foreground" role="status">
          Stopped after {job.doneParts} of {audio.parts.length} parts. What was transcribed is kept; resume to finish.
        </p>
      ) : null}

      {job.status === "error" && job.error ? (
        <ApiErrorNotice
          message={
            job.error.kind === "tokens" && audio
              ? `Not enough tokens to continue. ${job.doneParts} of ${audio.parts.length} parts are done; the rest needs about ${remainingCost.toLocaleString()} tokens.`
              : job.error.message
          }
          kind={job.error.kind}
          signInHref={signInHref}
          onRetry={() => void transcribe(true)}
          retryLabel={job.doneParts ? `Resume from part ${job.doneParts + 1}` : "Try again"}
        />
      ) : null}

      {showPreview ? (
        <div className="rounded-xl border border-dashed border-border bg-background/60 p-3">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>Live preview · free and approximate. The full transcript comes from the recording.</span>
            {previewActive ? (
              <span className="flex shrink-0 items-center gap-1">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                Listening
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed" aria-live="off">
            {previewFinal}
            {previewInterim ? <span className="text-muted-foreground"> {previewInterim}</span> : null}
            {!previewText ? <span className="text-muted-foreground">Start speaking…</span> : null}
          </p>
          {previewError ? <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400">{previewError}</p> : null}
          {onUsePreview && previewFinal && !recording && !running ? (
            <Button variant="outline" size="sm" className="mt-2 h-8 text-xs" onClick={() => onUsePreview(previewFinal)}>
              Use the preview text instead (free)
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

type RecorderApi = ReturnType<typeof useRecorder>

function Waveform({ level, active }: { level: number; active: boolean }) {
  const [bars, setBars] = useState<number[]>(() => new Array(36).fill(0))
  useEffect(() => {
    if (active) setBars((prev) => [...prev.slice(1), level])
  }, [level, active])
  return (
    <div aria-hidden="true" className="flex h-10 items-center justify-center gap-[3px]">
      {bars.map((v, i) => (
        <span
          key={i}
          className={cn("w-[3px] rounded-full transition-[height] duration-75", active ? "bg-foreground/70" : "bg-muted-foreground/30")}
          style={{ height: `${Math.max(3, Math.round(v * 40))}px` }}
        />
      ))}
    </div>
  )
}

function RecorderView({
  recorder,
  micBlocked,
  hue,
  previewNote,
  onUpload,
}: {
  recorder: RecorderApi
  micBlocked: boolean
  hue: number
  previewNote: string | null
  onUpload?: () => void
}) {
  const { support, status, elapsedMs, level, error, notice, canPause, start, stop, pause, resume } = recorder
  const live = status === "recording" || status === "paused"
  const limitMin = Math.round(MAX_TRANSCRIBE_SECONDS / 60)

  if (support === "insecure" || support === "unsupported") {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/40 px-6 py-12 text-center">
        <MicOff className="h-6 w-6 text-muted-foreground" />
        <p className="max-w-sm text-sm">
          {support === "insecure"
            ? "Recording needs a secure (https) connection."
            : "This browser can't record audio. Use a recent Chrome, Edge, Firefox or Safari, or upload a recording."}
        </p>
        {onUpload ? (
          <Button variant="outline" size="sm" onClick={onUpload}>
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            Upload a file instead
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card/40 px-4 py-8 sm:py-10">
      <div
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 transition-opacity duration-500", live ? "opacity-100" : "opacity-0")}
        style={{ background: `radial-gradient(50% 60% at 50% 30%, hsl(${hue} 90% 60% / 0.08), transparent 70%)` }}
      />
      <div className="relative flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={() => (live ? stop() : void start())}
          disabled={status === "requesting" || support === "checking"}
          aria-label={live ? "Stop recording" : "Start recording"}
          className={cn(
            "relative inline-flex h-20 w-20 items-center justify-center rounded-full shadow-sm transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/40 disabled:opacity-60",
            live ? "bg-red-500 text-white hover:bg-red-600" : "bg-foreground text-background hover:bg-foreground/90",
          )}
        >
          {status === "requesting" ? (
            <Loader2 className="h-7 w-7 animate-spin" />
          ) : live ? (
            <Square className="h-7 w-7 fill-current" />
          ) : (
            <Mic className="h-8 w-8" />
          )}
          {status === "recording" ? (
            <span className="pointer-events-none absolute -inset-1.5 animate-pulse rounded-full border-2 border-red-400/50" />
          ) : null}
        </button>

        <div className="text-center" aria-live="polite">
          {live ? (
            <p className="flex items-center justify-center gap-2 text-sm font-medium">
              <span className={cn("h-2 w-2 rounded-full", status === "recording" ? "animate-pulse bg-red-500" : "bg-amber-500")} />
              {status === "recording" ? "Recording" : "Paused"}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {status === "requesting" ? "Allow microphone access in your browser's prompt." : "Press to start recording"}
            </p>
          )}
        </div>

        <p className="font-mono text-2xl tabular-nums tracking-tight" aria-label={`Recorded ${Math.floor(elapsedMs / 1000)} seconds`}>
          {formatClock(elapsedMs / 1000)}
          <span className="ml-2 text-xs text-muted-foreground">/ {limitMin} min</span>
        </p>

        <Waveform level={level} active={status === "recording"} />

        {live ? (
          <div className="flex items-center gap-2">
            {canPause ? (
              <Button variant="outline" size="sm" className="h-9" onClick={status === "paused" ? resume : pause}>
                {status === "paused" ? <Play className="mr-1.5 h-3.5 w-3.5" /> : <Pause className="mr-1.5 h-3.5 w-3.5" />}
                {status === "paused" ? "Resume" : "Pause"}
              </Button>
            ) : null}
            <Button size="sm" className="h-9" onClick={stop}>
              <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />
              Stop
            </Button>
          </div>
        ) : null}

        {micBlocked && !live && !error ? (
          <p className="max-w-md text-center text-xs text-amber-600 dark:text-amber-400">
            Microphone access is blocked for this site. Allow it from the icon in the address bar, then try again.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="max-w-md text-center text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {notice ? <p className="max-w-md text-center text-xs text-muted-foreground">{notice}</p> : null}
        {previewNote && !live ? <p className="max-w-md text-center text-[11px] text-muted-foreground">{previewNote}</p> : null}
        {!live ? (
          <p className="max-w-md text-center text-[11px] text-muted-foreground">
            Up to {limitMin} minutes. You can pause during breaks. Nothing is sent until you choose to transcribe.
          </p>
        ) : null}
      </div>
    </div>
  )
}
