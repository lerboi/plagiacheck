"use client"

import { useMemo } from "react"

import { diffWords, type DiffOp } from "@/lib/text-diff"
import { cn } from "@/lib/utils"

interface DiffViewProps {
  before: string
  after: string
  /** Precomputed ops, to share with a stats line. */
  ops?: DiffOp[]
  /** Hide removed words and only highlight what's new. */
  hideRemoved?: boolean
  className?: string
}

/** Inline word diff: removed words struck through, new words highlighted. */
export function DiffView({ before, after, ops, hideRemoved = false, className }: DiffViewProps) {
  const parts = useMemo(() => ops ?? diffWords(before, after), [ops, before, after])
  return (
    <div className={cn("whitespace-pre-wrap break-words text-[15px] leading-relaxed", className)}>
      {parts.map((p, i) => {
        if (p.type === "same") return <span key={i}>{p.text}</span>
        if (p.type === "add")
          return (
            <ins
              key={i}
              className="rounded-[3px] bg-emerald-500/15 text-foreground no-underline decoration-emerald-500/60 [box-decoration-break:clone] dark:bg-emerald-400/15"
            >
              {p.text}
            </ins>
          )
        if (hideRemoved) return null
        return (
          <del
            key={i}
            className="rounded-[3px] bg-rose-500/10 text-muted-foreground decoration-rose-500/60 [box-decoration-break:clone]"
          >
            {p.text}
          </del>
        )
      })}
    </div>
  )
}
