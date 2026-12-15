/**
 * Contributor helpers: initials, display names, parsing free-text names
 * from metadata, and author-list comparison for sorting.
 */
import { squash } from "./text"
import type { Contributor } from "./types"

/** True when the contributor has something to print. */
export function hasName(c: Contributor): boolean {
  return c.kind === "org" ? !!squash(c.name) : !!(squash(c.family) || squash(c.given))
}

/** Drop empty rows and tidy whitespace. A person with only one name is filed under it as a family name. */
export function cleanAuthors(list: Contributor[] | undefined): Contributor[] {
  return (list ?? []).filter(hasName).map((c): Contributor => {
    if (c.kind === "org") return { kind: "org", name: squash(c.name) }
    const family = squash(c.family)
    const given = squash(c.given)
    return family ? { kind: "person", given, family } : { kind: "person", given: "", family: given }
  })
}

/**
 * "John Ronald Reuel" -> "J. R. R."; "Jean-Paul" -> "J.-P."; already-initialled
 * "J.R." -> "J. R.". `spaced` false gives Harvard's "J.R.R.".
 */
export function initials(given: string | undefined, spaced = true): string {
  const parts = squash(given)
    .replace(/\./g, ". ")
    .split(/\s+/)
    .filter(Boolean)
  const out = parts.map((p) => {
    // A run of capitals like "JR" is two initials.
    if (/^\p{Lu}{2,3}$/u.test(p)) return p.split("").map((c) => `${c}.`).join(spaced ? " " : "")
    return p
      .split("-")
      .filter(Boolean)
      .map((seg) => {
        const ch = seg.match(/\p{L}/u)?.[0]
        return ch ? `${ch.toUpperCase()}.` : ""
      })
      .filter(Boolean)
      .join("-")
  })
  return out.filter(Boolean).join(spaced ? " " : "")
}

/** "Given Family" or the organisation name. */
export function fullName(c: Contributor): string {
  if (c.kind === "org") return squash(c.name)
  return [squash(c.given), squash(c.family)].filter(Boolean).join(" ")
}

/** "Family, Given" (or just one part if only one exists). */
export function invertedName(c: Contributor): string {
  if (c.kind === "org") return squash(c.name)
  const family = squash(c.family)
  const given = squash(c.given)
  return family && given ? `${family}, ${given}` : family || given
}

/** Family name, or organisation name. */
export function surname(c: Contributor): string {
  if (c.kind === "org") return squash(c.name)
  return squash(c.family) || squash(c.given)
}

/** Lowercased, accent-free key for sorting and comparing. */
export function sortable(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, "")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim()
}

export function authorKey(list: Contributor[]): string {
  return list.map((c) => sortable(c.kind === "org" ? squash(c.name) : `${squash(c.family)} ${squash(c.given)}`)).join("|")
}

export function sameAuthors(a: Contributor[], b: Contributor[]): boolean {
  return a.length > 0 && a.length === b.length && authorKey(a) === authorKey(b)
}

const ORG_WORDS =
  /\b(inc|ltd|llc|plc|gmbh|corp|corporation|company|co\.|university|college|school|institute|institution|organi[sz]ation|association|society|foundation|council|committee|commission|department|ministry|agency|bureau|office|centre|center|government|news|press|staff|team|editors|editorial|board|group|network|bank|trust|museum|library|hospital|clinic|service|services|authority|federation|union|club|channel|media|reuters|associated|limited|nations|world|national|international|journal|magazine|times|post|tribune|herald|guardian|bbc|cnn|npr|official)\b/i

const PARTICLES = new Set(["van", "von", "de", "del", "della", "der", "den", "di", "da", "du", "la", "le", "ter", "ten", "bin", "ibn", "al", "el", "dos", "das", "do", "st.", "mac"])

/**
 * Turn a name string from page metadata into a contributor. Handles
 * "Last, First", "First Middle Last", particles ("Ludwig van Beethoven"),
 * prefixes like "By" and "Dr", and recognises organisations.
 */
export function parseName(raw: string): Contributor | null {
  let s = squash(raw)
    .replace(/^by\s+/i, "")
    .replace(/^(dr|prof|professor|mr|mrs|ms|mx|sir)\.?\s+/i, "")
    .replace(/,?\s+(ph\.?d|md|m\.d\.|msc|mba|rn|dphil)\.?$/i, "")
    .trim()
  if (!s || s.length > 120) return null
  if (/^https?:|www\.|@|^\d+$/i.test(s)) return null
  if (ORG_WORDS.test(s)) return { kind: "org", name: s }
  if (s.includes(",")) {
    const [family, ...rest] = s.split(",")
    const given = squash(rest.join(" "))
    if (squash(family).split(" ").length > 3) return { kind: "org", name: s }
    return { kind: "person", family: squash(family), given }
  }
  s = s.replace(/\s+(jr|sr|ii|iii|iv)\.?$/i, "")
  const words = s.split(" ")
  if (words.length === 1 || words.length > 5) return { kind: "org", name: s }
  // Family name starts at the first lowercase particle (not the first word).
  let cut = words.length - 1
  for (let i = 1; i < words.length - 1; i++) {
    if (PARTICLES.has(words[i].toLowerCase()) && words[i] === words[i].toLowerCase()) {
      cut = i
      break
    }
  }
  return { kind: "person", given: words.slice(0, cut).join(" "), family: words.slice(cut).join(" ") }
}

/** Parse a list of names, dropping duplicates and junk. */
export function parseNames(list: string[], max = 30): Contributor[] {
  const out: Contributor[] = []
  const seen = new Set<string>()
  for (const raw of list) {
    // "A, B and C" in a single field.
    const pieces = /\s(and|&)\s/.test(raw) && !raw.includes(",") ? raw.split(/\s+(?:and|&)\s+/) : [raw]
    for (const piece of pieces) {
      const c = parseName(piece)
      if (!c) continue
      const key = authorKey([c])
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push(c)
      if (out.length >= max) return out
    }
  }
  return out
}
