import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Check, Sparkles } from "lucide-react"
import { Nav } from "@/components/nav"
import { ToolDirectory } from "@/components/all-tools/ToolDirectory"
import { ClosingCta } from "@/components/home/HomeSections"
import { Eyebrow, HeroBackdrop } from "@/components/marketing/primitives"
import { TokenPrimer } from "@/components/marketing/TokenPrimer"
import { TOOL_CATEGORIES, TOOL_COUNT } from "@/lib/tools-catalog"

export const metadata: Metadata = {
  title: "All Tools — Plagiacheck",
  description:
    "Every Plagiacheck writing tool in one place. Paraphraser, summarizer, AI detector, plagiarism checker, grammar checker, voice and image tools, and PlagiaAI — your AI assistant that runs them all.",
  alternates: { canonical: "/all-tools" },
  openGraph: {
    title: "All Tools — Plagiacheck",
    description:
      "Every Plagiacheck writing tool in one place. 15 tools across writing, image, and voice — plus PlagiaAI to chat your way through them.",
    type: "website",
    url: "/all-tools",
  },
}

const FREE_COUNT = TOOL_CATEGORIES.reduce((n, c) => n + c.tools.filter((t) => t.isFree).length, 0)

const STATS = [
  { value: String(TOOL_COUNT), label: "tools" },
  { value: String(TOOL_CATEGORIES.length), label: "categories" },
  { value: String(FREE_COUNT), label: "always free" },
  { value: "1", label: "chat that runs them all" },
]

export default function AllToolsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />

      {/* Hero */}
      <header className="relative -mt-14 overflow-hidden pt-14">
        <HeroBackdrop intensity="subtle" />
        <div className="relative mx-auto w-full max-w-screen-2xl px-4 pb-12 pt-14 sm:px-6 md:pb-16 md:pt-20 lg:px-8">
          <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div>
              <Eyebrow>Tool directory</Eyebrow>
              <h1 className="mt-5 text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] sm:text-6xl md:text-[68px]">
                Every tool you need,{" "}
                <span className="font-accent font-normal italic tracking-[-0.02em] text-gradient-brand">one account.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
                Writing, image and voice tools that share one token balance — pick one below, or describe the job to
                PlagiaAI and let it choose.
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4 lg:grid-cols-2">
              {STATS.map((s) => (
                <div key={s.label} className="bg-card/80 px-5 py-4 backdrop-blur">
                  <dt className="sr-only">{s.label}</dt>
                  <dd>
                    <span className="block text-3xl font-semibold tracking-tight tabular-nums">{s.value}</span>
                    <span className="mt-0.5 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                      {s.label}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-screen-2xl px-4 pb-8 sm:px-6 lg:px-8">
        <PlagiaAiFeature />
        <div className="mt-12">
          <ToolDirectory />
        </div>
        <TokenPrimer className="mt-20 md:mt-28" />
      </main>

      <ClosingCta />
    </div>
  )
}

function PlagiaAiFeature() {
  return (
    <Link
      href="/"
      className="group ring-gradient relative grid overflow-hidden rounded-3xl bg-card/70 p-6 transition-colors hover:bg-card md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-10 md:p-10"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand/20 blur-3xl"
      />
      <div className="relative flex flex-col justify-center">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand-muted">
          <Sparkles className="h-3.5 w-3.5" />
          PlagiaAI
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-[-0.03em] md:text-[34px] md:leading-[1.1]">
          Not sure which tool?{" "}
          <span className="font-accent font-normal italic">Just ask.</span>
        </h2>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground">
          PlagiaAI reads your request, runs the right tools — several in a row if needed — and explains what it found.
          Attach an image, dictate by voice, or paste and type.
        </p>
        <span className="mt-6 inline-flex w-fit items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-transform motion-safe:group-hover:translate-x-0.5">
          Open PlagiaAI
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>

      {/* Mini transcript */}
      <div aria-hidden="true" className="relative mt-8 md:mt-0">
        <div className="rounded-2xl border border-border/70 bg-background/80 p-4 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.5)] backdrop-blur md:p-5">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-foreground px-3.5 py-2.5 text-[13px] leading-relaxed text-background">
            Check my essay for plagiarism, then rewrite anything that’s flagged in a formal tone.
          </div>
          <div className="mt-4 space-y-2">
            {[
              { name: "Plagiarism Checker", note: "2 passages flagged", hue: 217 },
              { name: "Paraphraser · formal", note: "2 passages rewritten", hue: 189 },
            ].map((step) => (
              <div
                key={step.name}
                className="flex items-center gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5"
              >
                <span
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg"
                  style={{ background: `hsl(${step.hue} 90% 60% / 0.14)`, color: `hsl(${step.hue} 85% 55%)` }}
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span className="whitespace-nowrap text-[13px] font-medium">{step.name}</span>
                <span className="ml-auto hidden whitespace-nowrap font-mono text-[11px] text-muted-foreground min-[440px]:inline">
                  {step.note}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            Two passages closely matched published sources. I’ve rewritten both in a formal register — the rest of your
            essay reads as original.
          </p>
        </div>
      </div>
    </Link>
  )
}
