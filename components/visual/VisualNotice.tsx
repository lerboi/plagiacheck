"use client"

import Link from "next/link"
import { AlertCircle, Coins, RotateCcw } from "lucide-react"

import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import type { VisualFailure } from "@/lib/visual/api"
import { cn } from "@/lib/utils"

interface VisualNoticeProps {
  failure: VisualFailure | null
  /** Page path to return to after signing in, e.g. "/chart-generator". */
  path: string
  onRetry?: () => void
  onDismiss?: () => void
  className?: string
}

const TITLES = {
  tokens: "Not enough image tokens",
  input: "Check your input",
  retry: "That didn't work",
} as const

/** Sign-in, out-of-tokens, bad-input and retry states for the visual tools. */
export function VisualNotice({ failure, path, onRetry, onDismiss, className }: VisualNoticeProps) {
  if (!failure) return null
  if (failure.kind === "signin") {
    return (
      <div className={className}>
        <ToolSignInPrompt href={`/signin?next=${encodeURIComponent(path)}`} />
      </div>
    )
  }
  const tokens = failure.kind === "tokens"
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 text-sm sm:flex-row sm:items-center sm:justify-between",
        tokens ? "border-amber-500/30 bg-amber-500/5" : "border-destructive/30 bg-destructive/5",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {tokens ? (
          <Coins className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        )}
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium">{TITLES[failure.kind]}</p>
          <p className="text-muted-foreground">{failure.message}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {onDismiss ? (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onDismiss}>
            Dismiss
          </Button>
        ) : null}
        {tokens ? (
          <Button asChild size="sm" className="h-8 text-xs">
            <Link href="/pricing">Get image tokens</Link>
          </Button>
        ) : failure.kind === "retry" && onRetry ? (
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={onRetry}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Try again
          </Button>
        ) : null}
      </div>
    </div>
  )
}

interface TokenCostProps {
  /** Image tokens this run will use. */
  cost: number
  balance: number
  balanceKnown: boolean
  signedIn: boolean
  /** Text before the cost, e.g. "1 token per image". */
  label?: string
  className?: string
}

/** "Uses 2 image tokens · 18 left", with a link to buy more when it's not enough. */
export function TokenCost({ cost, balance, balanceKnown, signedIn, label, className }: TokenCostProps) {
  const short = signedIn && balanceKnown && balance < cost
  return (
    <p className={cn("text-center text-[11px] text-muted-foreground", className)} aria-live="polite">
      {label ?? `Uses ${cost} image token${cost === 1 ? "" : "s"}`}
      {signedIn && balanceKnown ? (
        <>
          {" · "}
          <span className={cn("tabular-nums", short && "font-medium text-amber-600 dark:text-amber-400")}>
            {balance.toLocaleString()} left
          </span>
          {short ? (
            <>
              {" · "}
              <Link href="/pricing" className="font-medium text-foreground underline underline-offset-2">
                Get more
              </Link>
            </>
          ) : null}
        </>
      ) : null}
    </p>
  )
}
