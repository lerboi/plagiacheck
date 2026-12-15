"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import {
  AlertTriangle,
  ChevronDown,
  Download,
  ExternalLink,
  Globe,
  Info,
  Printer,
  Quote,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { downloadBlob } from "@/lib/files/download"
import { stageHandoff } from "@/lib/handoff"
import { cn } from "@/lib/utils"

export type MatchKind = "exact" | "partial" | "paraphrase"

export interface ReportSource {
  id: number
  url: string
  title: string
  domain: string
  matchedWords: number
  percent: number
}

export interface ReportMatch {
  text: string
  startIndex: number | null
  endIndex: number | null
  similarity: number
  reason?: string
  kind?: MatchKind
  source?: { id: number; url: string; title: string; domain: string } | null
}

export interface PlagiarismReportData {
  plagiarismPercentage: number
  matches: ReportMatch[]
  sources?: ReportSource[]
  method?: "web" | "ai-estimate"
  totals?: { words: number; exactPercent: number; paraphrasePercent: number }
  stats?: {
    sentencesChecked: number
    passagesSearched: number
    sourcesCompared: number
    searchQueries: number
    excludedQuotes: number
    excludedReferences: number
  }
  note?: string
  analyzedText: string
  checkedAt: number
}

/** Distinct, accessible highlight colours per source. */
const PALETTE = [
  { dot: "bg-rose-500", mark: "bg-rose-500/15 decoration-rose-500", ring: "ring-rose-500/50" },
  { dot: "bg-amber-500", mark: "bg-amber-500/20 decoration-amber-500", ring: "ring-amber-500/50" },
  { dot: "bg-sky-500", mark: "bg-sky-500/15 decoration-sky-500", ring: "ring-sky-500/50" },
  { dot: "bg-violet-500", mark: "bg-violet-500/15 decoration-violet-500", ring: "ring-violet-500/50" },
  { dot: "bg-emerald-500", mark: "bg-emerald-500/15 decoration-emerald-500", ring: "ring-emerald-500/50" },
  { dot: "bg-orange-500", mark: "bg-orange-500/15 decoration-orange-500", ring: "ring-orange-500/50" },
  { dot: "bg-fuchsia-500", mark: "bg-fuchsia-500/15 decoration-fuchsia-500", ring: "ring-fuchsia-500/50" },
  { dot: "bg-teal-500", mark: "bg-teal-500/15 decoration-teal-500", ring: "ring-teal-500/50" },
]
const NEUTRAL = { dot: "bg-muted-foreground", mark: "bg-muted-foreground/15 decoration-muted-foreground", ring: "ring-muted-foreground/40" }

const KIND_LABEL: Record<MatchKind, string> = {
  exact: "Identical",
  partial: "Partly identical",
  paraphrase: "Paraphrased",
}

function verdict(score: number) {
  if (score >= 40) return { label: "High similarity", tone: "text-rose-600 dark:text-rose-400", stroke: "stroke-rose-500", icon: AlertTriangle }
  if (score >= 15) return { label: "Some similarity", tone: "text-amber-600 dark:text-amber-400", stroke: "stroke-amber-500", icon: AlertTriangle }
  return { label: "Looks original", tone: "text-emerald-600 dark:text-emerald-400", stroke: "stroke-emerald-500", icon: ShieldCheck }
}

function validSpan(m: ReportMatch, len: number): m is ReportMatch & { startIndex: number; endIndex: number } {
  return typeof m.startIndex === "number" && typeof m.endIndex === "number" && m.endIndex > m.startIndex && m.endIndex <= len
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

export function PlagiarismReport({ data }: { data: PlagiarismReportData }) {
  const router = useRouter()
  const reduce = useReducedMotion()
  const [active, setActive] = useState<number | null>(null)
  const [showAllMatches, setShowAllMatches] = useState(false)
  const text = data.analyzedText
  const sources = useMemo(() => data.sources ?? [], [data.sources])
  const colorOf = useMemo(() => {
    const map = new Map<number, (typeof PALETTE)[number]>()
    sources.forEach((s, i) => map.set(s.id, PALETTE[i % PALETTE.length]))
    return (id: number | undefined | null) => (id === undefined || id === null ? NEUTRAL : (map.get(id) ?? NEUTRAL))
  }, [sources])

  // Highlight spans in document order, non-overlapping.
  const spans = useMemo(() => {
    const list = data.matches
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => validSpan(m, text.length))
      .sort((a, b) => (a.m.startIndex as number) - (b.m.startIndex as number))
    const out: typeof list = []
    let end = -1
    for (const item of list) {
      if ((item.m.startIndex as number) >= end) {
        out.push(item)
        end = item.m.endIndex as number
      }
    }
    return out
  }, [data.matches, text.length])

  const v = verdict(data.plagiarismPercentage)
  const VerdictIcon = v.icon
  const circumference = 2 * Math.PI * 34
  const isEstimate = data.method === "ai-estimate"
  const activeMatch = active !== null ? data.matches[active] : null

  const focusMatch = (i: number) => {
    setActive(i)
    const el = document.getElementById(`pc-match-${i}`)
    el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" })
  }

  const rewrite = (passage: string) => {
    stageHandoff("/paraphraser", passage, "/plagiarism-checker")
    router.push("/paraphraser")
  }

  const downloadDocx = async () => {
    const { blocksToDocx } = await import("@/lib/files/docx-build")
    type B = import("@/lib/files/doc-model").Block
    const blocks: B[] = [
      { type: "paragraph", runs: [{ text: `Checked ${new Date(data.checkedAt).toLocaleString()}` }] },
      { type: "heading", level: 2, runs: [{ text: `Similarity: ${data.plagiarismPercentage}%` }] },
      {
        type: "paragraph",
        runs: [
          {
            text: isEstimate
              ? "Method: AI estimate (web search unavailable; no source comparison)."
              : `Method: compared with ${data.stats?.sourcesCompared ?? sources.length} web sources found by searching ${data.stats?.passagesSearched ?? 0} passages.`,
          },
        ],
      },
    ]
    if (sources.length) {
      blocks.push({ type: "heading", level: 2, runs: [{ text: "Sources" }] })
      sources.forEach((s) => blocks.push({ type: "list-item", ordered: true, level: 0, runs: [{ text: `${s.title} (${s.percent}% of text) ${s.url}` }] }))
    }
    if (data.matches.length) {
      blocks.push({ type: "heading", level: 2, runs: [{ text: "Matched passages" }] })
      data.matches.forEach((m) => {
        blocks.push({ type: "paragraph", runs: [{ text: `${m.kind ? KIND_LABEL[m.kind] : "Match"} · ${m.similarity}%${m.source ? ` · ${m.source.url}` : ""}`, bold: true }] })
        blocks.push({ type: "paragraph", runs: [{ text: m.text, italic: true }] })
      })
    }
    blocks.push({ type: "heading", level: 2, runs: [{ text: "Checked text" }] })
    text.split(/\n{2,}/).forEach((p) => p.trim() && blocks.push({ type: "paragraph", runs: [{ text: p.replace(/\n/g, " ") }] }))
    const blob = await blocksToDocx(blocks, { title: "Plagiarism report", titleHeading: true })
    downloadBlob(blob, "plagiarism-report.docx")
  }

  const print = () => {
    const w = window.open("", "_blank")
    if (!w) return
    let html = ""
    let cursor = 0
    for (const { m } of spans) {
      html += escapeHtml(text.slice(cursor, m.startIndex as number))
      html += `<mark>${escapeHtml(text.slice(m.startIndex as number, m.endIndex as number))}</mark>`
      cursor = m.endIndex as number
    }
    html += escapeHtml(text.slice(cursor))
    w.document.write(`<!doctype html><html><head><title>Plagiarism report</title><style>
      body{font:14px/1.6 system-ui,sans-serif;color:#111;max-width:760px;margin:40px auto;padding:0 24px}
      h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 8px}
      .muted{color:#666;font-size:12px}.score{font-size:40px;font-weight:600;margin:16px 0 0}
      mark{background:#ffe08a;padding:0 1px}li{margin:4px 0}a{color:#1d4ed8}
      .doc{white-space:pre-wrap;border:1px solid #ddd;border-radius:8px;padding:16px;margin-top:8px}
    </style></head><body>
      <h1>Plagiarism report</h1><div class="muted">Plagiacheck · ${escapeHtml(new Date(data.checkedAt).toLocaleString())}</div>
      <div class="score">${data.plagiarismPercentage}% similarity</div>
      <div class="muted">${escapeHtml(isEstimate ? "AI estimate without source comparison" : `Compared with ${data.stats?.sourcesCompared ?? sources.length} web sources`)}</div>
      ${sources.length ? `<h2>Sources</h2><ol>${sources.map((s) => `<li>${escapeHtml(s.title)} (${s.percent}%)<br><a href="${escapeHtml(s.url)}">${escapeHtml(s.url)}</a></li>`).join("")}</ol>` : ""}
      <h2>Checked text</h2><div class="doc">${html}</div>
      <script>window.onload=()=>setTimeout(()=>window.print(),200)</script>
    </body></html>`)
    w.document.close()
  }

  const shownMatches = showAllMatches ? data.matches : data.matches.slice(0, 6)

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-5"
    >
      {/* Summary */}
      <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="relative h-24 w-24 shrink-0">
          <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90" aria-hidden="true">
            <circle cx="40" cy="40" r="34" className="fill-none stroke-muted" strokeWidth="7" />
            <motion.circle
              cx="40"
              cy="40"
              r="34"
              className={cn("fill-none", v.stroke)}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: circumference * (1 - data.plagiarismPercentage / 100) }}
              transition={{ duration: reduce ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-semibold tabular-nums tracking-tight">{data.plagiarismPercentage}%</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">similar</span>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className={cn("flex items-center gap-1.5 text-base font-medium", v.tone)}>
            <VerdictIcon className="h-4 w-4" />
            {v.label}
          </p>
          {data.totals && !isEstimate ? (
            <p className="text-sm text-muted-foreground">
              <span className="text-foreground">{data.totals.exactPercent}%</span> identical wording
              {data.totals.paraphrasePercent ? (
                <>
                  {" · "}
                  <span className="text-foreground">{data.totals.paraphrasePercent}%</span> close paraphrase
                </>
              ) : null}
              {" · "}
              {sources.length} source{sources.length === 1 ? "" : "s"}
            </p>
          ) : null}
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            {isEstimate ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3 w-3" /> AI estimate
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5">
                <Globe className="h-3 w-3" /> Web comparison
              </span>
            )}
            {data.stats ? (
              <span>
                {data.stats.sentencesChecked} sentences checked
                {!isEstimate ? ` · ${data.stats.passagesSearched} passages searched · ${data.stats.sourcesCompared} pages compared` : ""}
                {data.stats.excludedQuotes ? ` · ${data.stats.excludedQuotes} quoted skipped` : ""}
                {data.stats.excludedReferences ? ` · reference list skipped` : ""}
              </span>
            ) : null}
          </p>
          {data.note ? (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3 w-3 shrink-0" />
              {data.note}
            </p>
          ) : null}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="shrink-0 self-start sm:self-center">
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Report
              <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void downloadDocx()}>
              <Download className="mr-2 h-3.5 w-3.5" /> Word report (.docx)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={print}>
              <Printer className="mr-2 h-3.5 w-3.5" /> Print or save as PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Document with highlights */}
        <div className="min-w-0 rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h3 className="text-sm font-medium">Your text</h3>
            <span className="text-xs text-muted-foreground">
              {spans.length ? "Select a highlight for details" : "No highlighted passages"}
            </span>
          </div>
          <div className="max-h-[560px] overflow-auto whitespace-pre-wrap break-words px-5 py-4 text-[15px] leading-[1.75]">
            {(() => {
              const nodes: React.ReactNode[] = []
              let cursor = 0
              spans.forEach(({ m, i }) => {
                const start = m.startIndex as number
                const end = m.endIndex as number
                if (start > cursor) nodes.push(<span key={`t-${cursor}`}>{text.slice(cursor, start)}</span>)
                const c = colorOf(m.source?.id)
                nodes.push(
                  <mark
                    key={`m-${i}`}
                    id={`pc-match-${i}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${m.kind ? KIND_LABEL[m.kind] : "Match"}, ${m.similarity}%${m.source ? `, ${m.source.domain}` : ""}`}
                    onClick={() => setActive(i)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        setActive(i)
                      }
                    }}
                    className={cn(
                      "cursor-pointer rounded-[3px] text-foreground underline decoration-2 underline-offset-[3px] transition-shadow [box-decoration-break:clone]",
                      m.kind === "paraphrase" && "decoration-dotted",
                      c.mark,
                      active === i && cn("ring-2", c.ring),
                    )}
                  >
                    {text.slice(start, end)}
                  </mark>,
                )
                cursor = end
              })
              if (cursor < text.length) nodes.push(<span key="t-end">{text.slice(cursor)}</span>)
              return nodes
            })()}
          </div>
        </div>

        {/* Side panel: selected match + sources */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          {activeMatch ? (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-live="polite">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {activeMatch.kind ? KIND_LABEL[activeMatch.kind] : "Match"}
                </span>
                <span className="font-mono text-sm tabular-nums">{activeMatch.similarity}%</span>
              </div>
              <p className="line-clamp-4 text-sm italic text-muted-foreground">&ldquo;{activeMatch.text}&rdquo;</p>
              {activeMatch.reason ? <p className="text-sm">{activeMatch.reason}</p> : null}
              {activeMatch.source ? (
                <a
                  href={activeMatch.source.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm transition-colors hover:bg-muted/50"
                >
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", colorOf(activeMatch.source.id).dot)} />
                  <span className="min-w-0 flex-1 truncate">{activeMatch.source.title}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </a>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => rewrite(activeMatch.text)}>
                  <RefreshCw className="mr-1.5 h-3 w-3" /> Rewrite in my words
                </Button>
                {activeMatch.source ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => router.push(`/citation-generator?q=${encodeURIComponent(activeMatch.source!.url)}`)}
                  >
                    <Quote className="mr-1.5 h-3 w-3" /> Cite this source
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-medium">Sources</h3>
            </div>
            {sources.length ? (
              <ol className="divide-y divide-border">
                {sources.map((s) => {
                  const c = colorOf(s.id)
                  const firstMatch = data.matches.findIndex((m) => m.source?.id === s.id)
                  return (
                    <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                      <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", c.dot)} />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => firstMatch >= 0 && focusMatch(firstMatch)}
                          className="block w-full truncate text-left text-sm font-medium hover:underline"
                          title={s.title}
                        >
                          {s.title}
                        </button>
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground hover:text-foreground"
                        >
                          {s.domain}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{s.percent > 0 ? `${s.percent}%` : "<1%"}</span>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                {isEstimate ? "No sources: web search wasn't available for this check." : "No matching sources found."}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Match list */}
      {data.matches.length ? (
        <div className="rounded-2xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h3 className="text-sm font-medium">Flagged passages ({data.matches.length})</h3>
          </div>
          <ul className="divide-y divide-border">
            {shownMatches.map((m) => {
              const i = data.matches.indexOf(m)
              const c = colorOf(m.source?.id)
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => (validSpan(m, text.length) ? focusMatch(i) : setActive(i))}
                    className={cn("flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-muted/40", active === i && "bg-muted/40")}
                  >
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", c.dot)} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm">{m.text}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {m.kind ? KIND_LABEL[m.kind] : "Match"}
                        {m.source ? ` · ${m.source.domain}` : m.reason ? ` · ${m.reason}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums">{m.similarity}%</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {data.matches.length > 6 ? (
            <button
              type="button"
              onClick={() => setShowAllMatches((s) => !s)}
              className="w-full border-t border-border py-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              {showAllMatches ? "Show fewer" : `Show all ${data.matches.length}`}
            </button>
          ) : null}
        </div>
      ) : null}

      <p className="text-xs leading-relaxed text-muted-foreground">
        Similarity isn&apos;t the same as plagiarism: properly quoted and cited material is fine. Review each passage, add
        citations where you used a source, and rewrite wording that isn&apos;t yours. Pages behind logins or paywalls and
        private documents can&apos;t be compared.
      </p>
    </motion.div>
  )
}
