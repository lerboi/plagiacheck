/**
 * APA 7th edition reference list entries and in-text citations.
 */
import { initials, surname } from "../names"
import { authorIs, pageLocator, type InText, type InTextOptions, type Src, type StyleImpl, type FormatContext } from "../src"
import { MONTHS, Out, doiUrl, editionLabel, pageRange, sentenceCase, shortTitle, titleCase, I, T } from "../text"
import type { Contributor, Run } from "../types"

function person(c: Contributor): string {
  if (c.kind === "org") return c.name ?? ""
  const ini = initials(c.given)
  return ini ? `${c.family}, ${ini}` : c.family ?? ""
}

/** Smith, J. A., Lee, K., & Chen, L. — up to 20 names, then the first 19, an ellipsis and the last. */
export function apaAuthors(list: Contributor[]): string {
  const n = list.map(person)
  if (n.length === 0) return ""
  if (n.length === 1) return n[0]
  if (n.length === 2) return `${n[0]}, & ${n[1]}`
  if (n.length <= 20) return `${n.slice(0, -1).join(", ")}, & ${n[n.length - 1]}`
  return `${n.slice(0, 19).join(", ")}, . . . ${n[n.length - 1]}`
}

const FULL_DATE_TYPES = new Set(["website", "newspaper", "video"])

function yearLabel(s: Src, suffix?: string): string {
  if (s.year) return s.year + (suffix ?? "")
  return suffix ? `n.d.-${suffix}` : "n.d."
}

function dateParen(s: Src, suffix?: string): string {
  const y = yearLabel(s, suffix)
  if (s.year && FULL_DATE_TYPES.has(s.type) && s.month !== null) {
    return `(${y}, ${MONTHS[s.month]}${s.day ? ` ${s.day}` : ""})`
  }
  return `(${y})`
}

function degreeLabel(s: Src): string {
  return s.degree === "masters" ? "Master’s thesis" : "Doctoral dissertation"
}

/** Title plus the bracketed description or parenthetical (edition, report number). */
function titleRuns(s: Src): Run[] {
  const o = new Out()
  const title = sentenceCase(s.title)
  const italic = s.type !== "journal" && s.type !== "newspaper"
  if (italic) o.i(title)
  else o.t(title)
  if (s.type === "book") {
    const ed = editionLabel(s.edition)
    if (ed) o.t(` (${ed})`)
  }
  if (s.type === "report" && s.number) o.t(` (Report No. ${s.number})`)
  if (s.type === "video") o.t(" [Video]")
  if (s.type === "thesis") {
    const published = !!(s.url || s.container || s.doi)
    if (published) o.t(` [${degreeLabel(s)}${s.publisher ? `, ${s.publisher}` : ""}]`)
    else o.t(` [Unpublished ${degreeLabel(s).toLowerCase()}]`)
  }
  return o.done()
}

function link(s: Src): string {
  if (s.doi) return doiUrl(s.doi)
  return s.url
}

export const apa: StyleImpl = {
  reference(s: Src, ctx: FormatContext): Run[] {
    const o = new Out()
    const authors = apaAuthors(s.authors)
    const date = dateParen(s, ctx.suffix)
    const title = titleRuns(s)

    if (authors) {
      o.t(authors).period().space().t(date).period()
      if (title.length) o.space().add(title).period()
    } else if (title.length) {
      // No author: the title moves to the author position.
      o.add(title).period().space().t(date).period()
    } else {
      o.t(date).period()
    }

    switch (s.type) {
      case "journal":
      case "newspaper": {
        if (s.container) {
          o.space().i(titleCase(s.container, "apa"))
          if (s.volume) o.t(", ").i(s.volume)
          if (s.issue) o.t(s.volume ? `(${s.issue})` : `, (${s.issue})`)
          if (s.pages) o.t(`, ${pageRange(s.pages)}`)
          o.period()
        }
        break
      }
      case "website":
        if (s.container && !authorIs(s, s.container)) o.space().t(s.container).period()
        break
      case "video":
        if (s.container) o.space().t(s.container).period()
        break
      case "book":
      case "report":
        if (s.publisher && !authorIs(s, s.publisher)) o.space().t(s.publisher).period()
        break
      case "thesis":
        if (s.url || s.container || s.doi) {
          if (s.container) o.space().t(s.container).period()
        } else if (s.publisher) {
          o.space().t(s.publisher).period()
        }
        break
    }

    const href = link(s)
    if (href) {
      // Retrieval dates are only for pages without a publication date, which may change.
      if (!s.doi && !s.year && s.accessed && (s.type === "website" || s.type === "video")) {
        o.space().t(`Retrieved ${MONTHS[s.accessed.month]} ${s.accessed.day}, ${s.accessed.year}, from ${href}`)
      } else {
        o.space().t(href)
      }
    }
    return o.done()
  },

  inText(s: Src, opts: InTextOptions): InText {
    const year = yearLabel(s, opts.suffix)
    const page = opts.page ? `, ${pageLocator(opts.page)}` : ""
    const a = s.authors
    if (!a.length) {
      const short = titleCase(shortTitle(s.title || "Untitled"), "apa")
      const italic = s.type !== "journal" && s.type !== "newspaper"
      const who: Run[] = italic ? I(short) : T(`“${short},”`)
      const sep = italic ? ", " : " "
      return {
        parenthetical: [...T("("), ...who, ...T(`${sep}${year}${page})`)],
        narrative: [...(italic ? I(short) : T(`“${short}”`)), ...T(` (${year}${page})`)],
      }
    }
    const names = a.map(surname)
    const paren = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} & ${names[1]}` : `${names[0]} et al.`
    const narr = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]} et al.`
    return {
      parenthetical: T(`(${paren}, ${year}${page})`),
      narrative: T(`${narr} (${year}${page})`),
    }
  },
}
