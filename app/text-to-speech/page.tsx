"use client"

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Pause, Play, SkipBack, SkipForward, Square, Volume2, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { RangeField } from "@/components/voice/controls"
import { useHandoff } from "@/hooks/use-handoff"
import { cn } from "@/lib/utils"
import { formatReadTime } from "@/lib/voice/text-stats"
import { languageName, pickDefaultVoice, primaryLanguage, sentencesForSpeech, voiceGender, type VoiceGender } from "@/lib/voice/tts"
import { useSpeech, useSpeechVoices, type TextRange } from "@/lib/voice/use-speech"

const PREFS_KEY = "plagiacheck:text-to-speech:prefs"
const ALL = "all"
// Rough speaking speed at 1x, in characters per second, for the time-left estimate.
const CHARS_PER_SECOND = 14.5

type Gender = "any" | VoiceGender
type View = "edit" | "read"

const FAQ_ITEMS = [
  {
    question: "Is Text to Speech free?",
    answer:
      "Yes. It uses the voices built into your device and browser, so it costs no tokens and needs no account. Your text isn't sent to us.",
  },
  {
    question: "Why are the voices different on my phone and laptop?",
    answer:
      "Voices come from your operating system and browser. Windows, macOS, Android, iOS and Chrome each ship their own, so the list and quality vary. Voices marked online need an internet connection.",
  },
  {
    question: "Can it read other languages?",
    answer:
      "Yes. Every voice on your device is listed, grouped by language. Pick the language filter, then a voice. If your language is missing, you can usually add voices in your system's speech or accessibility settings.",
  },
  {
    question: "Can I follow along while it reads?",
    answer:
      "Yes. The read-along view highlights the current sentence and, with most voices, the current word. Click any sentence to start reading from there. Speed, pitch and voice changes apply immediately.",
  },
  {
    question: "Can it read long documents?",
    answer:
      "Yes. Import a Word, PDF or text file or paste as much as you like. The text is read sentence by sentence, so long documents don't get cut off.",
  },
  {
    question: "Are there keyboard shortcuts?",
    answer:
      "In the read-along view, press Space to play or pause, the left and right arrows to move between sentences, and Escape to stop.",
  },
]

interface Prefs {
  voiceURI: string | null
  rate: number
  pitch: number
  language: string
  gender: Gender
}

function readPrefs(): Partial<Prefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    return raw ? (JSON.parse(raw) as Partial<Prefs>) : {}
  } catch {
    return {}
  }
}

const clampNumber = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

const formatRate = (v: number) => `${Number(v.toFixed(2))}x`
const formatPitch = (v: number) => (Math.abs(v - 1) < 0.01 ? "Normal" : `${Number(v.toFixed(2))}`)

interface SentenceProps {
  index: number
  text: string
  active: boolean
  /** Highlight inside the sentence, relative to its start. */
  mark: { start: number; end: number; kind: "word" | "phrase" } | null
  onPick: (index: number) => void
}

const Sentence = memo(function Sentence({ index, text, active, mark, onPick }: SentenceProps) {
  const base = cn(
    "cursor-pointer rounded-sm transition-colors",
    active ? "bg-sky-500/15 text-foreground" : "hover:bg-accent/60",
  )
  if (!active || !mark) {
    return (
      <span data-sentence={index} className={base} onClick={() => onPick(index)}>
        {text}
      </span>
    )
  }
  return (
    <span data-sentence={index} className={base} onClick={() => onPick(index)}>
      {text.slice(0, mark.start)}
      <span
        className={cn(
          mark.kind === "word"
            ? "rounded-sm bg-sky-500/35 text-foreground"
            : "underline decoration-sky-500 decoration-2 underline-offset-4",
        )}
      >
        {text.slice(mark.start, mark.end)}
      </span>
      {text.slice(mark.end)}
    </span>
  )
})

export default function TextToSpeechPage() {
  const [text, setText] = useState("")
  const [view, setView] = useState<View>("edit")
  const [rate, setRate] = useState(1)
  const [pitch, setPitch] = useState(1)
  const [language, setLanguage] = useState(ALL)
  const [gender, setGender] = useState<Gender>("any")
  const [voiceURI, setVoiceURI] = useState<string | null>(null)
  const [prefsLoaded, setPrefsLoaded] = useState(false)
  const savedVoiceRef = useRef<string | null>(null)
  const readRef = useRef<HTMLDivElement>(null)

  const { supported, voices: rawVoices, ready } = useSpeechVoices()

  // Some browsers list a voice twice; Select values must be unique.
  const voices = useMemo(() => {
    const seen = new Set<string>()
    return rawVoices.filter((v) => (seen.has(v.voiceURI) ? false : (seen.add(v.voiceURI), true)))
  }, [rawVoices])

  const browserLang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US"

  useHandoff((t) => {
    setText(t)
    setView("edit")
  })

  useEffect(() => {
    const prefs = readPrefs()
    setRate(clampNumber(prefs.rate, 0.5, 2, 1))
    setPitch(clampNumber(prefs.pitch, 0.5, 1.5, 1))
    if (prefs.gender === "female" || prefs.gender === "male") setGender(prefs.gender)
    if (typeof prefs.language === "string") setLanguage(prefs.language)
    savedVoiceRef.current = typeof prefs.voiceURI === "string" ? prefs.voiceURI : null
    setPrefsLoaded(true)
  }, [])

  useEffect(() => {
    if (!prefsLoaded) return
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ voiceURI, rate, pitch, language, gender } satisfies Prefs))
    } catch {
      // Preferences just won't persist.
    }
  }, [voiceURI, rate, pitch, language, gender, prefsLoaded])

  const languages = useMemo(() => {
    const counts = new Map<string, number>()
    for (const v of voices) {
      const p = primaryLanguage(v.lang)
      if (p) counts.set(p, (counts.get(p) ?? 0) + 1)
    }
    const mine = primaryLanguage(browserLang)
    return Array.from(counts.entries())
      .map(([code, count]) => ({ code, count, label: languageName(code) }))
      .sort((a, b) => (a.code === mine ? -1 : b.code === mine ? 1 : a.label.localeCompare(b.label)))
  }, [voices, browserLang])

  // First load: start with the browser's language when it has voices.
  const languageChecked = useRef(false)
  useEffect(() => {
    if (!prefsLoaded || !voices.length || languageChecked.current) return
    languageChecked.current = true
    const has = (code: string) => languages.some((l) => l.code === code)
    if (language !== ALL && has(language)) return
    const mine = primaryLanguage(browserLang)
    setLanguage(has(mine) ? mine : ALL)
  }, [prefsLoaded, voices.length, languages, language, browserLang])

  const filtered = useMemo(
    () =>
      voices.filter(
        (v) =>
          (language === ALL || primaryLanguage(v.lang) === language) && (gender === "any" || voiceGender(v.name) === gender),
      ),
    [voices, language, gender],
  )

  const groups = useMemo(() => {
    const map = new Map<string, SpeechSynthesisVoice[]>()
    for (const v of filtered) {
      const key = languageName(v.lang)
      map.set(key, [...(map.get(key) ?? []), v])
    }
    const mine = languageName(browserLang)
    return Array.from(map.entries()).sort(([a], [b]) => (a === mine ? -1 : b === mine ? 1 : a.localeCompare(b)))
  }, [filtered, browserLang])

  // Keep the selected voice inside the filtered list.
  useEffect(() => {
    if (!prefsLoaded || !ready) return
    if (voiceURI && filtered.some((v) => v.voiceURI === voiceURI)) return
    const pick = pickDefaultVoice(filtered, browserLang, voiceURI ?? savedVoiceRef.current)
    setVoiceURI(pick?.voiceURI ?? null)
  }, [filtered, voiceURI, browserLang, prefsLoaded, ready])

  const voice = useMemo(() => voices.find((v) => v.voiceURI === voiceURI) ?? null, [voices, voiceURI])

  const sentences = useMemo(() => sentencesForSpeech(text, voice?.lang), [text, voice?.lang])
  const speech = useSpeech({ text, sentences, voice, rate, pitch })
  const { status, sentence, word, piece, play, pause, stop, next, prev, playFrom } = speech
  const active = status !== "idle"

  // Keep the current sentence in view while reading.
  useEffect(() => {
    if (view !== "read" || sentence < 0) return
    const el = readRef.current?.querySelector(`[data-sentence="${sentence}"]`)
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [sentence, view])

  const startPlaying = () => {
    if (!sentences.length) return
    setView("read")
    play()
  }

  const toggle = () => {
    if (status === "playing") pause()
    else startPlaying()
  }

  const pick = useCallback(
    (index: number) => {
      // Ignore clicks that end a text selection.
      if (window.getSelection()?.toString()) return
      playFrom(index)
    },
    [playFrom],
  )

  const markFor = (range: TextRange | null, kind: "word" | "phrase", s: { start: number; end: number }) => {
    if (!range || range.start < s.start || range.start >= s.end) return null
    return { start: range.start - s.start, end: Math.min(s.end, range.end) - s.start, kind }
  }

  const activeSpan = sentence >= 0 ? sentences[sentence] : null
  const activeMark = activeSpan
    ? (markFor(word, "word", activeSpan) ??
      (piece && (piece.start > activeSpan.start || piece.end < activeSpan.end) ? markFor(piece, "phrase", activeSpan) : null))
    : null

  const progress = sentences.length && sentence >= 0 ? Math.round(((sentence + 1) / sentences.length) * 100) : 0
  const charsLeft = activeSpan ? text.length - activeSpan.start : text.length
  const secondsLeft = charsLeft / (CHARS_PER_SECOND * rate)

  const preview = () => {
    if (!voice) return
    const first = sentences[0]?.text.trim()
    const sample = first && first.length <= 160 ? first : "This is how this voice sounds."
    speech.preview(voice, sample, rate, pitch)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === " " || e.key === "k") {
      e.preventDefault()
      toggle()
    } else if (e.key === "ArrowRight") {
      e.preventDefault()
      next()
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      prev()
    } else if (e.key === "Escape") {
      stop()
    }
  }

  const unsupported = supported === false
  const noVoices = supported === true && ready && voices.length === 0

  // The read-along view: sentences with the gaps between them kept as typed.
  const readAlong = useMemo(() => {
    const out: React.ReactNode[] = []
    let cursor = 0
    sentences.forEach((s, i) => {
      if (s.start > cursor) out.push(text.slice(cursor, s.start))
      out.push(i)
      cursor = s.end
    })
    if (cursor < text.length) out.push(text.slice(cursor))
    return out
  }, [sentences, text])

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Volume2}
        title="Text to Speech"
        description="Listen to notes, essays and readings with the voices on your device. Follow along word by word. Free, no tokens."
        category="Voice & Audio"
        iconColor="text-sky-500"
        iconBg="bg-sky-500/10 border-sky-500/20"
        categoryColor="text-sky-600 dark:text-sky-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        {unsupported ? (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            This browser can&apos;t read text aloud. Try a current version of Chrome, Edge, Safari or Firefox.
          </div>
        ) : null}
        {noVoices ? (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
            No voices are installed for this browser. Add a voice in your system&apos;s speech settings (on Linux, install
            speech-dispatcher), then reload this page.
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
              <Segmented
                label="View"
                hideLabel
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: "edit", label: "Edit text" },
                  { value: "read", label: "Read along", disabled: !sentences.length },
                ]}
              />
              <div className="flex items-center gap-1">
                <ImportTextButton
                  onText={(t) => {
                    setText(t)
                    setView("edit")
                  }}
                />
                {text ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-muted-foreground"
                    onClick={() => {
                      setText("")
                      setView("edit")
                    }}
                  >
                    <X className="mr-1 h-3.5 w-3.5" />
                    Clear
                  </Button>
                ) : null}
              </div>
            </div>

            {view === "edit" ? (
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste or type the text you want to hear, or import a document."
                aria-label="Text to read aloud"
                className="min-h-[300px] resize-y rounded-none border-0 bg-transparent px-4 py-3 leading-relaxed shadow-none md:text-[15px] focus-visible:ring-0"
              />
            ) : (
              <div
                ref={readRef}
                tabIndex={0}
                onKeyDown={onKeyDown}
                aria-label="Read-along text. Space plays or pauses, arrow keys move between sentences."
                className="max-h-[60vh] min-h-[300px] overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 text-[15px] leading-relaxed text-muted-foreground focus-visible:outline-none"
              >
                {readAlong.map((node, k) =>
                  typeof node === "number" ? (
                    <Sentence
                      key={`s${node}`}
                      index={node}
                      text={sentences[node].text}
                      active={node === sentence}
                      mark={node === sentence ? activeMark : null}
                      onPick={pick}
                    />
                  ) : (
                    <span key={`g${k}`}>{node}</span>
                  ),
                )}
              </div>
            )}

            <div className="space-y-2 border-t border-border px-3 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={prev}
                    disabled={!sentences.length || unsupported}
                    aria-label="Previous sentence"
                    title="Previous sentence"
                  >
                    <SkipBack className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    className="h-11 w-11 rounded-full"
                    onClick={toggle}
                    disabled={!sentences.length || unsupported || noVoices}
                    aria-label={status === "playing" ? "Pause" : status === "paused" ? "Resume" : "Play"}
                  >
                    {status === "playing" ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={next}
                    disabled={!sentences.length || unsupported}
                    aria-label="Next sentence"
                    title="Next sentence"
                  >
                    <SkipForward className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={stop}
                    disabled={!active}
                    aria-label="Stop"
                    title="Stop"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="min-w-0 text-right text-xs text-muted-foreground" aria-live="polite">
                  {sentences.length ? (
                    sentence >= 0 ? (
                      <>
                        Sentence {sentence + 1} of {sentences.length}
                        {active ? <span className="hidden sm:inline"> · about {formatReadTime(secondsLeft)} left</span> : null}
                      </>
                    ) : (
                      <>
                        {sentences.length} sentence{sentences.length === 1 ? "" : "s"} · about {formatReadTime(secondsLeft)}
                      </>
                    )
                  ) : (
                    "Add some text to listen"
                  )}
                </div>
              </div>
              {active ? <Progress value={progress} className="h-1" aria-label="Reading progress" /> : null}
              {speech.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {speech.error}
                </p>
              ) : null}
              {status === "playing" && speech.boundarySupport === false && view === "read" ? (
                <p className="text-[11px] text-muted-foreground">
                  This voice doesn&apos;t report word positions, so the current phrase is underlined instead.
                </p>
              ) : null}
            </div>
          </div>

          <aside className="h-fit space-y-5 rounded-xl border border-border bg-card p-4">
            <div className="space-y-1.5">
              <label htmlFor="tts-language" className="text-xs font-medium text-muted-foreground">
                Language
              </label>
              <Select value={language} onValueChange={setLanguage} disabled={!voices.length}>
                <SelectTrigger id="tts-language" className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value={ALL}>All languages ({voices.length})</SelectItem>
                  {languages.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.label} ({l.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Segmented
              label="Voice type"
              size="sm"
              value={gender}
              onChange={setGender}
              options={[
                { value: "any", label: "Any" },
                { value: "female", label: "Female" },
                { value: "male", label: "Male" },
              ]}
            />

            <div className="space-y-1.5">
              <label htmlFor="tts-voice" className="text-xs font-medium text-muted-foreground">
                Voice
              </label>
              <Select value={voiceURI ?? undefined} onValueChange={setVoiceURI} disabled={!filtered.length}>
                <SelectTrigger id="tts-voice" className="h-9 text-sm">
                  <SelectValue placeholder={ready ? "No matching voices" : "Loading voices…"} />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {groups.map(([label, list]) => (
                    <SelectGroup key={label}>
                      <SelectLabel className="text-[11px] font-medium text-muted-foreground">{label}</SelectLabel>
                      {list.map((v) => (
                        <SelectItem key={v.voiceURI} value={v.voiceURI}>
                          {v.name}
                          {v.localService ? "" : " (online)"}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              {ready && voices.length > 0 && !filtered.length ? (
                <p className="text-[11px] text-muted-foreground">
                  No {gender === "any" ? "" : `${gender} `}voices for this language.{" "}
                  <button type="button" className="underline underline-offset-2" onClick={() => setGender("any")}>
                    Show all
                  </button>
                </p>
              ) : null}
              <Button variant="outline" size="sm" className="mt-1 h-8 w-full text-xs" onClick={preview} disabled={!voice}>
                <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                Preview voice
              </Button>
            </div>

            <RangeField
              label="Speed"
              value={rate}
              min={0.5}
              max={2}
              step={0.05}
              onChange={setRate}
              format={formatRate}
              marks={["0.5x", "1.25x", "2x"]}
            />
            <RangeField
              label="Pitch"
              value={pitch}
              min={0.5}
              max={1.5}
              step={0.05}
              onChange={setPitch}
              format={formatPitch}
              marks={["Lower", "Normal", "Higher"]}
            />
            {rate !== 1 || pitch !== 1 ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-full text-xs text-muted-foreground"
                onClick={() => {
                  setRate(1)
                  setPitch(1)
                }}
              >
                Reset speed and pitch
              </Button>
            ) : null}
            <p className="border-t border-border pt-4 text-[11px] leading-relaxed text-muted-foreground">
              Uses the voices on your device. Voices marked online are streamed by your browser&apos;s provider; others run
              offline.
            </p>
          </aside>
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add text", body: "Paste, type or import a Word, PDF or text file. Other tools can send their results here too." },
            { title: "Pick a voice", body: "Choose from every voice on your device, in any language, and set the speed and pitch." },
            { title: "Listen and follow", body: "The current sentence and word are highlighted. Click any sentence to jump there." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["speech-to-text", "word-counter", "grammar-checker", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
