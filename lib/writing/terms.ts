/**
 * "Keep these words unchanged" support for the rewriting tools, and the
 * paragraph chunker used to rewrite long documents in parallel pieces.
 */

export const MAX_KEEP_TERMS = 25
const MAX_TERM_LENGTH = 80

/** "photosynthesis, Krebs cycle; ATP" -> ["photosynthesis", "Krebs cycle", "ATP"] */
export function parseTerms(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,;\n]/) : []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== "string") continue
    const term = item.trim().replace(/\s+/g, " ").slice(0, MAX_TERM_LENGTH)
    if (!term || seen.has(term.toLowerCase())) continue
    seen.add(term.toLowerCase())
    out.push(term)
    if (out.length >= MAX_KEEP_TERMS) break
  }
  return out
}

/** Terms that appear in the source but not, verbatim, in the rewrite. */
export function missingTerms(source: string, output: string, terms: string[]): string[] {
  return terms.filter((t) => source.includes(t) && !output.includes(t))
}

export interface TextChunks {
  chunks: string[]
  /** separators[i] sits between chunks[i] and chunks[i + 1]. */
  separators: string[]
}

/**
 * Split on blank lines and pack whole paragraphs into chunks of at most
 * `maxChars`; a single oversized paragraph is cut at sentence ends. Joining
 * the chunks with their separators reproduces the input exactly.
 */
export function chunkByParagraphs(text: string, maxChars: number): TextChunks {
  if (text.length <= maxChars) return { chunks: [text], separators: [] }
  const parts = text.split(/(\n[^\S\n]*\n\s*)/)
  // parts alternates paragraph, separator, paragraph, ...
  const pieces: { body: string; sep: string }[] = []
  for (let i = 0; i < parts.length; i += 2) {
    const body = parts[i]
    const sep = parts[i + 1] ?? ""
    if (body.length <= maxChars) {
      pieces.push({ body, sep })
      continue
    }
    // Oversized paragraph: cut after sentence-ending punctuation.
    const sentences = body.match(/[^.!?…]*[.!?…]+["'”’)\]]*\s*|[^.!?…]+$/g) ?? [body]
    let current = ""
    for (const s of sentences) {
      if (current && current.length + s.length > maxChars) {
        const trail = current.match(/\s*$/)?.[0] ?? ""
        pieces.push({ body: current.slice(0, current.length - trail.length), sep: trail })
        current = ""
      }
      current += s
    }
    pieces.push({ body: current, sep })
  }

  const chunks: string[] = []
  const separators: string[] = []
  let current = ""
  let pendingSep = ""
  for (const p of pieces) {
    if (current.trim() && current.length + pendingSep.length + p.body.length > maxChars) {
      chunks.push(current)
      separators.push(pendingSep)
      current = p.body
    } else {
      current = current + pendingSep + p.body
    }
    pendingSep = p.sep
  }
  chunks.push(current)
  // A trailing separator (text ending in blank lines) belongs after the last chunk.
  if (pendingSep) chunks[chunks.length - 1] += pendingSep
  return { chunks, separators }
}

export function joinChunks(chunks: string[], separators: string[]): string {
  return chunks.reduce((acc, c, i) => (i === 0 ? c : acc + (separators[i - 1] ?? "\n\n") + c), "")
}
