/**
 * Minimal JPEG header reading: EXIF orientation and pixel size, without
 * decoding the image. Pure, no DOM.
 */

/** EXIF orientation (1-8). 1 when missing or unreadable. */
export function jpegOrientation(bytes: Uint8Array): number {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return 1
    const marker = bytes[offset + 1]
    // Start of scan: no more metadata after this point.
    if (marker === 0xda || marker === 0xd9) return 1
    if (marker === 0xff) {
      offset++
      continue
    }
    const length = view.getUint16(offset + 2)
    if (length < 2) return 1
    if (marker === 0xe1 && offset + 10 <= bytes.length) {
      const isExif =
        bytes[offset + 4] === 0x45 && bytes[offset + 5] === 0x78 && bytes[offset + 6] === 0x69 && bytes[offset + 7] === 0x66
      if (isExif) return readTiffOrientation(view, offset + 10, Math.min(bytes.length, offset + 2 + length))
    }
    offset += 2 + length
  }
  return 1
}

function readTiffOrientation(view: DataView, tiff: number, end: number): number {
  try {
    if (tiff + 8 > end) return 1
    const order = view.getUint16(tiff)
    const little = order === 0x4949
    if (!little && order !== 0x4d4d) return 1
    const ifd = tiff + view.getUint32(tiff + 4, little)
    if (ifd + 2 > end) return 1
    const count = view.getUint16(ifd, little)
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12
      if (entry + 12 > end) return 1
      if (view.getUint16(entry, little) === 0x0112) {
        const value = view.getUint16(entry + 8, little)
        return value >= 1 && value <= 8 ? value : 1
      }
    }
  } catch {
    // Truncated or odd EXIF; treat as upright.
  }
  return 1
}

/** Stored pixel size from the SOF marker (before any EXIF rotation). */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 9 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null
    const marker = bytes[offset + 1]
    if (marker === 0xff) {
      offset++
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return null
    // SOF0-SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
    }
    offset += 2 + view.getUint16(offset + 2)
  }
  return null
}

/** Clockwise turn that makes an EXIF-oriented photo upright, or null if it's mirrored. */
export function orientationTurn(orientation: number): 0 | 90 | 180 | 270 | null {
  switch (orientation) {
    case 1:
      return 0
    case 3:
      return 180
    case 6:
      return 90
    case 8:
      return 270
    default:
      return null
  }
}
