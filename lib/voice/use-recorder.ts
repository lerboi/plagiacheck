"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type RecorderStatus = "idle" | "requesting" | "recording" | "paused" | "stopped"
/** "checking" until mounted, then whether this browser can record here. */
export type RecorderSupport = "checking" | "ok" | "insecure" | "unsupported"

export interface Recording {
  blob: Blob
  mimeType: string
  durationMs: number
}

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4", "audio/aac"]

/** First recording format this browser supports (WebM/Opus in Chrome and Firefox, MP4 in Safari). */
export function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined
  return MIME_CANDIDATES.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m)
    } catch {
      return false
    }
  })
}

/** File extension for a recorded blob's type. */
export function recordingExtension(mimeType: string): string {
  if (mimeType.includes("mp4") || mimeType.includes("aac")) return "m4a"
  if (mimeType.includes("ogg")) return "ogg"
  return "webm"
}

export function microphoneErrorMessage(error: unknown): string {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : ""
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Microphone access is blocked. Allow it from the icon in the address bar (and in your system's privacy settings), then try again."
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No microphone was found. Connect one or check your sound settings, then try again."
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "The microphone couldn't start. Another app may be using it; close that app and try again."
    default:
      return "The microphone couldn't start. Try again, or upload a recording instead."
  }
}

type AudioContextCtor = typeof AudioContext

/**
 * Microphone recording with MediaRecorder, plus a live input level (0-1)
 * and a timer that excludes paused time. Stops itself at `maxMs`.
 */
export function useRecorder({ maxMs }: { maxMs: number }) {
  const [support, setSupport] = useState<RecorderSupport>("checking")
  const [status, setStatus] = useState<RecorderStatus>("idle")
  const [elapsedMs, setElapsedMs] = useState(0)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [recording, setRecording] = useState<Recording | null>(null)
  const [canPause, setCanPause] = useState(false)

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const ctxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startedAtRef = useRef(0)
  const accumulatedRef = useRef(0)

  useEffect(() => {
    if (!window.isSecureContext) setSupport("insecure")
    else if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") setSupport("unsupported")
    else setSupport("ok")
  }, [])

  const elapsedNow = useCallback(
    () => accumulatedRef.current + (startedAtRef.current ? performance.now() - startedAtRef.current : 0),
    [],
  )

  const teardown = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    const ctx = ctxRef.current
    ctxRef.current = null
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => undefined)
    setLevel(0)
  }, [])

  const stop = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state === "inactive") return
    accumulatedRef.current = elapsedNow()
    startedAtRef.current = 0
    setElapsedMs(accumulatedRef.current)
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
    rec.stop()
  }, [elapsedNow])

  const start = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") return
    setError(null)
    setNotice(null)
    setRecording(null)
    setElapsedMs(0)

    // Create the meter's audio context inside the click, so autoplay rules
    // don't leave it suspended once the permission prompt resolves.
    const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
    const Ctx = w.AudioContext ?? w.webkitAudioContext
    let ctx: AudioContext | null = null
    try {
      ctx = Ctx ? new Ctx() : null
    } catch {
      ctx = null
    }

    setStatus("requesting")
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch (e) {
      void ctx?.close().catch(() => undefined)
      setError(microphoneErrorMessage(e))
      setStatus("idle")
      return
    }

    const mime = pickRecorderMime()
    let rec: MediaRecorder
    try {
      rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 64_000 })
    } catch {
      try {
        rec = new MediaRecorder(stream)
      } catch {
        stream.getTracks().forEach((t) => t.stop())
        void ctx?.close().catch(() => undefined)
        setError("This browser can't record audio. Upload a recording instead.")
        setStatus("idle")
        return
      }
    }

    streamRef.current = stream
    recorderRef.current = rec
    ctxRef.current = ctx
    chunksRef.current = []
    setCanPause(typeof rec.pause === "function" && typeof rec.resume === "function")

    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) chunksRef.current.push(e.data)
    }
    rec.onstop = () => {
      const type = rec.mimeType || mime || chunksRef.current[0]?.type || "audio/webm"
      const blob = new Blob(chunksRef.current, { type })
      chunksRef.current = []
      teardown()
      recorderRef.current = null
      if (blob.size > 0) {
        setRecording({ blob, mimeType: type, durationMs: accumulatedRef.current })
      } else {
        setError("Nothing was recorded. Check that the right microphone is selected and try again.")
      }
      setStatus("stopped")
    }
    rec.onerror = () => {
      setNotice("Recording stopped because the microphone reported a problem.")
      stop()
    }
    stream.getAudioTracks().forEach((track) =>
      track.addEventListener("ended", () => {
        if (recorderRef.current === rec && rec.state !== "inactive") {
          setNotice("The microphone was disconnected, so recording stopped.")
          stop()
        }
      }),
    )

    rec.start(1000)
    accumulatedRef.current = 0
    startedAtRef.current = performance.now()
    timerRef.current = setInterval(() => {
      const ms = elapsedNow()
      setElapsedMs(ms)
      if (ms >= maxMs) {
        setNotice(`Recording stopped at the ${Math.round(maxMs / 60000)}-minute limit.`)
        stop()
      }
    }, 250)
    setStatus("recording")

    if (ctx) {
      try {
        void ctx.resume?.().catch(() => undefined)
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 1024
        source.connect(analyser)
        const data = new Uint8Array(analyser.fftSize)
        let smooth = 0
        let lastPush = 0
        const tick = (t: number) => {
          analyser.getByteTimeDomainData(data)
          let sum = 0
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128
            sum += v * v
          }
          const rms = Math.sqrt(sum / data.length)
          // Speech RMS sits around 0.02-0.2; map it onto a readable 0-1 scale.
          const target = Math.min(1, Math.sqrt(rms) * 1.6)
          smooth = target > smooth ? target : smooth * 0.85 + target * 0.15
          if (t - lastPush > 60) {
            lastPush = t
            setLevel(recorderRef.current?.state === "recording" ? smooth : 0)
          }
          rafRef.current = requestAnimationFrame(tick)
        }
        rafRef.current = requestAnimationFrame(tick)
      } catch {
        // The level meter is a nicety; recording works without it.
      }
    }
  }, [elapsedNow, maxMs, stop, teardown])

  const pause = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state !== "recording" || typeof rec.pause !== "function") return
    rec.pause()
    accumulatedRef.current = elapsedNow()
    startedAtRef.current = 0
    setElapsedMs(accumulatedRef.current)
    setStatus("paused")
  }, [elapsedNow])

  const resume = useCallback(() => {
    const rec = recorderRef.current
    if (!rec || rec.state !== "paused") return
    rec.resume()
    startedAtRef.current = performance.now()
    setStatus("recording")
  }, [])

  const reset = useCallback(() => {
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      rec.onstop = null
      rec.stop()
    }
    recorderRef.current = null
    chunksRef.current = []
    teardown()
    accumulatedRef.current = 0
    startedAtRef.current = 0
    setRecording(null)
    setError(null)
    setNotice(null)
    setElapsedMs(0)
    setStatus("idle")
  }, [teardown])

  // Release the microphone if the page goes away mid-recording.
  useEffect(
    () => () => {
      const rec = recorderRef.current
      if (rec && rec.state !== "inactive") {
        rec.onstop = null
        try {
          rec.stop()
        } catch {
          // already stopped
        }
      }
      teardown()
    },
    [teardown],
  )

  return { support, status, elapsedMs, level, error, notice, recording, canPause, start, stop, pause, resume, reset }
}
