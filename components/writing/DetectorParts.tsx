"use client"

import { useMemo, useState } from "react"
import { Info } from "lucide-react"

import { Segmented } from "@/components/tool-kit/Segmented"
import { cn } from "@/lib/utils"
import { AI_THRESHOLDS, BAND_LABEL, bandFor, FULL_EVIDENCE_WORDS, type DetectionResult, type DetectorBand } from "@/lib/writing/detector"

import { SentenceSpans } from "./SentenceSpans"

export const BAND_STYLE: Record<DetectorBand, { text: string; bg: string; dot: string; tint: string; bar: string }> = {
  human: {
    text: "text-emerald-600 dark:text-emerald-400",
    bg: "bg-emerald-500/10",
    dot: "bg-emerald-500",
    tint: "bg-emerald-500/10",
    bar: "bg-emerald-500",
  },
  mixed: {
    text: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-500/10",
    dot: "bg-amber-500",
    tint: "bg-amber-500/20",
    bar: "bg-amber-500",
  },
  ai: {
    text: "text-rose-600 dark:text-rose-400",
    bg: "bg-rose-500/10",
    dot: "bg-rose-500",
    tint: "bg-rose-500/25",
    bar: "bg-rose-500",
  },
}

const CONFIDENCE_LABEL = { low: "Low confidence", medium: "Medium confidence", high: "Higher confidence" } as const

export const DETECTOR_DISCLAIMER =
  "No AI detector is definitive. This score is an estimate that can be wrong in both directions, so it should never be the only basis for academic or disciplinary decisions."

/** Legend with the one threshold set used everywhere. */
export function BandLegend({ className }: { className?: string }) {
  const items: { band: DetectorBand; range: string }[] = [
    { band: "human", range: `0-${AI_THRESHOLDS.human - 1}%` },
    { band: "mixed", range: `${AI_THRESHOLDS.human}-${AI_THRESHOLDS.ai - 1}%` },
    { band: "ai", range: `${AI_THRESHOLDS.ai}-100%` },
  ]
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground", className)}>
      {items.map((i) => (
        <li key={i.band} className="flex items-center gap-1.5">
          <span className={cn("h-2 w-2 rounded-full", BAND_STYLE[i.band].dot)} aria-hidden="true" />
          {BAND_LABEL[i.band]} <span className="tabular-nums">({i.range})</span>
        </li>
      ))}
    </ul>
  )
}

/** Score, verdict, the three-zone scale and how the number was put together. */
export function ScoreSummary({ result }: { result: DetectionResult }) {
  const band = bandFor(result.overallScore)
  const style = BAND_STYLE[band]
  const adjusted = result.overallScore !== result.rawScore
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <p className="text-4xl font-semibold tabular-nums leading-none">{result.overallScore}%</p>
        <div className="space-y-0.5 pb-0.5">
          <p className={cn("text-base font-semibold leading-tight", style.text)}>{BAND_LABEL[band]}</p>
          <p className="text-xs text-muted-foreground">
            estimated likelihood of AI writing · {CONFIDENCE_LABEL[result.confidence]}
          </p>
        </div>
      </div>

      <div aria-hidden="true" className="space-y-1">
        <div className="relative h-2 overflow-hidden rounded-full">
          <div className="absolute inset-y-0 left-0 bg-emerald-500/30" style={{ width: `${AI_THRESHOLDS.human}%` }} />
          <div
            className="absolute inset-y-0 bg-amber-500/30"
            style={{ left: `${AI_THRESHOLDS.human}%`, width: `${AI_THRESHOLDS.ai - AI_THRESHOLDS.human}%` }}
          />
          <div className="absolute inset-y-0 right-0 bg-rose-500/30" style={{ width: `${100 - AI_THRESHOLDS.ai}%` }} />
        </div>
        <div className="relative h-3">
          <span
            className={cn("absolute top-0 h-3 w-0.5 -translate-x-1/2 rounded-full", style.bar)}
            style={{ left: `${Math.min(99.5, Math.max(0.5, result.overallScore))}%` }}
          />
        </div>
        <div className="relative h-3 text-[10px] tabular-nums text-muted-foreground">
          <span className="absolute left-0">0</span>
          <span className="absolute -translate-x-1/2" style={{ left: `${AI_THRESHOLDS.human}%` }}>
            {AI_THRESHOLDS.human}
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: `${AI_THRESHOLDS.ai}%` }}>
            {AI_THRESHOLDS.ai}
          </span>
          <span className="absolute right-0">100</span>
        </div>
      </div>

      <div className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">How this number was made</p>
        <p>
          Sentence-by-sentence reading by a language model:{" "}
          <span className="font-medium tabular-nums text-foreground">{result.modelScore}%</span> (weight {Math.round(result.weights.model * 100)}%).
          Measurable writing patterns below: <span className="font-medium tabular-nums text-foreground">{result.patternScore}%</span> (weight{" "}
          {Math.round(result.weights.patterns * 100)}%).
          {adjusted ? (
            <>
              {" "}
              Combined that is {result.rawScore}%, scaled back to {result.overallScore}% because texts under {FULL_EVIDENCE_WORDS} words give
              less evidence.
            </>
          ) : null}
        </p>
      </div>

      {result.analysis ? <p className="text-sm leading-relaxed">{result.analysis}</p> : null}

      <p className="flex gap-2 rounded-lg border border-border p-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          {DETECTOR_DISCLAIMER} Formal writing, non-native English and template-based assignments are flagged more often; edited AI text can score
          low.
        </span>
      </p>
    </div>
  )
}

/** The measurable signals, each with its value, lean and weight. */
export function SignalList({ result }: { result: DetectionResult }) {
  return (
    <ul className="divide-y divide-border">
      {result.signals.map((s) => {
        const measured = s.weight > 0
        const lean = s.score >= 60 ? "Leans AI" : s.score <= 40 ? "Leans human" : "Neutral"
        return (
          <li key={s.id} className={cn("space-y-1.5 py-3 first:pt-0 last:pb-0", !measured && "opacity-60")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-sm font-medium">{s.label}</p>
              <p className="text-xs tabular-nums text-muted-foreground">{s.display}</p>
            </div>
            {measured ? (
              <div className="flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className={cn("h-full rounded-full", BAND_STYLE[bandFor(s.score)].bar)} style={{ width: `${s.score}%` }} />
                </div>
                <span className="w-32 shrink-0 text-right text-[11px] text-muted-foreground">
                  {lean} · {Math.round(s.weight * 100)}% weight
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">Not counted: the text is too short to measure this.</p>
            )}
            <p className="text-[11px] leading-relaxed text-muted-foreground">{s.note}</p>
          </li>
        )
      })}
    </ul>
  )
}

/** In-text heat map (hover, tap or arrow keys for details) and a sortable list view. */
export function SentenceBreakdown({ result, text }: { result: DetectionResult; text: string }) {
  const [view, setView] = useState<"map" | "list">("map")
  const [active, setActive] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [sortHigh, setSortHigh] = useState(false)
  const shown = hover ?? active
  const detail = shown !== null ? result.sentences[shown] : null

  const ordered = useMemo(() => {
    const list = result.sentences.map((s, i) => ({ ...s, n: i + 1 }))
    return sortHigh ? [...list].sort((a, b) => b.score - a.score) : list
  }, [result.sentences, sortHigh])

  const counts = useMemo(() => {
    const c = { human: 0, mixed: 0, ai: 0 }
    for (const s of result.sentences) c[s.type]++
    return c
  }, [result.sentences])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BandLegend />
        <div className="flex items-center gap-2">
          {view === "list" ? (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={sortHigh} onChange={(e) => setSortHigh(e.target.checked)} className="h-3.5 w-3.5 accent-foreground" />
              Highest first
            </label>
          ) : null}
          <Segmented
            label="Sentence view"
            hideLabel
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "map", label: "Heat map" },
              { value: "list", label: "List" },
            ]}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {result.sentences.length} sentences: {counts.ai} likely AI, {counts.mixed} mixed or unclear, {counts.human} likely human.
      </p>

      {view === "map" ? (
        <>
          <div className="min-h-[68px] rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs" aria-live="polite">
            {detail && shown !== null ? (
              <div className="space-y-1">
                <p>
                  <span className="font-medium">Sentence {shown + 1}</span>{" "}
                  <span className={cn("font-semibold tabular-nums", BAND_STYLE[detail.type].text)}>{detail.score}%</span>{" "}
                  <span className="text-muted-foreground">· {BAND_LABEL[detail.type]}</span>
                </p>
                <p className="text-muted-foreground">
                  Language model {detail.modelScore === null ? "did not score this one" : `${Math.round(detail.modelScore)}%`} · patterns{" "}
                  {detail.patternScore}%{detail.flags.length ? ` · ${detail.flags.join("; ")}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">Hover or tap a sentence for its score and what raised it. Arrow keys move between sentences.</p>
            )}
          </div>
          <div className="max-h-[560px] overflow-y-auto rounded-lg border border-border bg-background px-3 py-3 text-base leading-8 md:text-[15px]">
            <SentenceSpans
              text={text}
              spans={result.sentences}
              active={active}
              onActivate={(i) => setActive(i)}
              onHover={setHover}
              classFor={(i) => cn(BAND_STYLE[result.sentences[i].type].tint, active === i && "ring-2 ring-foreground/40")}
              labelFor={(i) => `Sentence ${i + 1}, ${result.sentences[i].score}%, ${BAND_LABEL[result.sentences[i].type]}`}
              ariaLabel="Analyzed text coloured by AI likelihood. Use the arrow keys to move between sentences."
            />
          </div>
        </>
      ) : (
        <ol className="max-h-[560px] space-y-1.5 overflow-y-auto">
          {ordered.map((s) => (
            <li key={s.n} className={cn("flex gap-3 rounded-lg px-3 py-2.5 text-sm", BAND_STYLE[s.type].bg)}>
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{s.n}</span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="leading-relaxed">{s.text}</p>
                {s.flags.length ? <p className="text-[11px] text-muted-foreground">{s.flags.join("; ")}</p> : null}
              </div>
              <span className={cn("shrink-0 text-xs font-semibold tabular-nums", BAND_STYLE[s.type].text)}>
                {s.score}%<span className="sr-only"> {BAND_LABEL[s.type]}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** Plain-text report for copy and download. */
export function detectionReport(result: DetectionResult): string {
  const band = bandFor(result.overallScore)
  const lines = [
    "AI writing estimate",
    "",
    `Score: ${result.overallScore}% (${BAND_LABEL[band]}, ${CONFIDENCE_LABEL[result.confidence].toLowerCase()})`,
    `Scale: under ${AI_THRESHOLDS.human}% likely human, ${AI_THRESHOLDS.human}-${AI_THRESHOLDS.ai - 1}% mixed or unclear, ${AI_THRESHOLDS.ai}% and over likely AI.`,
    `Made from: sentence reading ${result.modelScore}% (weight ${Math.round(result.weights.model * 100)}%) and writing patterns ${result.patternScore}% (weight ${Math.round(result.weights.patterns * 100)}%).`,
    "",
    result.analysis,
    "",
    "Writing patterns",
    ...result.signals.map((s) => `- ${s.label}: ${s.display}${s.weight ? "" : " (not counted)"}`),
    "",
    "Sentences",
    ...result.sentences.map((s, i) => `${i + 1}. [${s.score}% ${BAND_LABEL[s.type]}] ${s.text}`),
    "",
    DETECTOR_DISCLAIMER,
  ]
  return lines.join("\n")
}
