"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { createClientComponentClient, type User } from "@supabase/auth-helpers-nextjs"

import { getAuthHeader, useTokenStore } from "@/lib/store"

import type { StudyRequest, StudyResponse, StudyResultMap } from "./config"

export interface StudyError {
  /** "tokens" shows a link to /pricing. */
  kind: "tokens" | "input" | "server"
  message: string
}

/**
 * Session, sign-in prompt, token balance and the POST to /api/study-tools,
 * shared by the four study tool pages.
 */
export function useStudyRunner(pagePath: string) {
  const supabase = useMemo(() => createClientComponentClient(), [])
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [needsSignIn, setNeedsSignIn] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<StudyError | null>(null)
  const remainingWords = useTokenStore((s) => s.remainingWords)
  const decrementWords = useTokenStore((s) => s.decrementWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)
  const inFlight = useRef(false)

  useEffect(() => {
    let alive = true
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setUser(data.session?.user ?? null)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (session?.user) setNeedsSignIn(false)
    })
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [supabase])

  const run = useCallback(
    async <K extends StudyRequest["tool"]>(
      body: Extract<StudyRequest, { tool: K }>,
    ): Promise<StudyResponse<StudyResultMap[K]> | null> => {
      if (inFlight.current) return null
      let current = user
      if (!current) {
        // The session check may not have resolved yet on a fast click.
        const { data } = await supabase.auth.getSession()
        current = data.session?.user ?? null
        if (current) setUser(current)
      }
      if (!current) {
        setNeedsSignIn(true)
        return null
      }
      setNeedsSignIn(false)
      setError(null)
      setRunning(true)
      inFlight.current = true
      try {
        const res = await fetch("/api/study-tools", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getAuthHeader()) },
          body: JSON.stringify(body),
        })
        if (res.status === 401) {
          router.push(`/signin?next=${encodeURIComponent(pagePath)}`)
          return null
        }
        let data: Partial<StudyResponse<StudyResultMap[K]>> & { error?: string } = {}
        try {
          data = await res.json()
        } catch {
          // Non-JSON body (e.g. a platform timeout page); handled below.
        }
        if (res.status === 402) {
          void syncWordBalance()
          setError({
            kind: "tokens",
            message: data.error || "You don't have enough tokens for this run.",
          })
          return null
        }
        if (!res.ok || !data.result) {
          setError({
            kind: res.status === 400 ? "input" : "server",
            message:
              data.error ||
              (res.status === 504
                ? "That took too long. Please try again with shorter text."
                : "Something went wrong. Please try again."),
          })
          return null
        }
        void decrementWords()
        return data as StudyResponse<StudyResultMap[K]>
      } catch {
        setError({ kind: "server", message: "Couldn't reach the server. Check your connection and try again." })
        return null
      } finally {
        inFlight.current = false
        setRunning(false)
      }
    },
    [user, supabase, router, pagePath, decrementWords, syncWordBalance],
  )

  return {
    user,
    needsSignIn,
    running,
    error,
    clearError: () => setError(null),
    remainingWords,
    run,
    signInHref: `/signin?next=${encodeURIComponent(pagePath)}`,
  }
}
