"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { Search, Sparkles, X } from "lucide-react"
import { matchesTool } from "@/components/ToolsMegaMenu"
import { TOOL_CATEGORIES, TOOL_COUNT, type CatalogTool, type ToolCategoryKey } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

type Filter = "all" | ToolCategoryKey | "free"

/** Fixed image-token prices, mirrored from lib/server-tokens.ts for display. */
const IMAGE_COST: Record<string, number> = {
  "image-to-text": 1,
  "infographic-generator": 2,
  "thumbnail-generator": 2,
  "chart-generator": 2,
}

function costLabel(tool: CatalogTool) {
  if (tool.isFree && tool.localOnly) return "Free · runs in your browser"
  if (tool.isFree) return "Free, no tokens"
  if (tool.usesImageTokens) {
    const n = IMAGE_COST[tool.slug] ?? 1
    return `${n} image token${n === 1 ? "" : "s"} per run`
  }
  return "Text tokens, ~1 per 6 characters"
}

const matches = matchesTool

export function ToolDirectory() {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const inputRef = useRef<HTMLInputElement>(null)

  // "/" focuses search, like most directories. Ignore it while typing elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const sections = useMemo(
    () =>
      TOOL_CATEGORIES.map((cat) => ({
        ...cat,
        visible:
          filter === "all" || filter === "free" || filter === cat.key
            ? cat.tools.filter((t) => (filter === "free" ? t.isFree : true) && matches(t, query.trim()))
            : [],
      })),
    [filter, query],
  )

  const resultCount = sections.reduce((n, s) => n + s.visible.length, 0)
  const freeCount = TOOL_CATEGORIES.reduce((n, c) => n + c.tools.filter((t) => t.isFree).length, 0)

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: TOOL_COUNT },
    ...TOOL_CATEGORIES.map((c) => ({ key: c.key as Filter, label: c.shortLabel, count: c.tools.length })),
    { key: "free", label: "Free", count: freeCount },
  ]

  return (
    <div className="relative">
      {/* Toolbar: sticks under the nav while browsing. */}
      <div className="sticky top-14 z-20 -mx-4 border-y border-border/60 bg-background/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <label htmlFor="tool-search" className="sr-only">
              Search tools
            </label>
            <input
              ref={inputRef}
              id="tool-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("")
                  e.currentTarget.blur()
                }
              }}
              placeholder="Search tools, e.g. “pdf to word”, “flashcards”"
              autoComplete="off"
              className="h-10 w-full rounded-full border border-input bg-card/80 pl-10 pr-16 text-sm shadow-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus:border-brand/50 focus:ring-4 focus:ring-brand/10 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("")
                  inputRef.current?.focus()
                }}
                className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="kbd pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 sm:inline-flex" aria-hidden="true">
                /
              </kbd>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter by category"
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {filters.map((f) => {
              const active = filter === f.key
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card/60 text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                  )}
                >
                  {f.label}
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "text-background/60" : "text-muted-foreground/70",
                    )}
                  >
                    {f.count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {resultCount} {resultCount === 1 ? "tool" : "tools"} shown
      </p>

      <div className="space-y-12 pt-10 md:space-y-14">
        {sections.map((cat) => {
          if (cat.visible.length === 0) return null
          return (
            <section key={cat.key} id={cat.key} aria-labelledby={`cat-${cat.key}`} className="scroll-mt-32">
              <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={`cat-${cat.key}`} className="text-lg font-semibold tracking-tight">
                  {cat.label}
                </h2>
                <p className="text-sm text-muted-foreground">{cat.blurb}</p>
              </div>

              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {cat.visible.map((tool) => (
                  <li key={tool.slug}>
                    <ToolCard tool={tool} />
                  </li>
                ))}
              </ul>
            </section>
          )
        })}

        {resultCount === 0 && (
          <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
            <Search className="h-5 w-5 text-muted-foreground" />
            <h2 className="mt-3 text-base font-semibold">No tool matches “{query}”</h2>
            <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
              Describe the job to PlagiaAI instead — it knows every tool and will pick the right one.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                href="/"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask PlagiaAI
              </Link>
              <button
                type="button"
                onClick={() => {
                  setQuery("")
                  setFilter("all")
                }}
                className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Reset filters
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ToolCard({ tool }: { tool: CatalogTool }) {
  const Icon = tool.icon
  return (
    <Link
      href={tool.href}
      className="flex h-full flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-center gap-2.5">
        <Icon className={cn("h-[18px] w-[18px] shrink-0", tool.color)} />
        <h3 className="text-[15px] font-medium tracking-tight">{tool.name}</h3>
        {tool.isNew ? (
          <span className="ml-auto rounded-full bg-sky-500/15 px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider text-sky-600 dark:text-sky-400">
            New
          </span>
        ) : null}
      </div>
      <p className="mt-2 flex-1 text-[13px] leading-relaxed text-muted-foreground">{tool.desc}</p>
      <p className={cn("mt-4 text-xs", tool.isFree ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
        {costLabel(tool)}
      </p>
    </Link>
  )
}
