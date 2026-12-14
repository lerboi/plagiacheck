import Link from "next/link"
import { Sparkles } from "lucide-react"
import { LogoMark, Wordmark } from "@/components/brand/Logo"
import { TOOL_CATEGORIES } from "@/lib/tools-catalog"

const PRODUCT_LINKS = [
  { label: "PlagiaAI chat", href: "/" },
  { label: "All tools", href: "/all-tools" },
  { label: "Pricing", href: "/pricing" },
  { label: "History", href: "/history" },
  { label: "Billing", href: "/billing" },
]

const LEGAL_LINKS = [
  { label: "Terms of Service", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
]

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string; badge?: string }[] }) {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground/80">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="group inline-flex items-center gap-1.5 text-[13.5px] text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_1px] bg-left-bottom bg-no-repeat pb-px transition-[background-size] duration-300 group-hover:bg-[length:100%_1px]">
                {l.label}
              </span>
              {l.badge && (
                <span className="rounded-full bg-emerald-500/15 px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider text-emerald-600 dark:text-emerald-400">
                  {l.badge}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Footer() {
  const year = new Date().getFullYear()
  return (
    <footer className="relative overflow-hidden border-t border-border/70 bg-background">
      {/* Faint brand glow along the top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent"
      />
      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-14 pb-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-[1.4fr_repeat(5,minmax(0,1fr))]">
          {/* Brand block */}
          <div className="col-span-2 max-w-xs sm:col-span-3 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Plagiacheck home">
              <LogoMark />
              <Wordmark />
            </Link>
            <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground">
              Fifteen AI writing, image and voice tools — and PlagiaAI, the chat that runs them for you.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm transition-colors hover:border-brand/40"
            >
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              Ask PlagiaAI
            </Link>
          </div>

          {TOOL_CATEGORIES.map((c) => (
            <FooterColumn
              key={c.key}
              title={c.shortLabel}
              links={c.tools.map((t) => ({ label: t.name, href: t.href, badge: t.isFree ? "Free" : undefined }))}
            />
          ))}
          <FooterColumn title="Product" links={PRODUCT_LINKS} />
          <FooterColumn title="Legal" links={LEGAL_LINKS} />
        </div>

        <div className="mt-14 flex flex-col-reverse gap-4 border-t border-border/70 pt-6 text-[12.5px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Plagiacheck. All rights reserved.</p>
          <p className="max-w-md sm:text-right">
            AI results are signals, not verdicts — always review before you submit.
          </p>
        </div>
      </div>

      {/* Oversized wordmark, cropped by the page edge — decorative only. */}
      <div aria-hidden="true" className="pointer-events-none relative mx-auto -mb-[0.32em] w-full max-w-7xl select-none px-4 sm:px-6 lg:px-8">
        <p className="bg-gradient-to-b from-foreground/[0.09] to-foreground/0 bg-clip-text text-center text-[22vw] font-semibold leading-[0.8] tracking-[-0.06em] text-transparent lg:text-[230px]">
          plagiacheck
        </p>
      </div>
    </footer>
  )
}
