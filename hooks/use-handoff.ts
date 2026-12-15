"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"

import { takeHandoff } from "@/lib/handoff"

/**
 * On mount, fill the tool's input with text another tool sent over
 * ("Use in → Grammar Checker"). Runs once per page load.
 */
export function useHandoff(onText: (text: string) => void): void {
  const pathname = usePathname()
  const done = useRef(false)
  const cb = useRef(onText)
  cb.current = onText
  useEffect(() => {
    if (done.current) return
    done.current = true
    const data = takeHandoff(pathname)
    if (data?.text) cb.current(data.text)
  }, [pathname])
}
