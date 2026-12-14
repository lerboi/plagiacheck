"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowUpRight, ShieldCheck, Brain, RefreshCw, CheckCircle2, PieChart, Mic, FileText } from "lucide-react"
import type { ReactNode } from "react"
import { SectionHeading } from "@/components/marketing/primitives"
import { cn } from "@/lib/utils"

/* ────────────────────────────────────────────────────────────────────────────
   Bento grid of the flagship tools. Each cell pairs a one-line pitch with a
   small, static product mock-up that mirrors what the real tool returns
   (labels and scales match the actual result screens), so a visitor sees the
   output before they try it. */

function Cell({
  href,
  title,
  icon: Icon,
  iconClass,
  desc,
  children,
  className,
  delay = 0,
}: {
  href: string
  title: string
  icon: typeof ShieldCheck
  iconClass: string
  desc: string
  children: ReactNode
  className?: string
  delay?: number
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      className={cn("min-w-0", className)}
    >
      <Link
        href={href}
        className="group surface relative flex h-full flex-col overflow-hidden rounded-3xl p-6 transition-[border-color,box-shadow,transform] duration-300 hover:border-foreground/15 hover:shadow-[0_20px_50px_-24px_hsl(var(--foreground)/0.35)] motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon className={cn("h-4 w-4", iconClass)} aria-hidden="true" />
              <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
            </div>
            <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">{desc}</p>
          </div>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background/60 text-muted-foreground transition-colors group-hover:border-foreground/20 group-hover:text-foreground">
            <ArrowUpRight className="h-4 w-4 transition-transform duration-300 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5" />
          </span>
        </div>
        <div className="relative mt-6 flex-1">{children}</div>
      </Link>
    </motion.div>
  )
}

/* ── Mock-ups ──────────────────────────────────────────────────────────── */

function ScoreRing({ value, label }: { value: number; label: string }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r={r} fill="none" stroke="hsl(var(--border))" strokeWidth="7" />
        <motion.circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="#f97316"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          whileInView={{ strokeDashoffset: c * (1 - value / 100) }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold tabular-nums tracking-tight">{value}%</span>
        <span className="text-[10px] text-muted-foreground">{label}</span>
      </div>
    </div>
  )
}

function PlagiarismMock() {
  return (
    <div className="grid h-full gap-4 sm:grid-cols-[1fr_auto]">
      <div className="rounded-2xl border border-border bg-background/70 p-4 text-[13px] leading-[1.75] text-muted-foreground shadow-sm">
        <div className="mb-3 flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-400/70" />
          <span className="h-2 w-2 rounded-full bg-amber-400/70" />
          <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
          <span className="ml-2 font-mono text-[10.5px] text-muted-foreground/80">essay-draft.txt</span>
        </div>
        <p>
          The industrial revolution reshaped how people lived and worked.{" "}
          <mark className="rounded-[3px] bg-orange-500/20 px-0.5 text-foreground ring-1 ring-orange-500/30">
            It marked a major turning point in history, as almost every aspect of daily life was influenced in some way.
          </mark>{" "}
          Factories drew workers from farms into fast-growing cities, while new machines changed what a day&apos;s labour
          could produce.{" "}
          <mark className="rounded-[3px] bg-red-500/20 px-0.5 text-foreground ring-1 ring-red-500/30">
            Average income and population began to exhibit unprecedented sustained growth.
          </mark>
        </p>
      </div>
      <div className="flex flex-row items-center gap-4 sm:flex-col sm:items-stretch">
        <div className="flex flex-col items-center rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
          <ScoreRing value={24} label="similarity" />
          <p className="mt-2 text-xs font-medium text-orange-500">Moderate similarity</p>
        </div>
        <div className="flex-1 space-y-2 rounded-2xl border border-border bg-background/70 p-3 shadow-sm">
          {[
            { n: 1, v: 71, c: "bg-orange-500" },
            { n: 2, v: 88, c: "bg-red-500" },
          ].map((m) => (
            <div key={m.n} className="flex items-center gap-2 text-[11.5px]">
              <span className="text-muted-foreground">Match {m.n}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <motion.span
                  className={cn("block h-full rounded-full", m.c)}
                  initial={{ width: 0 }}
                  whileInView={{ width: `${m.v}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.9, delay: 0.5 + m.n * 0.1 }}
                />
              </span>
              <span className="font-mono tabular-nums">{m.v}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AiDetectorMock() {
  const rows = [
    { w: "92%", t: "human" },
    { w: "78%", t: "human" },
    { w: "85%", t: "mixed" },
    { w: "64%", t: "human" },
    { w: "70%", t: "ai" },
  ] as const
  const color = { human: "bg-emerald-500/70", mixed: "bg-amber-500/70", ai: "bg-rose-500/70" }
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-muted-foreground">Human likelihood</span>
          <span className="text-lg font-semibold tabular-nums">82%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-gradient-to-r from-rose-500/30 via-amber-500/30 to-emerald-500/30">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-500"
            initial={{ width: 0 }}
            whileInView={{ width: "82%" }}
            viewport={{ once: true }}
            transition={{ duration: 1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
      <div className="space-y-2 px-1">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className={cn("h-1.5 rounded-full", color[r.t])} style={{ width: r.w }} />
            <span className="ml-auto shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{r.t}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ParaphraseMock() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {["Standard", "Formal", "Academic", "Simple"].map((m, i) => (
          <span
            key={m}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium",
              i === 2 ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400" : "border-border text-muted-foreground",
            )}
          >
            {m}
          </span>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-background/70 p-4 text-[13px] leading-relaxed shadow-sm">
        <p className="text-muted-foreground line-through decoration-rose-500/60">Lots of people think social media is bad for teens.</p>
        <p className="mt-2 text-foreground">
          A substantial body of opinion holds that social media{" "}
          <span className="rounded bg-cyan-500/15 px-0.5">adversely affects</span> adolescent wellbeing.
        </p>
      </div>
    </div>
  )
}

function GrammarMock() {
  return (
    <div className="relative rounded-2xl border border-border bg-background/70 p-4 text-[13.5px] leading-relaxed shadow-sm">
      <p>
        <span className="underline decoration-rose-500 decoration-wavy decoration-[1.5px] underline-offset-4">Their</span>{" "}
        going to the{" "}
        <span className="underline decoration-amber-500 decoration-wavy decoration-[1.5px] underline-offset-4">libary</span>{" "}
        after class.
      </p>
      <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2 text-xs shadow-lg">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
        <span className="font-mono text-rose-500 line-through">Their</span>
        <span className="text-muted-foreground">→</span>
        <span className="font-mono text-emerald-600 dark:text-emerald-400">They&apos;re</span>
        <span className="hidden text-muted-foreground sm:inline">· wrong word</span>
      </div>
    </div>
  )
}

function ChartMock() {
  const bars = [38, 62, 48, 80, 56, 92]
  return (
    <div className="rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium">Monthly readers</span>
        <span className="font-mono text-[10px] text-muted-foreground">SVG · bar</span>
      </div>
      <div className="mt-4 flex h-24 items-end gap-2">
        {bars.map((h, i) => (
          <motion.span
            key={i}
            className="flex-1 rounded-t-md bg-gradient-to-t from-teal-600/70 to-teal-400"
            initial={{ height: 0 }}
            whileInView={{ height: `${h}%` }}
            viewport={{ once: true }}
            transition={{ duration: 0.7, delay: 0.2 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[9.5px] text-muted-foreground">
        {["Jan", "Feb", "Mar", "Apr", "May", "Jun"].map((m) => (
          <span key={m}>{m}</span>
        ))}
      </div>
    </div>
  )
}

function VoiceMock() {
  // Deterministic pseudo-random bar heights (no Math.random, so SSR and
  // client markup agree).
  const heights = Array.from({ length: 56 }, (_, i) => 28 + Math.round(Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 70))
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-background/70 p-3 shadow-sm">
        <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white">
          <span className="absolute inset-0 rounded-full bg-indigo-500/50 motion-safe:animate-ping" />
          <Mic className="relative h-4 w-4" />
        </span>
        <div className="flex h-9 min-w-0 flex-1 items-center justify-between gap-[3px] overflow-hidden" aria-hidden="true">
          {heights.map((h, i) => (
            <span
              key={i}
              className="w-[3px] shrink-0 origin-center rounded-full bg-indigo-500/70 animate-wave"
              style={{ height: `${h}%`, animationDelay: `${(i % 7) * 0.12}s` }}
            />
          ))}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">0:42</span>
      </div>
      <p className="px-1 text-[13px] leading-relaxed text-muted-foreground">
        &ldquo;So the main argument of my essay is that cities should invest in{" "}
        <span className="text-foreground">public transport before new roads</span>
        <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 bg-indigo-500 motion-safe:animate-pulse" />
      </p>
    </div>
  )
}

function SummaryMock() {
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
      <div className="space-y-1.5 rounded-2xl border border-border bg-background/70 p-4 shadow-sm">
        {[100, 94, 98, 88, 96, 70, 92, 84].map((w, i) => (
          <span key={i} className="block h-1.5 rounded-full bg-muted-foreground/20" style={{ width: `${w}%` }} />
        ))}
      </div>
      <span className="hidden font-mono text-xs text-muted-foreground sm:block">→</span>
      <ul className="space-y-2 rounded-2xl border border-green-500/25 bg-green-500/[0.06] p-4 text-[12.5px] shadow-sm">
        {["Remote work raised output 13%", "Biggest gain: fewer sick days", "Promotion rates fell"].map((b) => (
          <li key={b} className="flex gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-green-500" />
            <span>{b}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function FeatureBento() {
  return (
    <section className="relative py-16 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="The toolkit"
          title={
            <>
              Every check your writing needs, <span className="font-accent text-[1.08em]">in one place</span>
            </>
          }
          description="From the first draft to the final submission: find borrowed phrasing, verify it reads human, tighten the wording and turn it into visuals."
        />

        <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-6">
          <Cell
            className="md:col-span-4"
            href="/plagiarism-checker"
            title="Plagiarism Checker"
            icon={ShieldCheck}
            iconClass="text-blue-500"
            desc="Every flagged passage is highlighted in place, with a similarity score and a short reason — not one opaque number."
          >
            <PlagiarismMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/ai-detector"
            title="AI Detector"
            icon={Brain}
            iconClass="text-purple-500"
            desc="Sentence-by-sentence scoring shows exactly which lines read as AI."
            delay={0.05}
          >
            <AiDetectorMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/paraphraser"
            title="Paraphraser"
            icon={RefreshCw}
            iconClass="text-cyan-500"
            desc="Six rewrite modes, from plain and simple to formal academic."
          >
            <ParaphraseMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/grammar-checker"
            title="Grammar Checker"
            icon={CheckCircle2}
            iconClass="text-emerald-500"
            desc="Each fix comes with a plain-English reason, so you learn as you go."
            delay={0.05}
          >
            <GrammarMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/chart-generator"
            title="Charts & infographics"
            icon={PieChart}
            iconClass="text-teal-500"
            desc="Describe the data; get a clean, editable SVG chart back."
            delay={0.1}
          >
            <ChartMock />
          </Cell>
          <Cell
            className="md:col-span-3"
            href="/voice-to-essay"
            title="Voice to Essay"
            icon={Mic}
            iconClass="text-indigo-500"
            desc="Think out loud. Plagiacheck turns rambling notes into a structured draft."
          >
            <VoiceMock />
          </Cell>
          <Cell
            className="md:col-span-3"
            href="/summarizer"
            title="Summarizer"
            icon={FileText}
            iconClass="text-green-500"
            desc="Condense papers and articles into a paragraph or bullet points, at the length you choose."
            delay={0.05}
          >
            <SummaryMock />
          </Cell>
        </div>
      </div>
    </section>
  )
}
