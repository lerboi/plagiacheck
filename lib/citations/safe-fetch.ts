/**
 * Server-only fetch for user-supplied URLs (citation lookup), hardened
 * against SSRF:
 *  - http/https only, default ports only, no credentials in the URL;
 *  - every address the host resolves to must be public (IPv4 and IPv6,
 *    including loopback, private, link-local/metadata, CGNAT, ULA, NAT64,
 *    6to4/Teredo and IPv4-mapped forms);
 *  - the check runs inside the socket's DNS lookup, so the connection goes
 *    to the address that was checked (no DNS-rebinding window);
 *  - at most 3 redirects, each hop re-checked; one 6 s deadline overall;
 *  - only the allowed content types; bodies capped (default 1.5 MB).
 */
import dns from "node:dns"
import http from "node:http"
import https from "node:https"
import net from "node:net"
import type { Readable } from "node:stream"
import zlib from "node:zlib"

export type FetchErrorCode = "blocked" | "timeout" | "not-found" | "http" | "type" | "network" | "redirects"

export class SafeFetchError extends Error {
  code: FetchErrorCode
  status?: number
  constructor(code: FetchErrorCode, message: string, status?: number) {
    super(message)
    this.name = "SafeFetchError"
    this.code = code
    this.status = status
  }
}

// ---------------------------------------------------------------------------
// Address checks
// ---------------------------------------------------------------------------

function v4ToInt(ip: string): number | null {
  const parts = ip.split(".")
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const v = Number(p)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n
}

const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT (also some cloud metadata, e.g. 100.100.100.200)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, cloud metadata (169.254.169.254)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
]

function v4Blocked(n: number): boolean {
  return V4_BLOCKS.some(([base, bits]) => {
    const b = v4ToInt(base)!
    const size = 2 ** (32 - bits)
    return n >= b && n < b + size
  })
}

/** Parse an IPv6 address into eight 16-bit groups (handles "::" and a dotted IPv4 tail). */
export function parseIPv6(input: string): number[] | null {
  let ip = input.toLowerCase().replace(/^\[|\]$/g, "")
  const zone = ip.indexOf("%")
  if (zone >= 0) ip = ip.slice(0, zone)
  const v4tail = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip)
  if (v4tail) {
    const n = v4ToInt(v4tail[1])
    if (n === null) return null
    ip = ip.slice(0, -v4tail[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const halves = ip.split("::")
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(":") : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail]
  const out: number[] = []
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    out.push(parseInt(g, 16))
  }
  return out.length === 8 ? out : null
}

/** True if a literal IP address must not be contacted. Unparseable input counts as blocked. */
export function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip.replace(/^\[|\]$/g, "").split("%")[0])
  if (kind === 4) {
    const n = v4ToInt(ip)
    return n === null || v4Blocked(n)
  }
  if (kind !== 6) return true
  const g = parseIPv6(ip)
  if (!g) return true
  const embedded = (hi: number, lo: number) => v4Blocked(hi * 65536 + lo)
  // ::ffff:a.b.c.d (IPv4-mapped): judge the IPv4 address.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return embedded(g[6], g[7])
  // 6to4 (2002::/16) embeds an IPv4 address in groups 1-2.
  if (g[0] === 0x2002) return embedded(g[1], g[2])
  // Only global unicast (2000::/3) is reachable; this excludes ::, ::1, IPv4-compatible,
  // 64:ff9b:: (NAT64), 100:: (discard), fc00::/7 (ULA), fe80::/10, fec0::/10 and ff00::/8.
  if ((g[0] & 0xe000) !== 0x2000) return true
  // 2001::/23 (IETF assignments incl. Teredo 2001::/32) and 2001:db8::/32 (documentation).
  if (g[0] === 0x2001 && (g[1] < 0x0200 || g[1] === 0x0db8)) return true
  return false
}

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|intranet|lan|home\.arpa|localdomain)$/i

/** Validate a URL before contacting it. Throws SafeFetchError("blocked"). */
export function assertFetchableUrl(url: URL): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SafeFetchError("blocked", "Only http and https links can be fetched.")
  if (url.username || url.password) throw new SafeFetchError("blocked", "Links with a username or password can't be fetched.")
  const defaultPort = url.protocol === "https:" ? "443" : "80"
  if (url.port && url.port !== defaultPort) throw new SafeFetchError("blocked", "Links with a custom port can't be fetched.")
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (!host || BLOCKED_HOST.test(host) || (!net.isIP(host) && !host.includes("."))) {
    throw new SafeFetchError("blocked", "That address can't be fetched.")
  }
  if (net.isIP(host) && isBlockedIp(host)) throw new SafeFetchError("blocked", "That address can't be fetched.")
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void

/** dns.lookup replacement for sockets: resolves, rejects any non-public answer, and connects only to checked addresses. */
function guardedLookup(hostname: string, options: dns.LookupOptions | number | LookupCallback, cb?: LookupCallback): void {
  const callback = (typeof options === "function" ? options : cb) as LookupCallback
  const opts: dns.LookupOptions = typeof options === "object" && options ? options : {}
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, "")
    const list = (addresses as dns.LookupAddress[]).filter((a) => !opts.family || a.family === opts.family)
    if (!list.length || (addresses as dns.LookupAddress[]).some((a) => isBlockedIp(a.address))) {
      const e = new SafeFetchError("blocked", "That address can't be fetched.") as unknown as NodeJS.ErrnoException
      return callback(e, "")
    }
    if (opts.all) callback(null, list)
    else callback(null, list[0].address, list[0].family)
  })
}

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

export interface SafeFetchOptions {
  /** "html" accepts text/html and application/xhtml+xml; "page" also accepts text/plain; "json" accepts JSON. */
  accept: "html" | "page" | "json"
  timeoutMs?: number
  maxBytes?: number
  maxRedirects?: number
  userAgent?: string
}

export interface SafeFetchResult {
  url: string
  contentType: string
  body: string
  /** True when the body was cut at maxBytes. */
  truncated: boolean
}

function requestOnce(url: URL, signal: AbortSignal, opts: SafeFetchOptions): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http
    const req = mod.request(
      url,
      {
        method: "GET",
        agent: false,
        lookup: guardedLookup as unknown as net.LookupFunction,
        signal,
        headers: {
          "User-Agent": opts.userAgent ?? "Mozilla/5.0 (compatible; PlagiacheckCitationLookup/1.0)",
          Accept:
            opts.accept === "json"
              ? "application/json"
              : opts.accept === "page"
                ? "text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8"
                : "text/html,application/xhtml+xml;q=0.9",
          "Accept-Language": "en;q=0.9,*;q=0.5",
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      resolve,
    )
    req.on("error", reject)
    req.end()
  })
}

function decodedStream(res: http.IncomingMessage): Readable {
  const enc = String(res.headers["content-encoding"] ?? "").toLowerCase().trim()
  const z =
    enc === "gzip" || enc === "x-gzip"
      ? zlib.createGunzip()
      : enc === "deflate"
        ? zlib.createInflate()
        : enc === "br"
          ? zlib.createBrotliDecompress()
          : null
  if (!z) return res
  // pipe() doesn't forward errors; do it so a reset connection doesn't hang the read.
  res.on("error", (e) => z.destroy(e))
  return res.pipe(z)
}

async function readCapped(stream: Readable, maxBytes: number): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const chunks: Buffer[] = []
  let total = 0
  let truncated = false
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    if (total + buf.length > maxBytes) {
      chunks.push(buf.subarray(0, maxBytes - total))
      total = maxBytes
      truncated = true
      break
    }
    chunks.push(buf)
    total += buf.length
  }
  if (truncated) stream.destroy()
  return { bytes: new Uint8Array(Buffer.concat(chunks, total)), truncated }
}

function decodeText(bytes: Uint8Array, contentType: string): string {
  let charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]
  if (!charset) {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096))
    charset = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1]
  }
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes)
  } catch {
    return new TextDecoder("utf-8").decode(bytes)
  }
}

function networkError(err: unknown, signal: AbortSignal): SafeFetchError {
  if (err instanceof SafeFetchError) return err
  if (signal.aborted) return new SafeFetchError("timeout", "The page took too long to respond.")
  const code = (err as NodeJS.ErrnoException)?.code
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return new SafeFetchError("not-found", "We couldn't find that website. Check the link.")
  if (code === "CERT_HAS_EXPIRED" || code?.startsWith("ERR_TLS") || code?.includes("CERT")) {
    return new SafeFetchError("network", "That site's security certificate couldn't be verified.")
  }
  return new SafeFetchError("network", "We couldn't reach that page.")
}

export async function safeFetch(input: string, opts: SafeFetchOptions): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 6000
  const maxBytes = opts.maxBytes ?? 1_500_000
  const maxRedirects = opts.maxRedirects ?? 3
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let url: URL
    try {
      url = new URL(input)
    } catch {
      throw new SafeFetchError("blocked", "That link doesn't look valid.")
    }
    for (let hop = 0; ; hop++) {
      assertFetchableUrl(url)
      let res: http.IncomingMessage
      try {
        res = await requestOnce(url, controller.signal, opts)
      } catch (err) {
        throw networkError(err, controller.signal)
      }
      const status = res.statusCode ?? 0
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume()
        if (hop >= maxRedirects) throw new SafeFetchError("redirects", "That link redirects too many times.")
        try {
          url = new URL(res.headers.location, url)
        } catch {
          throw new SafeFetchError("network", "That link redirects somewhere invalid.")
        }
        continue
      }
      if (status === 404 || status === 410) {
        res.resume()
        throw new SafeFetchError("http", "That page wasn't found (404).", status)
      }
      if (status < 200 || status >= 300) {
        res.resume()
        throw new SafeFetchError("http", status === 401 || status === 403 ? "That site doesn't allow automatic access." : `The site answered with an error (${status}).`, status)
      }
      const contentType = String(res.headers["content-type"] ?? "").toLowerCase()
      const ok =
        opts.accept === "json"
          ? /application\/([\w.+-]+\+)?json/.test(contentType)
          : opts.accept === "page"
            ? /text\/html|application\/xhtml\+xml|text\/plain/.test(contentType)
            : /text\/html|application\/xhtml\+xml/.test(contentType)
      if (!ok) {
        res.resume()
        const what = /pdf/.test(contentType) ? "a PDF" : contentType.split(";")[0] || "not a web page"
        throw new SafeFetchError("type", `That link is ${what}, so there's no page data to read.`)
      }
      try {
        const { bytes, truncated } = await readCapped(decodedStream(res), maxBytes)
        return { url: url.toString(), contentType, body: decodeText(bytes, contentType), truncated }
      } catch (err) {
        throw networkError(err, controller.signal)
      }
    }
  } finally {
    clearTimeout(timer)
  }
}
