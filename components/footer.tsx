import Link from "next/link"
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

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] font-medium text-foreground">{title}</p>
      <ul className="mt-3.5 space-y-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="text-[13.5px] text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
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
    <footer className="border-t border-border/70 bg-background">
      <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-[1.25fr_repeat(6,minmax(0,1fr))]">
          <div className="col-span-2 max-w-xs sm:col-span-3 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5" aria-label="Plagiacheck home">
              <LogoMark />
              <Wordmark />
            </Link>
            <p className="mt-4 text-[13.5px] leading-relaxed text-muted-foreground">
              Writing, study, file conversion, image and voice tools, plus PlagiaAI, the chat that runs them for you.
            </p>
          </div>

          {TOOL_CATEGORIES.map((c) => (
            <FooterColumn key={c.key} title={c.shortLabel} links={c.tools.map((t) => ({ label: t.name, href: t.href }))} />
          ))}
          <div className="space-y-8">
            <FooterColumn title="Product" links={PRODUCT_LINKS} />
            <FooterColumn title="Legal" links={LEGAL_LINKS} />
          </div>
        </div>

        <div className="mt-14 flex flex-col-reverse gap-3 border-t border-border/70 pt-6 text-[12.5px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Plagiacheck</p>
          <p>AI results are signals, not verdicts — always review before you submit.</p>
        </div>
      </div>
    </footer>
  )
}
