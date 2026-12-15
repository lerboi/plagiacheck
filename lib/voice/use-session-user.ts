"use client"

import { useEffect, useState } from "react"
import { createClientComponentClient, type User } from "@supabase/auth-helpers-nextjs"

/** The signed-in Supabase user (null when signed out), kept in sync with auth changes. */
export function useSessionUser(): { user: User | null; ready: boolean } {
  const [supabase] = useState(() => createClientComponentClient())
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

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

  return { user, ready }
}
