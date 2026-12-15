"use client"

import { useEffect, useRef } from "react"

/**
 * Keep the tool's input in sessionStorage so it survives the sign-in round
 * trip and accidental reloads (the sign-in prompt promises this). Restores
 * only into an empty input. Call it before useHandoff so text handed over
 * from another tool wins.
 */
export function useDraft(key: string, text: string, setText: (text: string) => void): void {
  const storageKey = `plagiacheck:draft:${key}`
  const restored = useRef(false)
  const setRef = useRef(setText)
  setRef.current = setText

  useEffect(() => {
    if (restored.current) return
    restored.current = true
    try {
      const saved = sessionStorage.getItem(storageKey)
      if (saved) setRef.current(saved)
    } catch {
      // Storage disabled: nothing to restore.
    }
  }, [storageKey])

  useEffect(() => {
    if (!restored.current) return
    const id = window.setTimeout(() => {
      try {
        if (text.trim()) sessionStorage.setItem(storageKey, text)
        else sessionStorage.removeItem(storageKey)
      } catch {
        // Quota or privacy mode: drafts are a convenience only.
      }
    }, 400)
    return () => window.clearTimeout(id)
  }, [storageKey, text])
}

/** Ctrl+Enter / Cmd+Enter anywhere on the page runs the tool. */
export function useRunShortcut(run: () => void, enabled = true): void {
  const runRef = useRef(run)
  runRef.current = run
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.isComposing || e.defaultPrevented) return
      e.preventDefault()
      runRef.current()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled])
}
