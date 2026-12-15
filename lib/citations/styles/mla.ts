/**
 * MLA 9th edition Works Cited entries and in-text citations.
 */
import { fullName, invertedName, surname } from "../names"
import { authorIs, type FormatContext, type InText, type InTextOptions, type Src, type StyleImpl } from "../src"
import { MONTHS_MLA, Out, doiUrl, editionLabel, isPageRange, joinRuns, pageRange, quoted, shortTitle, stripProtocol, titleCase, I, T } from "../text"
import type { Contributor, Run } from "../types"

/** Smith, John; Smith, John, and Kate Lee; Smith, John, et al. */
export function mlaAuthors(list: Contributor[]): string {
  if (!list.length) return ""
  if (list.length === 1) return invertedName(list[0])
  if (list.length === 2) return `${invertedName(list[0])}, and ${fullName(list[1])}`
  return `${invertedName(list[0])}, et al`
}

function mlaDate(s: Src): string {
  if (!s.year) return ""
  if (s.month === null) return s.year
  return `${s.day ? `${s.day} ` : ""}${MONTHS_MLA[s.month]} ${s.year}`
}

function accessedDate(s: Src): string {
  const a = s.accessed
  return a ? `${a.day} ${MONTHS_MLA[a.month]} ${a.year}` : ""
}

function pages(s: Src): string {
  if (!s.pages) return ""
  return `${isPageRange(s.pages) ? "pp." : "p."} ${pageRange(s.pages, "-")}`
}

function location(s: Src): string {
  if (s.doi) return doiUrl(s.doi)
  return s.url ? stripProtocol(s.url) : ""
}

/** Omit an organisation author that is also the publisher or the website; it is listed there instead. */
function dropAuthor(s: Src): boolean {
  return s.authors.length === 1 && s.authors[0].kind === "org" && (authorIs(s, s.publisher) || authorIs(s, s.container))
}

/** Is the work's own title italic (stand-alone) or quoted (part of a container)? */
function italicTitle(s: Src): boolean {
  if (s.type === "book" || s.type === "report" || s.type === "thesis") return true
  if (s.type === "website") return !s.container
  return false
}

export const mla: StyleImpl = {
  reference(s: Src, ctx: FormatContext): Run[] {
    const o = new Out()
    const authors = dropAuthor(s) ? "" : mlaAuthors(s.authors)
    if (authors) o.t(ctx.repeatAuthor ? "---" : authors).period()

    const title = titleCase(s.title)
    if (title) {
      o.space()
      if (italicTitle(s)) o.i(title).period()
      else o.t(quoted(title, "."))
    }

    const date = mlaDate(s)
    const loc = location(s)
    const showPublisher = s.publisher && !(s.type === "website" && (s.publisher === s.container || authorIs(s, s.publisher)))
    let elements: (Run[] | null)[] = []

    switch (s.type) {
      case "journal":
      case "newspaper":
        elements = [
          I(s.container ? titleCase(s.container) : ""),
          T(s.volume ? `vol. ${s.volume}` : ""),
          T(s.issue ? `no. ${s.issue}` : ""),
          T(date),
          T(pages(s)),
          T(loc),
        ]
        break
      case "website":
        elements = [I(s.container), T(showPublisher ? s.publisher : ""), T(date), T(loc)]
        break
      case "video":
        elements = [I(s.container), T(date), T(loc)]
        break
      case "book":
        elements = [T(editionLabel(s.edition)), T(s.publisher), T(s.year), T(loc)]
        break
      case "report":
        elements = [T(editionLabel(s.edition)), T(s.publisher), T(s.number ? `no. ${s.number}` : ""), T(date), T(loc)]
        break
      case "thesis": {
        // Author. Title. Year. University, PhD dissertation. Database, URL.
        if (s.year) o.space().t(s.year).period()
        const kind = s.degree === "masters" ? "MA thesis" : "PhD dissertation"
        o.space().add(joinRuns([T(s.publisher), T(kind)], ", ")).period()
        elements = [I(s.container), T(loc)]
        break
      }
    }

    const body = joinRuns(elements, ", ")
    if (body.length) o.space().add(body).period()

    // MLA recommends an access date when a source has no publication date.
    if (!s.year && s.accessed && (s.url || s.type === "website" || s.type === "video")) {
      o.space().t(`Accessed ${accessedDate(s)}.`)
    }
    return o.done()
  },

  inText(s: Src, opts: InTextOptions): InText {
    const page = opts.page ? ` ${pageRange(opts.page.replace(/^pp?\.\s*/i, ""), "-")}` : ""
    const a = dropAuthor(s) ? [] : s.authors
    if (!a.length) {
      const short = titleCase(shortTitle(s.title || "Untitled"))
      const who = italicTitle(s) ? I(short) : T(`“${short}”`)
      return { parenthetical: [...T("("), ...who, ...T(`${page})`)], narrative: who }
    }
    const names = a.map(surname)
    const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]} et al.`
    const narrative = a.length === 1 ? fullName(a[0]) : a.length === 2 ? `${fullName(a[0])} and ${fullName(a[1])}` : `${fullName(a[0])} et al.`
    return {
      parenthetical: T(`(${who}${page})`),
      narrative: T(page ? `${narrative} (${page.trim()})` : narrative),
    }
  },
}
