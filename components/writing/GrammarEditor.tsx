"use client"

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { ArrowRight, Check, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { GrammarCategory, GrammarIssue } from "@/lib/writing/grammar"

export const CATEGORY_STYLE: Record<GrammarCategory, { label: string; underline: string; dot: string; tint: string; text: string }> = {
  grammar: {
    label: "Grammar",
    underline: "decoration-red-500",
    dot: "bg-red-500",
    tint: "bg-red-500/15",
    text: "text-red-600 dark:text-red-400",
  },
  spelling: {
    label: "Spelling",
    underline: "decoration-orange-500 decoration-wavy",
    dot: "bg-orange-500",
    tint: "bg-orange-500/15",
    text: "text-orange-600 dark:text-orange-400",
  },
  punctuation: {
    label: "Punctuation",
    underline: "decoration-amber-500",
    dot: "bg-amber-500",
    tint: "bg-amber-500/20",
    text: "text-amber-600 dark:text-amber-400",
  },
  style: {
    label: "Style",
    underline: "decoration-sky-500 decoration-dashed",
    dot: "bg-sky-500",
    tint: "bg-sky-500/15",
    text: "text-sky-600 dark:text-sky-400",
  },
  clarity: {
    label: "Clarity",
    underline: "decoration-violet-500 decoration-dashed",
    dot: "bg-violet-500",
    tint: "bg-violet-500/15",
    text: "text-violet-600 dark:text-violet-400",
  },
}

export const SEVERITY_LABEL = { error: "Error", warning: "Likely issue", suggestion: "Suggestion" } as const

/** Must be identical on the textarea and the backdrop so the underlines line up. */
const TEXT_LAYOUT =
  "col-start-1 row-start-1 m-0 min-h-[340px] w-full whitespace-pre-wrap break-words border-0 px-3 py-3 font-sans text-base leading-7 tracking-normal md:text-[15px]"

export interface GrammarEditorHandle {
  focusAt: (offset: number) => void
}

interface GrammarEditorProps {
  id: string
  value: string
  onChange: (value: string) => void
  /** Open issues with offsets into `value`. */
  issues: GrammarIssue[]
  activeId: string | null
  onActivate: (id: string | null) => void
  onAccept: (id: string) => void
  onIgnore: (id: string) => void
  placeholder?: string
  readOnly?: boolean
  describedBy?: string
}

/**
 * A plain textarea over a backdrop that draws the issue underlines in exactly
 * the same text layout. Putting the caret inside a flagged span (click, tap
 * or arrow keys) opens a small card with Accept and Ignore; Tab reaches its
 * buttons, Escape closes it.
 */
export const GrammarEditor = forwardRef<GrammarEditorHandle, GrammarEditorProps>(function GrammarEditor(
  { id, value, onChange, issues, activeId, onActivate, onAccept, onIgnore, placeholder, readOnly, describedBy },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const markRefs = useRef(new Map<string, HTMLSpanElement>())
  const [cardPos, setCardPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const active = issues.find((i) => i.id === activeId) ?? null

  useImperativeHandle(ref, () => ({
    focusAt(offset: number) {
      const el = textareaRef.current
      if (!el) return
      el.focus({ preventScroll: true })
      el.setSelectionRange(offset, offset)
    },
  }))

  const issueAt = useCallback(
    (pos: number) => issues.find((i) => pos >= i.start && pos <= i.end) ?? null,
    [issues],
  )

  const syncFromCaret = (el: HTMLTextAreaElement) => {
    if (el.selectionStart !== el.selectionEnd) return
    const hit = issueAt(el.selectionStart)
    onActivate(hit ? hit.id : null)
  }

  // Place the card under the first line box of the active mark, and bring it into view.
  useLayoutEffect(() => {
    const mark = active ? markRefs.current.get(active.id) : undefined
    const layer = layerRef.current
    if (!active || !mark || !layer) {
      setCardPos(null)
      return
    }
    const place = () => {
      const rect = mark.getClientRects()[0] ?? mark.getBoundingClientRect()
      const base = layer.getBoundingClientRect()
      const width = Math.min(320, base.width - 16)
      const left = Math.max(8, Math.min(rect.left - base.left, base.width - width - 8))
      setCardPos({ top: rect.bottom - base.top + 6, left, width })
    }
    place()
    const scroller = scrollRef.current
    if (scroller) {
      const m = mark.getBoundingClientRect()
      const s = scroller.getBoundingClientRect()
      if (m.top < s.top + 8 || m.bottom > s.bottom - 140) {
        scroller.scrollTop += m.top - s.top - Math.min(120, s.height / 3)
      }
    }
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [active, value])

  // Close the card if its issue disappears (accepted, ignored or edited away).
  useEffect(() => {
    if (activeId && !active) onActivate(null)
  }, [activeId, active, onActivate])

  // Backdrop: the same text, transparent, with underlined spans for issues.
  const pieces: ReactNode[] = []
  let cursor = 0
  for (const issue of issues) {
    if (issue.start < cursor || issue.end > value.length) continue
    if (issue.start > cursor) pieces.push(value.slice(cursor, issue.start))
    const style = CATEGORY_STYLE[issue.category]
    pieces.push(
      <span
        key={issue.id}
        ref={(el) => {
          if (el) markRefs.current.set(issue.id, el)
          else markRefs.current.delete(issue.id)
        }}
        className={cn(
          "rounded-[2px] underline decoration-2 underline-offset-[5px] [text-decoration-skip-ink:none]",
          style.underline,
          issue.id === activeId && style.tint,
        )}
      >
        {value.slice(issue.start, issue.end)}
      </span>,
    )
    cursor = issue.end
  }
  pieces.push(value.slice(cursor))

  return (
    <div ref={scrollRef} className="max-h-[600px] overflow-y-auto">
      <div ref={layerRef} className="relative grid">
        <div aria-hidden="true" className={cn(TEXT_LAYOUT, "pointer-events-none select-none text-transparent")}>
          {pieces}
          {/* Keeps a trailing newline's empty line the same height as in the textarea. */}
          {"​"}
        </div>
        <textarea
          ref={textareaRef}
          id={id}
          rows={1}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          spellCheck={issues.length ? false : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => syncFromCaret(e.currentTarget)}
          onKeyUp={(e) => {
            if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End") syncFromCaret(e.currentTarget)
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && activeId) {
              e.preventDefault()
              onActivate(null)
            }
          }}
          className={cn(
            TEXT_LAYOUT,
            "resize-none overflow-hidden bg-transparent text-foreground caret-foreground outline-none placeholder:text-muted-foreground",
          )}
        />
        {active && cardPos ? (
          <div
            role="dialog"
            aria-label={`${CATEGORY_STYLE[active.category].label} issue`}
            className="absolute z-10 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
            style={{ top: cardPos.top, left: cardPos.left, width: cardPos.width }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault()
                onActivate(null)
                textareaRef.current?.focus()
              }
            }}
          >
            <IssueCardBody
              issue={active}
              onAccept={() => {
                const at = active.start + active.replacement.length
                onAccept(active.id)
                requestAnimationFrame(() => {
                  textareaRef.current?.focus({ preventScroll: true })
                  textareaRef.current?.setSelectionRange(at, at)
                })
              }}
              onIgnore={() => {
                const at = active.end
                onIgnore(active.id)
                requestAnimationFrame(() => {
                  textareaRef.current?.focus({ preventScroll: true })
                  textareaRef.current?.setSelectionRange(at, at)
                })
              }}
              onClose={() => {
                onActivate(null)
                textareaRef.current?.focus({ preventScroll: true })
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
})

/** Shared by the inline card and the issue list. */
export function IssueCardBody({
  issue,
  onAccept,
  onIgnore,
  onClose,
  compact = false,
}: {
  issue: GrammarIssue
  onAccept: () => void
  onIgnore: () => void
  onClose?: () => void
  compact?: boolean
}) {
  const style = CATEGORY_STYLE[issue.category]
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={cn("flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide", style.text)}>
          <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} aria-hidden="true" />
          {style.label}
          <span className="font-normal normal-case tracking-normal text-muted-foreground">· {SEVERITY_LABEL[issue.severity]}</span>
        </span>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="rounded bg-rose-500/10 px-1 text-muted-foreground line-through decoration-rose-500/60">{issue.original}</span>
        <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="becomes" />
        {issue.replacement ? (
          <span className="rounded bg-emerald-500/15 px-1 font-medium">{issue.replacement}</span>
        ) : (
          <span className="text-xs italic text-muted-foreground">remove</span>
        )}
      </p>
      {issue.message ? <p className={cn("text-muted-foreground", compact ? "text-xs" : "text-[13px]")}>{issue.message}</p> : null}
      <div className="flex gap-2 pt-0.5">
        <Button size="sm" className="h-7 text-xs" onClick={onAccept}>
          <Check className="mr-1 h-3 w-3" />
          Accept
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onIgnore}>
          Ignore
        </Button>
      </div>
    </div>
  )
}
