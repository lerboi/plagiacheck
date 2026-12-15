"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowRight, ChevronRight } from "lucide-react"
import { TOOL_CATEGORIES, TOOL_COUNT } from "@/lib/tools-catalog"
import { SectionHeading } from "@/components/marketing/primitives"
import { cn } from "@/lib/utils"

export function OneChatAllTools() {
  return (
    <section className="relative py-16 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading
            align="left"
            eyebrow={`${TOOL_COUNT} tools`}
            title={
              <>
                One chat. <span className="font-accent text-[1.08em]">Every tool.</span>
              </>
            }
            description="Ask PlagiaAI to run any of them — or open a tool directly when you know exactly what you want."
          />
          <Link
            href="/all-tools"
            className="group inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-background/60 px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:border-foreground/20"
          >
            Browse the directory
            <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {TOOL_CATEGORIES.map((category, i) => (
            <motion.div
              key={category.key}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.5, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="surface rounded-3xl p-2"
            >
              <div className="flex items-center gap-3 px-4 pb-3 pt-4">
                <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl", category.bgColor)}>
                  <category.icon className={cn("h-4 w-4", category.color)} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold tracking-tight">{category.label}</h3>
                  <p className="text-xs text-muted-foreground">{category.blurb}</p>
                </div>
                <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                  {String(category.tools.length).padStart(2, "0")}
                </span>
              </div>
              <ul className="space-y-0.5">
                {category.tools.map((tool) => (
                  <li key={tool.slug}>
                    {/* Each tool links to its standalone page so users can jump
                        straight there instead of only via chat. */}
                    <Link
                      href={tool.href}
                      className="group flex items-center gap-3 rounded-2xl px-4 py-2.5 transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      <tool.icon className={cn("h-4 w-4 shrink-0", tool.color)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          {tool.name}
                          {tool.isFree && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider text-emerald-600 dark:text-emerald-400">
                              Free
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">{tool.short}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-[transform,color] group-hover:text-foreground motion-safe:group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
