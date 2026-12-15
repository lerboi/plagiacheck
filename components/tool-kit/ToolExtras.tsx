import Link from "next/link"
import { ArrowUpRight } from "lucide-react"

import { ALL_TOOLS } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

interface Step {
  title: string
  body: string
}

/** Three quiet numbered steps under a tool, in place of marketing blocks. */
export function HowItWorks({ steps, className }: { steps: Step[]; className?: string }) {
  return (
    <div className={cn("border-t border-border pt-8", className)}>
      <h2 className="text-sm font-semibold">How it works</h2>
      <ol className="mt-4 grid gap-6 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-border font-mono text-[10px] text-muted-foreground">
                {i + 1}
              </span>
              <h3 className="text-sm font-medium">{s.title}</h3>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** A row of links to sibling tools ("Also useful"). */
export function RelatedTools({ slugs, title = "Related tools", className }: { slugs: string[]; title?: string; className?: string }) {
  const tools = slugs.map((s) => ALL_TOOLS.find((t) => t.slug === s)).filter((t): t is (typeof ALL_TOOLS)[number] => !!t)
  if (!tools.length) return null
  return (
    <div className={cn("space-y-3", className)}>
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t) => {
          const Icon = t.icon
          return (
            <Link
              key={t.slug}
              href={t.href}
              className="group flex items-center gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-3 transition-colors hover:border-foreground/20 hover:bg-card"
            >
              <span className={cn("inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", t.bgColor)}>
                <Icon className={cn("h-4 w-4", t.color)} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{t.short}</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
          )
        })}
      </div>
    </div>
  )
}
