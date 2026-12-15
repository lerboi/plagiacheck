"use client"

import { useCallback, useEffect, useState } from "react"

const DRAG_TYPE = "application/x-plagiacheck-reorder"
/** Pressing on these never starts a drag, so text in inputs stays selectable. */
const INTERACTIVE = "input, textarea, select, button, a, [contenteditable]"

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = items.slice()
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/**
 * Reordering for a list of files: native drag and drop (items shift live
 * while dragging) plus move-earlier/later for keyboard and touch users.
 * Every move is announced through `announcement` for screen readers.
 */
export function useReorder<T extends { id: string }>({
  items,
  onChange,
  describe,
  disabled = false,
  onFilesDropped,
}: {
  items: T[]
  onChange: (next: T[]) => void
  /** Name read out when an item moves, e.g. its file name. */
  describe: (item: T) => string
  disabled?: boolean
  /** Files dragged in from the desktop onto the list. */
  onFilesDropped?: (files: File[]) => void
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [armedId, setArmedId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState("")

  // React may move the dragged node while it reorders the list, and some
  // browsers then skip its dragend. Clear the drag state from the window too.
  useEffect(() => {
    if (!dragId) return
    const end = () => setDragId(null)
    window.addEventListener("dragend", end, true)
    window.addEventListener("drop", end, true)
    return () => {
      window.removeEventListener("dragend", end, true)
      window.removeEventListener("drop", end, true)
    }
  }, [dragId])

  const announce = useCallback(
    (next: T[], id: string) => {
      const idx = next.findIndex((it) => it.id === id)
      if (idx < 0) return
      setAnnouncement(`${describe(next[idx])} moved to position ${idx + 1} of ${next.length}.`)
    },
    [describe],
  )

  const move = (id: string, delta: number) => {
    const from = items.findIndex((it) => it.id === id)
    const to = Math.max(0, Math.min(items.length - 1, from + delta))
    if (from < 0 || from === to) return
    const next = moveItem(items, from, to)
    onChange(next)
    announce(next, id)
  }

  const itemProps = (id: string) => ({
    // Only draggable after a press on a non-interactive part of the item.
    draggable: !disabled && armedId === id,
    "data-dragging": dragId === id || undefined,
    onPointerDown: (e: React.PointerEvent) => {
      setArmedId((e.target as HTMLElement).closest(INTERACTIVE) ? null : id)
    },
    onDragStart: (e: React.DragEvent) => {
      if (disabled) return
      setDragId(id)
      e.dataTransfer.effectAllowed = "move"
      e.dataTransfer.setData(DRAG_TYPE, id)
    },
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return
      e.preventDefault()
      e.dataTransfer.dropEffect = "move"
      if (dragId === id) return
      const from = items.findIndex((it) => it.id === dragId)
      const to = items.findIndex((it) => it.id === id)
      if (from >= 0 && to >= 0) onChange(moveItem(items, from, to))
    },
    onDrop: (e: React.DragEvent) => {
      if (!dragId) return
      e.preventDefault()
      e.stopPropagation()
      announce(items, dragId)
      setDragId(null)
    },
    onDragEnd: () => setDragId(null),
  })

  /** Spread on the list container so desktop files can be dropped onto it. */
  const containerProps = {
    onDragOver: (e: React.DragEvent) => {
      if (dragId || !onFilesDropped || disabled) return
      if (Array.from(e.dataTransfer.types).includes("Files")) {
        e.preventDefault()
        e.dataTransfer.dropEffect = "copy"
      }
    },
    onDrop: (e: React.DragEvent) => {
      if (dragId || !onFilesDropped || disabled) return
      const files = Array.from(e.dataTransfer.files)
      if (files.length) {
        e.preventDefault()
        onFilesDropped(files)
      }
    },
  }

  return { dragId, move, itemProps, containerProps, announcement }
}
