import Link from "next/link"
import { ArrowRight, Gift, ImageIcon, RotateCcw, Type } from "lucide-react"
import { Eyebrow } from "@/components/marketing/primitives"
import { cn } from "@/lib/utils"

/*
 * Plain-English summary of how the token balance works. Numbers mirror
 * lib/server-tokens.ts (text: ceil(chars / 6); image: 1 for OCR, 2 per
 * generated visual) and the 1,000-token signup grant.
 */
const PRIMER = [
  {
    icon: Type,
    title: "Text tokens",
    body: "Writing tools charge roughly one token per six characters you submit. New accounts start with 1,000.",
  },
  {
    icon: ImageIcon,
    title: "Image tokens",
    body: "A flat price per run: 1 to extract text from an image, 2 for each chart, infographic or thumbnail.",
  },
  {
    icon: Gift,
    title: "Free tools",
    body: "Word Counter and Text to Speech run entirely in your browser and never touch your balance.",
  },
  {
    icon: RotateCcw,
    title: "Refunds built in",
    body: "If a run fails on our side, the tokens it took are returned to your balance automatically.",
  },
]

export function TokenPrimer({
  className,
  showPricingLink = true,
}: {
  className?: string
  showPricingLink?: boolean
}) {
  return (
    <section aria-labelledby="token-primer" className={cn(className)}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>How tokens work</Eyebrow>
          <h2 id="token-primer" className="mt-4 text-2xl font-semibold tracking-[-0.03em] md:text-[34px]">
            One balance, <span className="font-accent font-normal italic">no surprises.</span>
          </h2>
        </div>
        {showPricingLink && (
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            See plans &amp; top-ups
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      <div className="mt-8 grid gap-px overflow-hidden rounded-3xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        {PRIMER.map(({ icon: Icon, title, body }) => (
          <div key={title} className="bg-card/70 p-6">
            <Icon className="h-5 w-5 text-brand" />
            <h3 className="mt-4 text-[15px] font-semibold tracking-tight">{title}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
