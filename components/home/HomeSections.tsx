"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowRight, Check, Sparkles } from "lucide-react"
import { findTool } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

const ease = [0.22, 1, 0.36, 1] as const

/* ── How it works: steps + a mock PlagiaAI transcript ───────────────────── */

const STEPS = [
  {
    title: "Ask in plain words",
    desc: "Paste your text, attach an image, or dictate. No menus to learn.",
  },
  {
    title: "PlagiaAI runs the right tools",
    desc: "It picks the right tool and chains several when a job needs more than one.",
  },
  {
    title: "Review and copy",
    desc: "Results land in the chat. Conversations are saved so you can pick up later.",
  },
]

function MockToolRow({ tool, detail }: { tool: string; detail: string }) {
  const t = findTool(tool)
  if (!t) return null
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 text-[13px]">
      <t.icon className={cn("h-4 w-4 shrink-0", t.color)} />
      <span className="font-medium">{t.name}</span>
      <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">{detail}</span>
      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
    </div>
  )
}

export function HowItWorks() {
  return (
    <section className="border-t border-border/60 py-16 md:py-24">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:px-8">
        <div>
          <h2 className="text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[34px] md:text-[38px]">
            Say what you need. PlagiaAI does the rest.
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
            A chat assistant wired into every Plagiacheck tool. Describe the job instead of hunting for the right page.
          </p>
          <ol className="mt-10 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="w-5 shrink-0 pt-px font-mono text-[13px] text-muted-foreground">{i + 1}.</span>
                <div>
                  <h3 className="text-[15px] font-medium">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Mock transcript */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5, ease }}
          aria-hidden="true"
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Sparkles className="h-4 w-4 text-brand" />
            <span className="text-[13px] font-medium">PlagiaAI</span>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-[13.5px] leading-relaxed">
              Check my essay intro for plagiarism, then rewrite anything that gets flagged in an academic tone.
            </div>
            <MockToolRow tool="plagiarism-checker" detail="2 passages flagged" />
            <MockToolRow tool="paraphraser" detail="2 sentences rewritten" />
            <p className="text-[13.5px] leading-relaxed text-foreground/90">
              Done. Two sentences were close to common phrasing, so I rewrote both in an academic register. Your
              argument and citations are unchanged.
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/* ── Privacy ────────────────────────────────────────────────────────────── */

const PRIVACY_POINTS = [
  { title: "Encrypted in transit", desc: "Everything you send travels over HTTPS." },
  { title: "Never used for training", desc: "Your documents are never shared, published, or used to train models." },
  { title: "You control history", desc: "Only a short preview of each run is kept, and you can delete it any time." },
  { title: "Fair tokens", desc: "If a run fails, the tokens it used are refunded automatically." },
]

export function PrivacyBand() {
  return (
    <section className="border-t border-border/60 py-16 md:py-20">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-16 lg:px-8">
        <div>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">Private by default</h2>
          <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
            Plagiacheck is built to check your work, not to keep it.
          </p>
          <Link
            href="/privacy"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            Privacy policy
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {PRIVACY_POINTS.map((p) => (
            <div key={p.title}>
              <dt className="text-[15px] font-medium">{p.title}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.desc}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

/* ── Closing call to action ─────────────────────────────────────────────── */

export function ClosingCta() {
  return (
    <section className="border-t border-border/60 px-4 py-20 sm:px-6 md:py-24 lg:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="text-3xl font-semibold tracking-[-0.035em] sm:text-4xl md:text-[44px]">
          Hand in work you&apos;re sure of.
        </h2>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          Start with 1,000 free tokens. No card required.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/signin?tab=register"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Create a free account
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/pricing"
            className="inline-flex h-11 items-center rounded-full border border-border px-6 text-sm font-medium transition-colors hover:bg-accent"
          >
            See pricing
          </Link>
        </div>
      </div>
    </section>
  )
}
