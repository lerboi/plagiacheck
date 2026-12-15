"use client"

import { useState } from "react"
import { ArrowDown, ArrowUp, Check, Copy, Pencil, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { runsToHtml, runsToText } from "@/lib/citations/text"
import type { FormattedEntry } from "@/lib/citations/format"
import type { Run } from "@/lib/citations/types"
import { cn } from "@/lib/utils"

import { copyRich } from "./clipboard"
import { REFERENCE_FONT, RunsText } from "./RunsText"

interface BibliographyListProps {
  entries: FormattedEntry[]
  numbered: boolean
  inTextLabel: string
  editingId?: string
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onMove?: (id: string, dir: -1 | 1) => void
  onCopied?: (ok: boolean) => void
}

/** The reference list: hanging indents, italics, and quiet per-entry actions. */
export function BibliographyList({ entries, numbered, inTextLabel, editingId, onEdit, onDelete, onMove, onCopied }: BibliographyListProps) {
  return (
    <ol className="space-y-1" style={REFERENCE_FONT}>
      {entries.map((e, i) => (
        <Entry
          key={e.id}
          entry={e}
          numbered={numbered}
          inTextLabel={inTextLabel}
          editing={editingId === e.id}
          first={i === 0}
          last={i === entries.length - 1}
          onEdit={onEdit}
          onDelete={onDelete}
          onMove={onMove}
          onCopied={onCopied}
        />
      ))}
    </ol>
  )
}

function Entry({
  entry,
  numbered,
  inTextLabel,
  editing,
  first,
  last,
  onEdit,
  onDelete,
  onMove,
  onCopied,
}: {
  entry: FormattedEntry
  numbered: boolean
  inTextLabel: string
  editing: boolean
  first: boolean
  last: boolean
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onMove?: (id: string, dir: -1 | 1) => void
  onCopied?: (ok: boolean) => void
}) {
  const [copied, setCopied] = useState<"entry" | "in" | "narr" | null>(null)
  const label = entry.text.slice(0, 60)

  const copy = async (what: "entry" | "in" | "narr", runs: Run[], prefix = "") => {
    const ok = await copyRich(prefix + runsToHtml(runs), prefix + runsToText(runs))
    onCopied?.(ok)
    if (ok) {
      setCopied(what)
      setTimeout(() => setCopied(null), 1400)
    }
  }

  return (
    <li
      className={cn(
        "group rounded-lg px-2 py-2.5 transition-colors sm:px-3",
        editing ? "bg-muted/60 ring-1 ring-border" : "hover:bg-muted/30 focus-within:bg-muted/30",
      )}
    >
      <div className="flex gap-2">
        {numbered ? (
          <span className="w-8 shrink-0 text-right text-[15px] tabular-nums text-muted-foreground">[{entry.number}]</span>
        ) : null}
        <p className={cn("min-w-0 flex-1 text-[15px] leading-relaxed [overflow-wrap:anywhere]", !numbered && "pl-8 -indent-8")}>
          <RunsText runs={entry.runs} />
        </p>
      </div>

      <div className={cn("mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-sans", numbered ? "pl-10" : "pl-8")}>
        <InTextChip
          label={inTextLabel}
          runs={entry.inText.parenthetical}
          copied={copied === "in"}
          onCopy={() => void copy("in", entry.inText.parenthetical)}
        />
        {entry.inText.narrative?.length ? (
          <InTextChip label="Narrative" runs={entry.inText.narrative} copied={copied === "narr"} onCopy={() => void copy("narr", entry.inText.narrative!)} />
        ) : null}

        <div className="ml-auto flex items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          {onMove ? (
            <>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" disabled={first} onClick={() => onMove(entry.id, -1)} aria-label={`Move up: ${label}`}>
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" disabled={last} onClick={() => onMove(entry.id, 1)} aria-label={`Move down: ${label}`}>
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => void copy("entry", entry.runs, numbered ? `[${entry.number}] ` : "")}
            aria-label={`Copy citation: ${label}`}
          >
            {copied === "entry" ? <Check className="mr-1 h-3 w-3 text-emerald-500" /> : <Copy className="mr-1 h-3 w-3" />}
            {copied === "entry" ? "Copied" : "Copy"}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => onEdit(entry.id)} aria-label={`Edit: ${label}`}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(entry.id)}
            aria-label={`Delete: ${label}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </li>
  )
}

function InTextChip({ label, runs, copied, onCopy }: { label: string; runs: Run[]; copied: boolean; onCopy: () => void }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border/70 px-1.5 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      title={`Copy ${label.toLowerCase()} citation`}
    >
      <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground/80">{copied ? "Copied" : label}</span>
      <span className="truncate text-foreground/90" style={REFERENCE_FONT}>
        <RunsText runs={runs} />
      </span>
      {copied ? <Check className="h-3 w-3 shrink-0 text-emerald-500" /> : <Copy className="h-3 w-3 shrink-0 opacity-60" />}
    </button>
  )
}
