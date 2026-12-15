import { ai, generateJson } from "@/lib/ai"
import { htmlTitle, htmlToText, safeFetchText } from "@/lib/server/safe-fetch"
import { z } from "zod"

import {
  buildReport,
  domainOf,
  matchSentences,
  selectProbes,
  splitSentences,
  type Sentence,
  type SentenceMatch,
  type SourceDoc,
} from "./analysis"

export type Depth = "quick" | "standard" | "deep"

export interface CheckOptions {
  excludeQuotes: boolean
  excludeReferences: boolean
  depth: Depth
}

const PROBES: Record<Depth, number> = { quick: 4, standard: 8, deep: 14 }
const MAX_SOURCES: Record<Depth, number> = { quick: 5, standard: 9, deep: 14 }
const BATCH = 4

type Progress = (progress: number, message: string) => void

const SEARCH_SYSTEM = `You help a plagiarism checker find where passages of a student's text appear online.
For EACH numbered passage, run a Google search for a distinctive 6-12 word phrase from it (in quotes), and if that finds nothing, a second search with its key terms.
Then answer with exactly one line per passage, in order, using only this format:
P<number>: MATCH - <site where the same wording appears>
P<number>: PARAPHRASE - <site with the same ideas in closely reworded form>
P<number>: NONE
Only write MATCH or PARAPHRASE when a page you actually found in search results contains that passage's wording or a close rewording of it. Never guess and never invent sites. No other text.`

interface ProbeVerdict {
  sentence: number
  verdict: "match" | "paraphrase" | "none"
  sourceIndices: number[]
}

/** Run one grounded search for a batch of passages. */
async function searchBatch(probes: Sentence[]) {
  const prompt = probes.map((p, i) => `P${i + 1}: ${p.text.replace(/\s+/g, " ").slice(0, 600)}`).join("\n")
  const res = await ai.search({ system: SEARCH_SYSTEM, prompt, temperature: 0 })
  const verdicts: ProbeVerdict[] = []
  const lines = res.text.split(/\n+/)
  probes.forEach((probe, i) => {
    const line = lines.find((l) => new RegExp(`^\\s*\\**P${i + 1}\\**\\s*[:.)-]`, "i").test(l)) ?? ""
    const verdict = /\bMATCH\b/i.test(line) ? "match" : /\bPARAPHRASE\b/i.test(line) ? "paraphrase" : "none"
    // Sources the model's own citations attach to this line.
    const lineCore = line.replace(/^\s*\**P\d+\**\s*[:.)-]\s*/i, "").trim()
    const sourceIndices = new Set<number>()
    for (const sup of res.supports) {
      const t = sup.text.trim()
      if (!t) continue
      if (line.includes(t) || (lineCore && t.includes(lineCore)) || t.includes(`P${i + 1}:`)) {
        sup.sourceIndices.forEach((x) => sourceIndices.add(x))
      }
    }
    verdicts.push({ sentence: probe.index, verdict, sourceIndices: [...sourceIndices] })
  })
  return { verdicts, sources: res.sources, queries: res.queries }
}

async function fetchSource(uri: string, fallbackTitle: string, id: number): Promise<SourceDoc | null> {
  try {
    const page = await safeFetchText(uri, { timeoutMs: 7000, maxBytes: 1_500_000 })
    if (page.status >= 400) return null
    const isHtml = /html|xml/i.test(page.contentType) || /^\s*</.test(page.body)
    const isText = /text\/plain/i.test(page.contentType)
    if (!isHtml && !isText) return null
    const text = isHtml ? htmlToText(page.body) : page.body
    if (text.length < 200) return null
    const title = (isHtml ? htmlTitle(page.body) : null) ?? fallbackTitle
    return { id, url: page.url, title, domain: domainOf(page.url), text: text.slice(0, 400_000) }
  } catch {
    return null
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
      }
    }),
  )
  return out
}

export interface WebCheckResult {
  method: "web" | "ai-estimate"
  plagiarismPercentage: number
  matches: ReturnType<typeof buildReport>["matches"]
  sources: ReturnType<typeof buildReport>["sources"]
  totals: ReturnType<typeof buildReport>["totals"]
  stats: {
    sentencesChecked: number
    passagesSearched: number
    sourcesCompared: number
    searchQueries: number
    excludedQuotes: number
    excludedReferences: number
  }
  note?: string
}

/**
 * The full check: search the web for sample passages, fetch the pages the
 * search engine returned, and compare EVERY sentence against those pages.
 * Scores therefore come from real text overlap with real URLs, not from a
 * model's impression.
 */
export async function webPlagiarismCheck(text: string, opts: CheckOptions, onProgress: Progress): Promise<WebCheckResult> {
  const sentences = splitSentences(text)
  const excluded = (s: Sentence) => (opts.excludeQuotes && s.quoted) || (opts.excludeReferences && s.inReferences)
  const stats = {
    sentencesChecked: sentences.filter((s) => !excluded(s)).length,
    passagesSearched: 0,
    sourcesCompared: 0,
    searchQueries: 0,
    excludedQuotes: opts.excludeQuotes ? sentences.filter((s) => s.quoted).length : 0,
    excludedReferences: opts.excludeReferences ? sentences.filter((s) => s.inReferences).length : 0,
  }

  const probes = selectProbes(sentences, PROBES[opts.depth], excluded)
  stats.passagesSearched = probes.length
  if (!probes.length) {
    return { method: "web", plagiarismPercentage: 0, matches: [], sources: [], totals: { words: 0, exactPercent: 0, paraphrasePercent: 0 }, stats, note: "There wasn't enough text to check." }
  }

  onProgress(8, `Searching the web for ${probes.length} passages`)
  const batches: Sentence[][] = []
  for (let i = 0; i < probes.length; i += BATCH) batches.push(probes.slice(i, i + BATCH))
  let done = 0
  const settled = await Promise.allSettled(
    batches.map(async (b) => {
      const r = await searchBatch(b)
      done++
      onProgress(8 + Math.round((done / batches.length) * 42), `Searched ${Math.min(done * BATCH, probes.length)} of ${probes.length} passages`)
      return r
    }),
  )
  const ok = settled.filter((s): s is PromiseFulfilledResult<Awaited<ReturnType<typeof searchBatch>>> => s.status === "fulfilled")
  if (!ok.length) {
    const reason = settled[0]?.status === "rejected" ? String((settled[0] as PromiseRejectedResult).reason) : "unknown"
    throw new WebSearchUnavailable(reason)
  }

  // Global source list (deduplicated), remembering which probe cited which.
  const sourceUris: { uri: string; title: string }[] = []
  const verdicts: ProbeVerdict[] = []
  for (const r of ok) {
    stats.searchQueries += r.value.queries.length
    const localToGlobal = r.value.sources.map((s) => {
      let idx = sourceUris.findIndex((x) => x.uri === s.uri)
      if (idx < 0) {
        idx = sourceUris.length
        sourceUris.push({ uri: s.uri, title: s.title })
      }
      return idx
    })
    for (const v of r.value.verdicts) verdicts.push({ ...v, sourceIndices: v.sourceIndices.map((i) => localToGlobal[i]).filter((i) => i !== undefined) })
  }

  // Fetch the most relevant pages first: ones cited for a MATCH/PARAPHRASE.
  const citedCount = new Map<number, number>()
  for (const v of verdicts) if (v.verdict !== "none") for (const i of v.sourceIndices) citedCount.set(i, (citedCount.get(i) ?? 0) + 2)
  const order = sourceUris
    .map((_, i) => i)
    .sort((a, b) => (citedCount.get(b) ?? 0) - (citedCount.get(a) ?? 0))
    .slice(0, MAX_SOURCES[opts.depth])

  onProgress(55, order.length ? `Comparing against ${order.length} sources` : "No candidate sources found")
  let fetched = 0
  const docs = (
    await mapLimit(order, 5, async (globalIdx) => {
      const doc = await fetchSource(sourceUris[globalIdx].uri, sourceUris[globalIdx].title, globalIdx)
      fetched++
      onProgress(55 + Math.round((fetched / Math.max(1, order.length)) * 35), `Compared ${fetched} of ${order.length} sources`)
      return doc
    })
  ).filter((d): d is SourceDoc => !!d)

  // Several redirect links can land on the same page.
  const unique: SourceDoc[] = []
  for (const d of docs) if (!unique.some((u) => u.url === d.url)) unique.push(d)
  stats.sourcesCompared = unique.length

  onProgress(92, "Scoring")
  const matches: SentenceMatch[] = matchSentences(sentences, unique, excluded)
  const matched = new Set(matches.map((m) => m.sentence))
  // Paraphrases the search found on a page we could read but which don't
  // overlap word-for-word: report them, at reduced weight, with the source.
  for (const v of verdicts) {
    if (v.verdict !== "paraphrase" || matched.has(v.sentence)) continue
    const src = unique.find((d) => v.sourceIndices.includes(d.id))
    if (src) {
      matches.push({ sentence: v.sentence, source: src.id, overlap: 0.5, kind: "paraphrase" })
      matched.add(v.sentence)
    }
  }
  matches.sort((a, b) => a.sentence - b.sentence)

  const report = buildReport(text, sentences, matches, unique, excluded)
  let note: string | undefined
  if (!unique.length) note = "No online sources containing your passages were found."
  else if (!report.matches.length) note = `Compared against ${unique.length} online source${unique.length === 1 ? "" : "s"}; none share your wording.`
  return { method: "web", ...report, stats, note }
}

export class WebSearchUnavailable extends Error {
  constructor(reason: string) {
    super(`Web search unavailable: ${reason}`)
    this.name = "WebSearchUnavailable"
  }
}

const EstimateSchema = z.object({
  flagged: z
    .array(
      z.object({
        passage: z.number().int(),
        likelihood: z.number().min(0).max(100),
        reason: z.string().max(300),
      }),
    )
    .max(60),
})

/**
 * Fallback when web search can't run: the model flags passages that read like
 * well-known published text. Clearly labelled as an estimate by the caller.
 */
export async function aiEstimateCheck(text: string, opts: CheckOptions): Promise<WebCheckResult> {
  const sentences = splitSentences(text)
  const excluded = (s: Sentence) => (opts.excludeQuotes && s.quoted) || (opts.excludeReferences && s.inReferences)
  const eligible = sentences.filter((s) => !excluded(s) && s.words.length >= 6).slice(0, 220)
  const prompt = eligible.map((s, i) => `[${i + 1}] ${s.text.replace(/\s+/g, " ").slice(0, 400)}`).join("\n")
  const data = await generateJson(
    {
      system:
        "You review numbered passages from a student's text and flag ONLY passages you recognise as likely copied from widely published text (well-known books, encyclopedia entries, famous speeches, standard textbook definitions, popular articles). Ordinary student prose, common phrases and general knowledge must not be flagged. Return JSON.",
      prompt,
      temperature: 0,
      jsonSchema: {
        type: "object",
        properties: {
          flagged: {
            type: "array",
            items: {
              type: "object",
              properties: {
                passage: { type: "integer" },
                likelihood: { type: "integer", minimum: 0, maximum: 100 },
                reason: { type: "string" },
              },
              required: ["passage", "likelihood", "reason"],
            },
          },
        },
        required: ["flagged"],
      },
    },
    EstimateSchema,
  )
  const totalWords = sentences.filter((s) => !excluded(s)).reduce((n, s) => n + s.words.length, 0)
  let weighted = 0
  const matches = data.flagged
    .filter((f) => f.likelihood >= 50 && eligible[f.passage - 1])
    .map((f) => {
      const s = eligible[f.passage - 1]
      weighted += (s.words.length * f.likelihood) / 100
      return {
        text: s.text,
        startIndex: s.start,
        endIndex: s.end,
        similarity: Math.round(f.likelihood),
        kind: "paraphrase" as const,
        source: null,
        reason: f.reason || "Reads like published text",
      }
    })
    .sort((a, b) => a.startIndex - b.startIndex)
  return {
    method: "ai-estimate",
    plagiarismPercentage: totalWords ? Math.min(100, Math.round((weighted / totalWords) * 100)) : 0,
    matches,
    sources: [],
    totals: { words: totalWords, exactPercent: 0, paraphrasePercent: 0 },
    stats: {
      sentencesChecked: eligible.length,
      passagesSearched: 0,
      sourcesCompared: 0,
      searchQueries: 0,
      excludedQuotes: opts.excludeQuotes ? sentences.filter((s) => s.quoted).length : 0,
      excludedReferences: opts.excludeReferences ? sentences.filter((s) => s.inReferences).length : 0,
    },
    note: "Web search wasn't available, so this is an AI estimate without source comparison.",
  }
}
