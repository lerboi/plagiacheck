/**
 * Deterministic sentence splitter with exact character offsets.
 *
 * The AI detector scores sentences by index and the grammar checker locates
 * issues inside sentences, so both sides (server and browser) must agree on
 * exactly where every sentence starts and ends. Every line break also ends a
 * sentence, which keeps headings and list items separate.
 */

export interface SentenceSpan {
  index: number
  /** Offset of the first character in the source text. */
  start: number
  /** Offset just past the last character. */
  end: number
  text: string
  /** Paragraph number; a blank line starts a new paragraph. */
  paragraph: number
}

const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "e.g", "i.e", "eg", "ie", "fig", "figs",
  "no", "nos", "vol", "vols", "al", "approx", "dept", "est", "inc", "ltd", "co", "corp", "jan", "feb", "mar",
  "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "p", "pp", "ch", "eq", "cf", "u.s", "u.k",
  "a.m", "p.m", "ph.d", "b.a", "m.a", "b.sc", "m.sc", "ed", "eds", "rev", "gen", "gov", "lt", "col", "capt",
  "mt", "ft", "op", "cit", "ibid", "viz", "ca", "c",
])

// A run of terminators, then any closing quotes/brackets, then whitespace or end of line.
const TERMINATOR = /[.!?…]+["'”’)\]]*(?=\s|$)/g

function isAbbreviation(line: string, dotIndex: number): boolean {
  // Only a single "." can be an abbreviation; "?!" or "..." always end a sentence.
  if (line[dotIndex] !== ".") return false
  if (dotIndex + 1 < line.length && line[dotIndex + 1] === ".") return false
  let s = dotIndex
  while (s > 0 && /[\p{L}.]/u.test(line[s - 1])) s--
  const word = line.slice(s, dotIndex)
  if (!word) return false
  // Single capital letter: an initial ("J. K. Rowling").
  if (/^\p{Lu}$/u.test(word)) return true
  return ABBREVIATIONS.has(word.toLowerCase())
}

function splitLine(line: string, offset: number, paragraph: number, out: SentenceSpan[]) {
  let segStart = 0
  TERMINATOR.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TERMINATOR.exec(line))) {
    const end = m.index + m[0].length
    if (isAbbreviation(line, m.index)) continue
    // "e.g. something" or "approx. five": a lower-case continuation is not a new sentence.
    const rest = line.slice(end).trimStart()
    if (rest && /^[\p{Ll}0-9,;:]/u.test(rest) && line[m.index] === ".") continue
    push(line, segStart, end, offset, paragraph, out)
    segStart = end
  }
  push(line, segStart, line.length, offset, paragraph, out)
}

function push(line: string, from: number, to: number, offset: number, paragraph: number, out: SentenceSpan[]) {
  let a = from
  let b = to
  while (a < b && /\s/.test(line[a])) a++
  while (b > a && /\s/.test(line[b - 1])) b--
  if (b <= a) return
  out.push({ index: out.length, start: offset + a, end: offset + b, text: line.slice(a, b), paragraph })
}

export function splitSentences(text: string): SentenceSpan[] {
  const out: SentenceSpan[] = []
  const lineRe = /[^\n]+/g
  let paragraph = 0
  let lastEnd = 0
  let m: RegExpExecArray | null
  while ((m = lineRe.exec(text))) {
    const gap = text.slice(lastEnd, m.index)
    if (out.length && /\n[^\S\n]*\n/.test(gap)) paragraph++
    splitLine(m[0], m.index, paragraph, out)
    lastEnd = m.index + m[0].length
  }
  return out
}

/** The sentence containing `offset`, or the nearest one before it. */
export function sentenceAt(sentences: SentenceSpan[], offset: number): SentenceSpan | undefined {
  let lo = 0
  let hi = sentences.length - 1
  let best: SentenceSpan | undefined
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (sentences[mid].start <= offset) {
      best = sentences[mid]
      lo = mid + 1
    } else hi = mid - 1
  }
  return best
}

/**
 * Render sentences as "[n] text" lines for a prompt, with a blank line
 * between paragraphs so the model still sees the document's structure.
 */
export function numberedSentences(sentences: SentenceSpan[]): string {
  const lines: string[] = []
  let para = sentences[0]?.paragraph ?? 0
  for (const s of sentences) {
    if (s.paragraph !== para) {
      lines.push("")
      para = s.paragraph
    }
    lines.push(`[${s.index}] ${s.text}`)
  }
  return lines.join("\n")
}
