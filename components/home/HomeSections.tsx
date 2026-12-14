"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  History,
  Lock,
  MessageSquare,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
  EyeOff,
} from "lucide-react"
import { ALL_TOOLS, findTool } from "@/lib/tools-catalog"
import { Eyebrow, SectionHeading } from "@/components/marketing/primitives"
import { cn } from "@/lib/utils"

const ease = [0.22, 1, 0.36, 1] as const

/* ── Marquee of every tool ──────────────────────────────────────────────── */

export function ToolMarquee() {
  // Rendered twice back-to-back; the track slides by exactly -50% so the
  // loop is seamless. Pauses on hover so a chip can be clicked.
  const row = [...ALL_TOOLS, ...ALL_TOOLS]
  return (
    <section aria-label="All tools" className="relative border-y border-border/70 bg-muted/20 py-6">
      <div className="mask-fade-x overflow-hidden">
        <div className="flex w-max gap-3 animate-marquee hover:[animation-play-state:paused]">
          {row.map((t, i) => (
            <Link
              key={`${t.slug}-${i}`}
              href={t.href}
              tabIndex={i >= ALL_TOOLS.length ? -1 : undefined}
              aria-hidden={i >= ALL_TOOLS.length ? true : undefined}
              className="group inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-background/70 px-3.5 py-2 text-[13px] text-muted-foreground shadow-sm transition-colors hover:border-foreground/20 hover:text-foreground"
            >
              <t.icon className={cn("h-3.5 w-3.5", t.color)} aria-hidden="true" />
              {t.name}
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ── How it works: steps + a mock PlagiaAI transcript ───────────────────── */

const STEPS = [
  {
    icon: MessageSquare,
    title: "Ask in plain words",
    desc: "Paste your text, attach an image, or dictate. No menus to learn — just say what you need.",
  },
  {
    icon: Wrench,
    title: "PlagiaAI runs the right tools",
    desc: "It chooses from all fifteen, chains them when a job needs more than one, and shows each step as it runs.",
  },
  {
    icon: CheckCircle2,
    title: "Review, copy, export",
    desc: "Results land in the chat, ready to copy or download. Conversations are saved so you can pick up later.",
  },
]

function MockToolCard({
  tool,
  status,
  detail,
  delay,
}: {
  tool: string
  status: string
  detail: string
  delay: number
}) {
  const t = findTool(tool)
  if (!t) return null
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.45, delay, ease }}
      className="rounded-xl border border-border bg-card/80 px-3.5 py-3 text-[13px] shadow-sm"
    >
      <div className="flex items-center gap-2">
        <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-md", t.bgColor)}>
          <t.icon className={cn("h-3.5 w-3.5", t.color)} />
        </span>
        <span className="font-medium">{t.name}</span>
        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          {status}
        </span>
      </div>
      <p className="mt-1.5 pl-8 text-xs text-muted-foreground">{detail}</p>
    </motion.div>
  )
}

export function HowItWorks() {
  return (
    <section className="relative overflow-hidden py-16 md:py-24">
      <div aria-hidden="true" className="absolute inset-0 bg-dots mask-radial-center opacity-60" />
      <div className="relative mx-auto grid w-full max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:px-8">
        <div>
          <SectionHeading
            align="left"
            eyebrow="How PlagiaAI works"
            title={
              <>
                Say what you need. <span className="font-accent text-[1.08em]">Get it done.</span>
              </>
            }
            description="PlagiaAI is a chat assistant wired into every Plagiacheck tool. Instead of hunting for the right page, you describe the job — it handles the rest."
          />
          <ol className="mt-10 space-y-2">
            {STEPS.map((s, i) => (
              <motion.li
                key={s.title}
                initial={{ opacity: 0, x: -10 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.45, delay: i * 0.08, ease }}
                className="group relative flex gap-4 rounded-2xl p-4 transition-colors hover:bg-accent/50"
              >
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card shadow-sm">
                  <s.icon className="h-4 w-4 text-brand" />
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-foreground font-mono text-[10px] font-semibold text-background">
                    {i + 1}
                  </span>
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold tracking-tight">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </div>

        {/* Mock transcript */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, ease }}
          className="relative"
        >
          <div
            aria-hidden="true"
            className="absolute -inset-6 -z-10 rounded-[2.5rem] opacity-70 blur-2xl"
            style={{ background: "radial-gradient(60% 60% at 60% 40%, hsl(var(--brand) / 0.25), transparent 70%)" }}
          />
          <div className="overflow-hidden rounded-3xl border border-border bg-background/80 shadow-[0_30px_80px_-30px_hsl(var(--foreground)/0.35)] backdrop-blur">
            <div className="flex items-center gap-2 border-b border-border/80 px-4 py-3">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-brand text-brand-foreground">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className="text-[13px] font-medium">PlagiaAI</span>
              <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">2 tools · 3,104 tokens</span>
            </div>
            <div className="space-y-3 p-4 sm:p-5" aria-label="Example conversation">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: 0.15, ease }}
                className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand/15 px-4 py-2.5 text-[13.5px] leading-relaxed"
              >
                Check my essay intro for plagiarism, then rewrite anything that gets flagged in an academic tone.
              </motion.div>
              <MockToolCard tool="plagiarism-checker" status="Done" detail="2 passages flagged · 24% similarity" delay={0.35} />
              <MockToolCard tool="paraphraser" status="Done" detail="Academic mode · 2 sentences rewritten" delay={0.55} />
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: 0.75, ease }}
                className="max-w-[92%] text-[13.5px] leading-relaxed text-foreground"
              >
                Done. Two sentences were close to common phrasing, so I rewrote both in an academic register — your
                argument and citations are unchanged. Want me to run the AI Detector on the new version?
              </motion.div>
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: 0.95 }}
                className="flex flex-wrap gap-2 pt-1"
              >
                {["Yes, check for AI", "Summarize it too"].map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-3 py-1.5 text-xs text-foreground"
                  >
                    <ArrowRight className="h-3 w-3 text-brand" />
                    {c}
                  </span>
                ))}
              </motion.div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

/* ── Who it's for ───────────────────────────────────────────────────────── */

const AUDIENCES = [
  {
    icon: GraduationCap,
    title: "Students",
    desc: "Catch accidental overlap before you submit, tighten your argument, and turn lecture recordings into notes.",
    tools: ["plagiarism-checker", "grammar-checker", "audio-summarizer"],
  },
  {
    icon: BookOpen,
    title: "Researchers",
    desc: "Summarize dense papers, paraphrase in an academic register, and chart your findings without a design tool.",
    tools: ["summarizer", "paraphraser", "chart-generator"],
  },
  {
    icon: PenTool,
    title: "Writers & creators",
    desc: "Make drafts sound like you, check originality, and ship cover images and infographics in minutes.",
    tools: ["ai-humanizer", "thumbnail-generator", "infographic-generator"],
  },
  {
    icon: Briefcase,
    title: "Professionals",
    desc: "Dictate reports, pull text out of screenshots, and verify that what you send reads clearly and correctly.",
    tools: ["voice-to-essay", "image-to-text", "ai-detector"],
  },
]

export function Audiences() {
  return (
    <section className="relative py-16 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Built for"
          title={
            <>
              Made for people who <span className="marker">write for a living</span> — or a grade
            </>
          }
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCES.map((a, i) => (
            <motion.div
              key={a.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.07, ease }}
              className="surface flex flex-col rounded-3xl p-6"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background shadow-sm">
                <a.icon className="h-[18px] w-[18px] text-foreground" />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight">{a.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{a.desc}</p>
              <div className="mt-5 flex flex-wrap gap-1.5 border-t border-border/70 pt-4">
                {a.tools.map((slug) => {
                  const t = findTool(slug)
                  if (!t) return null
                  return (
                    <Link
                      key={slug}
                      href={t.href}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
                    >
                      <t.icon className={cn("h-3 w-3", t.color)} />
                      {t.name}
                    </Link>
                  )
                })}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ── Privacy & fairness ─────────────────────────────────────────────────── */

const PRIVACY_POINTS = [
  {
    icon: Lock,
    title: "Encrypted in transit",
    desc: "Everything you send travels over HTTPS.",
  },
  {
    icon: EyeOff,
    title: "Never used for training",
    desc: "Your documents are never shared, published, or used to train models.",
  },
  {
    icon: History,
    title: "You control history",
    desc: "Only a short preview of each run is kept, and you can delete it any time.",
  },
  {
    icon: RotateCcw,
    title: "Fair tokens",
    desc: "If a run fails, the tokens it used are refunded automatically.",
  },
]

export function PrivacyBand() {
  return (
    <section className="relative py-16 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="surface relative overflow-hidden rounded-[2rem] p-8 sm:p-12 lg:p-14">
          <div aria-hidden="true" className="absolute inset-0 bg-grid opacity-40 mask-radial" />
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl"
            style={{ background: "radial-gradient(closest-side, hsl(152 70% 45% / 0.35), transparent)" }}
          />
          <div className="relative grid gap-12 lg:grid-cols-[1fr_1.3fr] lg:items-center">
            <div>
              <Eyebrow>Privacy</Eyebrow>
              <h2 className="mt-4 text-3xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-4xl md:text-[44px]">
                Your words stay <span className="font-accent text-[1.08em]">yours.</span>
              </h2>
              <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
                Drafts are personal. Plagiacheck is built to check your work, not to keep it.
              </p>
              <Link
                href="/privacy"
                className="group mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
              >
                Read the privacy policy
                <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {PRIVACY_POINTS.map((p, i) => (
                <motion.div
                  key={p.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.45, delay: i * 0.06, ease }}
                  className="rounded-2xl border border-border bg-background/70 p-5 backdrop-blur"
                >
                  <p.icon className="h-[18px] w-[18px] text-emerald-500" />
                  <h3 className="mt-3 text-[15px] font-semibold tracking-tight">{p.title}</h3>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{p.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ── Closing call to action ─────────────────────────────────────────────── */

export function ClosingCta() {
  return (
    <section className="relative px-4 pb-20 pt-4 sm:px-6 md:pb-24 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ duration: 0.6, ease }}
        className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#0d0b1f] px-6 py-16 text-center text-white shadow-[0_40px_100px_-40px_rgba(91,68,234,0.6)] sm:px-12 md:py-20"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(80% 90% at 50% 0%, rgba(124,85,241,0.55), transparent 60%), radial-gradient(50% 60% at 90% 100%, rgba(236,72,153,0.25), transparent 70%), radial-gradient(50% 60% at 10% 100%, rgba(56,189,248,0.18), transparent 70%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.15] [background-image:linear-gradient(to_right,rgba(255,255,255,0.25)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.25)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_60%_70%_at_50%_0%,#000,transparent)]"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-noise" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-white/80 backdrop-blur">
            <ShieldCheck className="h-3.5 w-3.5 text-[#ffe066]" />
            1,000 free tokens when you sign up
          </span>
          <h2 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-5xl md:text-6xl">
            Hand in work you&apos;re <span className="font-accent text-[1.08em] text-[#ffe066]">sure</span> of.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
            Start free, no card required. Upgrade only when you need more tokens.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signin?tab=register"
              className="group inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-[#14112b] shadow-[0_10px_30px_-10px_rgba(255,255,255,0.6)] transition-transform motion-safe:hover:-translate-y-0.5"
            >
              Create a free account
              <ArrowRight className="h-4 w-4 transition-transform motion-safe:group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-11 items-center rounded-full border border-white/20 px-6 text-sm font-medium text-white/90 transition-colors hover:bg-white/10"
            >
              See pricing
            </Link>
          </div>
        </div>
      </motion.div>
    </section>
  )
}
