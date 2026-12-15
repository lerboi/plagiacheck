/**
 * Read citation metadata from a web page's HTML: Highwire citation_* tags
 * (journals, repositories), JSON-LD (Article, NewsArticle, ScholarlyArticle,
 * Book, VideoObject...), OpenGraph, Dublin Core, <title> and the canonical
 * link. Regex based: runs on the server without a DOM.
 */
import { normalizeDoi } from "./identifiers"
import { decodeEntities, parseAttributes, stripTags } from "./markup"
import { parseName, parseNames, sortable } from "./names"
import { parseLooseDate } from "./text"
import type { CitationFields, Contributor, LookupResult, SourceType } from "./types"

type Json = Record<string, unknown>
const asObj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null)
const asStr = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "")
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])

interface PageData {
  meta: Map<string, string[]>
  title: string
  canonical: string
  jsonld: Json[]
  /** YouTube-style microdata author (<span itemprop="author"><link itemprop="name" content="...">). */
  microAuthor: string
}

export function extractPageData(html: string): PageData {
  const meta = new Map<string, string[]>()
  const metaRe = /<meta\b[^>]*>/gi
  let m: RegExpExecArray | null
  while ((m = metaRe.exec(html))) {
    const a = parseAttributes(m[0])
    const key = (a.name || a.property || a.itemprop || "").trim().toLowerCase()
    const value = (a.content ?? "").trim()
    if (!key || !value) continue
    const arr = meta.get(key) ?? []
    if (arr.length < 100) arr.push(value)
    meta.set(key, arr)
  }

  let canonical = ""
  const linkRe = /<link\b[^>]*>/gi
  while ((m = linkRe.exec(html))) {
    const a = parseAttributes(m[0])
    if ((a.rel ?? "").toLowerCase().split(/\s+/).includes("canonical") && a.href) {
      canonical = a.href.trim()
      break
    }
  }

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  const title = titleMatch ? stripTags(titleMatch[1]) : ""

  const jsonld: Json[] = []
  const scriptRe = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
  while ((m = scriptRe.exec(html)) && jsonld.length < 200) {
    const raw = m[1]
      .trim()
      .replace(/^<!--|-->$/g, "")
      .replace(/^\s*\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>\s*$/g, "")
    try {
      collectNodes(JSON.parse(raw), jsonld, 0)
    } catch {
      // Ignore malformed blocks.
    }
  }

  let microAuthor = ""
  const authorIdx = html.search(/itemprop\s*=\s*["']author["']/i)
  if (authorIdx >= 0) {
    const chunk = html.slice(authorIdx, authorIdx + 600)
    const nm = /<(?:link|meta)\b[^>]*itemprop\s*=\s*["']name["'][^>]*>/i.exec(chunk)
    if (nm) microAuthor = parseAttributes(nm[0]).content ?? ""
  }

  return { meta, title, canonical, jsonld, microAuthor: microAuthor.trim() }
}

function collectNodes(v: unknown, out: Json[], depth: number): void {
  if (depth > 4 || out.length >= 200) return
  if (Array.isArray(v)) {
    for (const x of v) collectNodes(x, out, depth + 1)
    return
  }
  const o = asObj(v)
  if (!o) return
  if (o["@type"]) out.push(o)
  if (o["@graph"]) collectNodes(o["@graph"], out, depth + 1)
  // Some sites nest the article under mainEntity.
  if (asObj(o.mainEntity)) collectNodes(o.mainEntity, out, depth + 1)
}

const typesOf = (node: Json): string[] => list(node["@type"]).map((t) => asStr(t).toLowerCase())

const NODE_PRIORITY: [string, SourceType][] = [
  ["scholarlyarticle", "journal"],
  ["medicalscholarlyarticle", "journal"],
  ["newsarticle", "newspaper"],
  ["reportagenewsarticle", "newspaper"],
  ["analysisnewsarticle", "newspaper"],
  ["opinionnewsarticle", "newspaper"],
  ["videoobject", "video"],
  ["book", "book"],
  ["report", "report"],
  ["thesis", "thesis"],
  ["article", "website"],
  ["blogposting", "website"],
  ["techarticle", "website"],
  ["webpage", "website"],
  ["medicalwebpage", "website"],
]

function bestNode(nodes: Json[]): { node: Json; type: SourceType } | null {
  for (const [t, type] of NODE_PRIORITY) {
    const node = nodes.find((n) => typesOf(n).includes(t))
    if (node) return { node, type }
  }
  return null
}

function ldName(v: unknown): string {
  if (typeof v === "string") return v
  const o = asObj(Array.isArray(v) ? v[0] : v)
  return o ? asStr(o.name) || asStr(o.headline) : ""
}

function ldAuthors(v: unknown): Contributor[] {
  const out: Contributor[] = []
  for (const a of list(v).slice(0, 50)) {
    if (typeof a === "string") {
      const c = parseName(a)
      if (c) out.push(c)
      continue
    }
    const o = asObj(a)
    if (!o) continue
    const name = stripTags(asStr(o.name) || [asStr(o.givenName), asStr(o.familyName)].filter(Boolean).join(" "))
    if (!name || /^https?:/i.test(name)) continue
    const isOrg = typesOf(o).some((t) => t.includes("organization") || t === "corporation" || t === "newsmediaorganization")
    if (isOrg) {
      out.push({ kind: "org", name })
    } else if (asStr(o.familyName)) {
      out.push({ kind: "person", given: stripTags(asStr(o.givenName)), family: stripTags(asStr(o.familyName)) })
    } else {
      const c = parseName(name)
      // A schema.org Person is a person even if the name contains a word like "News".
      if (c) out.push(c.kind === "org" && typesOf(o).includes("person") ? (parseName(`${name},`) ?? c) : c)
    }
  }
  return out
}

/** Remove " | Site Name" style suffixes when the suffix matches the site. */
export function cleanPageTitle(title: string, site: string, host: string): string {
  let t = title.trim()
  const hostLabel = host.replace(/^www\./, "").split(".")[0] ?? ""
  for (let i = 0; i < 2; i++) {
    const m = /^(.*\S)\s+[|\-–—·:•]\s+([^|–—·•]+)$/.exec(t)
    if (!m) break
    const tail = sortable(m[2])
    const matches =
      (site && (tail === sortable(site) || sortable(site).startsWith(tail) || tail.startsWith(sortable(site)))) ||
      (hostLabel && tail.replace(/\s/g, "") === hostLabel.toLowerCase()) ||
      (hostLabel && tail.replace(/\s/g, "").includes(hostLabel.toLowerCase()) && tail.split(" ").length <= 4)
    if (!matches) break
    t = m[1].trim()
  }
  return t
}

const VIDEO_HOSTS: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/i, "YouTube"],
  [/(^|\.)vimeo\.com$/i, "Vimeo"],
  [/(^|\.)tiktok\.com$/i, "TikTok"],
  [/(^|\.)dailymotion\.com$/i, "Dailymotion"],
  [/(^|\.)ted\.com$/i, "TED"],
]

/** Drop tracking parameters from a URL. */
export function tidyUrl(raw: string): string {
  try {
    const u = new URL(raw)
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|igshid$|ref_src$|si$)/i.test(key)) u.searchParams.delete(key)
    }
    u.hash = ""
    return u.toString()
  } catch {
    return raw
  }
}

export interface HtmlParsed extends LookupResult {
  /** A DOI found in the page, for enrichment via Crossref. */
  doi?: string
}

/** Parse a page into a normalised citation. `pageUrl` is the final URL after redirects. */
export function parseHtmlMetadata(html: string, pageUrl: string): HtmlParsed {
  const page = extractPageData(html)
  const get = (...keys: string[]): string => {
    for (const k of keys) {
      const v = page.meta.get(k)?.find((x) => x.trim())
      if (v) return decodeEntities(v).replace(/\s+/g, " ").trim()
    }
    return ""
  }
  const getAll = (key: string): string[] => (page.meta.get(key) ?? []).map((v) => decodeEntities(v).trim()).filter(Boolean)

  let host = ""
  try {
    host = new URL(pageUrl).hostname
  } catch {
    // Leave blank.
  }

  const best = bestNode(page.jsonld)
  const ld = best?.node ?? null
  const ogType = get("og:type").toLowerCase()
  const videoHost = VIDEO_HOSTS.find(([re]) => re.test(host))

  // ---- type --------------------------------------------------------------
  let type: SourceType = "website"
  if (get("citation_dissertation_institution")) type = "thesis"
  else if (get("citation_technical_report_institution", "citation_technical_report_number")) type = "report"
  else if (get("citation_journal_title", "citation_conference_title")) type = "journal"
  else if (get("citation_arxiv_id") || /(^|\.)arxiv\.org$/i.test(host)) type = "report"
  else if (videoHost || ogType.startsWith("video") || best?.type === "video") type = "video"
  else if (best && best.type !== "website") type = best.type
  else if (get("citation_isbn") && get("citation_title")) type = "book"
  else if (ogType === "book" || ogType === "books.book") type = "book"

  // ---- authors -----------------------------------------------------------
  let authors: Contributor[] = parseNames(getAll("citation_author"))
  if (!authors.length && ld) authors = ldAuthors(ld.author ?? ld.creator)
  if (!authors.length) {
    const metaAuthors = [...getAll("author"), ...getAll("article:author"), ...getAll("dc.creator"), ...getAll("dcterms.creator"), ...getAll("parsely-author"), ...getAll("sailthru.author")].filter(
      (a) => !/^https?:|facebook\.com|twitter\.com|x\.com\//i.test(a),
    )
    authors = parseNames(metaAuthors)
  }
  if (!authors.length && page.microAuthor) {
    const c = parseName(page.microAuthor)
    authors = c ? [c.kind === "person" && type === "video" ? { kind: "org", name: page.microAuthor } : c] : []
  }
  // Channels are listed as given; YouTube channel names are rarely personal names in Last, First form.
  if (type === "video") {
    authors = authors.map((a) => (a.kind === "person" && !page.meta.has("citation_author") ? { kind: "org", name: [a.given, a.family].filter(Boolean).join(" ") } : a))
  }

  // ---- container / site ----------------------------------------------------
  const siteName = get("og:site_name", "application-name", "apple-mobile-web-app-title")
  const ldPublisher = ld ? stripTags(ldName(ld.publisher)) : ""
  const ldPartOf = ld ? stripTags(ldName(ld.isPartOf)) : ""
  let container = ""
  let publisher = ""
  if (type === "journal") {
    container = get("citation_journal_title", "citation_conference_title", "prism.publicationname", "dc.source") || ldPartOf
    publisher = get("citation_publisher", "dc.publisher")
  } else if (type === "newspaper") {
    container = ldPartOf || siteName || ldPublisher
  } else if (type === "video") {
    container = videoHost?.[1] || siteName
  } else if (type === "website") {
    container = siteName || ldPublisher
    publisher = ldPublisher && ldPublisher !== container ? ldPublisher : ""
  } else if (type === "report") {
    publisher = get("citation_technical_report_institution", "citation_publisher", "dc.publisher") || (/(^|\.)arxiv\.org$/i.test(host) ? "arXiv" : "") || ldPublisher || siteName
  } else if (type === "thesis") {
    publisher = get("citation_dissertation_institution", "citation_publisher", "dc.publisher")
    container = siteName && sortable(siteName) !== sortable(publisher) ? siteName : ""
  } else if (type === "book") {
    publisher = get("citation_publisher", "dc.publisher") || ldPublisher
  }

  // ---- title ---------------------------------------------------------------
  const rawTitle =
    get("citation_title", "dc.title") ||
    (ld ? stripTags(asStr(ld.headline) || asStr(ld.name)) : "") ||
    get("og:title", "twitter:title") ||
    page.title
  const title = cleanPageTitle(rawTitle, siteName || container, host)

  // ---- date ----------------------------------------------------------------
  const dateRaw =
    get("citation_publication_date", "citation_date", "citation_online_date", "citation_cover_date") ||
    (ld ? asStr(ld.datePublished) || asStr(ld.uploadDate) || asStr(ld.dateCreated) : "") ||
    get("article:published_time", "datepublished", "uploaddate", "date", "dc.date", "dc.date.issued", "dcterms.issued", "dcterms.date", "pubdate", "publish-date", "sailthru.date", "parsely-pub-date")
  const date = parseLooseDate(dateRaw)
  // Journals and books cite the year; month and day matter for web, news and video.
  const keepDay = type === "website" || type === "newspaper" || type === "video"

  // ---- identifiers ---------------------------------------------------------
  const doi = normalizeDoi(get("citation_doi", "dc.identifier", "prism.doi", "bepress_citation_doi")) || ""
  let url = pageUrl
  const canon = page.canonical || get("og:url")
  if (canon) {
    try {
      const abs = new URL(canon, pageUrl)
      if (abs.protocol === "https:" || abs.protocol === "http:") url = abs.toString()
    } catch {
      // Keep the fetched URL.
    }
  }

  const fields: CitationFields = { authors: authors.slice(0, 100) }
  if (title) fields.title = title
  if (container) fields.container = container
  if (publisher && sortable(publisher) !== sortable(container)) fields.publisher = publisher
  if (date.year) {
    fields.year = date.year
    if (keepDay && date.month) {
      fields.month = date.month
      if (date.day) fields.day = date.day
    } else if (type === "journal" && date.month) {
      fields.month = date.month
    }
  }
  if (type === "journal") {
    const vol = get("citation_volume", "prism.volume")
    const iss = get("citation_issue", "prism.number")
    const fp = get("citation_firstpage", "prism.startingpage")
    const lp = get("citation_lastpage", "prism.endingpage")
    if (vol) fields.volume = vol
    if (iss) fields.issue = iss
    if (fp) fields.pages = lp && lp !== fp ? `${fp}–${lp}` : fp
  }
  if (type === "report") {
    const num = get("citation_technical_report_number")
    if (num) fields.number = num
  }
  if (doi) fields.doi = doi
  fields.url = tidyUrl(url)
  return { type, fields, doi: doi || undefined }
}
