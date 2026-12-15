"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { Lock, Plus, Upload, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface FileDropzoneProps {
  accept: string
  multiple?: boolean
  onFiles: (files: File[]) => void
  /** Big headline, e.g. "Drop images here". */
  title: string
  /** Formats / limits line under the title. */
  hint?: string
  icon?: LucideIcon
  /** Compact single-row variant shown once files are loaded ("Add more"). */
  compact?: boolean
  /** Accept images pasted with Ctrl/Cmd+V anywhere on the page. */
  acceptPaste?: boolean
  disabled?: boolean
  /** Hue for the accent glow while dragging. */
  hue?: number
  /**
   * Line under the drop area. Defaults to the in-browser privacy note; pass
   * your own for tools that upload, or null to hide it.
   */
  note?: string | null
  className?: string
}

/** True when a file matches an `accept` string (".pdf,image/*"). */
export function matchesAccept(file: File, accept: string): boolean {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = (file.type || "").toLowerCase()
  return accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith(".")) return name.endsWith(rule)
      if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
      return type === rule
    })
}

/**
 * Drag-and-drop file picker used by every converter. Click, keyboard,
 * drop and (optionally) paste all land in `onFiles`.
 */
export function FileDropzone({
  accept,
  multiple = false,
  onFiles,
  title,
  hint,
  icon: Icon = Upload,
  compact = false,
  acceptPaste = false,
  disabled = false,
  hue = 217,
  note = "Converted in your browser. Files never leave your device.",
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)
  const id = useId()

  const deliver = useCallback(
    (list: FileList | File[] | null) => {
      if (!list || disabled) return
      const files = Array.from(list)
      if (!files.length) return
      onFiles(multiple ? files : files.slice(0, 1))
    },
    [disabled, multiple, onFiles],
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

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const dragProps = {
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault()
      depth.current++
      if (!disabled) setDragging(true)
    },
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      e.dataTransfer.dropEffect = disabled ? "none" : "copy"
    },
    onDragLeave: (e: React.DragEvent) => {
      e.preventDefault()
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setDragging(false)
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setDragging(false)
      deliver(e.dataTransfer.files)
    },
  }

  const input = (
    <input
      ref={inputRef}
      id={id}
      type="file"
      accept={accept}
      multiple={multiple}
      className="sr-only"
      tabIndex={-1}
      disabled={disabled}
      onChange={(e) => {
        deliver(e.target.files)
        e.target.value = ""
      }}
    />
  )

  if (compact) {
    return (
      <div {...dragProps} className={cn("relative", className)}>
        {input}
        <button
          type="button"
          onClick={open}
          disabled={disabled}
          className={cn(
            "flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground transition-colors",
            "hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
            dragging && "border-foreground/40 bg-muted/50 text-foreground",
          )}
        >
          <Plus className="h-4 w-4" />
          {dragging ? "Drop to add" : multiple ? "Add more files" : "Choose a different file"}
        </button>
      </div>
    )
  }

  return (
    <div {...dragProps} className={cn("relative", className)}>
      {input}
      <button
        type="button"
        onClick={open}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        className={cn(
          "group relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-card/40 px-6 py-14 text-center transition-all sm:py-20",
          "hover:border-foreground/25 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          dragging && "scale-[1.005] border-solid border-foreground/40 bg-card",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300",
            (dragging || undefined) && "opacity-100",
          )}
          style={{ background: `radial-gradient(60% 70% at 50% 40%, hsl(${hue} 90% 60% / 0.10), transparent 70%)` }}
        />
        <span
          className={cn(
            "relative mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-background shadow-sm transition-transform duration-300",
            "group-hover:-translate-y-0.5",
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
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3 w-3" />
          {note}
        </p>
      ) : null}
    </div>
  )
}
