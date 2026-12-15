"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { ShieldCheck, Upload, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface UploadDropzoneProps {
  accept: string
  onFiles: (files: File[]) => void
  title: string
  hint?: string
  /** Line under the box, e.g. how the files are handled. */
  note?: string
  icon?: LucideIcon
  acceptPaste?: boolean
  disabled?: boolean
  hue?: number
  className?: string
}

/**
 * Large drop / browse / paste area for tools that send files to the server.
 * Same feel as the converters' dropzone, with an honest note about uploads.
 */
export function UploadDropzone({
  accept,
  onFiles,
  title,
  hint,
  note,
  icon: Icon = Upload,
  acceptPaste = false,
  disabled = false,
  hue = 217,
  className,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)
  const id = useId()

  const deliver = useCallback(
    (list: FileList | File[] | null) => {
      if (!list || disabled) return
      const files = Array.from(list)
      if (files.length) onFiles(files)
    },
    [disabled, onFiles],
  )

  useEffect(() => {
    if (!acceptPaste || disabled) return
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length) {
        e.preventDefault()
        deliver(files)
      }
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [acceptPaste, deliver, disabled])

  return (
    <div
      className={cn("relative", className)}
      onDragEnter={(e) => {
        e.preventDefault()
        depth.current++
        if (!disabled) setDragging(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = disabled ? "none" : "copy"
      }}
      onDragLeave={(e) => {
        e.preventDefault()
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        depth.current = 0
        setDragging(false)
        deliver(e.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        className="sr-only"
        tabIndex={-1}
        disabled={disabled}
        onChange={(e) => {
          deliver(e.target.files)
          e.target.value = ""
        }}
      />
      <button
        type="button"
        onClick={() => !disabled && inputRef.current?.click()}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(
          "group relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-card/40 px-6 py-14 text-center transition-all sm:py-20",
          "hover:border-foreground/25 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          dragging && "scale-[1.005] border-solid border-foreground/40 bg-card",
        )}
      >
        <span
          aria-hidden="true"
          className={cn("pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300", dragging && "opacity-100")}
          style={{ background: `radial-gradient(60% 70% at 50% 40%, hsl(${hue} 90% 60% / 0.10), transparent 70%)` }}
        />
        <span
          className={cn(
            "relative mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-background shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5",
            dragging && "-translate-y-1",
          )}
        >
          <Icon className="h-6 w-6 text-foreground/80" strokeWidth={1.6} />
        </span>
        <span className="relative text-lg font-medium tracking-tight sm:text-xl">{dragging ? "Drop to add" : title}</span>
        <span className="relative mt-1.5 text-sm text-muted-foreground">
          or <span className="text-foreground underline decoration-border underline-offset-4 group-hover:decoration-foreground">browse files</span>
          {acceptPaste ? <span className="hidden sm:inline">, or paste with Ctrl+V</span> : null}
        </span>
        {hint ? (
          <span id={`${id}-hint`} className="relative mt-4 text-xs text-muted-foreground/80">
            {hint}
          </span>
        ) : null}
      </button>
      {note ? (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          {note}
        </p>
      ) : null}
    </div>
  )
}
