"use client"

import { useId } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

interface PageSelectionBarProps {
  /** Text in the range box ("1-3, 8"). */
  rangeText: string
  /** Called on every edit; the parent parses and selects. */
  onRangeText: (text: string) => void
  invalid: boolean
  selectedCount: number
  total: number
  onAll: () => void
  onNone: () => void
  disabled?: boolean
  className?: string
}

/** Page-range box plus All / None, above a grid of page thumbnails. */
export function PageSelectionBar({
  rangeText,
  onRangeText,
  invalid,
  selectedCount,
  total,
  onAll,
  onNone,
  disabled,
  className,
}: PageSelectionBarProps) {
  const id = useId()
  return (
    <div className={cn("flex flex-wrap items-end gap-x-3 gap-y-2", className)}>
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
          Pages
        </label>
        <Input
          id={id}
          value={rangeText}
          onChange={(e) => onRangeText(e.target.value)}
          placeholder="e.g. 1-3, 8, 10-"
          className={cn("h-8 font-mono text-sm", invalid && "border-destructive focus-visible:ring-destructive")}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-hint`}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={onAll} disabled={disabled || selectedCount === total}>
          All
        </Button>
        <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={onNone} disabled={disabled || selectedCount === 0}>
          None
        </Button>
      </div>
      <p id={`${id}-hint`} className={cn("w-full text-[11px]", invalid ? "text-destructive" : "text-muted-foreground")}>
        {invalid
          ? `Use page numbers from 1 to ${total}, like 1-3, 8 or 10-.`
          : `${selectedCount} of ${total} page${total === 1 ? "" : "s"} selected. Click pages to pick them; Shift+click selects a run.`}
      </p>
    </div>
  )
}
