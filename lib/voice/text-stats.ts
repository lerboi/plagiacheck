/**
 * Text statistics for the Word Counter. Pure and Unicode-aware: words and
 * sentences use Intl.Segmenter where the runtime has it (every current
 * browser) with \p{L}-based fallbacks, so accented, Cyrillic, Arabic, CJK
 * and Thai text are counted properly.
 */

export const READING_WPM = 238
export const SPEAKING_WPM = 140
export const WORDS_PER_PAGE_SINGLE = 500
export const WORDS_PER_PAGE_DOUBLE = 250
export const WORDS_PER_PAGE_HANDWRITTEN = 250
export const LONG_SENTENCE_WORDS = 25

// Scripts written without spaces between words: segment these by dictionary.
const NO_SPACE_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const NO_SPACE_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’.,:/-][\p{L}\p{M}\p{N}]+)*/gu
const HAS_WORD_CHAR = /[\p{L}\p{N}]/u
const WHITESPACE = /\s/u

type SegmenterGranularity = "grapheme" | "word" | "sentence"
const segmenters = new Map<string, Intl.Segmenter | null>()

function segmenter(granularity: SegmenterGranularity, locale?: string): Intl.Segmenter | null {
  const key = `${granularity}:${locale ?? ""}`
  if (segmenters.has(key)) return segmenters.get(key) ?? null
  let seg: Intl.Segmenter | null = null
  try {
    if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
      seg = new Intl.Segmenter(locale, { granularity })
    }
  } catch {
    seg = null
  }
  segmenters.set(key, seg)
  return seg
}

export interface WordToken {
  /** The word as written. */
  text: string
  /** Offset of the word in the source text. */
  index: number
}

/**
 * Words in reading order. Hyphenated words, contractions, decimals and
 * times ("well-known", "don't", "3.14", "10:30") count as one word, as in
 * word processors. Runs of Chinese, Japanese or Thai are split into
 * dictionary words.
 */
export function wordTokens(text: string, locale?: string): WordToken[] {
  const out: WordToken[] = []
  for (const m of text.matchAll(TOKEN)) {
    const token = m[0]
    const index = m.index ?? 0
    if (!NO_SPACE_SCRIPT.test(token)) {
      out.push({ text: token, index })
      continue
    }
    const seg = segmenter("word", locale)
    if (seg) {
      for (const s of seg.segment(token)) {
        if (s.isWordLike) out.push({ text: s.segment, index: index + s.index })
      }
    } else {
      // No segmenter: count each Han/Kana character as a word and keep any
      // other run (Latin inside CJK, Thai) as one word.
      let last = 0
      for (const c of token.matchAll(NO_SPACE_CHAR)) {
        const at = c.index ?? 0
        if (at > last) out.push({ text: token.slice(last, at), index: index + last })
        out.push({ text: c[0], index: index + at })
        last = at + c[0].length
      }
      if (last < token.length) out.push({ text: token.slice(last), index: index + last })
    }
  }
  return out
}

export function countWords(text: string, locale?: string): number {
  return wordTokens(text, locale).length
}

export interface CharCounts {
  /** User-perceived characters (an emoji or an accented letter counts once). */
  characters: number
  charactersNoSpaces: number
}

export function countCharacters(text: string): CharCounts {
  let characters = 0
  let spaces = 0
  const seg = segmenter("grapheme")
  if (seg) {
    for (const s of seg.segment(text)) {
      characters++
      if (WHITESPACE.test(s.segment)) spaces++
    }
  } else {
    for (const ch of text) {
      characters++
      if (WHITESPACE.test(ch)) spaces++
    }
  }
  return { characters, charactersNoSpaces: characters - spaces }
}

export interface SentenceSpan {
  start: number
  end: number
  text: string
}

// Abbreviations that end with a full stop but don't end a sentence.
const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "mx", "dr", "prof", "sr", "jr", "st", "vs", "inc", "ltd", "co", "corp", "dept", "est",
  "approx", "fig", "figs", "vol", "vols", "eq", "eqs", "ch", "pp", "cf", "al", "gen", "col", "lt", "sgt",
  "capt", "gov", "rep", "sen", "rev", "hon", "mt", "ave", "rd", "jan", "feb", "mar", "apr", "jun", "jul",
  "aug", "sep", "sept", "oct", "nov", "dec", "e.g", "i.e", "a.m", "p.m", "u.s", "u.k", "u.n", "ph.d", "b.a",
  "m.a", "b.sc", "m.sc", "viz", "ibid", "op",
])
// Abbreviations normally followed by a number ("No. 5", "p. 12").
const NUMBER_ABBREVIATIONS = new Set(["no", "nos", "p", "pp", "fig", "figs", "vol", "eq", "ch", "art", "sec"])

function endsWithAbbreviation(segment: string, next: string): boolean {
  const m = segment.match(/([\p{L}.]+)\.["'”’)\]]*\s*$/u)
  if (!m) return false
  const word = m[1].replace(/^[.]+/, "")
  const lower = word.toLowerCase()
  if (ABBREVIATIONS.has(lower)) return true
  if (/^\p{Lu}$/u.test(word)) return true // an initial: "J. K. Rowling"
  if (NUMBER_ABBREVIATIONS.has(lower) && /^\s*\d/.test(next)) return true
  return false
}

const CLOSERS = "\"'”’)]»"
const TERMINALS = ".!?…"
const CJK_TERMINALS = "。！？"

function isUpper(ch: string | undefined): boolean {
  return !!ch && ch !== ch.toLowerCase() && ch === ch.toUpperCase()
}

/** Sentence splitter for runtimes without Intl.Segmenter. */
function fallbackSentenceRanges(text: string): [number, number][] {
  const ranges: [number, number][] = []
  const n = text.length
  let start = 0
  let i = 0
  while (i < n) {
    const ch = text[i]
    if (ch === "\n") {
      ranges.push([start, i])
      start = ++i
      continue
    }
    if (CJK_TERMINALS.includes(ch)) {
      let j = i + 1
      while (j < n && CLOSERS.includes(text[j])) j++
      ranges.push([start, j])
      start = i = j
      continue
    }
    if (TERMINALS.includes(ch)) {
      let j = i + 1
      while (j < n && TERMINALS.includes(text[j])) j++
      while (j < n && CLOSERS.includes(text[j])) j++
      if (j < n && WHITESPACE.test(text[j])) {
        let k = j
        while (k < n && text[k] !== "\n" && WHITESPACE.test(text[k])) k++
        const next = text[k]
        if (k >= n || next === "\n" || isUpper(next) || /[\p{N}"“‘'(\[¿¡]/u.test(next ?? "")) {
          ranges.push([start, j])
          start = i = j
          continue
        }
      }
      i = j
      continue
    }
    i++
  }
  ranges.push([start, n])
  return ranges
}

/**
 * Sentences with their offsets. Line breaks end a sentence (headings and
 * list items count as sentences), abbreviations such as "Dr." and "e.g."
 * don't, and fragments with no letters or digits are folded into a
 * neighbour.
 */
export function splitSentences(text: string, locale?: string): SentenceSpan[] {
  let ranges: [number, number][] = []
  const seg = segmenter("sentence", locale)
  if (seg) {
    for (const s of seg.segment(text)) ranges.push([s.index, s.index + s.segment.length])
  } else {
    ranges = fallbackSentenceRanges(text)
  }

  const merged: [number, number][] = []
  for (const [a, b] of ranges) {
    const piece = text.slice(a, b)
    const prev = merged[merged.length - 1]
    if (prev) {
      const prevText = text.slice(prev[0], prev[1])
      const lineBreak = /\n\s*$/.test(prevText)
      // A sentence doesn't start in lower case: '"Stop!" she said.' is one sentence.
      const continues = /^\s*["'“‘(]*\p{Ll}/u.test(piece)
      if (!HAS_WORD_CHAR.test(piece) || (!lineBreak && (continues || endsWithAbbreviation(prevText, piece)))) {
        prev[1] = b
        continue
      }
    }
    merged.push([a, b])
  }

  const spans: SentenceSpan[] = []
  for (const [a, b] of merged) {
    let s = a
    let e = b
    while (s < e && WHITESPACE.test(text[s])) s++
    while (e > s && WHITESPACE.test(text[e - 1])) e--
    if (e > s && HAS_WORD_CHAR.test(text.slice(s, e))) spans.push({ start: s, end: e, text: text.slice(s, e) })
  }
  return spans
}

/**
 * Paragraphs: blocks separated by blank lines. Text with no blank lines at
 * all (pasted from a word processor) counts each non-empty line instead.
 */
export function countParagraphs(text: string): number {
  if (!text.trim()) return 0
  const blocks = /\n[^\S\n]*\n/.test(text) ? text.split(/\n[^\S\n]*\n/) : text.split("\n")
  return blocks.filter((b) => HAS_WORD_CHAR.test(b)).length
}

const SYLLABLE_EXCEPTIONS: Record<string, number> = {
  people: 2, every: 2, business: 2, area: 3, idea: 3, ideas: 3, being: 2, poem: 2, poet: 2, quiet: 2,
  science: 2, create: 2, created: 3, creates: 2, creature: 2, recipe: 3, simile: 3, cafe: 2, naive: 2,
  does: 1, goes: 1, shoes: 1, toes: 1, fire: 1, hour: 1, real: 1, really: 2, queue: 1, society: 4,
  variety: 4, anxiety: 4, diet: 2, client: 2, video: 3, radio: 3, piano: 3, eyes: 1, many: 2, also: 2,
  maybe: 2, sometimes: 2, somewhere: 2, everyone: 3, everything: 3, evening: 2, different: 3,
  interest: 3, interesting: 4, family: 3, camera: 3, chocolate: 3, vegetable: 4, comfortable: 4,
  average: 3, several: 3, general: 3, whole: 1, there: 1, where: 1, here: 1, were: 1, once: 1,
}

/**
 * Estimated syllables in an English word. Rule-based (vowel groups,
 * silent e, -es/-ed endings, common vowel splits) plus a short list of
 * exceptions; typically within one syllable of a dictionary.
 */
export function countSyllables(raw: string): number {
  let w = raw.toLowerCase().replace(/[’']/g, "").replace(/[^a-z]/g, "")
  if (!w) return 0
  if (w.length <= 3) return 1
  if (SYLLABLE_EXCEPTIONS[w]) return SYLLABLE_EXCEPTIONS[w]
  w = w.replace(/^y/, "")
  let count = (w.match(/[aeiouy]+/g) ?? []).length

  // Silent final e ("make"), but not "-le" after a consonant ("table") or "-ee".
  if (/[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) count--
  // "-es" is silent except after sibilants ("makes" vs "boxes", "pages").
  else if (/[^aeiouy]es$/.test(w) && !/(?:[sxzcg]|ch|sh)es$/.test(w)) count--
  // "-ed" is silent except after t or d ("jumped" vs "wanted").
  else if (/[^aeiouy]ed$/.test(w) && !/[td]ed$/.test(w)) count--
  // Silent e before common suffixes ("lovely", "statement", "hopeful").
  if (/[^aeiouy]e(?:ly|ment|ments|ful|ness|less)$/.test(w)) count--
  // Vowel pairs that are two syllables ("media", "radio", "actual", "video"),
  // except in -tion/-sion/-cial/-tial/-gion style endings. (No lookbehind:
  // older Safari can't parse it.)
  for (const m of w.matchAll(/(.)(ia|io|ua|eo|iu|uo|ii)/g)) {
    if (!"tscgxq".includes(m[1])) count++
  }
  return Math.max(1, count)
}

export interface Readability {
  /** Flesch reading ease, 0-100 (higher is easier). */
  ease: number
  easeLabel: string
  /** Flesch-Kincaid US school grade. */
  grade: number
  gradeLabel: string
}

export function readingEaseLabel(ease: number): string {
  if (ease >= 90) return "Very easy"
  if (ease >= 80) return "Easy"
  if (ease >= 70) return "Fairly easy"
  if (ease >= 60) return "Plain English"
  if (ease >= 50) return "Fairly difficult"
  if (ease >= 30) return "Difficult"
  return "Very difficult"
}

export function gradeLabel(grade: number): string {
  if (grade < 1) return "Early reader"
  if (grade <= 12) return `Grade ${Math.round(grade)}`
  if (grade <= 16) return "College"
  return "Graduate"
}

export interface TextStats {
  words: number
  characters: number
  charactersNoSpaces: number
  sentences: number
  paragraphs: number
  uniqueWords: number
  /** Letters per word. */
  avgWordLength: number
  /** Words per sentence. */
  avgSentenceWords: number
  /** Sentences longer than LONG_SENTENCE_WORDS words. */
  longSentences: number
  longestSentence: (SentenceSpan & { words: number }) | null
  readingSeconds: number
  speakingSeconds: number
  pages: { single: number; double: number; handwritten: number }
  /** Null when the text is too short or isn't mostly English (the formulas are English-only). */
  readability: Readability | null
}

const ASCII_LETTER = /[a-z]/i
const ANY_LETTER = /\p{L}/u

/** True when most letters are basic Latin, i.e. the English readability formulas apply. */
export function isMostlyLatin(text: string): boolean {
  let latin = 0
  let letters = 0
  for (const ch of text) {
    if (!ANY_LETTER.test(ch)) continue
    letters++
    if (ASCII_LETTER.test(ch)) latin++
    if (letters >= 4000) break
  }
  return letters > 0 && latin / letters >= 0.85
}

export function analyzeText(text: string, locale?: string): TextStats {
  const tokens = wordTokens(text, locale)
  const words = tokens.length
  const { characters, charactersNoSpaces } = countCharacters(text)
  const sentences = splitSentences(text, locale)

  // Assign words to sentences in one pass (both lists are in text order).
  const perSentence = new Array<number>(sentences.length).fill(0)
  let si = 0
  for (const t of tokens) {
    while (si < sentences.length - 1 && t.index >= sentences[si].end) si++
    if (sentences.length) perSentence[si]++
  }

  let longest: TextStats["longestSentence"] = null
  let longSentences = 0
  sentences.forEach((s, i) => {
    const n = perSentence[i]
    if (n > LONG_SENTENCE_WORDS) longSentences++
    if (!longest || n > longest.words) longest = { ...s, words: n }
  })

  const unique = new Set(tokens.map((t) => t.text.toLocaleLowerCase(locale)))
  const letterCount = tokens.reduce((n, t) => n + (t.text.match(/[\p{L}\p{M}\p{N}]/gu)?.length ?? 0), 0)

  let readability: Readability | null = null
  if (words >= 1 && sentences.length >= 1 && isMostlyLatin(text)) {
    const syllables = tokens.reduce((n, t) => n + countSyllables(t.text), 0)
    const wps = words / sentences.length
    const spw = syllables / words
    const ease = Math.max(0, Math.min(100, 206.835 - 1.015 * wps - 84.6 * spw))
    const grade = Math.max(0, 0.39 * wps + 11.8 * spw - 15.59)
    readability = {
      ease: Math.round(ease),
      easeLabel: readingEaseLabel(ease),
      grade: Math.round(grade * 10) / 10,
      gradeLabel: gradeLabel(grade),
    }
  }

  const round1 = (n: number) => Math.round(n * 10) / 10
  return {
    words,
    characters,
    charactersNoSpaces,
    sentences: sentences.length,
    paragraphs: countParagraphs(text),
    uniqueWords: unique.size,
    avgWordLength: words ? round1(letterCount / words) : 0,
    avgSentenceWords: sentences.length ? round1(words / sentences.length) : 0,
    longSentences,
    longestSentence: longest,
    readingSeconds: Math.round((words / READING_WPM) * 60),
    speakingSeconds: Math.round((words / SPEAKING_WPM) * 60),
    pages: {
      single: round1(words / WORDS_PER_PAGE_SINGLE),
      double: round1(words / WORDS_PER_PAGE_DOUBLE),
      handwritten: round1(words / WORDS_PER_PAGE_HANDWRITTEN),
    },
    readability,
  }
}

/** Common English function words, left out of keyword lists by default. */
export const STOP_WORDS = new Set(
  (
    "a about above after again against all almost also am an and another any anyone anything are aren't around as at " +
    "be became because become been before being below between both but by can can't cannot could couldn't did didn't " +
    "do does doesn't doing don't down during each either else enough etc even ever every few for from further get gets " +
    "getting got had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself " +
    "his how how's however i i'd i'll i'm i've if in into is isn't it it's its itself just let's like made make many " +
    "may me might more most much must mustn't my myself neither no nor not now of off often on once one only onto or " +
    "other others otherwise ought our ours ourselves out over own per perhaps quite rather really said same say says " +
    "shall shan't she she'd she'll she's should shouldn't since so some something such than that that's the their " +
    "theirs them themselves then there there's these they they'd they'll they're they've this those though through " +
    "thus to too toward towards under until up upon us use used using very via was wasn't we we'd we'll we're we've " +
    "well were weren't what what's whatever when when's where where's whether which while who who's whom whose why " +
    "why's will with within without won't would wouldn't yet you you'd you'll you're you've your yours yourself " +
    "yourselves also however therefore thus hence"
  ).split(" "),
)

function normalizeKeyword(word: string, locale?: string): string {
  return word.toLocaleLowerCase(locale).replace(/’/g, "'")
}

function isCountableKeyword(word: string): boolean {
  if (/^[\p{N}.,:/-]+$/u.test(word)) return false // pure numbers
  return word.length > 1 || NO_SPACE_SCRIPT.test(word)
}

export interface KeywordStat {
  word: string
  count: number
  /** Share of all words, in percent. */
  density: number
}

/** Most frequent words with their density. Stop words are skipped unless `includeStopWords`. */
export function keywordStats(
  text: string,
  options: { includeStopWords?: boolean; limit?: number; locale?: string } = {},
): KeywordStat[] {
  const tokens = wordTokens(text, options.locale)
  if (!tokens.length) return []
  const counts = new Map<string, number>()
  for (const t of tokens) {
    const w = normalizeKeyword(t.text, options.locale)
    if (!isCountableKeyword(w)) continue
    if (!options.includeStopWords && STOP_WORDS.has(w)) continue
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, options.limit ?? 10)
    .map(([word, count]) => ({ word, count, density: Math.round((count / tokens.length) * 1000) / 10 }))
}

export interface PhraseStat {
  phrase: string
  count: number
}

/**
 * Repeated n-word phrases (n = 2 or 3) within sentences. Phrases that start
 * or end with a stop word ("of the", "it is a") are skipped.
 */
export function phraseStats(text: string, n: 2 | 3, options: { limit?: number; minCount?: number; locale?: string } = {}): PhraseStat[] {
  const sentences = splitSentences(text, options.locale)
  const tokens = wordTokens(text, options.locale)
  const counts = new Map<string, number>()
  let ti = 0
  for (const s of sentences) {
    const words: string[] = []
    while (ti < tokens.length && tokens[ti].index < s.start) ti++
    while (ti < tokens.length && tokens[ti].index < s.end) words.push(normalizeKeyword(tokens[ti++].text, options.locale))
    for (let i = 0; i + n <= words.length; i++) {
      const gram = words.slice(i, i + n)
      if (STOP_WORDS.has(gram[0]) || STOP_WORDS.has(gram[n - 1])) continue
      if (!gram.every(isCountableKeyword)) continue
      const key = gram.join(" ")
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const min = options.minCount ?? 2
  return [...counts.entries()]
    .filter(([, c]) => c >= min)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, options.limit ?? 8)
    .map(([phrase, count]) => ({ phrase, count }))
}

/** "45 s", "4 min", "1 h 12 min". */
export function formatReadTime(seconds: number): string {
  const s = Math.round(seconds)
  if (!(s > 0)) return "0 s"
  if (s < 60) return `${s} s`
  const minutes = Math.round(s / 60)
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`
}
