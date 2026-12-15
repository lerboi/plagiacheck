"use client"

import { useEffect, useRef, useState } from "react"
import { Download, Printer, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Number field: decimal keyboard on phones, digits/one separator only, optional suffix such as "%". */
export function NumInput({
  value,
  onChange,
  suffix,
  className,
  inputClassName,
  ...rest
}: Omit<React.ComponentProps<typeof Input>, "onChange" | "value"> & {
  value: string
  onChange: (v: string) => void
  suffix?: string
  inputClassName?: string
}) {
  return (
    <div className={cn("relative", className)}>
      <Input
        {...rest}
        value={value}
        inputMode="decimal"
        autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, "").slice(0, 10))}
        className={cn("tabular-nums", suffix && "pr-7", inputClassName)}
      />
      {suffix ? (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground" aria-hidden="true">
          {suffix}
        </span>
      ) : null}
    </div>
  )
}

export function LabeledNum({
  id,
  label,
  hint,
  value,
  onChange,
  suffix,
  placeholder,
}: {
  id: string
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
  suffix?: string
  placeholder?: string
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <NumInput id={id} value={value} onChange={onChange} suffix={suffix} placeholder={placeholder} aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint ? (
        <p id={`${id}-hint`} className="text-[11px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/** The big number. */
export function ResultCard({
  label,
  value,
  unit,
  sub,
  badge,
  children,
  tone = "default",
}: {
  label: string
  value: string
  unit?: string
  sub?: React.ReactNode
  badge?: string
  children?: React.ReactNode
  tone?: "default" | "good" | "warn" | "bad"
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4" aria-live="polite">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn(
            "text-4xl font-semibold tabular-nums tracking-[-0.03em]",
            tone === "good" && "text-emerald-600 dark:text-emerald-400",
            tone === "warn" && "text-amber-600 dark:text-amber-400",
            tone === "bad" && "text-destructive",
          )}
        >
          {value}
        </span>
        {unit ? <span className="text-sm text-muted-foreground">{unit}</span> : null}
        {badge ? <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium">{badge}</span> : null}
      </div>
      {sub ? <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{sub}</div> : null}
      {children}
    </div>
  )
}

export function ToolActions({ onCsv, onReset, className }: { onCsv?: () => void; onReset: () => void; className?: string }) {
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(false), 3000)
    return () => clearTimeout(t)
  }, [confirm])
  return (
    <div className={cn("flex flex-wrap gap-1 print:hidden", className)}>
      {onCsv ? (
        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onCsv}>
          <Download className="mr-1 h-3.5 w-3.5" />
          Export .csv
        </Button>
      ) : null}
      <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => window.print()}>
        <Printer className="mr-1 h-3.5 w-3.5" />
        Print
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={cn("h-8 text-xs", confirm && "text-destructive")}
        onClick={() => {
          if (confirm) {
            onReset()
            setConfirm(false)
          } else setConfirm(true)
        }}
      >
        <RotateCcw className="mr-1 h-3.5 w-3.5" />
        {confirm ? "Click again to clear" : "Reset"}
      </Button>
    </div>
  )
}

/**
 * Focus the first field of a row after it's added. Rows mark their first
 * field with data-first and the row element with data-row-id.
 */
export function useFocusRow() {
  const [target, setTarget] = useState<string | null>(null)
  const scope = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!target) return
    scope.current?.querySelector<HTMLElement>(`[data-row-id="${target}"] [data-first]`)?.focus()
    setTarget(null)
  }, [target])
  return { scope, focusRow: setTarget }
}

/** Enter in a row field adds a new row after it (call from onKeyDown on the row). */
export function enterAdds(e: React.KeyboardEvent, add: () => void) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return
  const t = e.target as HTMLElement
  if (t.tagName === "INPUT" || t.tagName === "SELECT") {
    e.preventDefault()
    add()
  }
}

export const nativeSelect =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
