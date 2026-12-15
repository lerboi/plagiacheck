"use client"

import { getAuthHeader } from "@/lib/store"

/** What went wrong, grouped by what the page should show. */
export type VisualFailureKind = "signin" | "tokens" | "input" | "retry"

export interface VisualFailure {
  kind: VisualFailureKind
  message: string
  status: number
}

export type VisualResult<T> = { ok: true; data: T } | { ok: false; failure: VisualFailure | null }

/**
 * POST JSON to one of the image-token routes with the user's session token,
 * and turn every failure into one of four page states. Returns
 * `failure: null` when the request was aborted on purpose.
 */
export async function postVisual<T>(url: string, body: unknown, signal?: AbortSignal): Promise<VisualResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await getAuthHeader()) },
      body: JSON.stringify(body),
      signal,
    })
    let data: (T & { error?: string }) | null = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (res.ok && data) return { ok: true, data }

    const message = typeof data?.error === "string" ? data.error : ""
    const status = res.status
    if (status === 401) {
      return { ok: false, failure: { kind: "signin", status, message: "Your session has ended. Sign in again to continue." } }
    }
    if (status === 402) {
      return { ok: false, failure: { kind: "tokens", status, message: message || "You don't have enough image tokens for this." } }
    }
    if (status === 413) {
      return { ok: false, failure: { kind: "input", status, message: message || "This file is too large to send." } }
    }
    if (status === 400 || status === 415 || status === 422) {
      return { ok: false, failure: { kind: "input", status, message: message || "That input couldn't be processed." } }
    }
    if (status === 504 || status === 408) {
      return {
        ok: false,
        failure: { kind: "retry", status, message: "That took too long to finish. Please try again." },
      }
    }
    return {
      ok: false,
      failure: { kind: "retry", status, message: message || "Something went wrong on our side. Please try again." },
    }
  } catch (error) {
    if (signal?.aborted) return { ok: false, failure: null }
    console.error("Request failed:", error)
    return {
      ok: false,
      failure: { kind: "retry", status: 0, message: "Couldn't reach the server. Check your connection and try again." },
    }
  }
}
