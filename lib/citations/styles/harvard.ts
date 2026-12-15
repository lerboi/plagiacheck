/**
 * Harvard, following the widely used Cite Them Right conventions.
 */
import { initials, surname } from "../names"
import { pageLocator, type FormatContext, type InText, type InTextOptions, type Src, type StyleImpl } from "../src"
import { MONTHS, Out, doiUrl, editionLabel, sentenceCase, shortTitle, titleCase, I, T } from "../text"
import type { Contributor, Run } from "../types"

function person(c: Contributor): string {
  if (c.kind === "org") return c.name ?? ""
  const ini = initials(c.given, false)
  return ini ? `${c.family}, ${ini}` : c.family ?? ""
}

/** Smith, J.A.; Smith, J. and Lee, K.; Smith, J., Lee, K. and Chen, L.; four or more: Smith, J. et al. */
export function harvardAuthors(list: Contributor[]): string {
  const n = list.map(person)
  if (!n.length) return ""
  if (n.length === 1) return n[0]
  if (n.length === 2) return `${n[0]} and ${n[1]}`
  if (n.length === 3) return `${n[0]}, ${n[1]} and ${n[2]}`
  return `${n[0]} et al.`
}

function yearLabel(s: Src, suffix?: string): string {
  return s.year ? s.year + (suffix ?? "") : `no date${suffix ? ` ${suffix}` : ""}`
}

function accessedText(s: Src): string {
  const a = s.accessed
  return a ? `${a.day} ${MONTHS[a.month]} ${a.year}` : ""
}

function isQuotedTitle(s: Src): boolean {
  return s.type === "journal" || s.type === "newspaper"
}

/** Availability: DOI, or URL with the date it was accessed. */
function available(o: Out, s: Src): void {
  if (s.doi) {
    o.space().t(`Available at: ${doiUrl(s.doi)}.`)
  } else if (s.url) {
    o.space().t(`Available at: ${s.url}`)
    if (s.accessed) o.t(` (Accessed: ${accessedText(s)})`)
    o.t(".")
  }
}

export const harvard: StyleImpl = {
  reference(s: Src, ctx: FormatContext): Run[] {
    const o = new Out()
    const authors = harvardAuthors(s.authors)
    const year = `(${yearLabel(s, ctx.suffix)})`
    const title = sentenceCase(s.title)
    const quotedTitle = isQuotedTitle(s)
    const titleRuns: Run[] = !title ? [] : quotedTitle ? T(`‘${title}’`) : I(title)

    if (authors) {
      o.t(authors).space().t(year)
      if (titleRuns.length) o.space().add(titleRuns)
    } else {
      // No author: start with the title.
      o.add(titleRuns).space().t(year)
    }

    switch (s.type) {
      case "journal":
        if (s.container) o.t(authors ? ", " : " ").i(titleCase(s.container, "apa"))
        if (s.volume) o.t(`, ${s.volume}`)
        if (s.issue) o.t(s.volume ? `(${s.issue})` : `, (${s.issue})`)
        if (s.pages) o.t(`, ${pageLocator(s.pages)}`)
        o.period()
        break
      case "newspaper": {
        if (s.container) o.t(authors ? ", " : " ").i(titleCase(s.container, "apa"))
        if (s.month !== null) o.t(`, ${s.day ? `${s.day} ` : ""}${MONTHS[s.month]}`)
        if (s.pages) o.t(`, ${pageLocator(s.pages)}`)
        o.period()
        break
      }
      case "website":
      case "video":
        o.period()
        break
      case "book": {
        o.period()
        const ed = editionLabel(s.edition, "edn")
        if (ed) o.space().t(ed).period()
        const imp = s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place
        if (imp) o.space().t(imp).period()
        break
      }
      case "report": {
        o.period()
        if (s.number) o.space().t(`Report no. ${s.number}`).period()
        const imp = s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place
        if (imp) o.space().t(imp).period()
        break
      }
      case "thesis":
        o.period()
        o.space().t(s.degree === "masters" ? "Master’s thesis" : "PhD thesis").period()
        if (s.publisher) o.space().t(s.publisher).period()
        break
    }
    available(o, s)
    return o.done()
  },

  inText(s: Src, opts: InTextOptions): InText {
    const year = yearLabel(s, opts.suffix)
    const page = opts.page ? `, ${pageLocator(opts.page)}` : ""
    if (!s.authors.length) {
      const short = sentenceCase(shortTitle(s.title || "Untitled"))
      const who = isQuotedTitle(s) ? T(`‘${short}’`) : I(short)
      return { parenthetical: [...T("("), ...who, ...T(`, ${year}${page})`)], narrative: [...who, ...T(` (${year}${page})`)] }
    }
    const n = s.authors.map(surname)
    const who = n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} and ${n[1]}` : n.length === 3 ? `${n[0]}, ${n[1]} and ${n[2]}` : `${n[0]} et al.`
    return { parenthetical: T(`(${who}, ${year}${page})`), narrative: T(`${who} (${year}${page})`) }
  },
}
