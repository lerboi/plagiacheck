import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Sparkles } from "lucide-react"
import { Nav } from "@/components/nav"
import { ToolDirectory } from "@/components/all-tools/ToolDirectory"
import { HeroBackdrop } from "@/components/marketing/primitives"
import { TOOL_COUNT } from "@/lib/tools-catalog"

export const metadata: Metadata = {
  title: "All Tools · Plagiacheck",
  description:
    "Every Plagiacheck tool in one place: plagiarism checker, paraphraser, summarizer, flashcards, quizzes, citations, PDF to Word, image converter, PDF tools, voice and image tools, and PlagiaAI to run them all.",
  alternates: { canonical: "/all-tools" },
  openGraph: {
    title: "All Tools · Plagiacheck",
    description: `${TOOL_COUNT} tools for writing, studying, converting files, images and voice, plus PlagiaAI to chat your way through them.`,
    type: "website",
    url: "/all-tools",
  },
}

export default function AllToolsPage() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />

      <header className="relative -mt-14 overflow-hidden pt-14">
        <HeroBackdrop intensity="subtle" />
        <div className="relative mx-auto w-full max-w-screen-2xl px-4 pb-10 pt-14 sm:px-6 md:pb-12 md:pt-20 lg:px-8">
          <h1 className="text-[38px] font-semibold leading-[1.05] tracking-[-0.04em] sm:text-5xl md:text-[56px]">
            Every tool you need,{" "}
            <span className="font-accent font-normal italic tracking-[-0.02em] text-gradient-brand">one account.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
            {TOOL_COUNT} tools for writing, studying, converting files, images and voice. The converters and calculators are
            free; the AI tools share one token balance.
          </p>

          <Link
            href="/"
            className="group mt-8 flex max-w-2xl items-center gap-3 rounded-xl border border-border bg-card/80 px-4 py-3 text-sm backdrop-blur transition-colors hover:border-foreground/20"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-brand" />
            <span className="min-w-0 text-muted-foreground">
              <span className="font-medium text-foreground">Not sure which tool?</span> Describe the job to PlagiaAI and
              it picks for you.
            </span>
            <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-screen-2xl px-4 pb-20 sm:px-6 lg:px-8">
        <ToolDirectory />

        <p className="mt-14 border-t border-border/60 pt-6 text-sm text-muted-foreground">
          AI writing and study tools cost about one text token per six characters. Image tools cost one or two image
          tokens per run. Converters, the citation generator, GPA calculator, word counter and text to speech are free.
          Failed runs are refunded.{" "}
          <Link href="/pricing" className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
            See pricing
          </Link>
        </p>
      </main>
    </div>
  )
}
