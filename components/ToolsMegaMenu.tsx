"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, ChevronRight, LayoutGrid, Lock, Search, Sparkles, X } from "lucide-react"

import { ALL_TOOLS, TOOL_CATEGORIES, type CatalogTool, type ToolCategoryKey } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

const FOOTNOTES: Record<ToolCategoryKey, string> = {
  writing: "Writing tools use text tokens and refund automatically if a run fails.",
  study: "Citation Generator and GPA Calculator are free. The AI study tools use text tokens.",
  convert: "Every converter is free and runs in your browser. Files never leave your device.",
  visual: "Image & visual tools use image tokens.",
  voice: "Text to Speech is free. Transcription uses text tokens by audio length.",
}

export function matchesTool(tool: CatalogTool, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const hay = [tool.name, tool.short, tool.desc, ...(tool.keywords ?? [])].join(" ").toLowerCase()
  return q.split(/\s+/).every((part) => hay.includes(part))
}

function ToolBadges({ tool }: { tool: CatalogTool }) {
  return (
    <>
      {tool.isNew ? (
        <span className="shrink-0 rounded-full bg-sky-500/15 px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider text-sky-600 dark:text-sky-400">
          New
        </span>
      ) : null}
      {tool.isFree ? (
        <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider text-emerald-600 dark:text-emerald-400">
          Free
        </span>
      ) : null}
    </>
  )
}

function ToolLink({ tool, active, onNavigate }: { tool: CatalogTool; active: boolean; onNavigate: () => void }) {
  return (
    <Link
      href={tool.href}
      onClick={onNavigate}
      className={cn(
        "group flex items-start gap-3 rounded-lg px-2.5 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        active ? "bg-accent" : "hover:bg-accent/70",
      )}
    >
      <span
        className={cn(
          "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 transition-transform motion-safe:group-hover:scale-105",
          tool.bgColor,
        )}
      >
        <tool.icon className={cn("h-4 w-4", tool.color)} />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13.5px] font-medium leading-5">{tool.name}</span>
          <ToolBadges tool={tool} />
        </span>
        <span className="line-clamp-1 text-[12px] leading-4 text-muted-foreground">{tool.desc}</span>
      </span>
    </Link>
  )
}

/**
 * Desktop tools menu: a category rail on the left, that category's tools on
 * the right, and a search box that filters across every tool. Scales to any
 * number of categories without becoming a wall of links.
 */
export function ToolsMegaMenu({ pathname, onNavigate }: { pathname: string; onNavigate: () => void }) {
  const current = TOOL_CATEGORIES.find((c) => c.tools.some((t) => t.href === pathname))?.key
  const [selected, setSelected] = useState<ToolCategoryKey>(current ?? "writing")
  const [query, setQuery] = useState("")
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const category = TOOL_CATEGORIES.find((c) => c.key === selected) ?? TOOL_CATEGORIES[0]
  const results = useMemo(() => (query.trim() ? ALL_TOOLS.filter((t) => matchesTool(t, query)) : []), [query])

  // Hover switches category after a short pause so moving the pointer
  // diagonally to a tool doesn't flip categories on the way.
  const hoverSelect = (key: ToolCategoryKey) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => setSelected(key), 90)
  }
  const cancelHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[250px_minmax(0,1fr)] gap-6 px-6 py-5">
      {/* Category rail */}
      <div className="flex flex-col">
        <div role="tablist" aria-orientation="vertical" aria-label="Tool categories" className="space-y-0.5">
          {TOOL_CATEGORIES.map((c) => {
            const on = !query && c.key === selected
            return (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="tools-menu-panel"
                onClick={() => {
                  setQuery("")
                  setSelected(c.key)
                }}
                onMouseEnter={() => !query && hoverSelect(c.key)}
                onMouseLeave={cancelHover}
                onFocus={() => !query && setSelected(c.key)}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  on ? "bg-accent" : "hover:bg-accent/60",
                )}
              >
                <c.icon className={cn("h-4 w-4 shrink-0", c.color)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium leading-5">{c.label}</span>
                </span>
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{c.tools.length}</span>
                <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-opacity", on ? "opacity-100" : "opacity-0")} />
              </button>
            )
          })}
        </div>

        <Link
          href="/"
          onClick={onNavigate}
          className="group mt-4 flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3.5 transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold tracking-tight">PlagiaAI</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
              Describe the job in plain words and it runs the right tool.
            </span>
            <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-foreground">
              Open the chat
              <ArrowRight className="h-3 w-3 transition-transform motion-safe:group-hover:translate-x-0.5" />
            </span>
          </span>
        </Link>
      </div>

      {/* Tools */}
      <div id="tools-menu-panel" role="tabpanel" className="flex min-w-0 flex-col">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            {query ? (
              <p className="text-[13.5px] font-medium">
                {results.length} result{results.length === 1 ? "" : "s"} for &ldquo;{query.trim()}&rdquo;
              </p>
            ) : (
              <p className="truncate text-[13.5px]">
                <span className="font-medium">{category.label}</span>
                <span className="text-muted-foreground"> · {category.blurb}</span>
              </p>
            )}
          </div>
          <label className="relative block w-56 shrink-0">
            <span className="sr-only">Find a tool</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  e.stopPropagation()
                  setQuery("")
                }
              }}
              placeholder="Find a tool, e.g. pdf to word"
              className="h-8 w-full rounded-lg border border-border bg-background pl-8 pr-7 text-[12.5px] placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring/40"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </label>
        </div>

        <div className="mt-3 grid min-h-[264px] content-start grid-cols-2 gap-x-3 gap-y-0.5">
          {(query ? results : category.tools).map((tool) => (
            <ToolLink key={tool.slug} tool={tool} active={pathname === tool.href} onNavigate={onNavigate} />
          ))}
          {query && !results.length ? (
            <p className="col-span-2 py-10 text-center text-sm text-muted-foreground">
              No tool matches that.{" "}
              <Link href="/all-tools" onClick={onNavigate} className="text-foreground underline underline-offset-4">
                Browse all tools
              </Link>
            </p>
          ) : null}
        </div>

        <div className="mt-auto flex items-center justify-between gap-4 border-t border-border/60 pt-3 text-[12.5px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-2">
            {!query && selected === "convert" ? <Lock className="h-3.5 w-3.5 shrink-0" /> : null}
            <span className="truncate">{query ? "Search covers every tool and common conversions." : FOOTNOTES[selected]}</span>
          </span>
          <Link
            href="/all-tools"
            onClick={onNavigate}
            className="group inline-flex shrink-0 items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            All {ALL_TOOLS.length} tools
            <ChevronRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </div>
  )
}
