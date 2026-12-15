/**
 * WAV encoding and the small bits of signal processing the transcription
 * pipeline needs. Pure functions over typed arrays, so they run (and are
 * tested) in Node as well as the browser.
 */

/** Speech models need nothing above 8 kHz, so 16 kHz mono is the sweet spot. */
export const SPEECH_SAMPLE_RATE = 16_000

/** Size of the canonical PCM WAV header written by `encodeWav`. */
export const WAV_HEADER_BYTES = 44

/** Bytes per second of 16-bit mono PCM at `sampleRate`. */
export function pcmBytesPerSecond(sampleRate: number = SPEECH_SAMPLE_RATE): number {
  return sampleRate * 2
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
}

/**
 * Encode mono float samples (-1..1) as a 16-bit PCM WAV file.
 * Out-of-range and NaN samples are clamped so a hot recording can't wrap
 * around into loud clicks.
 */
export function encodeWav(samples: Float32Array, sampleRate: number = SPEECH_SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes)
  const view = new DataView(buffer)

  writeAscii(view, 0, "RIFF")
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, "WAVE")
  writeAscii(view, 12, "fmt ")
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeAscii(view, 36, "data")
  view.setUint32(40, dataBytes, true)

  let offset = WAV_HEADER_BYTES
  for (let i = 0; i < samples.length; i++) {
    let s = samples[i]
    if (!(s === s)) s = 0 // NaN
    if (s > 1) s = 1
    else if (s < -1) s = -1
    view.setInt16(offset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true)
    offset += 2
  }
  return new Uint8Array(buffer)
}

export interface WavInfo {
  sampleRate: number
  channels: number
  bitsPerSample: number
  dataBytes: number
  durationSec: number
}

/**
 * Read a WAV header (walking the RIFF chunks, so extra chunks such as LIST
 * are fine). Returns null when the bytes aren't a usable WAV file. The
 * transcribe route uses it to bill by the real length of the audio rather
 * than the length the client claims.
 */
export function parseWavInfo(bytes: Uint8Array): WavInfo | null {
  if (bytes.length < 12) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3])
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null

  let offset = 12
  let fmt: { channels: number; sampleRate: number; byteRate: number; bitsPerSample: number } | null = null
  while (offset + 8 <= bytes.length) {
    const id = tag(offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === "fmt " && body + 16 <= bytes.length) {
      fmt = {
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        byteRate: view.getUint32(body + 8, true),
        bitsPerSample: view.getUint16(body + 14, true),
      }
    } else if (id === "data") {
      if (!fmt || !fmt.byteRate || !fmt.sampleRate) return null
      // A streamed WAV may carry a 0 or 0xFFFFFFFF placeholder size; trust the bytes we have.
      const available = bytes.length - body
      const dataBytes = size > 0 && size <= available ? size : available
      return {
        sampleRate: fmt.sampleRate,
        channels: fmt.channels,
        bitsPerSample: fmt.bitsPerSample,
        dataBytes,
        durationSec: dataBytes / fmt.byteRate,
      }
    }
    // Chunks are word-aligned.
    offset = body + size + (size % 2)
  }
  return null
}

/**
 * Average `channels` into one mono signal over frames [start, end).
 * With a single channel this is a copy of that range.
 */
export function mixToMono(channels: Float32Array[], start: number, end: number): Float32Array {
  const from = Math.max(0, Math.floor(start))
  const to = Math.max(from, Math.min(Math.floor(end), channels[0]?.length ?? 0))
  const out = new Float32Array(to - from)
  if (!channels.length) return out
  if (channels.length === 1) {
    out.set(channels[0].subarray(from, to))
    return out
  }
  const scale = 1 / channels.length
  for (const ch of channels) {
    for (let i = from; i < to; i++) out[i - from] += ch[i] * scale
  }
  return out
}

/**
 * Change the sample rate of a mono signal. Downsampling averages the input
 * samples each output sample covers (a box filter, which keeps most of the
 * aliasing out of the speech band); upsampling interpolates linearly. Only
 * used when the browser could not decode straight to 16 kHz.
 */
export function resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || !input.length) return input
  const ratio = fromRate / toRate
  const outLength = Math.max(1, Math.round(input.length / ratio))
  const out = new Float32Array(outLength)

  if (ratio > 1) {
    for (let i = 0; i < outLength; i++) {
      const begin = Math.floor(i * ratio)
      const finish = Math.min(input.length, Math.max(begin + 1, Math.floor((i + 1) * ratio)))
      let sum = 0
      for (let j = begin; j < finish; j++) sum += input[j]
      out[i] = sum / (finish - begin)
    }
    return out
  }

  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio
    const left = Math.floor(pos)
    const right = Math.min(input.length - 1, left + 1)
    const frac = pos - left
    out[i] = input[left] * (1 - frac) + input[right] * frac
  }
  return out
}

/** Mean square (power) of frames [start, end) across all channels. */
export function meanSquare(channels: Float32Array[], start: number, end: number): number {
  const from = Math.max(0, Math.floor(start))
  const to = Math.min(Math.floor(end), channels[0]?.length ?? 0)
  if (to <= from || !channels.length) return 0
  let sum = 0
  for (const ch of channels) {
    for (let i = from; i < to; i++) sum += ch[i] * ch[i]
  }
  return sum / ((to - from) * channels.length)
}
