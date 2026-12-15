"use client"

import { useRef } from "react"

import { cn } from "@/lib/utils"

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  /** Shown as a tooltip and to screen readers. */
  hint?: string
  disabled?: boolean
}

interface SegmentedProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: SegmentedOption<T>[]
  label: string
  /** Visually hide the label (it stays for screen readers). */
  hideLabel?: boolean
  size?: "sm" | "md"
  className?: string
}

/**
 * A compact radio group that looks like a segmented control. Arrow keys move
 * the selection, matching native radio behaviour.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  hideLabel = false,
  size = "md",
  className,
}: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const enabled = options.filter((o) => !o.disabled)

  const move = (dir: 1 | -1) => {
    const idx = enabled.findIndex((o) => o.value === value)
    const next = enabled[(idx + dir + enabled.length) % enabled.length]
    if (!next) return
    onChange(next.value)
    refs.current[options.indexOf(next)]?.focus()
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className={cn("text-xs font-medium text-muted-foreground", hideLabel && "sr-only")}>{label}</div>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            e.preventDefault()
            move(1)
          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault()
            move(-1)
          }
        }}
      >
        {options.map((o, i) => {
          const active = o.value === value
          return (
            <button
              key={o.value}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              disabled={o.disabled}
              title={o.hint}
              onClick={() => onChange(o.value)}
              className={cn(
                "rounded-md font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
                size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
                active
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
