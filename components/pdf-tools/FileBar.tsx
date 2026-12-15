"use client"

import { FileText, Lock, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/files/format"

/** Name, size and page count of the open PDF, with a button to close it. */
export function FileBar({
  file,
  pages,
  locked,
  onClose,
  disabled,
}: {
  file: File
  pages: number
  /** The file needed a password (or has edit restrictions). */
  locked?: boolean
  onClose: () => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card/40 p-3">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
        <FileText className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={file.name}>
          {file.name}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span>
            {pages} page{pages === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes(file.size)}</span>
          {locked ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" />
                Protected
              </span>
            </>
          ) : null}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-muted-foreground"
        onClick={onClose}
        disabled={disabled}
        aria-label="Close this PDF"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}
