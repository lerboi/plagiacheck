/**
 * Recognise what the user pasted into the quick-add box: a DOI, an ISBN or
 * a URL. Shared by the page (instant validation) and the lookup route.
 */

export type QueryKind = "doi" | "isbn" | "url"

export type Detected =
  | { kind: "doi"; value: string }
  | { kind: "isbn"; value: string }
  | { kind: "url"; value: string }
  | { kind: "invalid"; reason: string }

const DOI_RE = /^10\.\d{4,9}\/\S+$/

/** Strip "https://doi.org/", "doi:" and trailing punctuation. Returns "" if it isn't a DOI. */
export function normalizeDoi(raw: string | undefined): string {
  let s = (raw ?? "").trim()
  if (!s) return ""
  s = s.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "")
  try {
    if (/%[0-9a-f]{2}/i.test(s)) s = decodeURIComponent(s)
  } catch {
    // Keep the raw value.
  }
  s = s.replace(/[.,;)\]]+$/, "")
  return DOI_RE.test(s) ? s : ""
}

/** Digits (and a final X) only. */
export function compactIsbn(raw: string): string {
  return raw
    .replace(/^isbn(?:-1[03])?:?\s*/i, "")
    .replace(/[\s-]/g, "")
    .toUpperCase()
}

export function isValidIsbn10(s: string): boolean {
  if (!/^\d{9}[\dX]$/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 10; i++) {
    const v = s[i] === "X" ? 10 : Number(s[i])
    sum += v * (10 - i)
  }
  return sum % 11 === 0
}

export function isValidIsbn13(s: string): boolean {
  if (!/^\d{13}$/.test(s)) return false
  if (!/^97[89]/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
  return sum % 10 === 0
}

export function isbn10to13(s: string): string {
  const core = `978${s.slice(0, 9)}`
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3)
  return core + ((10 - (sum % 10)) % 10)
}

function looksLikeIsbn(raw: string): boolean {
  const s = compactIsbn(raw)
  return /^isbn/i.test(raw.trim()) || /^(\d{9}[\dX]|\d{13})$/.test(s)
}

/** Decide what the input is. URLs without a scheme ("example.com/page") get https://. */
export function detectQuery(input: string): Detected {
  const raw = (input ?? "").trim()
  if (!raw) return { kind: "invalid", reason: "Paste a link, DOI or ISBN." }
  if (raw.length > 2000) return { kind: "invalid", reason: "That's too long to be a link, DOI or ISBN." }

  const doi = normalizeDoi(raw)
  if (doi && (/^(doi:|10\.)/i.test(raw) || /doi\.org\//i.test(raw))) return { kind: "doi", value: doi }

  if (looksLikeIsbn(raw)) {
    const s = compactIsbn(raw)
    if (s.length === 10 && isValidIsbn10(s)) return { kind: "isbn", value: s }
    if (s.length === 13 && isValidIsbn13(s)) return { kind: "isbn", value: s }
    if (/^(\d{9}[\dX]|\d{13})$/.test(s)) {
      return { kind: "invalid", reason: "That ISBN's check digit doesn't match. Check for a typo." }
    }
    return { kind: "invalid", reason: "An ISBN has 10 or 13 digits." }
  }

  let urlText = raw
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(urlText)) {
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(urlText)) urlText = `https://${urlText}`
    else return { kind: "invalid", reason: "Paste a full link (https://...), a DOI (10.xxxx/...) or an ISBN." }
  }
  let url: URL
  try {
    url = new URL(urlText)
  } catch {
    return { kind: "invalid", reason: "That link doesn't look valid." }
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { kind: "invalid", reason: "Only http and https links can be cited automatically." }
  }
  // A doi.org link with an unusual DOI shape still goes to the DOI lookup.
  if (/^(dx\.)?doi\.org$/i.test(url.hostname)) {
    const d = normalizeDoi(url.pathname.slice(1))
    if (d) return { kind: "doi", value: d }
  }
  url.hash = ""
  return { kind: "url", value: url.toString() }
}
