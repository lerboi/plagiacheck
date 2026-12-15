"use client"

import { useEffect, useMemo, useState } from "react"
import { createClientComponentClient, type User } from "@supabase/auth-helpers-nextjs"

import { useTokenStore } from "@/lib/store"

/**
 * The signed-in user and their image token balance for the visual tools.
 * `balanceKnown` stays false until the first fetch finishes, so pages don't
 * flash "0 tokens left" while loading.
 */
export function useImageAccount() {
  const supabase = useMemo(() => createClientComponentClient(), [])
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [balanceKnown, setBalanceKnown] = useState(false)
  const balance = useTokenStore((s) => s.remainingImageTokens)
  const fetchImageTokens = useTokenStore((s) => s.fetchImageTokens)
  const syncImageBalance = useTokenStore((s) => s.syncImageBalance)

  useEffect(() => {
    let alive = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return
      setUser(data.session?.user ?? null)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setReady(true)
    })
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [supabase])

  const userId = user?.id
  useEffect(() => {
    if (!userId) {
      setBalanceKnown(false)
      return
    }
    let alive = true
    void fetchImageTokens(userId).finally(() => {
      if (alive) setBalanceKnown(true)
    })
    return () => {
      alive = false
    }
  }, [userId, fetchImageTokens])

  return { user, ready, balance, balanceKnown, syncImageBalance }
}
