import Link from "next/link"
import { ArrowRight, LayoutGrid } from "lucide-react"
import { Nav } from "@/components/nav"
import { HeroBackdrop } from "@/components/marketing/primitives"
import { ALL_TOOLS } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

const POPULAR = ["plagiarism-checker", "ai-detector", "paraphraser", "grammar-checker", "summarizer", "chart-generator"]

export default function NotFound() {
  const tools = ALL_TOOLS.filter((t) => POPULAR.includes(t.slug))

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background">
      <Nav />
      <HeroBackdrop intensity="subtle" />


      <main className="relative flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-xl text-center">
          <p className="font-mono text-sm text-muted-foreground">404</p>
          <h1 className="mt-4 text-[36px] font-semibold leading-[1.05] tracking-[-0.04em] sm:text-5xl">
            Nothing to <span className="marker">check</span> here.
          </h1>
          <p className="mx-auto mt-5 max-w-md text-base leading-relaxed text-muted-foreground">
            We couldn&apos;t find the page you were looking for. It may have moved, or the link could be broken.
          </p>

          <div className="mt-8 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Link
              href="/"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              Back to home
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/all-tools"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-background/60 px-5 text-sm font-medium backdrop-blur transition-colors hover:bg-accent"
            >
              <LayoutGrid className="h-4 w-4" />
              Browse all tools
            </Link>
          </div>

          <div className="mt-14">
            <p className="text-sm text-muted-foreground">Or jump straight to</p>
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
              {tools.map((t) => {
                const Icon = t.icon
                return (
                  <li key={t.slug}>
                    <Link
                      href={t.href}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-3.5 text-[13px] text-foreground/85 transition-colors hover:border-foreground/20 hover:text-foreground"
                    >
                      <Icon className={cn("h-4 w-4", t.color)} />
                      {t.name}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </main>
    </div>
  )
}
