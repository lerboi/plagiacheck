import type { ReactNode } from "react"
import Link from "next/link"
import { Nav } from "@/components/nav"
import { Eyebrow } from "@/components/marketing/primitives"
import { LegalToc } from "@/components/legal/LegalToc"
import { cn } from "@/lib/utils"

const DOCS = [
  { key: "terms", label: "Terms of Service", href: "/terms" },
  { key: "privacy", label: "Privacy Policy", href: "/privacy" },
] as const

export function LegalLayout({
  title,
  updated,
  summary,
  current,
  children,
}: {
  title: string
  updated: string
  summary: string
  current: "terms" | "privacy"
  children: ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <Nav />

      <header className="relative -mt-14 overflow-hidden border-b border-border/60 pt-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-grid opacity-60 mask-radial" />
          <div
            className="absolute -top-40 left-1/4 h-80 w-[40rem] rounded-full opacity-50 blur-3xl"
            style={{ background: "radial-gradient(closest-side, hsl(var(--brand) / 0.3), transparent)" }}
          />
          <div className="absolute inset-0 bg-noise" />
        </div>
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-12 pt-14 sm:px-6 md:pb-16 md:pt-20 lg:px-8">
          <Eyebrow>Legal</Eyebrow>
          <h1 className="mt-5 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl md:text-[56px]">{title}</h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">{summary}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-full border border-border bg-card/70 p-1 backdrop-blur">
              {DOCS.map((d) => (
                <Link
                  key={d.key}
                  href={d.href}
                  aria-current={d.key === current ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    d.key === current ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {d.label}
                </Link>
              ))}
            </div>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              Last updated · {updated}
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <LegalToc />
          </div>
        </aside>
        <article id="legal-article" className="prose-legal max-w-3xl">
          {children}
        </article>
      </div>
    </div>
  )
}
