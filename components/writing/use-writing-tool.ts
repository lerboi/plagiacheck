"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createClientComponentClient, type User } from "@supabase/auth-helpers-nextjs"

import { getAuthHeader, useTokenStore } from "@/lib/store"
import type { ApiSuccess, WritingToolName } from "@/lib/writing/types"

export type ToolFailureKind = "signin" | "tokens" | "retry" | "input"

export interface ToolFailure {
  kind: ToolFailureKind
  message: string
}

export type ToolCallResult<T> = { ok: true; data: ApiSuccess<T> } | { ok: false; failure: ToolFailure | null }

interface CallOptions {
  /** Don't put the failure in the page-level `failure` state (inline sub-requests show their own). */
  quiet?: boolean
}

/**
 * Session, token balance and the /api/ai-tools call for the writing tool
 * pages, with one consistent set of failure states:
 *  - signin: not signed in or the session expired (401)
 *  - tokens: balance too low (402)
 *  - retry: the AI or the network failed (5xx); tokens are refunded server-side
 *  - input: the request itself was rejected (400)
 */
export function useWritingTool() {
  const supabase = useMemo(() => createClientComponentClient(), [])
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [failure, setFailure] = useState<ToolFailure | null>(null)
  const remaining = useTokenStore((s) => s.remainingWords)
  const syncWordBalance = useTokenStore((s) => s.syncWordBalance)
  const controllers = useRef(new Set<AbortController>())

  useEffect(() => {
    let alive = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthReady(true)
    })
    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [supabase])

  useEffect(() => {
    const set = controllers.current
    return () => set.forEach((c) => c.abort())
  }, [])

  // A sign-in in another tab clears the prompt here.
  useEffect(() => {
    if (user) setFailure((f) => (f?.kind === "signin" ? null : f))
  }, [user])

  const call = useCallback(
    async <T,>(
      tool: WritingToolName,
      text: string,
      options: Record<string, unknown> = {},
      { quiet = false }: CallOptions = {},
    ): Promise<ToolCallResult<T>> => {
      const fail = (f: ToolFailure | null): ToolCallResult<T> => {
        if (!quiet) setFailure(f)
        return { ok: false, failure: f }
      }
      if (!quiet) setFailure(null)
      if (!user) return fail({ kind: "signin", message: "Sign in to use this tool." })

      const controller = new AbortController()
      controllers.current.add(controller)
      try {
        const res = await fetch("/api/ai-tools", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getAuthHeader()) },
          body: JSON.stringify({ text, tool, options }),
          signal: controller.signal,
        })
        let data: (Partial<ApiSuccess<T>> & { error?: string }) | null = null
        try {
          data = await res.json()
        } catch {
          data = null
        }
        if (res.ok && data?.result) {
          await syncWordBalance(typeof data.remainingTokens === "number" ? data.remainingTokens : null)
          return { ok: true, data: data as ApiSuccess<T> }
        }
        const message = data?.error
        if (res.status === 401) return fail({ kind: "signin", message: "Your session has ended. Sign in again to continue." })
        if (res.status === 402) {
          void syncWordBalance(null)
          return fail({ kind: "tokens", message: message || "You don't have enough tokens for this run." })
        }
        if (res.status === 400 || res.status === 413)
          return fail({ kind: "input", message: message || "That text couldn't be processed." })
        if (res.status === 504 || res.status === 408)
          return fail({ kind: "retry", message: "That took too long to finish. Try again, or split the text into shorter parts." })
        return fail({ kind: "retry", message: message || "Something went wrong on our side. Please try again." })
      } catch (error) {
        if (controller.signal.aborted) return { ok: false, failure: null }
        console.error("Writing tool request failed:", error)
        return fail({ kind: "retry", message: "Couldn't reach the server. Check your connection and try again." })
      } finally {
        controllers.current.delete(controller)
      }
    },
    [user, syncWordBalance],
  )

  return {
    user,
    authReady,
    remaining,
    failure,
    setFailure,
    clearFailure: useCallback(() => setFailure(null), []),
    call,
  }
}
