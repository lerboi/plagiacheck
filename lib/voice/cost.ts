/**
 * Token prices for the voice tools. Pure and dependency-free so the API
 * routes and the pages (which show the cost before a paid run) share one
 * formula.
 */

/** The smallest charge for one transcription request. */
export const TRANSCRIBE_MIN_TOKENS = 5

/** Audio seconds covered by one text token when transcribing. */
export const TRANSCRIBE_SECONDS_PER_TOKEN = 2

/**
 * Text tokens charged to transcribe one piece of audio:
 * `max(5, ceil(durationSec / 2))`. Durations are rounded to the centisecond
 * first so float noise (110.0000001 s) never adds a token.
 */
export function transcriptionTokenCost(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return TRANSCRIBE_MIN_TOKENS
  const centis = Math.round(durationSec * 100)
  return Math.max(TRANSCRIBE_MIN_TOKENS, Math.ceil(centis / (TRANSCRIBE_SECONDS_PER_TOKEN * 100)))
}

/** Total cost of a recording that is sent in several parts (each part is billed separately). */
export function transcriptionCostForParts(durations: number[]): number {
  return durations.reduce((sum, d) => sum + transcriptionTokenCost(d), 0)
}

/**
 * Client-side mirror of the server's text token formula
 * (`calculateTextTokenCost` in lib/server-tokens.ts): one token per six
 * characters. Pages use it to show the price before a run; the server
 * remains the authority.
 */
export function textTokenCost(text: string): number {
  if (!text) return 0
  return Math.ceil(text.length / 6)
}
