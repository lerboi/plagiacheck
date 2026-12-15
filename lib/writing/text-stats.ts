/**
 * Small, dependency-free text measurements shared by the writing tools
 * (client counters and server-side length targeting).
 */

/** Hard input cap enforced by /api/ai-tools. */
export const MAX_INPUT_CHARS = 50_000

/** Same formula the server charges with (lib/server-tokens calculateTextTokenCost). */
export function estimateTokens(text: string): number {
  return text ? Math.ceil(text.length / 6) : 0
}

/** Whitespace-separated words, matching the counters used elsewhere on the site. */
export function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}

/** Average adult silent reading speed for non-fiction, in words per minute. */
export const READING_WPM = 238

export function readingMinutes(words: number): number {
  return words / READING_WPM
}

export function formatMinutes(minutes: number): string {
  if (minutes < 1) {
    const seconds = Math.max(5, Math.round((minutes * 60) / 5) * 5)
    return `${seconds} sec`
  }
  return `${Math.round(minutes)} min`
}

/** Word tokens (letters/digits with inner apostrophes or hyphens), lower-cased. */
export function wordTokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).map((w) => w.replace(/’/g, "'"))
}
