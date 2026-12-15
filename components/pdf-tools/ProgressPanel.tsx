"use client"

import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"

/** The "working on page 3 of 12" card shown while a PDF tool runs. */
export function ProgressPanel({ label, done, total, onCancel }: { label: string; done: number; total: number; onCancel?: () => void }) {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card/40 p-4 sm:p-5" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          <span className="truncate">{label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{pct}%</span>
          {onCancel ? (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
        </span>
      </div>
      <Progress value={pct} className="h-1.5" aria-label="Progress" />
    </div>
  )
}
