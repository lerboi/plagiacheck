"use client"

import { useEffect, useState, type ElementType, type ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { countWords, MAX_INPUT_CHARS } from "@/lib/writing/text-stats"

/** A bordered panel with a header row (title + actions) and a body. */
export function Pane({
  title,
  actions,
  children,
  footer,
  className,
  bodyClassName,
}: {
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card", className)}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border px-3 py-1.5">
        <div className="min-w-0 text-[13px] font-medium">{title}</div>
        {actions ? <div className="flex flex-wrap items-center gap-1">{actions}</div> : null}
      </div>
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
      {footer ? <div className="border-t border-border px-3 py-2">{footer}</div> : null}
    </div>
  )
}

/** "Ctrl+Enter" or the Mac equivalent, decided after mount to keep SSR stable. */
export function ShortcutHint({ className }: { className?: string }) {
  const [mac, setMac] = useState(false)
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent))
  }, [])
  return (
    <kbd
      className={cn(
        "hidden rounded border border-border bg-muted/60 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground sm:inline-block",
        className,
      )}
    >
      {mac ? "⌘" : "Ctrl"}+Enter
    </kbd>
  )
}

interface InputStatsProps {
  text: string
  /** Token cost of the next run. */
  cost: number
  /** Signed-in balance, or null when signed out / unknown. */
  remaining: number | null
  className?: string
}

/** Words, characters against the 50,000 cap, and what the next run costs. */
export function InputStats({ text, cost, remaining, className }: InputStatsProps) {
  const over = text.length > MAX_INPUT_CHARS
  const short = remaining !== null && cost > remaining
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground", className)}>
      <span className="tabular-nums">{countWords(text).toLocaleString()} words</span>
      <span className={cn("tabular-nums", over && "font-medium text-destructive")}>
        {text.length.toLocaleString()} / {MAX_INPUT_CHARS.toLocaleString()} characters
      </span>
      {cost > 0 ? (
        <span className={cn("tabular-nums", short && "text-amber-600 dark:text-amber-400")}>
          {cost.toLocaleString()} token{cost === 1 ? "" : "s"}
          {short ? (
            <>
              {" "}
              (you have {remaining!.toLocaleString()},{" "}
              <Link href="/pricing" className="underline underline-offset-2">
                get more
              </Link>
              )
            </>
          ) : null}
        </span>
      ) : null}
      {over ? <span className="text-destructive">Shorten the text to run it.</span> : null}
    </div>
  )
}

interface RunButtonProps {
  label: string
  runningLabel: string
  running: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
}

export function RunButton({ label, runningLabel, running, disabled, onClick, className }: RunButtonProps) {
  return (
    <Button onClick={onClick} disabled={disabled || running} className={cn("h-9 gap-2 px-4", className)}>
      {running ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          {runningLabel}
        </>
      ) : (
        <>
          {label}
          <ArrowRight className="h-4 w-4" />
        </>
      )}
    </Button>
  )
}

/** Muted placeholder for an empty result pane. */
export function EmptyResult({ icon: Icon, children, busy }: { icon: ElementType; children: ReactNode; busy?: boolean }) {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 p-6 text-center" aria-busy={busy || undefined}>
      {busy ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : <Icon className="h-5 w-5 text-muted-foreground/50" />}
      <p className="max-w-xs text-xs text-muted-foreground">{children}</p>
    </div>
  )
}
