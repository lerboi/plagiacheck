import { safeFetch } from "@/lib/citations/safe-fetch"

/**
 * Fetch a public web page from the server without letting a URL reach our
 * own infrastructure (SSRF). This wraps the hardened fetcher in
 * lib/citations/safe-fetch.ts: http(s) on default ports only, no
 * credentials, every resolved address must be public (IPv4 and IPv6), and
 * the address check runs inside the socket's DNS lookup so the connection
 * goes to the address that was checked (no DNS-rebinding window). Redirects
 * are re-checked hop by hop, bodies are capped and the call is time-boxed.
 */

export { SafeFetchError, isBlockedIp } from "@/lib/citations/safe-fetch"

export interface SafeFetchResult {
  url: string
  status: number
  contentType: string
  body: string
}

/** Fetch an HTML or plain-text page. Throws SafeFetchError on any refusal or failure. */
export async function safeFetchText(
  input: string,
  opts: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number; userAgent?: string } = {},
): Promise<SafeFetchResult> {
  const page = await safeFetch(input, {
    accept: "page",
    timeoutMs: opts.timeoutMs,
    maxBytes: opts.maxBytes,
    maxRedirects: opts.maxRedirects,
    userAgent: opts.userAgent ?? "Mozilla/5.0 (compatible; PlagiacheckSourceCheck/1.0)",
  })
  return { url: page.url, status: 200, contentType: page.contentType, body: page.body }
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m
    }
    return ENTITIES[code.toLowerCase()] ?? m
  })
}

/** Readable text of an HTML page (scripts, styles, nav chrome removed). */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(nav|footer|header|aside|form)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim()
}

/** <title> of an HTML page, if any. */
export function htmlTitle(html: string): string | null {
  const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1]
  const title = og ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
  return title ? decodeEntities(title).replace(/\s+/g, " ").trim().slice(0, 200) : null
}
