/** Cheap byte-level checks on PDF files. Pure, no DOM, no pdf-lib. */

/**
 * Quick check for an /Encrypt entry in the trailer, which sits near the
 * start (linearized files) or the end of the file. Used to warn early; the
 * pdf-lib load in openForCopy is the final word.
 */
export function looksEncrypted(bytes: Uint8Array): boolean {
  const needle = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74] // "/Encrypt"
  const span = 256 * 1024
  const scan = (from: number, to: number) => {
    outer: for (let i = Math.max(0, from); i <= Math.min(bytes.length, to) - needle.length; i++) {
      for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer
      return true
    }
    return false
  }
  if (bytes.length <= span * 2) return scan(0, bytes.length)
  return scan(0, span) || scan(bytes.length - span, bytes.length)
}
