"use client"

import { useRef, type KeyboardEvent, type ReactNode } from "react"

import { cn } from "@/lib/utils"

interface Span {
  start: number
  end: number
}

interface SentenceSpansProps {
  text: string
  spans: Span[]
  active: number | null
  onActivate: (index: number) => void
  onHover?: (index: number | null) => void
  classFor?: (index: number) => string
  /** Accessible name per sentence; defaults to its text. */
  labelFor?: (index: number) => string
  ariaLabel: string
  className?: string
}

/**
 * Renders `text` with each sentence as a selectable span. One tab stop for
 * the whole block (roving tabindex): arrow keys move between sentences,
 * Enter or Space selects. Text between sentences is kept verbatim.
 */
export function SentenceSpans({ text, spans, active, onActivate, onHover, classFor, labelFor, ariaLabel, className }: SentenceSpansProps) {
  const refs = useRef<(HTMLSpanElement | null)[]>([])
  const focusIndex = active !== null && active < spans.length ? active : 0

  const moveTo = (i: number) => {
    const next = Math.max(0, Math.min(spans.length - 1, i))
    refs.current[next]?.focus()
    onActivate(next)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>, i: number) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault()
        moveTo(i + 1)
        break
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault()
        moveTo(i - 1)
        break
      case "Home":
        e.preventDefault()
        moveTo(0)
        break
      case "End":
        e.preventDefault()
        moveTo(spans.length - 1)
        break
      case "Enter":
      case " ":
        e.preventDefault()
        onActivate(i)
        break
    }
  }

  const pieces: ReactNode[] = []
  let cursor = 0
  spans.forEach((s, i) => {
    if (s.start > cursor) pieces.push(text.slice(cursor, s.start))
    pieces.push(
      <span
        key={`${i}-${s.start}`}
        ref={(el) => {
          refs.current[i] = el
        }}
        role="button"
        tabIndex={i === focusIndex ? 0 : -1}
        aria-pressed={active === i}
        aria-label={labelFor?.(i)}
        onClick={() => onActivate(i)}
        onKeyDown={(e) => onKeyDown(e, i)}
        onMouseEnter={onHover ? () => onHover(i) : undefined}
        onMouseLeave={onHover ? () => onHover(null) : undefined}
        className={cn(
          "cursor-pointer rounded-[3px] transition-colors [box-decoration-break:clone] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          classFor?.(i),
        )}
      >
        {text.slice(s.start, s.end)}
      </span>,
    )
    cursor = s.end
  })
  if (cursor < text.length) pieces.push(text.slice(cursor))

  return (
    <div role="group" aria-label={ariaLabel} className={cn("whitespace-pre-wrap break-words", className)}>
      {pieces}
    </div>
  )
}
