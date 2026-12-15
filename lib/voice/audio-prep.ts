/**
 * Turning an uploaded file or a recording into upload-ready parts, in the
 * browser: decode (audio files or the audio track of a video), downmix to
 * mono, resample to 16 kHz, split at pauses into ~110 second parts and
 * encode each as 16-bit WAV on demand.
 *
 * Decoding goes through an OfflineAudioContext running at 16 kHz, which
 * makes the browser resample while it decodes and keeps memory to about
 * 64 KB per second of stereo audio instead of 384 KB at 48 kHz.
 */
import { MAX_TRANSCRIBE_SECONDS, planParts } from "./chunks"
import { transcriptionTokenCost } from "./cost"
import { formatDurationWords } from "./transcript"
import { SPEECH_SAMPLE_RATE, encodeWav, meanSquare, mixToMono, resample } from "./wav"

export const AUDIO_ACCEPT =
  "audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.wav,.wave,.webm,.ogg,.oga,.opus,.flac,.aac,.mp4,.m4v,.mov"

const AUDIO_EXTENSIONS = new Set(["mp3", "m4a", "wav", "wave", "webm", "ogg", "oga", "opus", "flac", "aac", "mp4", "m4v", "mov", "mpga", "mpeg"])

/** Largest file we try to open (decoding needs the whole file in memory). */
export const MAX_SOURCE_BYTES = 500 * 1024 * 1024
/** Longer than this and decoding would exhaust memory on most devices. */
export const MAX_SOURCE_SECONDS = 4 * 60 * 60

export class AudioPrepError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "AudioPrepError"
  }
}

export function isMediaFile(file: File): boolean {
  if (file.type.startsWith("audio/") || file.type.startsWith("video/")) return true
  const ext = file.name.toLowerCase().split(".").pop() ?? ""
  return AUDIO_EXTENSIONS.has(ext)
}

/**
 * Length of a media file from its metadata, without decoding it. Null when
 * the browser can't tell quickly (live recordings often report Infinity).
 */
export function probeDuration(blob: Blob, timeoutMs = 8000): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement("audio")
    const url = URL.createObjectURL(blob)
    let done = false
    const finish = (value: number | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      el.removeAttribute("src")
      el.load()
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    el.preload = "metadata"
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null)
    el.onerror = () => finish(null)
    el.src = url
  })
}

type AudioCtors = {
  AudioContext?: typeof AudioContext
  webkitAudioContext?: typeof AudioContext
  OfflineAudioContext?: typeof OfflineAudioContext
  webkitOfflineAudioContext?: typeof OfflineAudioContext
}

/** decodeAudioData, supporting both the promise and the older callback form. */
function decodeWith(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    let settled = false
    const ok = (buffer: AudioBuffer) => {
      if (settled) return
      settled = true
      resolve(buffer)
    }
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error ?? new Error("decode failed"))
    }
    try {
      const result = ctx.decodeAudioData(data, ok, fail) as Promise<AudioBuffer> | undefined
      if (result && typeof result.then === "function") result.then(ok, fail)
    } catch (error) {
      fail(error)
    }
  })
}

function isMemoryError(error: unknown): boolean {
  return error instanceof RangeError || /memory|allocation|too large/i.test(String((error as Error)?.message ?? error))
}

const DECODE_FAILED =
  "We couldn't read the audio in this file. MP3, M4A, WAV, OGG, FLAC and WebM work in every browser; for video, MP4 works best."
const TOO_BIG = "This file is too large to process on this device. Try a shorter recording, or save just the audio as MP3 or M4A."

async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const w = window as unknown as AudioCtors
  const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext
  let offline: OfflineAudioContext | null = null
  if (Offline) {
    try {
      offline = new Offline(1, 1, SPEECH_SAMPLE_RATE)
    } catch {
      offline = null // This browser can't run a 16 kHz context; decode at its native rate instead.
    }
  }
  let data: ArrayBuffer
  try {
    data = await blob.arrayBuffer()
  } catch (error) {
    throw new AudioPrepError(isMemoryError(error) ? TOO_BIG : "This file couldn't be opened.")
  }
  try {
    if (offline) return await decodeWith(offline, data)
    const Realtime = w.AudioContext ?? w.webkitAudioContext
    if (!Realtime) throw new AudioPrepError("This browser can't read audio files. Try a recent Chrome, Edge, Firefox or Safari.")
    const ctx = new Realtime()
    try {
      return await decodeWith(ctx, data)
    } finally {
      void ctx.close?.().catch(() => undefined)
    }
  } catch (error) {
    if (error instanceof AudioPrepError) throw error
    throw new AudioPrepError(isMemoryError(error) ? TOO_BIG : DECODE_FAILED)
  }
}

export interface AudioPart {
  startSec: number
  durationSec: number
  cost: number
}

export interface PreparedAudio {
  /** Seconds that will be transcribed (at most 90 minutes). */
  durationSec: number
  /** Full length of the source. */
  sourceDurationSec: number
  /** True when the source is longer than the transcription limit. */
  truncated: boolean
  /** No audible signal anywhere: probably a muted microphone. */
  silent: boolean
  parts: AudioPart[]
  totalCost: number
  /** 16 kHz mono WAV for one part. */
  partWav(index: number): Blob
}

/** Decode `blob` and plan its upload parts. Throws AudioPrepError with a message fit for users. */
export async function prepareAudio(blob: Blob): Promise<PreparedAudio> {
  if (blob.size > MAX_SOURCE_BYTES) {
    throw new AudioPrepError("Files up to 500 MB can be opened. For a long video, save just the audio as MP3 or M4A and upload that.")
  }
  const probed = await probeDuration(blob)
  if (probed !== null && probed > MAX_SOURCE_SECONDS) {
    throw new AudioPrepError(
      `This recording is ${formatDurationWords(probed)} long. Files up to 4 hours can be opened here; trim it and try again.`,
    )
  }

  const buffer = await decodeBlob(blob)
  const rate = buffer.sampleRate
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c))
  const sourceDurationSec = buffer.length / rate
  if (!channels.length || sourceDurationSec < 0.3) throw new AudioPrepError("This file has no audio we can transcribe.")

  const frames = Math.min(buffer.length, Math.floor(MAX_TRANSCRIBE_SECONDS * rate))
  const ranges = planParts(frames, rate, { energy: (s, e) => meanSquare(channels, s, e) })

  // Cheap silence check over a sample of frames.
  let peak = 0
  const step = Math.max(1, Math.floor(rate / 400))
  for (const ch of channels) {
    for (let i = 0; i < frames; i += step) {
      const v = Math.abs(ch[i])
      if (v > peak) peak = v
    }
  }

  const parts = ranges.map((r) => {
    const durationSec = (r.end - r.start) / rate
    return { startSec: r.start / rate, durationSec, cost: transcriptionTokenCost(durationSec) }
  })

  return {
    durationSec: frames / rate,
    sourceDurationSec,
    truncated: frames < buffer.length,
    silent: peak < 0.004,
    parts,
    totalCost: parts.reduce((n, p) => n + p.cost, 0),
    partWav(index: number) {
      const r = ranges[index]
      if (!r) throw new Error(`No part ${index}`)
      const mono = resample(mixToMono(channels, r.start, r.end), rate, SPEECH_SAMPLE_RATE)
      return new Blob([encodeWav(mono, SPEECH_SAMPLE_RATE) as BlobPart], { type: "audio/wav" })
    },
  }
}
