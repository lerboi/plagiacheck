"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface PdfPasswordPromptProps {
  fileName: string
  incorrect?: boolean
  busy?: boolean
  onSubmit: (password: string) => void
  onCancel: () => void
}

/** Inline card asking for a PDF's open password. */
export function PdfPasswordPrompt({ fileName, incorrect, busy, onSubmit, onCancel }: PdfPasswordPromptProps) {
  const [value, setValue] = useState("")
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (value) onSubmit(value)
      }}
      className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center"
    >
      <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-background">
        <KeyRound className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
      </span>
      <h2 className="mt-4 text-base font-medium">This PDF is password protected</h2>
      <p className="mt-1 truncate text-sm text-muted-foreground" title={fileName}>
        {fileName}
      </p>
      <div className="mt-5 space-y-2 text-left">
        <Input
          type="password"
          autoFocus
          autoComplete="off"
          placeholder="Enter the PDF password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={incorrect || undefined}
          aria-describedby={incorrect ? "pdf-pw-error" : undefined}
        />
        {incorrect ? (
          <p id="pdf-pw-error" className="text-xs text-destructive">
            That password didn&apos;t work. Try again.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">The password is only used in your browser to open the file.</p>
        )}
      </div>
      <div className="mt-5 flex justify-center gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!value || busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Unlock
        </Button>
      </div>
    </form>
  )
}
