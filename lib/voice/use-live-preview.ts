"use client"

import { useCallback, useEffect, useRef, useState } from "react"

// The Web Speech API isn't in TypeScript's DOM types; describe the parts we use.
interface RecognitionAlternative {
  transcript: string
}
interface RecognitionResult {
  isFinal: boolean
  0: RecognitionAlternative
}
interface RecognitionEvent {
  resultIndex: number
  results: { length: number; [index: number]: RecognitionResult }
}
interface RecognitionErrorEvent {
  error: string
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const FATAL_MESSAGES: Record<string, string> = {
  network: "Live preview can't reach your browser's speech service right now. Recording still works.",
  "not-allowed": "Live preview isn't allowed in this browser. Recording still works.",
  "service-not-allowed": "Live preview isn't available in this browser. Recording still works.",
  "language-not-supported": "Live preview doesn't support this language. Recording still works.",
  "audio-capture": "Live preview couldn't use the microphone. Recording still works.",
  "bad-grammar": "Live preview stopped. Recording still works.",
}

/**
 * A free, approximate live transcript from the browser's own speech
 * recognizer (Chrome, Edge, Safari). It restarts after the pauses that end
 * a recognition session, but gives up after an error or repeated quick
 * restarts instead of looping.
 */
export function useLivePreview() {
  const [supported, setSupported] = useState(false)
  const [active, setActive] = useState(false)
  const [finalText, setFinalText] = useState("")
  const [interim, setInterim] = useState("")
  const [error, setError] = useState<string | null>(null)

  const recRef = useRef<Recognition | null>(null)
  const wantRef = useRef(false)
  const restartsRef = useRef<number[]>([])
  const finalRef = useRef("")

  useEffect(() => {
    setSupported(!!recognitionCtor())
  }, [])

  const halt = useCallback(() => {
    wantRef.current = false
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      rec.onend = null
      try {
        rec.stop()
      } catch {
        // already stopped
      }
    }
    setInterim("")
    setActive(false)
  }, [])

  const start = useCallback((lang: string) => {
    const Ctor = recognitionCtor()
    if (!Ctor) return
    halt()
    setError(null)
    wantRef.current = true
    restartsRef.current = []

    const launch = () => {
      const rec = new Ctor()
      rec.lang = lang
      rec.continuous = true
      rec.interimResults = true
      rec.onresult = (e) => {
        let pending = ""
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]
          const said = r[0]?.transcript ?? ""
          if (r.isFinal) {
            const clean = said.trim()
            if (clean) finalRef.current = finalRef.current ? `${finalRef.current} ${clean}` : clean
          } else {
            pending += said
          }
        }
        setFinalText(finalRef.current)
        setInterim(pending.trim())
      }
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return
        wantRef.current = false
        setError(FATAL_MESSAGES[e.error] ?? "Live preview stopped. Recording still works.")
      }
      rec.onend = () => {
        if (recRef.current !== rec) return
        setInterim("")
        if (!wantRef.current) {
          recRef.current = null
          setActive(false)
          return
        }
        // Sessions end on their own after silence; restart, but not in a tight loop.
        const now = Date.now()
        restartsRef.current = restartsRef.current.filter((t) => now - t < 15_000)
        if (restartsRef.current.length >= 4) {
          wantRef.current = false
          recRef.current = null
          setActive(false)
          setError("Live preview paused because the speech service kept stopping. Recording still works.")
          return
        }
        restartsRef.current.push(now)
        setTimeout(() => {
          if (!wantRef.current || recRef.current !== rec) return
          try {
            rec.start()
          } catch {
            wantRef.current = false
            recRef.current = null
            setActive(false)
          }
        }, 300)
      }
      recRef.current = rec
      try {
        rec.start()
        setActive(true)
      } catch {
        recRef.current = null
        wantRef.current = false
        setError("Live preview couldn't start. Recording still works.")
      }
    }
    launch()
  }, [halt])

  /** Stop listening; keeps what was heard. */
  const stop = useCallback(() => {
    wantRef.current = false
    const rec = recRef.current
    if (rec) {
      try {
        rec.stop()
      } catch {
        // already stopped
      }
    }
  }, [])

  const reset = useCallback(() => {
    halt()
    finalRef.current = ""
    setFinalText("")
    setError(null)
  }, [halt])

  useEffect(() => () => halt(), [halt])

  const text = interim ? (finalText ? `${finalText} ${interim}` : interim) : finalText
  return { supported, active, text, finalText, interim, error, start, stop, reset }
}
