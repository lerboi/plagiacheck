"use client"

import { useEffect, useState, type Dispatch, type SetStateAction } from "react"

/**
 * useState that survives a reload or a trip to the sign-in page. Reads the
 * stored value after mount (so server and first client render match) and
 * writes on change. sessionStorage by default: drafts stay in this tab only.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  { storage = "session", validate }: { storage?: "session" | "local"; validate?: (v: unknown) => boolean } = {},
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial)
  const [hydrated, setHydrated] = useState(false)
  const fullKey = `plagiacheck:${key}`

  useEffect(() => {
    try {
      const store = storage === "local" ? window.localStorage : window.sessionStorage
      const raw = store.getItem(fullKey)
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw)
        const ok = validate ? validate(parsed) : typeof parsed === typeof initial
        if (ok) setValue(parsed as T)
      }
    } catch {
      // Storage disabled or corrupt: keep the initial value.
    }
    setHydrated(true)
    // Load once per key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey])

  useEffect(() => {
    if (!hydrated) return
    try {
      const store = storage === "local" ? window.localStorage : window.sessionStorage
      store.setItem(fullKey, JSON.stringify(value))
    } catch {
      // Quota exceeded: the draft just won't persist.
    }
  }, [fullKey, storage, value, hydrated])

  return [value, setValue]
}

/** Validator: the stored value is one of these strings. */
export const oneOf =
  (values: readonly string[]) =>
  (v: unknown): boolean =>
    typeof v === "string" && values.includes(v)

/** Validator: the stored value is an integer in [min, max]. */
export const intIn =
  (min: number, max: number) =>
  (v: unknown): boolean =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max

/** "just now", "5 min ago", "yesterday", "3 days ago"... */
export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.round((now - ts) / 1000)
  if (s < 45) return "just now"
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
  const m = Math.round(s / 60)
  if (m < 60) return rtf.format(-m, "minute")
  const h = Math.round(m / 60)
  if (h < 24) return rtf.format(-h, "hour")
  const d = Math.round(h / 24)
  if (d < 30) return rtf.format(-d, "day")
  return new Date(ts).toLocaleDateString()
}
