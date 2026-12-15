/**
 * Splitting long recordings into parts small enough to upload in one
 * request. Each part is encoded as 16 kHz mono WAV (32 KB per second), so a
 * 110 second part is about 3.5 MB, under the 4 MB request limit.
 *
 * Splits land on the quietest moment near the target length, so a part
 * rarely ends in the middle of a word. Pure: give it a length, a sample rate
 * and (optionally) a loudness probe.
 */

/** Ideal length of one uploaded part. */
export const TARGET_PART_SECONDS = 110
/** Hard ceiling for one part: 125 s of 16 kHz mono WAV is 4,000,044 bytes. */
export const MAX_PART_SECONDS = 125
/** A trailing part shorter than this is folded into the previous one when it fits. */
export const MIN_TAIL_SECONDS = 10
/** How far either side of the target to look for a pause. */
export const SPLIT_SEARCH_SECONDS = 6
/** Longest recording the tools transcribe. */
export const MAX_TRANSCRIBE_SECONDS = 90 * 60

export interface PartRange {
  /** First frame (inclusive), in the source sample rate. */
  start: number
  /** Last frame (exclusive). */
  end: number
}

export interface PlanOptions {
  targetSec?: number
  maxSec?: number
  minTailSec?: number
  searchSec?: number
  /**
   * Loudness of frames [start, end). When provided, each split moves to the
   * quietest 20 ms window within `searchSec` of the target.
   */
  energy?: (start: number, end: number) => number
}

function quietestPoint(
  from: number,
  to: number,
  windowFrames: number,
  energy: (start: number, end: number) => number,
): number {
  let best = from
  let bestEnergy = Number.POSITIVE_INFINITY
  for (let at = from; at + windowFrames <= to; at += windowFrames) {
    const e = energy(at, at + windowFrames)
    // Prefer the later window on ties so parts stay close to the target length.
    if (e <= bestEnergy) {
      bestEnergy = e
      best = at + Math.floor(windowFrames / 2)
    }
  }
  return best
}

export function planParts(length: number, sampleRate: number, options: PlanOptions = {}): PartRange[] {
  const total = Math.max(0, Math.floor(length))
  if (!total || !sampleRate) return []
  const target = Math.round((options.targetSec ?? TARGET_PART_SECONDS) * sampleRate)
  const max = Math.max(target, Math.round((options.maxSec ?? MAX_PART_SECONDS) * sampleRate))
  const minTail = Math.round((options.minTailSec ?? MIN_TAIL_SECONDS) * sampleRate)
  const search = Math.round((options.searchSec ?? SPLIT_SEARCH_SECONDS) * sampleRate)
  const windowFrames = Math.max(1, Math.round(0.02 * sampleRate))

  const parts: PartRange[] = []
  let pos = 0
  while (total - pos > max) {
    let split = pos + target
    if (options.energy) {
      const from = Math.max(pos + windowFrames, split - search)
      const to = Math.min(pos + max, split + search, total)
      if (to - from >= windowFrames) split = quietestPoint(from, to, windowFrames, options.energy)
    }
    split = Math.min(Math.max(split, pos + 1), pos + max)
    parts.push({ start: pos, end: split })
    pos = split
  }
  const tail = total - pos
  const last = parts[parts.length - 1]
  if (last && tail < minTail && last.end - last.start + tail <= max) {
    last.end = total
  } else if (tail > 0) {
    parts.push({ start: pos, end: total })
  }
  return parts
}
