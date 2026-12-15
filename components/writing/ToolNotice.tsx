"use client"

import Link from "next/link"
import { AlertCircle, Coins, RotateCcw } from "lucide-react"

import { ToolSignInPrompt } from "@/components/tool-signin-prompt"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { ToolFailure } from "./use-writing-tool"

interface ToolNoticeProps {
  failure: ToolFailure | null
  /** Where to come back to after signing in, e.g. "/summarizer". */
  path: string
  onRetry?: () => void
  onDismiss?: () => void
  className?: string
}

/** One place for the sign-in, out-of-tokens, retry and bad-input states. */
export function ToolNotice({ failure, path, onRetry, onDismiss, className }: ToolNoticeProps) {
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
          <p className="font-medium">{tokens ? "Not enough tokens" : failure.kind === "input" ? "Check your text" : "That didn't work"}</p>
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
            <Link href="/pricing">Get more tokens</Link>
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
