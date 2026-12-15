/**
 * Chicago Manual of Style, 17th edition: bibliography entries for the
 * notes-bibliography system and reference-list entries for author-date.
 */
import { fullName, invertedName, surname } from "../names"
import type { FormatContext, InText, InTextOptions, Src, StyleImpl } from "../src"
import { MONTHS, Out, doiUrl, editionLabel, pageRange, quoted, shortTitle, titleCase, I, T } from "../text"
import type { Contributor, Run } from "../types"

const DASH3 = "———"

/** Smith, John, Kate Lee, and Li Chen. More than ten: the first seven, then et al. */
export function chicagoAuthors(list: Contributor[]): string {
  if (!list.length) return ""
  if (list.length === 1) return invertedName(list[0])
  if (list.length === 2) return `${invertedName(list[0])}, and ${fullName(list[1])}`
  if (list.length > 10) return `${[invertedName(list[0]), ...list.slice(1, 7).map(fullName)].join(", ")}, et al`
  const rest = list.slice(1).map(fullName)
  return `${invertedName(list[0])}, ${rest.slice(0, -1).join(", ")}${rest.length > 1 ? ", " : ""}and ${rest[rest.length - 1]}`
}

function fullDate(s: Src): string {
  if (!s.year) return ""
  if (s.month === null) return s.year
  return s.day ? `${MONTHS[s.month]} ${s.day}, ${s.year}` : `${MONTHS[s.month]} ${s.year}`
}

function accessed(s: Src): string {
  const a = s.accessed
  return a ? `Accessed ${MONTHS[a.month]} ${a.day}, ${a.year}` : ""
}

function link(s: Src): string {
  return s.doi ? doiUrl(s.doi) : s.url
}

/** "Place: Publisher, Year" with whichever parts exist. */
function imprint(s: Src, withYear: boolean): string {
  const pub = s.place && s.publisher ? `${s.place}: ${s.publisher}` : s.publisher || s.place
  const year = withYear ? s.year || "n.d." : ""
  return [pub, year].filter(Boolean).join(", ")
}

function degree(s: Src): string {
  return s.degree === "masters" ? "Master’s thesis" : "PhD diss."
}

function platformVideo(s: Src): string {
  return `${s.container || "Online"} video`
}

function yearLabel(s: Src, suffix?: string): string {
  return s.year ? s.year + (suffix ?? "") : `n.d.${suffix ? `-${suffix}` : ""}`
}

function isQuotedTitle(s: Src): boolean {
  return s.type !== "book" && s.type !== "report"
}

/** Title as runs: quoted for articles, pages, videos and theses; italic for books and reports. */
function titlePart(s: Src): Run[] {
  const t = titleCase(s.title)
  if (!t) return []
  return isQuotedTitle(s) ? T(quoted(t, ".")) : [...I(t), ...T(".")]
}

function notesBibliography(s: Src, ctx: FormatContext): Run[] {
  const o = new Out()
  const authors = chicagoAuthors(s.authors)
  if (authors) o.t(ctx.repeatAuthor ? DASH3 : authors).period()
  const title = titlePart(s)
  if (title.length) o.space().add(title)

  switch (s.type) {
    case "journal": {
      if (s.container) o.space().i(titleCase(s.container))
      if (s.volume) o.t(` ${s.volume}`)
      if (s.issue) o.t(`${s.volume ? "," : ""} no. ${s.issue}`)
      const when = s.year ? (s.month !== null ? `${MONTHS[s.month]} ${s.year}` : s.year) : "n.d."
      o.t(` (${when})`)
      if (s.pages) o.t(`: ${pageRange(s.pages)}`)
      o.period()
      break
    }
    case "newspaper":
      if (s.container) o.space().i(titleCase(s.container))
      if (s.year) o.t(`${s.container ? ", " : " "}${fullDate(s)}`)
      o.period()
      break
    case "website":
      if (s.container) o.space().t(s.container).period()
      if (s.year) o.space().t(fullDate(s)).period()
      else if (s.accessed) o.space().t(accessed(s)).period()
      break
    case "video":
      o.space().t(platformVideo(s))
      if (s.year) o.t(`, ${fullDate(s)}`)
      o.period()
      break
    case "book": {
      const ed = editionLabel(s.edition)
      if (ed) o.space().t(ed).period()
      const imp = imprint(s, true)
      if (imp) o.space().t(imp).period()
      break
    }
    case "report": {
      if (s.number) o.space().t(`Report No. ${s.number}`).period()
      const imp = imprint(s, true)
      if (imp) o.space().t(imp).period()
      break
    }
    case "thesis":
      o.space().t([degree(s), s.publisher, s.year || "n.d."].filter(Boolean).join(", ")).period()
      break
  }
  const href = link(s)
  if (href) o.space().t(href).period()
  return o.done()
}

function authorDate(s: Src, ctx: FormatContext): Run[] {
  const o = new Out()
  const authors = chicagoAuthors(s.authors)
  const year = yearLabel(s, ctx.suffix)
  const title = titlePart(s)
  if (authors) {
    o.t(ctx.repeatAuthor ? DASH3 : authors).period().space().t(year).period()
    if (title.length) o.space().add(title)
  } else {
    if (title.length) o.add(title)
    o.space().t(year).period()
  }

  switch (s.type) {
    case "journal":
      if (s.container) o.space().i(titleCase(s.container))
      if (s.volume) o.t(` ${s.volume}`)
      if (s.issue) o.t(` (${s.issue})`)
      if (s.pages) o.t(`: ${pageRange(s.pages)}`)
      o.period()
      break
    case "newspaper":
      if (s.container) o.space().i(titleCase(s.container))
      if (s.year && s.month !== null) o.t(`${s.container ? ", " : " "}${fullDate(s)}`)
      o.period()
      break
    case "website":
      if (s.container) o.space().t(s.container).period()
      if (s.year && s.month !== null) o.space().t(fullDate(s)).period()
      else if (!s.year && s.accessed) o.space().t(accessed(s)).period()
      break
    case "video":
      o.space().t(platformVideo(s))
      if (s.year && s.month !== null) o.t(`, ${fullDate(s)}`)
      o.period()
      break
    case "book": {
      const ed = editionLabel(s.edition)
      if (ed) o.space().t(ed).period()
      const imp = imprint(s, false)
      if (imp) o.space().t(imp).period()
      break
    }
    case "report": {
      if (s.number) o.space().t(`Report No. ${s.number}`).period()
      const imp = imprint(s, false)
      if (imp) o.space().t(imp).period()
      break
    }
    case "thesis":
      o.space().t([degree(s), s.publisher].filter(Boolean).join(", ")).period()
      break
  }
  const href = link(s)
  if (href) o.space().t(href).period()
  return o.done()
}

function whoInText(list: Contributor[]): string {
  const n = list.map(surname)
  if (n.length === 1) return n[0]
  if (n.length === 2) return `${n[0]} and ${n[1]}`
  if (n.length === 3) return `${n[0]}, ${n[1]}, and ${n[2]}`
  return `${n[0]} et al.`
}

export const chicagoNotes: StyleImpl = {
  reference: notesBibliography,
  inText(s: Src, opts: InTextOptions): InText {
    // Shortened note: Smith, Short Title, 12.
    const short = titleCase(shortTitle(s.title || "Untitled"))
    const page = opts.page ? pageRange(opts.page.replace(/^pp?\.\s*/i, "")) : ""
    const parts: Run[] = []
    if (s.authors.length) parts.push(...T(`${whoInText(s.authors)}, `))
    if (isQuotedTitle(s)) parts.push(...T(page ? quoted(short, ",") : quoted(short, ".")))
    else parts.push(...I(short), ...T(page ? "," : "."))
    if (page) parts.push(...T(` ${page}.`))
    return { parenthetical: parts }
  },
}

export const chicagoAuthorDate: StyleImpl = {
  reference: authorDate,
  inText(s: Src, opts: InTextOptions): InText {
    const year = yearLabel(s, opts.suffix)
    const page = opts.page ? `, ${pageRange(opts.page.replace(/^pp?\.\s*/i, ""))}` : ""
    if (!s.authors.length) {
      const short = titleCase(shortTitle(s.title || "Untitled"))
      const who = isQuotedTitle(s) ? T(`“${short}”`) : I(short)
      return { parenthetical: [...T("("), ...who, ...T(` ${year}${page})`)], narrative: [...who, ...T(` (${year}${page})`)] }
    }
    const who = whoInText(s.authors)
    return { parenthetical: T(`(${who} ${year}${page})`), narrative: T(`${who} (${year}${page})`) }
  },
}
