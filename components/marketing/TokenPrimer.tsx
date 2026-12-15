import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"

/*
 * Plain-English summary of how the token balance works. Numbers mirror
 * lib/server-tokens.ts (text: ceil(chars / 6); image: 1 for OCR, 2 per
 * generated visual) and the 1,000-token signup grant.
 */
const PRIMER = [
  {
    title: "Text tokens",
    body: "Writing tools charge roughly one token per six characters you submit. New accounts start with 1,000.",
  },
  {
    title: "Image tokens",
    body: "A flat price per run: 1 to extract text from an image, 2 for each chart, infographic or thumbnail.",
  },
  {
    title: "Free tools",
    body: "The file converters, Citation Generator, GPA Calculator, Word Counter and Text to Speech never touch your balance.",
  },
  {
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
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-16">
        <div>
          <h2 id="token-primer" className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">
            How tokens work
          </h2>
          <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
            One balance covers every tool. You only pay for runs that succeed.
          </p>
          {showPricingLink && (
            <Link
              href="/pricing"
              className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              See plans
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {PRIMER.map(({ title, body }) => (
            <div key={title}>
              <dt className="text-[15px] font-medium">{title}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
