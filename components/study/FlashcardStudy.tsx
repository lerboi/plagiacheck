"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronLeft, ChevronRight, Lightbulb, PartyPopper, RotateCcw, RotateCw, Shuffle, Undo2 } from "lucide-react"

import { renderInline } from "@/components/study/Markdown"
import { Button } from "@/components/ui/button"
import type { DeckCard } from "@/lib/study/decks"
import { cn } from "@/lib/utils"

type Mark = "known" | "learning"

interface Session {
  round: number
  /** Card ids in study order for this round. */
  queue: string[]
  index: number
  marks: Record<string, Mark>
  done: boolean
}

function shuffled<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function startSession(ids: string[], round: number, shuffle: boolean): Session {
  return { round, queue: shuffle ? shuffled(ids) : ids, index: 0, marks: {}, done: false }
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

/**
 * Study mode: a 3D flip card with keyboard control (Space/Enter flips,
 * arrows move, K / L sort), "I knew it / Still learning" sorting and a
 * second round with the cards you missed.
 */
export function FlashcardStudy({ cards, onEdit }: { cards: DeckCard[]; onEdit: () => void }) {
  const allIds = useMemo(() => cards.map((c) => c.id), [cards])
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const [shuffle, setShuffle] = useState(false)
  const [session, setSession] = useState<Session>(() => startSession(allIds, 1, false))
  const [flipped, setFlipped] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const regionRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  // Cards deleted while editing drop out of the session.
  const queue = session.queue.filter((id) => byId.has(id))
  const index = Math.min(session.index, Math.max(0, queue.length - 1))
  const card = byId.get(queue[index])
  const known = queue.filter((id) => session.marks[id] === "known").length
  const learning = queue.filter((id) => session.marks[id] === "learning").length
  const marked = known + learning

  const goTo = useCallback(
    (i: number) => {
      setSession((s) => ({ ...s, index: Math.max(0, Math.min(queue.length - 1, i)) }))
      setFlipped(false)
      setShowHint(false)
    },
    [queue.length],
  )

  const mark = useCallback(
    (m: Mark) => {
      if (!card) return
      setSession((s) => {
        const marks = { ...s.marks, [card.id]: m }
        const q = s.queue.filter((id) => byId.has(id))
        if (q.every((id) => marks[id])) return { ...s, marks, done: true }
        // Next unmarked card after this one, wrapping around.
        let next = index
        for (let step = 1; step <= q.length; step++) {
          const i = (index + step) % q.length
          if (!marks[q[i]]) {
            next = i
            break
          }
        }
        return { ...s, marks, index: next }
      })
      setFlipped(false)
      setShowHint(false)
    },
    [card, index, byId],
  )

  const undoMark = () => {
    if (!card) return
    setSession((s) => {
      const marks = { ...s.marks }
      delete marks[card.id]
      return { ...s, marks }
    })
  }

  const toggleShuffle = () => {
    const on = !shuffle
    setShuffle(on)
    // Reorder only the cards still to study; keep what's been sorted.
    setSession((s) => {
      const q = s.queue.filter((id) => byId.has(id))
      const doneIds = q.filter((id) => s.marks[id])
      const todo = q.filter((id) => !s.marks[id])
      const ordered = on ? shuffled(todo) : allIds.filter((id) => todo.includes(id))
      return { ...s, queue: [...doneIds, ...ordered], index: doneIds.length >= q.length ? 0 : doneIds.length }
    })
    setFlipped(false)
    setShowHint(false)
  }

  const restart = (ids: string[], round: number) => {
    setSession(startSession(ids, round, shuffle))
    setFlipped(false)
    setShowHint(false)
    requestAnimationFrame(() => cardRef.current?.focus())
  }

  // Keyboard: only while the study area is on screen and nothing editable has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return
      const region = regionRef.current
      if (!region || session.done) return
      const rect = region.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > window.innerHeight) return
      const target = e.target as HTMLElement | null
      if (target?.closest?.("[role=menu], [role=listbox], [role=dialog]")) return
      const onRealButton = !!target?.closest("button, a, [role=menuitem], [role=radio]")
      if ((e.key === " " || e.key === "Enter") && !onRealButton) {
        e.preventDefault()
        setFlipped((f) => !f)
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        goTo(index + 1)
      } else if (e.key === "ArrowLeft") {
        e.preventDefault()
        goTo(index - 1)
      } else if (e.key.toLowerCase() === "k") {
        mark("known")
      } else if (e.key.toLowerCase() === "l") {
        mark("learning")
      } else if (e.key.toLowerCase() === "h") {
        setShowHint((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [goTo, index, mark, session.done])

  if (!cards.length) {
    return (
      <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
        This deck has no cards.{" "}
        <button type="button" onClick={onEdit} className="font-medium text-foreground underline underline-offset-4">
          Add some
        </button>
      </div>
    )
  }

  if (session.done || !card) {
    const missed = queue.filter((id) => session.marks[id] === "learning")
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center sm:p-10" role="status">
        <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-lime-500/10">
          {missed.length ? (
            <RotateCw className="h-5 w-5 text-lime-600 dark:text-lime-400" />
          ) : (
            <PartyPopper className="h-5 w-5 text-lime-600 dark:text-lime-400" />
          )}
        </span>
        <h3 className="mt-4 text-lg font-semibold tracking-tight">
          {session.round > 1 ? `Round ${session.round} done` : "Round done"}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          You knew {known} of {queue.length}.
          {missed.length ? ` ${missed.length} still to learn.` : " Nothing left to review."}
        </p>
        <div className="mx-auto mt-5 h-2 max-w-xs overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-lime-500" style={{ width: `${queue.length ? (known / queue.length) * 100 : 0}%` }} />
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {missed.length ? (
            <Button onClick={() => restart(missed, session.round + 1)}>
              <RotateCw className="mr-2 h-4 w-4" />
              Study the {missed.length} missed
            </Button>
          ) : null}
          <Button variant={missed.length ? "outline" : "default"} onClick={() => restart(allIds, 1)}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Restart all {allIds.length}
          </Button>
        </div>
      </div>
    )
  }

  const status = session.marks[card.id]
  const progress = queue.length ? (marked / queue.length) * 100 : 0

  return (
    <div ref={regionRef} className="space-y-4">
      {/* Progress */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            Card <span className="font-medium tabular-nums text-foreground">{index + 1}</span> of{" "}
            <span className="tabular-nums">{queue.length}</span>
            {session.round > 1 ? <> · Round {session.round}</> : null}
          </span>
          <span className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              Knew {known}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Learning {learning}
            </span>
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Cards sorted"
          aria-valuemin={0}
          aria-valuemax={queue.length}
          aria-valuenow={marked}
        >
          <div className="h-full rounded-full bg-lime-500 transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Card */}
      <div className="[perspective:1600px]">
        <div
          ref={cardRef}
          role="button"
          tabIndex={0}
          aria-label={flipped ? "Showing the back. Press Space to see the front." : "Showing the front. Press Space to see the back."}
          aria-describedby="flashcard-live"
          onClick={() => setFlipped((f) => !f)}
          className="group relative block h-[260px] w-full cursor-pointer select-none rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:h-[300px]"
        >
          <div
            className={cn(
              "relative h-full w-full transition-transform duration-500 [transition-timing-function:cubic-bezier(.2,.8,.2,1)] [transform-style:preserve-3d] motion-reduce:transition-none",
              flipped && "[transform:rotateY(180deg)]",
            )}
          >
            <CardFace side="Front" status={status} hidden={flipped}>
              {card.front}
            </CardFace>
            <CardFace side="Back" status={status} hidden={!flipped} back>
              {card.back}
            </CardFace>
          </div>
        </div>
      </div>
      <p id="flashcard-live" className="sr-only" aria-live="polite">
        {flipped ? `Back: ${card.back}` : `Front: ${card.front}`}
      </p>

      {/* Hint */}
      {card.hint && !flipped ? (
        <div className="text-center">
          {showHint ? (
            <p className="text-sm text-muted-foreground">
              <Lightbulb className="mr-1 inline h-3.5 w-3.5 -translate-y-px text-amber-500" />
              {renderInline(card.hint)}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setShowHint(true)}
              className="text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
            >
              Show hint
            </button>
          )}
        </div>
      ) : null}

      {/* Controls */}
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-center gap-1">
          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous card">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" className="h-9 min-w-[88px]" onClick={() => setFlipped((f) => !f)}>
            Flip
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={() => goTo(index + 1)}
            disabled={index >= queue.length - 1}
            aria-label="Next card"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn("ml-1 h-9", shuffle && "text-foreground")}
            onClick={toggleShuffle}
            aria-pressed={shuffle}
            title="Shuffle the cards left to study"
          >
            <Shuffle className={cn("mr-1.5 h-3.5 w-3.5", shuffle ? "text-lime-600 dark:text-lime-400" : "")} />
            Shuffle
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {status ? (
            <Button variant="ghost" size="sm" className="col-span-2 h-9" onClick={undoMark}>
              <Undo2 className="mr-1.5 h-3.5 w-3.5" />
              Unsort this card
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                className="h-10 border-amber-500/40 hover:bg-amber-500/10 sm:min-w-[140px]"
                onClick={() => mark("learning")}
              >
                Still learning
              </Button>
              <Button
                variant="outline"
                className="h-10 border-emerald-500/40 hover:bg-emerald-500/10 sm:min-w-[140px]"
                onClick={() => mark("known")}
              >
                <Check className="mr-1.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                I knew it
              </Button>
            </>
          )}
        </div>
      </div>

      <p className="hidden text-center text-[11px] text-muted-foreground sm:block">
        <Kbd>Space</Kbd> flip <span aria-hidden="true">·</span> <Kbd>←</Kbd> <Kbd>→</Kbd> move{" "}
        <span aria-hidden="true">·</span> <Kbd>K</Kbd> knew it <span aria-hidden="true">·</span> <Kbd>L</Kbd> still learning
        {card.hint ? (
          <>
            {" "}
            <span aria-hidden="true">·</span> <Kbd>H</Kbd> hint
          </>
        ) : null}
      </p>
    </div>
  )
}

function CardFace({
  side,
  children,
  hidden,
  back,
  status,
}: {
  side: string
  children: string
  hidden: boolean
  back?: boolean
  status?: Mark
}) {
  const long = children.length > 160
  return (
    <div
      aria-hidden={hidden}
      className={cn(
        "absolute inset-0 flex flex-col rounded-2xl border bg-card p-5 shadow-sm [backface-visibility:hidden] sm:p-7",
        back ? "border-lime-500/30 [transform:rotateY(180deg)]" : "border-border",
      )}
    >
      <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span className={back ? "text-lime-700 dark:text-lime-400" : undefined}>{side}</span>
        {status ? (
          <span
            className={cn(
              "rounded-full px-2 py-0.5 normal-case tracking-normal",
              status === "known"
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-400",
            )}
          >
            {status === "known" ? "Knew it" : "Still learning"}
          </span>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto py-3">
        <p
          className={cn(
            "whitespace-pre-wrap text-pretty text-center font-medium leading-snug",
            long ? "text-base sm:text-lg" : "text-lg sm:text-2xl",
          )}
        >
          {renderInline(children)}
        </p>
      </div>
      <p className="text-center text-[11px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
        Click to flip
      </p>
    </div>
  )
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded border border-border bg-muted/60 px-1 py-px font-mono text-[10px] text-foreground/80">{children}</kbd>
  )
}
