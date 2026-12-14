"use client"
import Link from "next/link"
import { ArrowRight, LogIn } from "lucide-react"

interface ToolSignInPromptProps {
  /** Optional href — defaults to /signin. Pass ?next= to return after auth. */
  href?: string
}

export function ToolSignInPrompt({ href = "/signin" }: ToolSignInPromptProps) {
  return (
    <div
      role="status"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          <LogIn className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Sign in to use this tool</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            New here? You get 1,000 free tokens, and your text will be here when you get back.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          href="/signin?tab=register"
          className="inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
        >
          Create account
        </Link>
        <Link
          href={href}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
        >
          Sign in
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )
}
