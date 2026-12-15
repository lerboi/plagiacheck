/**
 * IEEE reference style (numbered, initials first).
 */
import { initials } from "../names"
import { pageLocator, type FormatContext, type InText, type InTextOptions, type Src, type StyleImpl } from "../src"
import { MONTHS_IEEE, Out, editionLabel, joinRuns, quoted, sentenceCase, titleCase, I, T } from "../text"
import type { Contributor, Run } from "../types"

function person(c: Contributor): string {
  if (c.kind === "org") return c.name ?? ""
  const ini = initials(c.given)
  return ini ? `${ini} ${c.family}` : c.family ?? ""
}

/** J. Smith; J. Smith and K. Lee; J. Smith, K. Lee, and L. Chen; seven or more: J. Smith et al. */
export function ieeeAuthors(list: Contributor[]): string {
  const n = list.map(person)
  if (!n.length) return ""
  if (n.length === 1) return n[0]
  if (n.length === 2) return `${n[0]} and ${n[1]}`
  if (n.length <= 6) return `${n.slice(0, -1).join(", ")}, and ${n[n.length - 1]}`
  return `${n[0]} et al.`
}

function monthYear(s: Src): string {
  if (!s.year) return ""
  if (s.month === null) return s.year
  return `${MONTHS_IEEE[s.month]} ${s.year}`
}

function fullDate(s: Src): string {
  if (!s.year) return ""
  if (s.month === null) return s.year
  return s.day ? `${MONTHS_IEEE[s.month]} ${s.day}, ${s.year}` : `${MONTHS_IEEE[s.month]} ${s.year}`
}

function accessed(s: Src): string {
  const a = s.accessed
  return a ? `${MONTHS_IEEE[a.month]} ${a.day}, ${a.year}` : ""
}

/** [Online]. Available: URL */
function online(o: Out, s: Src, label = "[Online]"): void {
  if (s.url) o.space().t(`${label}. Available: ${s.url}`)
}

function imprint(s: Src): string {
  const pub = s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place
  return [pub, s.year].filter(Boolean).join(", ")
}

export const ieee: StyleImpl = {
  reference(s: Src, _ctx: FormatContext): Run[] {
    const o = new Out()
    const authors = ieeeAuthors(s.authors)
    const articleTitle = sentenceCase(s.title)

    switch (s.type) {
      case "journal":
      case "newspaper":
      case "report":
      case "thesis": {
        // Author, "Title," Container, details, date.
        if (authors) o.t(`${authors}, `)
        const details: Run[][] = []
        if (s.type === "journal" || s.type === "newspaper") {
          details.push(
            I(s.container ? titleCase(s.container) : ""),
            T(s.volume ? `vol. ${s.volume}` : ""),
            T(s.issue ? `no. ${s.issue}` : ""),
            T(s.pages ? pageLocator(s.pages) : ""),
            T(s.type === "newspaper" ? fullDate(s) : monthYear(s)),
          )
        } else if (s.type === "report") {
          details.push(T(s.publisher), T(s.place), T(s.number ? `Rep. ${s.number}` : ""), T(monthYear(s)))
        } else {
          details.push(T(s.degree === "masters" ? "M.S. thesis" : "Ph.D. dissertation"), T(s.publisher), T(s.place), T(s.year))
        }
        const body = joinRuns(details, ", ")
        if (articleTitle) o.t(body.length ? quoted(articleTitle, ",") : quoted(articleTitle, "."))
        if (body.length) o.space().add(body)
        if (s.doi) o.t(`, doi: ${s.doi}.`)
        else o.period()
        if (!s.doi) online(o, s)
        break
      }
      case "book": {
        // Author, Title, 2nd ed. Place: Publisher, Year.
        if (authors) o.t(`${authors}, `)
        const ed = editionLabel(s.edition)
        const title = titleCase(s.title)
        if (title) o.i(title)
        if (ed) o.t(`, ${ed}`)
        o.period()
        const imp = imprint(s)
        if (imp) o.space().t(imp)
        if (s.doi) o.t(`${imp ? "," : ""} doi: ${s.doi}.`)
        else {
          o.period()
          online(o, s)
        }
        break
      }
      case "website": {
        // Author. "Title." Site. URL (accessed Mon. D, YYYY).
        if (authors) o.t(authors).period().space()
        if (articleTitle) o.t(quoted(articleTitle, ".")).space()
        if (s.container) o.t(s.container).period()
        if (s.url) {
          o.space().t(s.url)
          if (s.accessed) o.t(` (accessed ${accessed(s)})`)
          o.t(".")
        }
        break
      }
      case "video": {
        // Creator. Title. (Date). Accessed: date. [Online Video]. Available: URL
        if (authors) o.t(authors).period().space()
        if (s.title) o.i(titleCase(s.title)).period()
        const d = fullDate(s)
        if (d) o.space().t(`(${d}).`)
        if (s.accessed) o.space().t(`Accessed: ${accessed(s)}.`)
        online(o, s, "[Online Video]")
        break
      }
    }
    return o.done()
  },

  inText(_s: Src, opts: InTextOptions): InText {
    const n = opts.number ?? 1
    const page = opts.page ? `, ${pageLocator(opts.page)}` : ""
    return { parenthetical: T(`[${n}${page}]`) }
  },
}
