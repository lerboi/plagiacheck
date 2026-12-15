/** Minimal HTML/XML text helpers for metadata parsing (no DOM needed). */

const NAMED: Record<string, string> = {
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
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  laquo: "«",
  raquo: "»",
  bull: "•",
  eacute: "é",
  egrave: "è",
  aacute: "á",
  agrave: "à",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  ccedil: "ç",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
  szlig: "ß",
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return m
      try {
        return String.fromCodePoint(n)
      } catch {
        return m
      }
    }
    return NAMED[code.toLowerCase()] ?? m
  })
}

/** Remove tags (including JATS markup in Crossref titles) and decode entities. */
export function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim()
}

/** Parse the attributes of a single start tag into a lowercase-keyed map. */
export function parseAttributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  const body = tag.replace(/^<\s*[a-z0-9:-]+/i, "").replace(/\/?>$/, "")
  const re = /([^\s=/>"']+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) {
    const key = m[1].toLowerCase()
    if (key in out) continue
    out[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "")
  }
  return out
}
