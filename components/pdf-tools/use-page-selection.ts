"use client"

import { useCallback, useRef, useState } from "react"

import { parsePageRange } from "@/lib/files/pdf"
import { compressRanges } from "@/lib/pdf-tools/ranges"

function allPages(total: number): Set<number> {
  return new Set(Array.from({ length: total }, (_, i) => i + 1))
}

/**
 * Which pages of a PDF are picked. The range box and the thumbnails stay in
 * step: typing a valid range selects those pages, and clicking thumbnails
 * rewrites the box.
 */
export function usePageSelection() {
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [rangeText, setRangeText] = useState("")
  const [invalid, setInvalid] = useState(false)
  const anchor = useRef<number | null>(null)

  const apply = useCallback((next: Set<number>) => {
    setSelected(next)
    setRangeText(compressRanges(next))
    setInvalid(false)
  }, [])

  /** Start over for a document with `pages` pages. */
  const reset = useCallback(
    (pages: number, initial: "all" | "none" = "all") => {
      setTotal(pages)
      anchor.current = null
      apply(initial === "all" ? allPages(pages) : new Set())
    },
    [apply],
  )

  const toggle = (n: number, extend = false) => {
    const next = new Set(selected)
    if (extend && anchor.current !== null && anchor.current !== n) {
      // Shift+click: give the whole run the state the anchor page has.
      const on = selected.has(anchor.current)
      const [a, b] = anchor.current < n ? [anchor.current, n] : [n, anchor.current]
      for (let p = a; p <= b; p++) {
        if (on) next.add(p)
        else next.delete(p)
      }
    } else {
      if (next.has(n)) next.delete(n)
      else next.add(n)
      anchor.current = n
    }
    apply(next)
  }

  const onRangeText = (text: string) => {
    setRangeText(text)
    if (!text.trim()) {
      setSelected(new Set())
      setInvalid(false)
      return
    }
    const pages = parsePageRange(text, total)
    if (!pages) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setSelected(new Set(pages))
  }

  return {
    selected,
    rangeText,
    invalid,
    reset,
    toggle,
    onRangeText,
    selectAll: () => apply(allPages(total)),
    selectNone: () => apply(new Set()),
  }
}
