import { NextResponse, type NextRequest } from "next/server"

import { detectQuery } from "@/lib/citations/identifiers"
import { LookupFailure, lookupDoi, lookupIsbn, lookupUrl, type LookupOutcome } from "@/lib/citations/lookup-server"
import { LookupResultSchema, sanitizeFields } from "@/lib/citations/schema"

/**
 * GET/POST /api/citation-lookup?q=<url|doi|isbn>
 *
 * Free and anonymous: no tokens, no sign-in. Returns
 * { ok: true, source, result: { type, fields }, note? } or { ok: false, error }.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 20

// ---- light per-IP rate limit (per server instance) -------------------------
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 20
const hits = new Map<string, { count: number; reset: number }>()

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim().slice(0, 64)
}

function rateLimited(ip: string): { limited: boolean; retryAfter: number } {
  const now = Date.now()
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
  }
  const entry = hits.get(ip)
  if (!entry || entry.reset <= now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS })
    return { limited: false, retryAfter: 0 }
  }
  entry.count++
  return { limited: entry.count > MAX_PER_WINDOW, retryAfter: Math.ceil((entry.reset - now) / 1000) }
}

// ---- small result cache ----------------------------------------------------
const CACHE_TTL_MS = 10 * 60_000
const cache = new Map<string, { at: number; outcome: LookupOutcome }>()

function fromCache(key: string): LookupOutcome | null {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key)
    return null
  }
  return hit.outcome
}

function toCache(key: string, outcome: LookupOutcome): void {
  if (cache.size >= 300) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, { at: Date.now(), outcome })
}

function fail(status: number, error: string, headers?: Record<string, string>) {
  return NextResponse.json({ ok: false, error }, { status, headers })
}

async function handle(req: NextRequest, q: unknown) {
  if (typeof q !== "string" || !q.trim()) return fail(400, "Paste a link, DOI or ISBN.")
  if (q.length > 2000) return fail(400, "That's too long to be a link, DOI or ISBN.")

  const detected = detectQuery(q)
  if (detected.kind === "invalid") return fail(400, detected.reason)

  const { limited, retryAfter } = rateLimited(clientIp(req))
  if (limited) return fail(429, "Too many lookups in a short time. Wait a moment and try again.", { "Retry-After": String(retryAfter) })

  const key = `${detected.kind}:${detected.value}`
  try {
    let outcome = fromCache(key)
    if (!outcome) {
      outcome =
        detected.kind === "doi"
          ? await lookupDoi(detected.value)
          : detected.kind === "isbn"
            ? await lookupIsbn(detected.value)
            : await lookupUrl(detected.value)
      toCache(key, outcome)
    }
    // Never trust upstream shapes: normalise, then validate.
    const result = LookupResultSchema.parse({
      type: outcome.result.type,
      fields: sanitizeFields(outcome.result.fields as unknown as Record<string, unknown>),
    })
    return NextResponse.json(
      { ok: true, source: detected.kind, result, note: outcome.note },
      { headers: { "Cache-Control": "private, max-age=300" } },
    )
  } catch (err) {
    if (err instanceof LookupFailure) return fail(err.status, err.message)
    console.error("citation-lookup failed", detected.kind, err instanceof Error ? err.message : err)
    return fail(502, "Something went wrong reading that source. Fill in the details by hand.")
  }
}

export async function GET(req: NextRequest) {
  return handle(req, req.nextUrl.searchParams.get("q"))
}

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return fail(400, "Send JSON like { \"q\": \"10.1000/xyz\" }.")
  }
  const q = body && typeof body === "object" ? (body as Record<string, unknown>).q : undefined
  return handle(req, q)
}
