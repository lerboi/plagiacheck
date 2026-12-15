"use client"

import { useId, useRef, useState } from "react"
import { FileAudio, ShieldCheck } from "lucide-react"

import { AUDIO_ACCEPT } from "@/lib/voice/audio-prep"
import { cn } from "@/lib/utils"

/**
 * Drop zone for one audio or video file. Unlike the converters' dropzone,
 * it says plainly that audio is uploaded for transcription.
 */
export function AudioDropzone({
  onFile,
  disabled,
  hue = 239,
  hint = "MP3, M4A, WAV, WebM, OGG, FLAC, or MP4 and MOV video · up to 90 minutes",
}: {
  onFile: (file: File) => void
  disabled?: boolean
  hue?: number
  hint?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)
  const id = useId()

  const deliver = (files: FileList | null) => {
    const file = files?.[0]
    if (file && !disabled) onFile(file)
  }

  return (
    <div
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
        accept={AUDIO_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        disabled={disabled}
        aria-labelledby={`${id}-title`}
        onChange={(e) => {
          deliver(e.target.files)
          e.target.value = ""
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        aria-describedby={`${id}-hint`}
        className={cn(
          "group relative flex w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-card/40 px-6 py-12 text-center transition-all sm:py-16",
          "hover:border-foreground/25 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          dragging && "scale-[1.005] border-solid border-foreground/40 bg-card",
        )}
      >
        <span
          aria-hidden="true"
          className={cn("pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300", dragging && "opacity-100")}
          style={{ background: `radial-gradient(60% 70% at 50% 40%, hsl(${hue} 90% 60% / 0.10), transparent 70%)` }}
        />
        <span className="relative mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5">
          <FileAudio className="h-5 w-5 text-foreground/80" strokeWidth={1.6} />
        </span>
        <span id={`${id}-title`} className="relative text-base font-medium tracking-tight sm:text-lg">
          {dragging ? "Drop to add" : "Drop an audio or video file"}
        </span>
        <span className="relative mt-1.5 text-sm text-muted-foreground">
          or <span className="text-foreground underline decoration-border underline-offset-4 group-hover:decoration-foreground">browse files</span>
        </span>
        <span id={`${id}-hint`} className="relative mt-4 text-xs text-muted-foreground/80">
          {hint}
        </span>
      </button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <ShieldCheck className="h-3 w-3 shrink-0" />
        The file is prepared in your browser and only its audio is sent for transcription. We don&apos;t store it.
      </p>
    </div>
  )
}
