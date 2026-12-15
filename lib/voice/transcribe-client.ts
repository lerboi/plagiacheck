/**
 * Browser side of /api/transcribe: upload one prepared part, retrying once
 * when the failure looks temporary, and validate the reply before trusting
 * it.
 */
import { ToolApiError, postForm, toToolError } from "./api"
import type { PreparedAudio } from "./audio-prep"
import type { TranscriptSegment } from "./transcript"

export interface TranscribeSettings {
  /** Spoken language code, or "auto". */
  language: string
  /** Output language code when the transcript should be translated. */
  translateTo?: string
  /** Label speaker turns ("Speaker 1:"). */
  speakers?: boolean
}

export interface PartTranscript {
  text: string
  /** Times are relative to the start of the part. */
  segments: TranscriptSegment[]
  tokensUsed: number
  remainingTokens: number | null
}

interface TranscribeResponse {
  text?: unknown
  segments?: unknown
  tokensUsed?: unknown
  remainingTokens?: unknown
}

function readSegments(value: unknown): TranscriptSegment[] {
  if (!Array.isArray(value)) return []
  const out: TranscriptSegment[] = []
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const s = item as { start?: unknown; speaker?: unknown; text?: unknown }
    if (typeof s.text !== "string" || !s.text.trim()) continue
    out.push({
      start: typeof s.start === "number" && Number.isFinite(s.start) ? s.start : null,
      speaker: typeof s.speaker === "string" && s.speaker ? s.speaker : undefined,
      text: s.text,
    })
  }
  return out
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t)
        reject(new DOMException("Aborted", "AbortError"))
      },
      { once: true },
    )
  })

/**
 * Transcribe part `index` of `audio`. `context` is the end of the previous
 * part's transcript, which helps the model continue sentences and speaker
 * numbering across the split.
 */
export async function transcribePart(
  audio: PreparedAudio,
  index: number,
  settings: TranscribeSettings,
  options: { context?: string; runId?: string; signal?: AbortSignal } = {},
): Promise<PartTranscript> {
  const part = audio.parts[index]
  const wav = audio.partWav(index)
  const build = () => {
    const form = new FormData()
    form.append("audio", wav, `part-${index + 1}.wav`)
    form.append("durationSec", part.durationSec.toFixed(2))
    form.append("language", settings.language || "auto")
    if (settings.translateTo) form.append("translateTo", settings.translateTo)
    if (settings.speakers) form.append("speakers", "1")
    form.append("chunkIndex", String(index))
    form.append("chunkCount", String(audio.parts.length))
    if (options.context) form.append("context", options.context.slice(-600))
    if (options.runId) form.append("runId", options.runId)
    return form
  }

  let lastError: ToolApiError | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await postForm<TranscribeResponse>("/api/transcribe", build(), options.signal)
      return {
        text: typeof data.text === "string" ? data.text : "",
        segments: readSegments(data.segments),
        tokensUsed: typeof data.tokensUsed === "number" ? data.tokensUsed : 0,
        remainingTokens: typeof data.remainingTokens === "number" ? data.remainingTokens : null,
      }
    } catch (error) {
      lastError = toToolError(error)
      if (!lastError.retryable || attempt === 1) throw lastError
      await wait(1500, options.signal)
    }
  }
  throw lastError ?? new ToolApiError("Transcription failed.", "busy", 0)
}
