"use client"

import { useEffect } from "react"
import Link from "next/link"
import { AlertTriangle, RefreshCw, Home } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Nav } from "@/components/nav"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Surface to the console so it shows up in any future observability hook.
    console.error("Unhandled application error:", error)
  }, [error])

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background">
      <Nav />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-grid opacity-60 mask-radial" />
        <div
          className="absolute left-1/2 top-[-14rem] h-[30rem] w-[min(60rem,140vw)] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(closest-side, hsl(0 85% 60% / 0.22), transparent)" }}
        />
        <div className="absolute inset-0 bg-noise" />
      </div>

      <main className="relative flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/10">
            <AlertTriangle className="h-5 w-5 text-red-500" />
          </span>
          <h1 className="mt-6 text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[44px]">
            Something went <span className="font-accent font-normal italic">sideways.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
            An unexpected error occurred. You can try again, or head back to the home page.
          </p>
          {error?.digest && (
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 font-mono text-[11px] text-muted-foreground">
              Error ID <span className="text-foreground/80">{error.digest}</span>
            </p>
          )}
          <div className="mt-8 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Button onClick={() => reset()} className="h-11 rounded-full px-5">
              <RefreshCw className="mr-2 h-4 w-4" />
              Try again
            </Button>
            <Button variant="outline" asChild className="h-11 rounded-full px-5">
              <Link href="/">
                <Home className="mr-2 h-4 w-4" />
                Go home
              </Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
