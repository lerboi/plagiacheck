"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { ChevronRight, type LucideIcon } from "lucide-react"
import { ALL_TOOLS, TOOL_CATEGORIES } from "@/lib/tools-catalog"

interface ToolPageHeaderProps {
  icon: LucideIcon
  title: string
  description: string
  category: string
  /** @deprecated gradient prop kept for backwards-compat but no longer rendered */
  gradient?: string
  iconColor: string
  iconBg: string
  categoryColor: string
}

/**
 * Header for every tool page: breadcrumb, icon + title, description and one
 * quiet line of facts (which token the tool spends, refunds, PlagiaAI). Tool
 * metadata is looked up from the catalogue by route, so pages keep passing
 * the same props.
 */
export function ToolPageHeader({
  icon: Icon,
  title,
  description,
  category,
  iconColor,
  iconBg,
  categoryColor,
}: ToolPageHeaderProps) {
  const prefersReducedMotion = useReducedMotion()
  const pathname = usePathname()
  const tool = ALL_TOOLS.find((t) => t.href === pathname)
  const cat = TOOL_CATEGORIES.find((c) => c.tools.some((t) => t.href === pathname))
  const hue = tool?.hue ?? 255

  const rise = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 8 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.4, delay, ease: [0.22, 1, 0.36, 1] as const },
        }

  const facts: string[] = []
  if (tool?.isFree) facts.push(tool.localOnly ? "Free, no sign-in" : "Free, no tokens needed")
  else if (tool?.usesImageTokens) facts.push("Uses image tokens", "Refunded if a run fails")
  else if (tool) facts.push("Uses text tokens", "Refunded if a run fails")
  if (tool?.localOnly) facts.push("Runs in your browser")

  return (
    <header className="relative -mt-14 overflow-hidden border-b border-border/70 pt-14">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-48 -top-48 h-[30rem] w-[30rem] rounded-full opacity-40 blur-3xl dark:opacity-25"
        style={{ background: `radial-gradient(closest-side, hsl(${hue} 90% 60% / 0.35), transparent)` }}
      />

      <div className="relative mx-auto w-full max-w-screen-2xl px-4 py-8 sm:px-6 md:py-12 lg:px-8">
        <motion.nav {...rise(0)} aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-[12.5px] text-muted-foreground">
            <li>
              <Link href="/all-tools" className="transition-colors hover:text-foreground">
                Tools
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-3 w-3 opacity-60" />
            </li>
            <li>
              <Link
                href={cat ? `/all-tools#${cat.key}` : "/all-tools"}
                className={`transition-colors hover:text-foreground ${categoryColor}`}
              >
                {category}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-3 w-3 opacity-60" />
            </li>
            <li aria-current="page" className="text-foreground/80">
              {title}
            </li>
          </ol>
        </motion.nav>

        <motion.div {...rise(0.05)} className="mt-5 flex items-center gap-3.5">
          <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconBg}`}>
            <Icon className={`h-5 w-5 ${iconColor}`} strokeWidth={1.75} />
          </span>
          <h1 className="text-3xl font-semibold leading-tight tracking-[-0.035em] sm:text-4xl md:text-[44px]">{title}</h1>
        </motion.div>

        <motion.p {...rise(0.1)} className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty">
          {description}
        </motion.p>

        {facts.length > 0 && (
          <motion.p {...rise(0.15)} className="mt-4 text-[13px] text-muted-foreground">
            {facts.join(" · ")}
            {tool?.runsInChat ? (
              <>
                <span aria-hidden="true"> · </span>
                <Link href="/" className="text-foreground/80 underline decoration-border underline-offset-4 hover:decoration-foreground">
                  Also runs in PlagiaAI
                </Link>
              </>
            ) : null}
          </motion.p>
        )}
      </div>
    </header>
  )
}
