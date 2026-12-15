"use client"

import { useEffect, useRef, useState, type MutableRefObject } from "react"

import { maxPieceChars, piecesForSentence, wordLengthAt, type SentenceSpan, type SpeechPiece } from "./tts"

export type SpeechStatus = "idle" | "playing" | "paused"

export interface TextRange {
  start: number
  end: number
}

function getSynth(): SpeechSynthesis | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null
  if (typeof window.SpeechSynthesisUtterance === "undefined") return null
  return window.speechSynthesis
}

/** Installed voices. Some browsers list them only after a "voiceschanged" event. */
export function useSpeechVoices(): { supported: boolean | null; voices: SpeechSynthesisVoice[]; ready: boolean } {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const synth = getSynth()
    if (!synth) {
      setSupported(false)
      setReady(true)
      return
    }
    setSupported(true)
    const load = () => {
      const list = synth.getVoices()
      if (list.length) {
        setVoices(list.slice())
        setReady(true)
      }
    }
    load()
    const canListen = typeof synth.addEventListener === "function"
    if (canListen) synth.addEventListener("voiceschanged", load)
    else synth.onvoiceschanged = load
    // Some systems have no voices at all; stop waiting after a moment.
    const timer = window.setTimeout(() => setReady(true), 2500)
    return () => {
      window.clearTimeout(timer)
      if (canListen) synth.removeEventListener("voiceschanged", load)
      else synth.onvoiceschanged = null
    }
  }, [])

  return { supported, voices, ready }
}

function speechErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
      return "The browser blocked playback. Press play again."
    case "audio-busy":
    case "audio-hardware":
      return "Audio output isn't available right now. Check your speakers or headphones."
    case "network":
      return "This voice needs an internet connection. Try again, or pick another voice."
    case "language-unavailable":
    case "voice-unavailable":
      return "This voice isn't available right now. Pick another voice."
    default:
      return "This voice couldn't read the text. Try again or pick another voice."
  }
}

export interface SpeechConfig {
  text: string
  sentences: SentenceSpan[]
  voice: SpeechSynthesisVoice | null
  rate: number
  pitch: number
}

export interface SpeechSetters {
  status: (s: SpeechStatus) => void
  sentence: (i: number) => void
  piece: (r: TextRange | null) => void
  word: (r: TextRange | null) => void
  boundary: (fn: (prev: boolean | null) => boolean | null) => void
  error: (message: string | null) => void
}

/**
 * The read-aloud engine. Speaks one short piece at a time so the browser
 * never cuts off a long utterance, and so changes to voice, speed and pitch
 * take effect straight away by restarting from the current word. Pausing
 * cancels speech and remembers the position, because native pause is
 * unreliable across browsers.
 */
export function createSpeechEngine(cfg: MutableRefObject<SpeechConfig>, set: SpeechSetters) {
  let session = 0
  let status: SpeechStatus = "idle"
  let sentence = -1
  let pos = 0
  let timer: number | null = null
  let watchdog: number | null = null
  // Held so the browser can't garbage-collect it mid-speech (which drops its events).
  let current: SpeechSynthesisUtterance | null = null

  const setStatus = (s: SpeechStatus) => {
    status = s
    set.status(s)
  }
  const setSentence = (i: number) => {
    sentence = i
    set.sentence(i)
  }
  const clearTimers = () => {
    if (timer !== null) window.clearTimeout(timer)
    if (watchdog !== null) window.clearTimeout(watchdog)
    timer = null
    watchdog = null
  }
  const halt = () => {
    session++
    clearTimers()
    current = null
    getSynth()?.cancel()
  }

  const finish = () => {
    halt()
    setStatus("idle")
    setSentence(-1)
    set.piece(null)
    set.word(null)
    pos = 0
  }

  const fail = (message: string) => {
    halt()
    setStatus("idle")
    set.piece(null)
    set.word(null)
    set.error(message)
  }

  const speakPiece = (id: number, pieces: SpeechPiece[], k: number, index: number) => {
    if (id !== session) return
    const synth = getSynth()
    if (!synth) return
    if (k >= pieces.length) {
      runSentence(id, index + 1, -1)
      return
    }
    const { text, voice, rate, pitch } = cfg.current
    const piece = pieces[k]
    const u = new SpeechSynthesisUtterance(piece.text)
    if (voice) {
      u.voice = voice
      u.lang = voice.lang
    }
    u.rate = rate
    u.pitch = pitch
    let started = false
    let sawBoundary = false
    u.onstart = () => {
      if (id !== session) return
      started = true
      if (watchdog !== null) window.clearTimeout(watchdog)
      watchdog = null
    }
    u.onboundary = (e) => {
      if (id !== session) return
      if (e.name && e.name !== "word") return
      const abs = piece.start + e.charIndex
      if (abs < piece.start || abs >= piece.end) return
      sawBoundary = true
      const len = e.charLength || wordLengthAt(text, abs) || 1
      pos = abs
      set.word({ start: abs, end: Math.min(piece.end, abs + len) })
    }
    u.onend = () => {
      if (id !== session) return
      if (sawBoundary) set.boundary(() => true)
      else if (/\s/.test(piece.text)) set.boundary((prev) => prev ?? false)
      pos = piece.end
      set.word(null)
      if (k + 1 < pieces.length) set.piece({ start: pieces[k + 1].start, end: pieces[k + 1].end })
      speakPiece(id, pieces, k + 1, index)
    }
    u.onerror = (e) => {
      if (id !== session) return
      if (e.error === "interrupted" || e.error === "canceled") return
      fail(speechErrorMessage(e.error))
    }
    current = u
    pos = piece.start
    set.piece({ start: piece.start, end: piece.end })
    synth.speak(u)
    if (watchdog !== null) window.clearTimeout(watchdog)
    watchdog = window.setTimeout(() => {
      if (id === session && !started && current === u) {
        fail("Speech didn't start. Try again, or pick another voice.")
      }
    }, 8000)
  }

  /** Speak sentence `index` from absolute offset `from` (or its start when -1), then carry on. */
  const runSentence = (id: number, index: number, from: number) => {
    if (id !== session) return
    const { text, sentences, rate } = cfg.current
    if (index < 0 || index >= sentences.length) {
      finish()
      return
    }
    const span = sentences[index]
    const start = from < 0 ? span.start : Math.min(Math.max(from, span.start), span.end)
    const pieces = piecesForSentence({ start, end: span.end, text: text.slice(start, span.end) }, maxPieceChars(rate))
    setSentence(index)
    set.word(null)
    if (!pieces.length) {
      runSentence(id, index + 1, -1)
      return
    }
    speakPiece(id, pieces, 0, index)
  }

  const sentenceAt = (offset: number): number => {
    const list = cfg.current.sentences
    for (let i = 0; i < list.length; i++) if (list[i].end > offset) return i
    return -1
  }

  /** Start a new run at an absolute offset. Speaks synchronously when idle so iOS counts the tap. */
  const speakFrom = (offset: number) => {
    const synth = getSynth()
    if (!synth) return
    const index = sentenceAt(offset)
    if (index < 0) {
      finish()
      return
    }
    const busy = synth.speaking || synth.pending
    halt()
    const id = session
    set.error(null)
    setStatus("playing")
    if (busy) {
      // Some browsers drop an utterance queued in the same tick as cancel().
      setSentence(index)
      timer = window.setTimeout(() => runSentence(id, index, offset), 60)
    } else {
      runSentence(id, index, offset)
    }
  }

  const moveCursor = (index: number) => {
    const list = cfg.current.sentences
    if (!list.length) return
    const target = Math.max(0, Math.min(list.length - 1, index))
    if (status === "playing") {
      speakFrom(list[target].start)
      return
    }
    pos = list[target].start
    setSentence(target)
    set.piece(null)
    set.word(null)
  }

  return {
    status: () => status,
    play() {
      const list = cfg.current.sentences
      if (!list.length) return
      if (status === "paused") speakFrom(pos)
      else if (status === "idle") speakFrom(sentence >= 0 && sentence < list.length ? Math.max(pos, list[sentence].start) : 0)
    },
    pause() {
      if (status !== "playing") return
      halt()
      setStatus("paused")
    },
    stop() {
      finish()
      set.error(null)
    },
    next() {
      const list = cfg.current.sentences
      const nextIndex = sentence + 1
      if (nextIndex >= list.length) {
        if (status !== "idle") finish()
        return
      }
      moveCursor(nextIndex)
    },
    prev() {
      const list = cfg.current.sentences
      if (!list.length) return
      const index = sentence < 0 ? 0 : sentence
      const progressed = status !== "idle" && pos > list[index].start + 2
      moveCursor(progressed ? index : index - 1)
    },
    playFrom(index: number) {
      const list = cfg.current.sentences
      if (index < 0 || index >= list.length) return
      speakFrom(list[index].start)
    },
    /** Apply new voice, speed or pitch to speech in progress. */
    restart() {
      if (status === "playing") speakFrom(pos)
    },
    preview(voice: SpeechSynthesisVoice, sample: string, rate: number, pitch: number) {
      const synth = getSynth()
      if (!synth) return
      finish()
      const u = new SpeechSynthesisUtterance(sample)
      u.voice = voice
      u.lang = voice.lang
      u.rate = rate
      u.pitch = pitch
      current = u
      synth.speak(u)
    },
    dispose() {
      halt()
    },
  }
}

export type SpeechEngine = ReturnType<typeof createSpeechEngine>

export function useSpeech(config: SpeechConfig) {
  const [status, setStatus] = useState<SpeechStatus>("idle")
  const [sentence, setSentence] = useState(-1)
  const [piece, setPiece] = useState<TextRange | null>(null)
  const [word, setWord] = useState<TextRange | null>(null)
  const [boundarySupport, setBoundarySupport] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  const cfg = useRef(config)
  cfg.current = config

  const [engine] = useState(() =>
    createSpeechEngine(cfg, {
      status: setStatus,
      sentence: setSentence,
      piece: setPiece,
      word: setWord,
      boundary: setBoundarySupport,
      error: setError,
    }),
  )

  useEffect(() => () => engine.dispose(), [engine])

  // Editing the text invalidates every position, so stop.
  const lastText = useRef(config.text)
  useEffect(() => {
    if (lastText.current === config.text) return
    lastText.current = config.text
    engine.stop()
  }, [config.text, engine])

  // New voice: we don't know yet whether it reports word positions.
  useEffect(() => {
    setBoundarySupport(null)
  }, [config.voice])

  // Voice, speed and pitch apply to speech in progress (debounced for slider drags).
  useEffect(() => {
    if (engine.status() !== "playing") return
    const t = window.setTimeout(() => engine.restart(), 250)
    return () => window.clearTimeout(t)
  }, [config.voice, config.rate, config.pitch, engine])

  return {
    status,
    sentence,
    piece,
    word,
    boundarySupport,
    error,
    clearError: () => setError(null),
    play: engine.play,
    pause: engine.pause,
    stop: engine.stop,
    next: engine.next,
    prev: engine.prev,
    playFrom: engine.playFrom,
    preview: engine.preview,
  }
}
