"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUpRight, Search, Sparkles, X } from "lucide-react"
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
  if (tool.isFree) return "Free · no tokens"
  if (tool.usesImageTokens) {
    const n = IMAGE_COST[tool.slug] ?? 1
    return `${n} image token${n === 1 ? "" : "s"} / run`
  }
  return "Text tokens · ~1 per 6 chars"
}

function matches(tool: CatalogTool, q: string) {
  if (!q) return true
  const hay = `${tool.name} ${tool.short} ${tool.desc}`.toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word))
}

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

  let index = 0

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
              placeholder="Search tools — e.g. “summarize”, “chart”"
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

      <div className="space-y-14 pt-10 md:space-y-16 md:pt-12">
        {sections.map((cat) => {
          if (cat.visible.length === 0) return null
          const CatIcon = cat.icon
          return (
            <section key={cat.key} id={cat.key} aria-labelledby={`cat-${cat.key}`} className="scroll-mt-32">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-4">
                <div className="flex items-center gap-3">
                  <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/60", cat.bgColor)}>
                    <CatIcon className={cn("h-4 w-4", cat.color)} />
                  </span>
                  <div>
                    <h2 id={`cat-${cat.key}`} className="text-lg font-semibold tracking-tight md:text-xl">
                      {cat.label}
                    </h2>
                    <p className="text-sm text-muted-foreground">{cat.blurb}</p>
                  </div>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  {String(cat.visible.length).padStart(2, "0")} / {String(cat.tools.length).padStart(2, "0")} tools
                </span>
              </div>

              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {cat.visible.map((tool) => {
                  index += 1
                  return (
                    <li key={tool.slug}>
                      <ToolCard tool={tool} index={index} />
                    </li>
                  )
                })}
                {cat.key === "writing" && filter === "all" && !query.trim() && (
                  <li>
                    <AskTile />
                  </li>
                )}
              </ul>
            </section>
          )
        })}

        {resultCount === 0 && (
          <div className="surface mx-auto flex max-w-lg flex-col items-center rounded-3xl px-6 py-12 text-center">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-background">
              <Search className="h-5 w-5 text-muted-foreground" />
            </span>
            <h2 className="mt-4 text-lg font-semibold">No tool matches “{query}”</h2>
            <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
              Describe the job to PlagiaAI instead — it knows every tool and will pick the right one.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                href="/"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-medium text-brand-foreground shadow-brand-glow transition-colors hover:bg-brand/90"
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

function ToolCard({ tool, index }: { tool: CatalogTool; index: number }) {
  const Icon = tool.icon
  return (
    <Link
      href={tool.href}
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card/60 p-5 transition-[border-color,transform,box-shadow] duration-200 hover:border-foreground/15 hover:shadow-[0_18px_40px_-24px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-0.5"
    >
      {/* Hue-tinted glow that blooms on hover. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: `radial-gradient(closest-side, hsl(${tool.hue} 90% 60% / 0.22), transparent)` }}
      />

      <div className="relative flex items-start justify-between gap-3">
        <span
          className={cn(
            "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 transition-transform duration-200 motion-safe:group-hover:scale-105",
            tool.bgColor,
          )}
        >
          <Icon className={cn("h-[18px] w-[18px]", tool.color)} />
        </span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground/60">
          {String(index).padStart(2, "0")}
        </span>
      </div>

      <div className="relative mt-5 flex items-center gap-2">
        <h3 className="text-[15px] font-semibold tracking-tight">{tool.name}</h3>
        {tool.isFree && (
          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-wide text-emerald-600 dark:text-emerald-400">
            Free
          </span>
        )}
      </div>
      <p className="relative mt-1.5 flex-1 text-[13px] leading-relaxed text-muted-foreground">{tool.desc}</p>

      <div className="relative mt-5 flex items-center justify-between border-t border-border/60 pt-3.5">
        <span className="font-mono text-[11px] text-muted-foreground">{costLabel(tool)}</span>
        <span className="inline-flex items-center gap-0.5 text-[13px] font-medium text-foreground/80 transition-colors group-hover:text-foreground">
          Open
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-px" />
        </span>
      </div>
    </Link>
  )
}

/** Fills the gap after the seven writing tools with a nudge towards PlagiaAI. */
function AskTile() {
  return (
    <Link
      href="/"
      className="group relative flex h-full min-h-[220px] flex-col justify-between overflow-hidden rounded-2xl border border-dashed border-brand/30 bg-brand/[0.04] p-5 transition-colors hover:border-brand/50 hover:bg-brand/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand/25 bg-brand/10">
        <Sparkles className="h-[18px] w-[18px] text-brand" />
      </span>
      <div>
        <h3 className="text-[15px] font-semibold tracking-tight">
          Something else? <span className="font-accent text-[17px] font-normal italic">Describe it.</span>
        </h3>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          Tell PlagiaAI what you need done and it will pick — and chain — the right tools.
        </p>
        <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-brand-muted">
          Ask PlagiaAI
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-px group-hover:translate-x-px" />
        </span>
      </div>
    </Link>
  )
}
