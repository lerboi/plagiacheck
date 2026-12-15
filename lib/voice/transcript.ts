/**
 * Transcript helpers shared by the transcribe route and the pages:
 * timestamp formatting, cleaning up what the model returns, and exporting
 * to plain text and SubRip (.srt) subtitles. Pure, no browser APIs.
 */

export interface TranscriptSegment {
  /** Seconds from the start of the recording, or null when unknown (typed or pasted text). */
  start: number | null
  /** "Speaker 1", "Speaker 2"... when speaker labels were requested. */
  speaker?: string
  text: string
}

/** 75 -> "1:15", 3725 -> "1:02:05". Pass `hours` to always show the hour field. */
export function formatClock(totalSec: number, hours = false): string {
  const sec = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const ss = String(s).padStart(2, "0")
  if (h > 0 || hours) return `${h}:${String(m).padStart(2, "0")}:${ss}`
  return `${m}:${ss}`
}

/** "12:30" -> "12 min 30 s", for sentences and screen readers. */
export function formatDurationWords(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h) return `${h} h ${m} min`
  if (m) return s ? `${m} min ${s} s` : `${m} min`
  return `${s} s`
}

/**
 * Parse a timestamp the model wrote: 83, "83", "1:23", "01:23", "1:02:03",
 * "1:23.5". Returns seconds, or null when it isn't a time.
 */
export function parseClock(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null
  if (typeof value !== "string") return null
  const text = value.trim().replace(/^\[|\]$/g, "")
  if (!text) return null
  if (/^\d+(?:\.\d+)?$/.test(text)) return parseFloat(text)
  const m = text.match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/)
  if (!m) return null
  const h = m[1] ? parseInt(m[1], 10) : 0
  const min = parseInt(m[2], 10)
  const s = parseFloat(m[3])
  if (s >= 60) return null
  return h * 3600 + min * 60 + s
}

const normWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/**
 * Collapse runaway repetition, a known failure of speech models on noisy or
 * silent audio ("thank you thank you thank you ..."). A phrase of one or
 * two words must repeat 8 times in a row, a longer phrase 4 times, before it
 * is collapsed, so ordinary emphasis ("no, no, no") survives.
 */
export function squashRepeats(text: string): string {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length < 8) return words.join(" ")
  const keys = words.map(normWord)
  const same = (a: number, b: number, n: number) => {
    for (let k = 0; k < n; k++) if (keys[a + k] !== keys[b + k] || !keys[a + k]) return false
    return true
  }
  const out: string[] = []
  let i = 0
  outer: while (i < words.length) {
    for (let n = 1; n <= 15; n++) {
      const needed = n <= 2 ? 8 : 4
      if (i + n * needed > words.length) break
      let reps = 1
      while (i + (reps + 1) * n <= words.length && same(i, i + reps * n, n)) reps++
      if (reps >= needed) {
        out.push(...words.slice(i, i + n))
        i += reps * n
        continue outer
      }
    }
    out.push(words[i])
    i++
  }
  return out.join(" ")
}

function normalizeSpeaker(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const s = value.trim().replace(/:$/, "").slice(0, 40)
  if (!s) return undefined
  const numbered = s.match(/^speaker\s*(\d{1,2})$/i)
  return numbered ? `Speaker ${parseInt(numbered[1], 10)}` : s
}

/** Spread start times over `durationSec` in proportion to how much text comes before each segment. */
export function estimateStarts(segments: TranscriptSegment[], durationSec: number): TranscriptSegment[] {
  const total = segments.reduce((n, s) => n + s.text.length, 0) || 1
  let before = 0
  return segments.map((s) => {
    const start = (before / total) * Math.max(0, durationSec)
    before += s.text.length
    return { ...s, start: Math.round(start * 10) / 10 }
  })
}

export interface RawSegment {
  start?: unknown
  speaker?: unknown
  text?: unknown
}

/**
 * Turn the model's segments into trustworthy ones: trim text, collapse
 * loops, drop empty and back-to-back duplicate segments, clamp times into
 * the clip and keep them in order. When the timestamps are clearly unusable
 * (missing, or mostly identical) they are re-estimated from text length.
 */
export function cleanSegments(raw: RawSegment[], durationSec: number): TranscriptSegment[] {
  const duration = Math.max(0, durationSec)
  const out: TranscriptSegment[] = []
  let missing = 0
  for (const r of raw) {
    if (typeof r?.text !== "string") continue
    const text = squashRepeats(r.text.trim())
    if (!text) continue
    const prev = out[out.length - 1]
    if (prev && normWord(prev.text) === normWord(text)) continue
    const parsed = parseClock(r.start)
    if (parsed === null) missing++
    out.push({ start: parsed, speaker: normalizeSpeaker(r.speaker), text })
  }
  if (!out.length) return out

  const starts = out.map((s) => s.start)
  const distinct = new Set(starts.filter((s): s is number => s !== null).map((s) => Math.round(s))).size
  const unusable = missing > 0 || (out.length > 2 && distinct <= out.length / 2)
  if (unusable) return estimateStarts(out, duration)

  let last = 0
  return out.map((s) => {
    const clamped = Math.min(Math.max(s.start ?? 0, last), duration || Number.POSITIVE_INFINITY)
    last = clamped
    return { ...s, start: Math.round(clamped * 10) / 10 }
  })
}

/** Shift every timed segment by `offsetSec` (used to place a part within the whole recording). */
export function offsetSegments(segments: TranscriptSegment[], offsetSec: number): TranscriptSegment[] {
  return segments.map((s) => ({ ...s, start: s.start === null ? null : Math.round((s.start + offsetSec) * 10) / 10 }))
}

/** Plain-text transcript: one paragraph per segment, with optional [m:ss] stamps. */
export function segmentsToText(
  segments: TranscriptSegment[],
  options: { timestamps?: boolean; hours?: boolean } = {},
): string {
  return segments
    .map((s) => {
      const stamp = options.timestamps && s.start !== null ? `[${formatClock(s.start, options.hours)}] ` : ""
      const who = s.speaker ? `${s.speaker}: ` : ""
      return `${stamp}${who}${s.text.trim()}`
    })
    .filter((line) => line.trim())
    .join("\n\n")
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  const r = ms % 1000
  const p = (n: number, w = 2) => String(n).padStart(w, "0")
  return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`
}

/** Break text into subtitle-sized pieces (about two lines), preferring sentence and clause ends. */
function cuePieces(text: string, maxChars = 84): string[] {
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g) ?? [text]
  const pieces: string[] = []
  for (const raw of sentences) {
    let sentence = raw.trim()
    while (sentence.length > maxChars) {
      const window = sentence.slice(0, maxChars + 1)
      let cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(": "))
      cut = cut > maxChars * 0.4 ? cut + 1 : window.lastIndexOf(" ")
      if (cut <= 0) cut = maxChars
      pieces.push(sentence.slice(0, cut).trim())
      sentence = sentence.slice(cut).trim()
    }
    if (sentence) pieces.push(sentence)
  }
  // Merge very short neighbours ("Yes." "Okay.") so cues aren't flashes.
  const merged: string[] = []
  for (const p of pieces) {
    const prev = merged[merged.length - 1]
    if (prev && (prev + " " + p).length <= maxChars && (prev.length < 24 || p.length < 24)) merged[merged.length - 1] = `${prev} ${p}`
    else merged.push(p)
  }
  return merged
}

function wrapCue(text: string, lineChars = 42): string {
  if (text.length <= lineChars) return text
  const mid = Math.floor(text.length / 2)
  let cut = text.lastIndexOf(" ", mid)
  const after = text.indexOf(" ", mid)
  if (cut < 0 || (after >= 0 && after - mid < mid - cut)) cut = after
  return cut > 0 ? `${text.slice(0, cut)}\n${text.slice(cut + 1)}` : text
}

/**
 * SubRip subtitles from timed segments. Each segment runs until the next
 * one starts (or the end of the recording) and is split into short cues
 * whose times are spread by text length. Returns "" when the segments have
 * no times.
 */
export function buildSrt(segments: TranscriptSegment[], totalDurationSec: number): string {
  const timed = segments.filter((s): s is TranscriptSegment & { start: number } => s.start !== null && !!s.text.trim())
  if (!timed.length) return ""
  const cues: string[] = []
  let index = 1
  timed.forEach((seg, i) => {
    const segStart = seg.start
    const nextStart = i + 1 < timed.length ? timed[i + 1].start : Math.max(totalDurationSec, segStart + 2)
    const segEnd = Math.max(segStart + 1, nextStart)
    const pieces = cuePieces(seg.text.trim())
    const chars = pieces.reduce((n, p) => n + p.length, 0) || 1
    let t = segStart
    pieces.forEach((piece, k) => {
      const span = ((segEnd - segStart) * piece.length) / chars
      const end = k === pieces.length - 1 ? segEnd : t + span
      const label = k === 0 && seg.speaker ? `${seg.speaker}: ` : ""
      // Don't leave a short line on screen through a long pause.
      const shown = Math.min(end - 0.05, t + Math.max(2, piece.length / 10 + 1.5))
      cues.push(`${index++}\n${srtTime(t)} --> ${srtTime(Math.max(t + 0.5, shown))}\n${wrapCue(label + piece)}`)
      t = end
    })
  })
  return cues.join("\n\n") + "\n"
}
