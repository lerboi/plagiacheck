/**
 * Helpers for the browser read-aloud engine: splitting text into sentences
 * and speakable pieces, and making sense of the voice list. Pure, except
 * for the types it borrows from SpeechSynthesisVoice.
 */
import { splitSentences, type SentenceSpan } from "./text-stats"

export type { SentenceSpan }

/** A stretch of text spoken as one utterance. Offsets are into the full text. */
export interface SpeechPiece {
  start: number
  end: number
  text: string
}

export function sentencesForSpeech(text: string, locale?: string): SentenceSpan[] {
  return splitSentences(text, locale)
}

/**
 * Longest utterance to queue at a given rate. Chrome's online voices stop
 * after about 15 seconds of continuous speech, and a long utterance also
 * makes "restart from here" coarse, so slower speech gets shorter pieces.
 */
export function maxPieceChars(rate: number): number {
  return Math.round(Math.min(240, Math.max(90, 170 * Math.max(0.5, rate))))
}

/** Split one sentence into pieces no longer than `maxChars`, preferring clause breaks, then spaces. */
export function piecesForSentence(sentence: SentenceSpan, maxChars: number): SpeechPiece[] {
  const pieces: SpeechPiece[] = []
  let start = sentence.start
  let rest = sentence.text
  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars + 1)
    let cut = -1
    for (const mark of [". ", "; ", ": ", ", ", " – ", " — ", ") "]) cut = Math.max(cut, window.lastIndexOf(mark))
    cut = cut > maxChars * 0.35 ? cut + 1 : window.lastIndexOf(" ")
    if (cut <= 0) cut = maxChars
    const head = rest.slice(0, cut)
    const lead = head.length - head.trimStart().length
    if (head.trim()) pieces.push({ start: start + lead, end: start + head.trimEnd().length, text: head.trim() })
    const skipped = rest.length - rest.slice(cut).trimStart().length
    start += skipped
    rest = rest.slice(skipped)
  }
  if (rest.trim()) {
    const lead = rest.length - rest.trimStart().length
    pieces.push({ start: start + lead, end: start + rest.trimEnd().length, text: rest.trim() })
  }
  return pieces
}

/** Length of the word starting at `index` (for boundary events that report no charLength). */
export function wordLengthAt(text: string, index: number): number {
  const m = text.slice(index).match(/^[\p{L}\p{M}\p{N}]+(?:['’.-][\p{L}\p{M}\p{N}]+)*/u)
  return m ? m[0].length : 0
}

export type VoiceGender = "female" | "male"

// Voice names that ship with common systems, by the gender of the voice.
const FEMALE_NAMES = new Set([
  "samantha", "victoria", "karen", "moira", "tessa", "fiona", "veena", "allison", "ava", "susan", "kate", "serena",
  "zira", "hazel", "heera", "aria", "jenny", "libby", "sonia", "natasha", "clara", "emma", "michelle", "ana",
  "sara", "salli", "joanna", "kendra", "kimberly", "ivy", "amy", "emily", "nicole", "olivia", "raveena", "zoe",
  "monica", "paulina", "amelie", "anna", "helena", "laura", "luciana", "mariska", "melina", "milena", "nora",
  "sin-ji", "ting-ting", "mei-jia", "yuna", "kyoko", "alice", "ellen", "ioana", "lekha", "carmit", "zuzana",
  "sabina", "elsa", "hedda", "katja", "denise", "julie", "hortense", "elena", "lucia", "irina", "catherine",
  "xiaoxiao", "nanami", "sunhi", "hoaimy", "premwadee", "dalia", "salma", "zariyah", "swara", "neerja", "jane",
])
const MALE_NAMES = new Set([
  "daniel", "alex", "fred", "tom", "aaron", "arthur", "gordon", "lee", "oliver", "rishi", "david", "mark", "james",
  "george", "ryan", "guy", "eric", "brian", "matthew", "joey", "justin", "russell", "william", "liam", "thomas",
  "jorge", "diego", "juan", "carlos", "luca", "xander", "yuri", "maged", "tarik", "otoya", "ichiro",
  "hemant", "ravi", "pavel", "stefan", "pablo", "raul", "paul", "henri", "claude", "sean", "andrew", "christopher",
  "roger", "steffan", "conrad", "killian", "yunxi", "keita", "injoon", "namminh", "niwat", "hamed", "madhur",
  "prabhat", "valluvar", "filip", "jakub", "alvaro", "jacques", "reed", "eddy", "grandpa",
])

/**
 * Gender of a voice from its name, or null when the name doesn't say.
 * "Female" contains "male", so whole words are compared, never substrings.
 */
export function voiceGender(name: string): VoiceGender | null {
  const words = name.toLowerCase().split(/[^a-z-]+/).filter(Boolean)
  if (words.includes("female") || words.includes("woman")) return "female"
  if (words.includes("male") || words.includes("man")) return "male"
  for (const w of words) {
    if (FEMALE_NAMES.has(w)) return "female"
    if (MALE_NAMES.has(w)) return "male"
  }
  return null
}

/** Primary language subtag of a voice's lang ("en-GB" -> "en"). */
export function primaryLanguage(lang: string): string {
  return (lang || "").replace("_", "-").split("-")[0].toLowerCase()
}

const displayNames = new Map<string, Intl.DisplayNames | null>()

function namesFor(type: "language" | "region"): Intl.DisplayNames | null {
  if (displayNames.has(type)) return displayNames.get(type) ?? null
  let dn: Intl.DisplayNames | null = null
  try {
    dn = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type }) : null
  } catch {
    dn = null
  }
  displayNames.set(type, dn)
  return dn
}

/** "en" -> "English", "en-GB" -> "English (United Kingdom)". Falls back to the tag itself. */
export function languageName(tag: string): string {
  const clean = (tag || "").replace("_", "-")
  if (!clean) return "Other"
  const [lang, region] = clean.split("-")
  let name = lang
  try {
    name = namesFor("language")?.of(lang.toLowerCase()) ?? lang
  } catch {
    name = lang
  }
  if (!region) return name
  let regionName = region
  try {
    regionName = namesFor("region")?.of(region.toUpperCase()) ?? region
  } catch {
    regionName = region
  }
  return `${name} (${regionName})`
}

export interface VoiceLike {
  name: string
  lang: string
  default: boolean
  localService: boolean
  voiceURI: string
}

/**
 * The voice to start with: the saved one if it still exists, else the
 * system default for the browser's language, else any voice in that
 * language, else the system default.
 */
export function pickDefaultVoice<V extends VoiceLike>(voices: V[], browserLang: string, savedURI?: string | null): V | null {
  if (!voices.length) return null
  if (savedURI) {
    const saved = voices.find((v) => v.voiceURI === savedURI)
    if (saved) return saved
  }
  const exact = (browserLang || "").toLowerCase()
  const primary = primaryLanguage(exact)
  const sameExact = voices.filter((v) => v.lang.replace("_", "-").toLowerCase() === exact)
  const samePrimary = voices.filter((v) => primaryLanguage(v.lang) === primary)
  return (
    sameExact.find((v) => v.default) ??
    sameExact.find((v) => v.localService) ??
    sameExact[0] ??
    samePrimary.find((v) => v.default) ??
    samePrimary[0] ??
    voices.find((v) => v.default) ??
    voices[0]
  )
}
