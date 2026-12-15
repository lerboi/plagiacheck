"use client"

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { CaseSensitive, ChevronDown, Hash, Search, Undo2, X } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/voice/controls"
import { useHandoff } from "@/hooks/use-handoff"
import { cn } from "@/lib/utils"
import {
  LONG_SENTENCE_WORDS,
  READING_WPM,
  SPEAKING_WPM,
  analyzeText,
  countCharacters,
  countWords,
  formatReadTime,
  keywordStats,
  phraseStats,
} from "@/lib/voice/text-stats"

const TEXT_KEY = "plagiacheck:word-counter:text"
const GOAL_KEY = "plagiacheck:word-counter:goal"
const MAX_SAVED_CHARS = 500_000
// Above this size, stats wait for a pause in typing.
const LARGE_TEXT = 20_000

type GoalKind = "words" | "characters"
type CaseMode = "upper" | "lower" | "sentence" | "title"

const FAQ_ITEMS = [
  {
    question: "Is the word counter free?",
    answer: "Yes. It uses no tokens and needs no account.",
  },
  {
    question: "Is my text sent anywhere?",
    answer:
      "No. Everything is counted in your browser. Your text is saved in this browser so it's still here if you reload; Clear removes it.",
  },
  {
    question: "How are words counted?",
    answer:
      "A word is a run of letters or digits, so accented words, hyphenated words and contractions count once, and punctuation or dashes on their own don't count. Chinese, Japanese and Thai, which don't use spaces, are split into words using your browser's language rules.",
  },
  {
    question: "How are reading and speaking time worked out?",
    answer: `Reading time assumes ${READING_WPM} words per minute, the average for adults reading silently. Speaking time assumes ${SPEAKING_WPM} words per minute, a comfortable presentation pace.`,
  },
  {
    question: "What do the readability scores mean?",
    answer:
      "Flesch reading ease runs from 0 to 100: 60 to 70 is plain English, below 30 is very difficult. The grade level estimates the US school grade needed to follow the text. Both are based on sentence length and syllables per word, and only apply to English.",
  },
  {
    question: "What is keyword density?",
    answer:
      "How often a word appears as a share of all words. Common words like \"the\" and \"and\" are left out unless you include them. Repeated two- and three-word phrases help you spot overused wording.",
  },
]

const SMALL_WORDS = new Set(
  "a an and as at but by en for from if in into nor of on onto or per so the to up via vs with yet".split(" "),
)

function changeCase(text: string, mode: CaseMode): string {
  switch (mode) {
    case "upper":
      return text.toLocaleUpperCase()
    case "lower":
      return text.toLocaleLowerCase()
    case "sentence":
      return text
        .toLocaleLowerCase()
        .replace(/(^|[.!?]\s+|\n\s*)(["'“‘(]*)(\p{L})/gu, (_m, pre: string, quote: string, ch: string) => pre + quote + ch.toLocaleUpperCase())
        .replace(/\bi\b/g, "I")
    case "title": {
      return text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (word, offset: number, whole: string) => {
        const lower = word.toLocaleLowerCase()
        const before = whole.slice(0, offset)
        const atStart = !/[\p{L}\p{N}]/u.test(before) || /[.!?:\n]\s*$/.test(before)
        const after = whole.slice(offset + word.length)
        const atEnd = !/[\p{L}\p{N}]/u.test(after.split(/[.!?\n]/)[0] ?? "")
        if (!atStart && !atEnd && SMALL_WORDS.has(lower)) return lower
        return lower.charAt(0).toLocaleUpperCase() + lower.slice(1)
      })
    }
  }
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-background/60 p-3">
      <div className="font-mono text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground" title={hint}>
        {label}
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono tabular-nums">{value}</dd>
    </div>
  )
}

const n = (value: number) => value.toLocaleString()
const pages = (value: number) => (value === 0 ? "0" : value < 0.1 ? "< 0.1" : value.toLocaleString(undefined, { maximumFractionDigits: 1 }))

export default function WordCounterPage() {
  const [text, setText] = useState("")
  const [undoText, setUndoText] = useState<string | null>(null)
  const [restored, setRestored] = useState(false)
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null)
  const [includeStop, setIncludeStop] = useState(false)
  const [goalKind, setGoalKind] = useState<GoalKind>("words")
  const [goal, setGoal] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Restore saved text before a handoff from another tool (which wins).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TEXT_KEY)
      if (saved) setText(saved)
      const g = JSON.parse(localStorage.getItem(GOAL_KEY) ?? "null") as { kind?: unknown; value?: unknown } | null
      if (g && (g.kind === "words" || g.kind === "characters")) setGoalKind(g.kind)
      if (g && typeof g.value === "string") setGoal(g.value)
    } catch {
      // Storage blocked: start empty.
    }
    setRestored(true)
  }, [])

  useHandoff((t) => {
    setText(t)
    setUndoText(null)
  })

  useEffect(() => {
    if (!restored) return
    const t = window.setTimeout(() => {
      try {
        if (!text) localStorage.removeItem(TEXT_KEY)
        else if (text.length <= MAX_SAVED_CHARS) localStorage.setItem(TEXT_KEY, text)
      } catch {
        // Quota exceeded: the text just isn't kept between visits.
      }
    }, 400)
    return () => window.clearTimeout(t)
  }, [text, restored])

  useEffect(() => {
    if (!restored) return
    try {
      localStorage.setItem(GOAL_KEY, JSON.stringify({ kind: goalKind, value: goal }))
    } catch {
      // Ignore.
    }
  }, [goalKind, goal, restored])

  // Stats: immediate for normal text, after a short pause for very long text.
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(text), 300)
    return () => window.clearTimeout(t)
  }, [text])
  const source = useDeferredValue(text.length < LARGE_TEXT ? text : settled)

  const stats = useMemo(() => analyzeText(source), [source])
  const keywords = useMemo(() => keywordStats(source, { includeStopWords: includeStop, limit: 12 }), [source, includeStop])
  const pairs = useMemo(() => phraseStats(source, 2, { limit: 6 }), [source])
  const triples = useMemo(() => phraseStats(source, 3, { limit: 6 }), [source])

  const selected = selection && selection.end > selection.start ? text.slice(selection.start, selection.end) : ""
  const selectedStats = useMemo(
    () => (selected ? { words: countWords(selected), characters: countCharacters(selected).characters } : null),
    [selected],
  )

  const goalValue = Math.max(0, Math.floor(Number(goal) || 0))
  const goalCurrent = goalKind === "words" ? stats.words : stats.characters
  const goalPct = goalValue ? Math.min(100, Math.round((goalCurrent / goalValue) * 100)) : 0
  const goalDiff = goalValue - goalCurrent

  const applyCase = (mode: CaseMode) => {
    if (!text) return
    setUndoText(text)
    setText(changeCase(text, mode))
  }

  const updateSelection = () => {
    const el = textareaRef.current
    if (!el) return
    setSelection({ start: el.selectionStart, end: el.selectionEnd })
  }

  const findLongest = () => {
    const el = textareaRef.current
    const span = stats.longestSentence
    if (!el || !span || source !== text) return
    el.focus()
    el.setSelectionRange(span.start, span.end)
    const ratio = text.length ? span.start / text.length : 0
    el.scrollTop = Math.max(0, ratio * el.scrollHeight - el.clientHeight / 3)
    updateSelection()
  }

  const clear = () => {
    if (text) setUndoText(text)
    setText("")
    setSelection(null)
  }

  const maxDensity = keywords[0]?.density ?? 0

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Hash}
        title="Word Counter"
        description="Count words, characters, sentences and pages as you type. Check readability, keyword density and repeated phrases. Free, no tokens."
        category="Writing Tools"
        iconColor="text-orange-500"
        iconBg="bg-orange-500/10 border-orange-500/20"
        categoryColor="text-orange-600 dark:text-orange-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
              <div className="flex flex-wrap items-center gap-1">
                <ImportTextButton
                  onText={(t) => {
                    if (text) setUndoText(text)
                    setText(t)
                  }}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-8 text-xs" disabled={!text}>
                      <CaseSensitive className="mr-1 h-3.5 w-3.5" />
                      Change case
                      <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    <DropdownMenuItem onSelect={() => applyCase("sentence")}>Sentence case</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => applyCase("title")}>Title Case</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => applyCase("lower")}>lower case</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => applyCase("upper")}>UPPER CASE</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {undoText !== null ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => {
                      setText(undoText)
                      setUndoText(null)
                    }}
                  >
                    <Undo2 className="mr-1 h-3.5 w-3.5" />
                    Undo
                  </Button>
                ) : null}
                {text ? (
                  <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={clear}>
                    <X className="mr-1 h-3.5 w-3.5" />
                    Clear
                  </Button>
                ) : null}
              </div>
              <ResultActions text={text} fileName="text" excludeTargets={["/word-counter"]} />
            </div>

            <Textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                updateSelection()
              }}
              onSelect={updateSelection}
              onKeyUp={updateSelection}
              onMouseUp={updateSelection}
              placeholder="Type or paste your text, or import a Word or PDF file."
              aria-label="Text to count"
              className="min-h-[360px] flex-1 resize-y rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground" aria-live="polite">
              <span>
                {selectedStats ? (
                  <>
                    Selected: <span className="text-foreground">{n(selectedStats.words)}</span> words,{" "}
                    <span className="text-foreground">{n(selectedStats.characters)}</span> characters
                  </>
                ) : (
                  <>
                    <span className="text-foreground">{n(stats.words)}</span> words ·{" "}
                    <span className="text-foreground">{n(stats.characters)}</span> characters
                  </>
                )}
              </span>
              <span className="hidden sm:inline">Saved in this browser only</span>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Words" value={n(stats.words)} />
              <Stat label="Characters" value={n(stats.characters)} hint="Including spaces" />
              <Stat label="Sentences" value={n(stats.sentences)} />
              <Stat label="Paragraphs" value={n(stats.paragraphs)} />
            </div>

            <div className="space-y-3 rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-medium text-muted-foreground">Goal</h2>
                <Segmented
                  label="Goal unit"
                  hideLabel
                  size="sm"
                  value={goalKind}
                  onChange={setGoalKind}
                  options={[
                    { value: "words", label: "Words" },
                    { value: "characters", label: "Characters" },
                  ]}
                />
              </div>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={goal}
                onChange={(e) => setGoal(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                placeholder={goalKind === "words" ? "e.g. 1500" : "e.g. 280"}
                aria-label={`Target number of ${goalKind}`}
                className="h-9 text-sm"
              />
              {goalValue ? (
                <div className="space-y-1.5">
                  <Progress value={goalPct} className="h-1.5" aria-label="Progress toward goal" />
                  <p className={cn("text-xs", goalDiff < 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                    {goalDiff > 0
                      ? `${n(goalDiff)} ${goalKind} to go (${goalPct}%)`
                      : goalDiff === 0
                        ? "Right on target"
                        : `${n(-goalDiff)} ${goalKind} over`}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-border bg-card px-4 py-2">
              <dl className="divide-y divide-border">
                <Row label="Characters without spaces" value={n(stats.charactersNoSpaces)} />
                <Row label="Unique words" value={n(stats.uniqueWords)} />
                <Row label="Average word length" value={`${stats.avgWordLength} letters`} />
                <Row label="Average sentence" value={`${stats.avgSentenceWords} words`} />
                <Row label={`Sentences over ${LONG_SENTENCE_WORDS} words`} value={n(stats.longSentences)} />
                <Row label="Reading time" value={formatReadTime(stats.readingSeconds)} />
                <Row label="Speaking time" value={formatReadTime(stats.speakingSeconds)} />
                <Row label="Pages, single spaced" value={pages(stats.pages.single)} />
                <Row label="Pages, double spaced" value={pages(stats.pages.double)} />
                <Row label="Handwritten pages" value={pages(stats.pages.handwritten)} />
              </dl>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-card p-4">
              <h2 className="text-xs font-medium text-muted-foreground">Readability</h2>
              {stats.readability ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm">Reading ease</span>
                    <span className="text-sm">
                      <span className="font-mono font-semibold tabular-nums">{stats.readability.ease}</span>
                      <span className="text-muted-foreground"> · {stats.readability.easeLabel}</span>
                    </span>
                  </div>
                  <Progress value={stats.readability.ease} className="h-1" aria-label="Reading ease, 0 to 100" />
                  <div className="flex items-baseline justify-between gap-2 pt-1">
                    <span className="text-sm">Grade level</span>
                    <span className="text-sm">
                      <span className="font-mono font-semibold tabular-nums">{stats.readability.grade}</span>
                      <span className="text-muted-foreground"> · {stats.readability.gradeLabel}</span>
                    </span>
                  </div>
                  {stats.words < 100 ? (
                    <p className="text-[11px] text-muted-foreground">Scores settle once you have 100 words or more.</p>
                  ) : null}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {stats.words ? "Readability scores are calculated for English text." : "Add some text to see scores."}
                </p>
              )}
            </div>
          </aside>
        </div>

        {stats.longestSentence && stats.longestSentence.words > 1 ? (
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-muted-foreground">
                Longest sentence · {n(stats.longestSentence.words)} words
              </h2>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={findLongest} disabled={source !== text}>
                <Search className="mr-1 h-3 w-3" />
                Find in text
              </Button>
            </div>
            <p className="mt-2 line-clamp-4 text-sm leading-relaxed">{stats.longestSentence.text.trim()}</p>
          </div>
        ) : null}

        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-xs font-medium text-muted-foreground">Keyword density</h2>
              <Switch checked={includeStop} onChange={setIncludeStop} label="Common words" className="items-center" />
            </div>
            {keywords.length ? (
              <table className="w-full text-sm">
                <thead className="sr-only">
                  <tr>
                    <th>Word</th>
                    <th>Count</th>
                    <th>Density</th>
                  </tr>
                </thead>
                <tbody>
                  {keywords.map((k) => (
                    <tr key={k.word} className="border-t border-border first:border-t-0">
                      <td className="max-w-0 truncate py-1.5 pr-2">{k.word}</td>
                      <td className="w-12 py-1.5 text-right font-mono text-xs tabular-nums text-muted-foreground">{k.count}</td>
                      <td className="w-28 py-1.5 pl-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-orange-500/70"
                              style={{ width: `${maxDensity ? Math.max(4, (k.density / maxDensity) * 100) : 0}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-xs tabular-nums">{k.density}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-xs text-muted-foreground">Keywords appear once you add text.</p>
            )}
          </div>

          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <h2 className="text-xs font-medium text-muted-foreground">Repeated phrases</h2>
            {pairs.length || triples.length ? (
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                {[
                  { title: "Two words", items: pairs },
                  { title: "Three words", items: triples },
                ].map((group) => (
                  <div key={group.title}>
                    <p className="mb-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">{group.title}</p>
                    {group.items.length ? (
                      <ul className="space-y-1 text-sm">
                        {group.items.map((p) => (
                          <li key={p.phrase} className="flex items-baseline justify-between gap-2">
                            <span className="min-w-0 truncate">{p.phrase}</span>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{p.count}x</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">None repeated.</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Phrases used more than once show up here.</p>
            )}
          </div>
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your text", body: "Type, paste or import a Word or PDF file. It's kept in this browser between visits." },
            { title: "Watch the numbers", body: "Counts, reading time, pages and readability update as you write." },
            { title: "Hit your target", body: "Set a word or character goal and track it, then spot long sentences and overused words." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["grammar-checker", "paraphraser", "summarizer", "text-to-speech"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
