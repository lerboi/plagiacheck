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
      className="relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-brand/25 bg-brand/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-10 -top-16 h-40 w-40 rounded-full opacity-60 blur-2xl"
        style={{ background: "radial-gradient(closest-side, hsl(var(--brand) / 0.35), transparent)" }}
      />
      <div className="relative flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-brand-glow">
          <LogIn className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Sign in to use this tool</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            New here? You get 1,000 free tokens — and your text will be here when you get back.
          </p>
        </div>
      </div>
      <div className="relative flex shrink-0 items-center gap-2">
        <Link
          href="/signin?tab=register"
          className="inline-flex h-9 items-center justify-center rounded-full px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
        >
          Create account
        </Link>
        <Link
          href={href}
          className="group inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/90"
        >
          Sign in
          <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  )
}
