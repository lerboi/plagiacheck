"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowRight, ShieldCheck, Brain, RefreshCw, CheckCircle2, PieChart } from "lucide-react"
import type { ReactNode } from "react"
import { SectionHeading } from "@/components/marketing/primitives"
import { TOOL_COUNT } from "@/lib/tools-catalog"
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
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
      className={cn("min-w-0", className)}
    >
      <Link
        href={href}
        className="flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center gap-2">
          <Icon className={cn("h-4 w-4", iconClass)} aria-hidden="true" />
          <h3 className="text-[15px] font-medium tracking-tight">{title}</h3>
        </div>
        <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-muted-foreground">{desc}</p>
        <div className="mt-6 flex-1">{children}</div>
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
      <div className="rounded-xl border border-border bg-background p-4 text-[13px] leading-[1.75] text-muted-foreground">
        <p className="mb-2 font-mono text-[10.5px] text-muted-foreground/80">essay-draft.txt</p>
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
      <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-background p-4">
        <ScoreRing value={24} label="similarity" />
        <p className="mt-2 text-xs font-medium text-orange-500">2 passages flagged</p>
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
      <div className="rounded-xl border border-border bg-background p-4">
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
      <div className="rounded-xl border border-border bg-background p-4 text-[13px] leading-relaxed">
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
    <div className="rounded-xl border border-border bg-background p-4 text-[13.5px] leading-relaxed">
      <p>
        <span className="underline decoration-rose-500 decoration-wavy decoration-[1.5px] underline-offset-4">Their</span>{" "}
        going to the{" "}
        <span className="underline decoration-amber-500 decoration-wavy decoration-[1.5px] underline-offset-4">libary</span>{" "}
        after class.
      </p>
      <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card text-xs">
        {[
          { from: "Their", to: "They\u2019re", why: "wrong word" },
          { from: "libary", to: "library", why: "spelling" },
        ].map((fix) => (
          <li key={fix.from} className="flex items-center gap-2 px-2.5 py-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span className="font-mono text-rose-500 line-through">{fix.from}</span>
            <span className="text-muted-foreground">→</span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400">{fix.to}</span>
            <span className="ml-auto text-muted-foreground">{fix.why}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ChartMock() {
  const bars = [38, 62, 48, 80, 56, 92]
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium">Monthly readers</span>
        <span className="font-mono text-[10px] text-muted-foreground">SVG · bar</span>
      </div>
      <div className="mt-4 flex h-24 items-end gap-2">
        {bars.map((h, i) => (
          <motion.span
            key={i}
            className="flex-1 rounded-t bg-teal-500/80"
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

export function FeatureBento() {
  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          align="left"
          title="Every check your writing needs, in one place"
          description="Find borrowed phrasing, check it reads human, tighten the wording and turn it into visuals."
        />

        <div className="mt-12 grid grid-cols-1 gap-3 md:grid-cols-6">
          <Cell
            className="md:col-span-4"
            href="/plagiarism-checker"
            title="Plagiarism Checker"
            icon={ShieldCheck}
            iconClass="text-blue-500"
            desc="Flagged passages are highlighted in place, with a similarity score."
          >
            <PlagiarismMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/ai-detector"
            title="AI Detector"
            icon={Brain}
            iconClass="text-purple-500"
            desc="Sentence-by-sentence scoring shows which lines read as AI."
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
            desc="Six rewrite modes, from simple to academic."
          >
            <ParaphraseMock />
          </Cell>
          <Cell
            className="md:col-span-2"
            href="/grammar-checker"
            title="Grammar Checker"
            icon={CheckCircle2}
            iconClass="text-emerald-500"
            desc="Every fix comes with a plain-English reason."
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
            desc="Describe the data; get a clean SVG chart back."
            delay={0.1}
          >
            <ChartMock />
          </Cell>
        </div>

        <div className="mt-6 flex justify-end">
          <Link
            href="/all-tools"
            className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            See all {TOOL_COUNT} tools
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </section>
  )
}
