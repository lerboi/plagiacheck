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

      <main className="relative flex flex-1 items-center justify-center px-4 py-20">
        <div className="w-full max-w-md text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-red-500" />
          <h1 className="mt-6 text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[44px]">
            Something went wrong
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
