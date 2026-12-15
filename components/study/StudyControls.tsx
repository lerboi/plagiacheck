"use client"

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, type ReactNode, type TextareaHTMLAttributes } from "react"
import Link from "next/link"
import type { User } from "@supabase/auth-helpers-nextjs"
import { AlertCircle, ArrowRight, Loader2, X } from "lucide-react"

import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import type { StudyError } from "@/lib/study/use-study-runner"
import { cn } from "@/lib/utils"

// ---------------------------------------------------------------------------
// Source text box
// ---------------------------------------------------------------------------

interface SourceTextProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
  maxLength: number
  /** Tailwind min-height class for the textarea. */
  heightClass?: string
  optional?: boolean
  footer?: ReactNode
  disabled?: boolean
}

/** Card-style textarea with Import (.pdf/.docx/.txt), Clear and a live character count. */
export function SourceText({
  id,
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  heightClass = "min-h-[280px]",
  optional,
  footer,
  disabled,
}: SourceTextProps) {
  const words = value.trim() ? value.trim().split(/\s+/).length : 0
  const over = value.length > maxLength
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card focus-within:border-foreground/25">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-1.5">
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
          {label}
          {optional ? <span className="font-normal"> (optional)</span> : null}
        </label>
        <div className="flex items-center gap-0.5">
          <ImportTextButton onText={(text) => onChange(text)} disabled={disabled} />
          {value ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => onChange("")}
              disabled={disabled}
            >
              <X className="mr-1 h-3 w-3" />
              Clear
            </Button>
          ) : null}
        </div>
      </div>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={over || undefined}
        aria-describedby={`${id}-count`}
        className={cn(
          "block w-full resize-y bg-transparent px-3.5 py-3 text-base leading-relaxed placeholder:text-muted-foreground/70 focus-visible:outline-none disabled:opacity-60 md:text-sm",
          heightClass,
        )}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3.5 py-2 text-[11px] text-muted-foreground">
        <span>{footer}</span>
        <span id={`${id}-count`} className={cn("tabular-nums", over && "font-medium text-destructive")}>
          {words.toLocaleString()} words · {value.length.toLocaleString()} / {maxLength.toLocaleString()} characters
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Run button with cost
// ---------------------------------------------------------------------------

interface RunButtonProps {
  label: string
  runningLabel: string
  onRun: () => void
  running: boolean
  cost: number
  user: User | null
  remainingWords: number
  /** When set, the button is disabled and this explains why. */
  blockedReason?: string | null
  /** Shown under the button while running. */
  waitHint?: string
  className?: string
}

export function RunButton({
  label,
  runningLabel,
  onRun,
  running,
  cost,
  user,
  remainingWords,
  blockedReason,
  waitHint = "This usually takes 10 to 30 seconds.",
  className,
}: RunButtonProps) {
  const low = !!user && remainingWords > 0 && remainingWords < cost
  return (
    <div className={cn("space-y-2", className)}>
      <Button className="h-11 w-full" onClick={onRun} disabled={running || !!blockedReason}>
        {running ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            {runningLabel}
          </>
        ) : (
          <>
            {label}
            <ArrowRight className="ml-2 h-4 w-4" />
          </>
        )}
      </Button>
      <p className="text-center text-[11px] text-muted-foreground" aria-live="polite">
        {running ? (
          waitHint
        ) : blockedReason ? (
          blockedReason
        ) : (
          <>
            Costs ~{cost.toLocaleString()} text tokens
            {user ? <> · you have {remainingWords.toLocaleString()}</> : null}
          </>
        )}
      </p>
      {low && !blockedReason ? (
        <p className="text-center text-[11px] text-amber-600 dark:text-amber-400">
          Not enough tokens for this run.{" "}
          <Link href="/pricing" className="font-medium underline underline-offset-2">
            Get more
          </Link>
        </p>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sign-in prompt and errors
// ---------------------------------------------------------------------------

export function StudyNotices({
  needsSignIn,
  user,
  signInHref,
  error,
  onDismiss,
}: {
  needsSignIn: boolean
  user: User | null
  signInHref: string
  error: StudyError | null
  onDismiss: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const showSignIn = needsSignIn && !user
  // The run button can be far from the notice on small screens; bring it into view.
  useEffect(() => {
    if (showSignIn || error) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [showSignIn, error])
  if (!showSignIn && !error) return null
  return (
    <div ref={ref} className="scroll-mt-24 space-y-3">
      {showSignIn ? <ToolSignInPrompt href={signInHref} /> : null}
      {error ? (
        <div
          role="alert"
          className={cn(
            "flex items-start gap-3 rounded-xl border p-3.5 text-sm",
            error.kind === "tokens"
              ? "border-amber-500/30 bg-amber-500/5"
              : "border-destructive/30 bg-destructive/5",
          )}
        >
          <AlertCircle
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              error.kind === "tokens" ? "text-amber-600 dark:text-amber-400" : "text-destructive",
            )}
          />
          <div className="min-w-0 flex-1">
            <p>{error.message}</p>
            {error.kind === "tokens" ? (
              <p className="mt-1 text-muted-foreground">
                <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">
                  Top up your tokens
                </Link>{" "}
                to keep going. Shorter text costs less.
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-md p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Auto-growing textarea for inline editing
// ---------------------------------------------------------------------------

export const AutoTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function AutoTextarea({ className, value, onChange, ...props }, ref) {
    const inner = useRef<HTMLTextAreaElement>(null)
    useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement)
    const fit = useCallback(() => {
      const el = inner.current
      if (!el) return
      el.style.height = "auto"
      el.style.height = `${el.scrollHeight}px`
    }, [])
    useEffect(fit, [value, fit])
    return (
      <textarea
        ref={inner}
        rows={1}
        value={value}
        onChange={(e) => {
          onChange?.(e)
          fit()
        }}
        className={cn(
          "block w-full resize-none overflow-hidden rounded-md border border-transparent bg-transparent px-2 py-1 text-sm leading-relaxed transition-colors hover:border-border focus:border-ring focus:outline-none",
          className,
        )}
        {...props}
      />
    )
  },
)

// ---------------------------------------------------------------------------
// Small option chip (multi-select toggle)
// ---------------------------------------------------------------------------

export function ToggleChip({
  pressed,
  onClick,
  children,
  disabled,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        pressed
          ? "border-foreground/30 bg-foreground/5 text-foreground"
          : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
      )}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Labelled slider
// ---------------------------------------------------------------------------

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v: number) => String(v),
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  format?: (value: number) => string
  disabled?: boolean
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="font-mono tabular-nums">{format(value)}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(v[0])}
        aria-label={label}
        disabled={disabled}
      />
    </div>
  )
}
