"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { ChevronRight, Coins, Gift, ImageIcon, RotateCcw, Sparkles, type LucideIcon } from "lucide-react"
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
 * Header for every tool page: breadcrumb, title, description and a row of
 * factual meta chips (which token the tool spends, refunds, PlagiaAI), with a
 * soft glow tinted in the tool's own accent colour. Tool metadata is looked up
 * from the catalogue by route, so pages keep passing the same props.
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
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] as const },
        }

  // iconBg is expected to be "<bg-class> <border-class>"; fall back to a
  // neutral border when only a single class is provided.
  const ringBorderClass = iconBg.split(" ")[1] || "border-border"

  const chips: { icon: LucideIcon; label: string; tone?: string }[] = []
  if (tool?.isFree) {
    chips.push({ icon: Gift, label: "Free — no tokens", tone: "text-emerald-600 dark:text-emerald-400" })
  } else if (tool?.usesImageTokens) {
    chips.push({ icon: ImageIcon, label: "Uses image tokens", tone: "text-rose-500" })
    chips.push({ icon: RotateCcw, label: "Refunded if a run fails" })
  } else if (tool) {
    chips.push({ icon: Coins, label: "Uses text tokens", tone: "text-brand" })
    chips.push({ icon: RotateCcw, label: "Refunded if a run fails" })
  }

  return (
    <header className="relative -mt-14 overflow-hidden border-b border-border/70 pt-14">
      {/* Accent glow + faint grid, tinted per tool */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-grid opacity-50 [mask-image:radial-gradient(ellipse_60%_80%_at_85%_30%,#000,transparent_70%)]" />
        <div
          className="absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full opacity-60 blur-3xl dark:opacity-45"
          style={{ background: `radial-gradient(closest-side, hsl(${hue} 90% 60% / 0.45), transparent)` }}
        />
        <div
          className="absolute -left-32 top-10 h-72 w-72 rounded-full opacity-40 blur-3xl dark:opacity-25"
          style={{ background: `radial-gradient(closest-side, hsl(var(--brand) / 0.35), transparent)` }}
        />
        <div className="absolute inset-0 bg-noise" />
      </div>

      <div className="relative mx-auto flex w-full max-w-screen-2xl items-center justify-between gap-8 px-4 py-10 sm:px-6 md:py-14 lg:px-8">
        <div className="min-w-0 flex-1">
          {/* Breadcrumb */}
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
                  className={`font-medium transition-colors hover:text-foreground ${categoryColor}`}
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

          <motion.div {...rise(0.05)} className="mt-5 flex items-center gap-4">
            <span
              className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border shadow-sm md:hidden ${iconBg}`}
            >
              <Icon className={`h-6 w-6 ${iconColor}`} strokeWidth={1.75} />
            </span>
            <h1 className="text-[34px] font-semibold leading-[1.02] tracking-[-0.04em] sm:text-5xl md:text-[56px]">
              {title}
            </h1>
          </motion.div>

          <motion.p
            {...rise(0.1)}
            className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground text-pretty md:text-[17px]"
          >
            {description}
          </motion.p>

          {chips.length > 0 && (
            <motion.ul {...rise(0.15)} className="mt-6 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <li
                  key={c.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur"
                >
                  <c.icon className={`h-3.5 w-3.5 ${c.tone ?? "text-muted-foreground"}`} />
                  {c.label}
                </li>
              ))}
              <li>
                <Link
                  href="/"
                  className="group inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand/[0.08] px-3 py-1 text-xs font-medium text-foreground backdrop-blur transition-colors hover:border-brand/50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-brand" />
                  Also runs in PlagiaAI
                </Link>
              </li>
            </motion.ul>
          )}
        </div>

        {/* Right — icon medallion */}
        <motion.div
          {...(prefersReducedMotion
            ? {}
            : {
                initial: { opacity: 0, scale: 0.92 },
                animate: { opacity: 1, scale: 1 },
                transition: { duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] as const },
              })}
          className="relative hidden shrink-0 items-center justify-center md:flex md:h-48 md:w-48 lg:mr-6"
          aria-hidden="true"
        >
          <div className={`absolute h-48 w-48 rounded-full border opacity-[0.12] ${ringBorderClass}`} />
          <div className={`absolute h-36 w-36 rounded-full border border-dashed opacity-25 ${ringBorderClass} motion-safe:animate-[spin_40s_linear_infinite]`} />
          <div
            className="absolute h-28 w-28 rounded-full blur-2xl"
            style={{ background: `hsl(${hue} 90% 60% / 0.25)` }}
          />
          <div
            className={`relative flex h-24 w-24 items-center justify-center rounded-[28px] border bg-background/80 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.5)] backdrop-blur-xl ${ringBorderClass}`}
          >
            <div className={`absolute inset-0 rounded-[28px] ${iconBg.split(" ")[0]}`} />
            <div className="absolute inset-0 rounded-[28px] bg-gradient-to-b from-white/10 to-transparent" />
            <Icon className={`relative h-10 w-10 ${iconColor}`} strokeWidth={1.5} />
          </div>
        </motion.div>
      </div>
    </header>
  )
}
