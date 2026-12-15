"use client"

import { useId, useState } from "react"
import { Loader2, LockOpen } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Compact password form for one file in a list of PDFs. */
export function InlineUnlock({
  fileName,
  incorrect,
  busy,
  onSubmit,
  className,
}: {
  fileName: string
  incorrect?: boolean
  busy?: boolean
  onSubmit: (password: string) => void
  className?: string
}) {
  const [value, setValue] = useState("")
  const id = useId()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (value) onSubmit(value)
      }}
      className={cn("space-y-1.5", className)}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="PDF password"
          aria-label={`Password for ${fileName}`}
          aria-invalid={incorrect || undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          className={cn("h-8 w-full max-w-[220px] text-sm", incorrect && "border-destructive")}
        />
        <Button type="submit" size="sm" className="h-8" disabled={!value || busy}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <LockOpen className="mr-1.5 h-3.5 w-3.5" />}
          Unlock
        </Button>
      </div>
      <p id={`${id}-hint`} className={cn("text-[11px]", incorrect ? "text-destructive" : "text-muted-foreground")}>
        {incorrect ? "That password didn't work. Try again." : "This file needs a password. It's only used in your browser."}
      </p>
    </form>
  )
}
