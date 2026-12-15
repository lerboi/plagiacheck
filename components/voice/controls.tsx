"use client"

import { useId, useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react"
import Link from "next/link"
import { AlertCircle, Coins, LogIn, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { ApiErrorKind } from "@/lib/voice/api"
import { AUTO_LANGUAGE, VOICE_LANGUAGES } from "@/lib/voice/languages"
import { cn } from "@/lib/utils"

/** On/off switch with a text label, matching the converters' toggles. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
  className,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <label htmlFor={id} className={cn("min-w-0 text-sm", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
        <span className="block">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{hint}</span> : null}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          checked ? "border-transparent bg-foreground" : "border-border bg-muted",
        )}
      >
        <span
          className={cn(
            "inline-block h-3.5 w-3.5 rounded-full bg-background shadow transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-[3px]",
          )}
        />
      </button>
    </div>
  )
}

/** A labelled native range input: keyboard and screen-reader friendly out of the box. */
export function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  marks,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  format: (value: number) => string
  marks?: [string, string, string]
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium text-muted-foreground">
          {label}
        </label>
        <span className="font-mono tabular-nums">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={format(value)}
        className="h-5 w-full cursor-pointer accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
      />
      {marks ? (
        <div className="flex justify-between text-[10px] text-muted-foreground" aria-hidden="true">
          <span>{marks[0]}</span>
          <span>{marks[1]}</span>
          <span>{marks[2]}</span>
        </div>
      ) : null}
    </div>
  )
}

/** Select for the spoken language (with "Detect automatically") or an output language. */
export function LanguageSelect({
  label,
  value,
  onChange,
  autoLabel = "Detect automatically",
  includeAuto = true,
  disabled,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoLabel?: string
  includeAuto?: boolean
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="h-9 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {includeAuto ? <SelectItem value={AUTO_LANGUAGE}>{autoLabel}</SelectItem> : null}
          {VOICE_LANGUAGES.map((l) => (
            <SelectItem key={l.code} value={l.code}>
              {l.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Generic labelled select for small option lists. */
export function OptionSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  disabled?: boolean
}) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Select value={value} onValueChange={(v) => onChange(v as T)} disabled={disabled}>
        <SelectTrigger id={id} className="h-9 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/**
 * What went wrong with a paid run and what to do about it: sign in, get
 * more tokens, or try again.
 */
export function ApiErrorNotice({
  message,
  kind,
  signInHref,
  onRetry,
  retryLabel = "Try again",
  className,
}: {
  message: string
  kind: ApiErrorKind
  signInHref: string
  onRetry?: () => void
  retryLabel?: string
  className?: string
}) {
  const tokens = kind === "tokens"
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-3.5 text-sm sm:flex-row sm:items-center sm:justify-between",
        tokens ? "border-amber-500/30 bg-amber-500/5" : "border-destructive/30 bg-destructive/5",
        className,
      )}
    >
      <p className="flex min-w-0 items-start gap-2">
        {tokens ? (
          <Coins className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        )}
        <span>{message}</span>
      </p>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {kind === "auth" ? (
          <Button asChild size="sm" className="h-8">
            <Link href={signInHref}>
              <LogIn className="mr-1.5 h-3.5 w-3.5" />
              Sign in
            </Link>
          </Button>
        ) : null}
        {tokens ? (
          <Button asChild size="sm" className="h-8">
            <Link href="/pricing">Get more tokens</Link>
          </Button>
        ) : null}
        {onRetry && kind !== "auth" && kind !== "invalid" ? (
          <Button size="sm" variant="outline" className="h-8" onClick={onRetry}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            {retryLabel}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/** A textarea that grows with its content (for transcript paragraphs and essays). */
export function AutoTextarea({ value, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = "auto"
      el.style.height = `${el.scrollHeight}px`
    }
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [value])
  return <textarea ref={ref} value={value} rows={1} className={cn("block w-full resize-none overflow-hidden", className)} {...props} />
}

/** Small "N tokens" pill used next to paid actions. */
export function CostNote({ tokens, balance, signedIn, className }: { tokens: number; balance: number; signedIn: boolean; className?: string }) {
  const short = signedIn && balance < tokens
  return (
    <p className={cn("text-[11px] text-muted-foreground", className)}>
      Costs <span className="font-medium text-foreground tabular-nums">{tokens.toLocaleString()}</span> text token{tokens === 1 ? "" : "s"}
      {signedIn ? (
        <>
          {" · "}
          {short ? (
            <span className="text-amber-600 dark:text-amber-400">
              you have {balance.toLocaleString()}.{" "}
              <Link href="/pricing" className="underline underline-offset-2">
                Get more
              </Link>
            </span>
          ) : (
            <>you have {balance.toLocaleString()}</>
          )}
        </>
      ) : null}
    </p>
  )
}
