import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * Fetch a public web page from the server without letting a URL reach our
 * own infrastructure (SSRF). Every hop of a redirect chain is re-checked:
 * http(s) only, default ports only, and the host must resolve exclusively to
 * public addresses. Bodies are size-capped and the whole call is time-boxed.
 */

export class SafeFetchError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SafeFetchError"
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + (parseInt(part, 10) & 255), 0) >>> 0
}

function inV4Range(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/")
  const mask = bits === "0" ? 0 : (~0 << (32 - parseInt(bits, 10))) >>> 0
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask)
}

const BLOCKED_V4 = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
]

export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) return !BLOCKED_V4.some((cidr) => inV4Range(ip, cidr))
  if (version === 6) {
    const lower = ip.toLowerCase()
    // IPv4-mapped (::ffff:a.b.c.d) — judge the embedded IPv4 address.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPublicAddress(mapped[1])
    if (lower === "::" || lower === "::1") return false
    const first = parseInt(lower.split(":")[0] || "0", 16)
    if ((first & 0xfe00) === 0xfc00) return false // fc00::/7 unique local
    if ((first & 0xffc0) === 0xfe80) return false // fe80::/10 link local
    if ((first & 0xff00) === 0xff00) return false // ff00::/8 multicast
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:")) return false
    return true
  }
  return false
}

async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SafeFetchError("Only http and https URLs are allowed")
  if (url.port && url.port !== "80" && url.port !== "443") throw new SafeFetchError("Non-standard ports are not allowed")
  if (url.username || url.password) throw new SafeFetchError("Credentials in URLs are not allowed")
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new SafeFetchError("That host is not allowed")
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true })
  if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
    throw new SafeFetchError("That host is not allowed")
  }
}

export interface SafeFetchResult {
  url: string
  status: number
  contentType: string
  body: string
}

export async function safeFetchText(
  input: string,
  opts: { timeoutMs?: number; maxBytes?: number; maxRedirects?: number; accept?: string; userAgent?: string } = {},
): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 6000
  const maxBytes = opts.maxBytes ?? 1_500_000
  const maxRedirects = opts.maxRedirects ?? 3
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let url = new URL(input)
    for (let hop = 0; hop <= maxRedirects; hop++) {
      await assertPublicUrl(url)
      const res = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": opts.userAgent ?? "Mozilla/5.0 (compatible; PlagiacheckBot/1.0; +https://www.plagiacheck.online)",
          Accept: opts.accept ?? "text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
          "Accept-Language": "en;q=0.9,*;q=0.5",
        },
      })
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location")
        if (!location) throw new SafeFetchError("Redirect without a location")
        url = new URL(location, url)
        continue
      }
      const contentType = res.headers.get("content-type") ?? ""
      const reader = res.body?.getReader()
      let received = 0
      const chunks: Uint8Array[] = []
      if (reader) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          received += value.length
          if (received > maxBytes) {
            chunks.push(value.subarray(0, Math.max(0, value.length - (received - maxBytes))))
            void reader.cancel()
            break
          }
          chunks.push(value)
        }
      }
      const bytes = new Uint8Array(Math.min(received, maxBytes))
      let offset = 0
      for (const c of chunks) {
        bytes.set(c, offset)
        offset += c.length
      }
      const charset = /charset=([\w-]+)/i.exec(contentType)?.[1] ?? "utf-8"
      let body: string
      try {
        body = new TextDecoder(charset).decode(bytes)
      } catch {
        body = new TextDecoder("utf-8").decode(bytes)
      }
      return { url: url.toString(), status: res.status, contentType, body }
    }
    throw new SafeFetchError("Too many redirects")
  } finally {
    clearTimeout(timer)
  }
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
