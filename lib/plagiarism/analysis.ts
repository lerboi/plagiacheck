/**
 * Pure text analysis for the plagiarism checker: sentence segmentation with
 * offsets, quote / reference-list exclusion, picking passages to search for,
 * and word n-gram ("shingle") overlap against source pages. No I/O, so it is
 * unit-testable in Node.
 */

export interface Sentence {
  index: number
  start: number
  end: number
  text: string
  words: string[]
  /** Mostly inside quotation marks; excluded when "ignore quotes" is on. */
  quoted: boolean
  /** In the reference list / bibliography at the end. */
  inReferences: boolean
}

export type MatchKind = "exact" | "partial" | "paraphrase"

export interface SourceDoc {
  id: number
  url: string
  title: string
  domain: string
  text: string
}

export interface SentenceMatch {
  sentence: number
  source: number
  /** 0-1 share of the sentence's n-grams found in the source. */
  overlap: number
  kind: MatchKind
}

export interface MatchSpan {
  text: string
  startIndex: number
  endIndex: number
  similarity: number
  kind: MatchKind
  source: { id: number; url: string; title: string; domain: string } | null
  reason: string
}

export const SHINGLE = 5
const MIN_WORDS = 8

/** Lower-cased, accent-folded word tokens. */
export function normalizeWords(text: string): string[] {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .replace(/['’]/g, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}

export function shingles(words: string[], n = SHINGLE): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "))
  return out
}

function quotedRanges(text: string): [number, number][] {
  const ranges: [number, number][] = []
  const re = /“[^”]{3,}”|"[^"\n]{3,}"|«[^»]{3,}»|„[^“”]{3,}[“”]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) ranges.push([m.index, m.index + m[0].length])
  return ranges
}

const REFERENCE_HEADING = /^[ \t]*(references|reference list|works cited|bibliography|sources|citations|literature cited)[ \t]*:?[ \t]*$/im

/** Character offset where a trailing reference list starts, or -1. */
export function referencesStart(text: string): number {
  const re = new RegExp(REFERENCE_HEADING.source, "gim")
  let found = -1
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    // Only a heading in the back half counts; "Sources" near the top is prose.
    if (m.index > text.length * 0.4) found = m.index
  }
  return found
}

export function splitSentences(text: string): Sentence[] {
  const spans: [number, number][] = []
  const Segmenter = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment(t: string): Iterable<{ segment: string; index: number }> } }).Segmenter
  if (Segmenter) {
    for (const seg of new Segmenter("en", { granularity: "sentence" }).segment(text)) {
      // The segmenter keeps paragraph text together across single newlines
      // in some engines; split on line breaks too so headings stand alone.
      let offset = seg.index
      for (const piece of seg.segment.split(/(\n+)/)) {
        if (piece && !/^\n+$/.test(piece)) spans.push([offset, offset + piece.length])
        offset += piece.length
      }
    }
  } else {
    const re = /[^.!?\n]+(?:[.!?]+["'”’)\]]*|(?=\n)|$)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      if (!m[0]) {
        re.lastIndex++
        continue
      }
      spans.push([m.index, m.index + m[0].length])
    }
  }

  const quotes = quotedRanges(text)
  const refStart = referencesStart(text)
  const sentences: Sentence[] = []
  for (const [s, e] of spans) {
    const raw = text.slice(s, e)
    const lead = raw.length - raw.trimStart().length
    const trail = raw.length - raw.trimEnd().length
    const start = s + lead
    const end = e - trail
    if (end <= start) continue
    const body = text.slice(start, end)
    const words = normalizeWords(body)
    if (!words.length) continue
    let covered = 0
    for (const [qs, qe] of quotes) covered += Math.max(0, Math.min(end, qe) - Math.max(start, qs))
    sentences.push({
      index: sentences.length,
      start,
      end,
      text: body,
      words,
      quoted: covered / (end - start) > 0.6,
      inReferences: refStart >= 0 && start >= refStart,
    })
  }
  return sentences
}

/**
 * Pick passages to run web searches for: distinctive, mid-length sentences
 * spread evenly through the document (one per bucket), so every part of a
 * long essay gets probed.
 */
export function selectProbes(sentences: Sentence[], count: number, excluded: (s: Sentence) => boolean): Sentence[] {
  const candidates = sentences.filter((s) => !excluded(s) && s.words.length >= 10 && s.words.length <= 70)
  const pool = candidates.length ? candidates : sentences.filter((s) => !excluded(s) && s.words.length >= 6)
  if (pool.length <= count) return pool
  const picks: Sentence[] = []
  for (let b = 0; b < count; b++) {
    const from = Math.floor((b * pool.length) / count)
    const to = Math.floor(((b + 1) * pool.length) / count)
    const bucket = pool.slice(from, Math.max(to, from + 1))
    // Prefer longer sentences with more rare-looking (long) words.
    const score = (s: Sentence) => Math.min(s.words.length, 40) + s.words.filter((w) => w.length >= 8).length * 2
    picks.push(bucket.reduce((best, s) => (score(s) > score(best) ? s : best), bucket[0]))
  }
  return picks
}

/** Compare every eligible sentence against every source by shingle overlap. */
export function matchSentences(sentences: Sentence[], sources: SourceDoc[], excluded: (s: Sentence) => boolean): SentenceMatch[] {
  const sourceSets = sources.map((src) => shingles(normalizeWords(src.text)))
  const matches: SentenceMatch[] = []
  for (const s of sentences) {
    if (excluded(s) || s.words.length < MIN_WORDS) continue
    const grams = shingles(s.words)
    if (!grams.size) continue
    let best = { source: -1, overlap: 0 }
    sourceSets.forEach((set, i) => {
      let hits = 0
      for (const g of grams) if (set.has(g)) hits++
      const overlap = hits / grams.size
      if (overlap > best.overlap) best = { source: sources[i].id, overlap }
    })
    if (best.source >= 0 && best.overlap >= 0.35) {
      matches.push({ sentence: s.index, source: best.source, overlap: best.overlap, kind: best.overlap >= 0.8 ? "exact" : "partial" })
    }
  }
  return matches
}

/** Weight of a match in the overall score (exact counts fully). */
export function matchWeight(kind: MatchKind, overlap: number): number {
  if (kind === "exact") return 1
  if (kind === "partial") return Math.min(1, overlap / 0.8)
  return 0.5
}

/**
 * Merge per-sentence matches into highlight spans (adjacent sentences from
 * the same source and kind become one span) and compute the overall score.
 */
export function buildReport(
  text: string,
  sentences: Sentence[],
  matches: SentenceMatch[],
  sources: SourceDoc[],
  excluded: (s: Sentence) => boolean,
) {
  const counted = sentences.filter((s) => !excluded(s))
  const totalWords = counted.reduce((n, s) => n + s.words.length, 0)
  const bySentence = new Map(matches.map((m) => [m.sentence, m]))
  const sourceById = new Map(sources.map((s) => [s.id, s]))

  let weighted = 0
  const perSource = new Map<number, number>()
  for (const m of matches) {
    const words = sentences[m.sentence].words.length
    const w = matchWeight(m.kind, m.overlap) * words
    weighted += w
    perSource.set(m.source, (perSource.get(m.source) ?? 0) + w)
  }

  const spans: MatchSpan[] = []
  let current: { first: Sentence; last: Sentence; m: SentenceMatch; overlapSum: number; words: number } | null = null
  const flush = () => {
    if (!current) return
    const src = sourceById.get(current.m.source) ?? null
    const similarity = Math.round((current.overlapSum / current.words) * 100)
    const kind = current.m.kind
    spans.push({
      text: text.slice(current.first.start, current.last.end),
      startIndex: current.first.start,
      endIndex: current.last.end,
      similarity: kind === "paraphrase" ? Math.min(similarity, 60) : similarity,
      kind,
      source: src ? { id: src.id, url: src.url, title: src.title, domain: src.domain } : null,
      reason:
        kind === "exact"
          ? `Word-for-word match with ${src?.domain ?? "an online source"}`
          : kind === "partial"
            ? `Much of this wording appears on ${src?.domain ?? "an online source"}`
            : `Closely paraphrases ${src?.domain ?? "an online source"}`,
    })
    current = null
  }
  for (const s of sentences) {
    const m = bySentence.get(s.index)
    if (!m) {
      // Short or excluded sentences between two matched ones don't break a span.
      if (current && (excluded(s) || s.words.length < MIN_WORDS) && s.index === current.last.index + 1) continue
      flush()
      continue
    }
    const overlap = m.kind === "paraphrase" ? 0.5 : m.overlap
    if (current && current.m.source === m.source && current.m.kind === m.kind && s.index <= current.last.index + 2) {
      current.last = s
      current.overlapSum += overlap * s.words.length
      current.words += s.words.length
    } else {
      flush()
      current = { first: s, last: s, m, overlapSum: overlap * s.words.length, words: s.words.length }
    }
  }
  flush()

  const sourceList = sources
    .map((s) => ({
      id: s.id,
      url: s.url,
      title: s.title,
      domain: s.domain,
      matchedWords: Math.round(perSource.get(s.id) ?? 0),
      percent: totalWords ? Math.round(((perSource.get(s.id) ?? 0) / totalWords) * 100) : 0,
    }))
    .filter((s) => s.matchedWords > 0)
    .sort((a, b) => b.matchedWords - a.matchedWords)

  const exactWords = matches.filter((m) => m.kind === "exact").reduce((n, m) => n + sentences[m.sentence].words.length, 0)
  const paraphraseWords = matches.filter((m) => m.kind === "paraphrase").reduce((n, m) => n + sentences[m.sentence].words.length, 0)

  return {
    plagiarismPercentage: totalWords ? Math.min(100, Math.round((weighted / totalWords) * 100)) : 0,
    matches: spans,
    sources: sourceList,
    totals: {
      words: totalWords,
      exactPercent: totalWords ? Math.round((exactWords / totalWords) * 100) : 0,
      paraphrasePercent: totalWords ? Math.round((paraphraseWords / totalWords) * 100) : 0,
    },
  }
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}
