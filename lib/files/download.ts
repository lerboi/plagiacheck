/**
 * Browser download helpers. Everything here runs client-side only.
 */

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function downloadText(text: string, filename: string, mime = "text/plain;charset=utf-8"): void {
  downloadBlob(new Blob([text], { type: mime }), filename)
}

/**
 * Zip several files into one Blob. Images and PDFs are already compressed,
 * so they are stored rather than deflated (much faster, same size).
 */
export async function zipFiles(files: { name: string; data: Uint8Array | Blob }[]): Promise<Blob> {
  const { zip } = await import("fflate")
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}
  for (const f of files) {
    const bytes = f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data
    const stored = /\.(png|jpe?g|webp|avif|gif|pdf|zip|docx)$/i.test(f.name)
    entries[f.name] = [bytes, { level: stored ? 0 : 6 }]
  }
  const out = await new Promise<Uint8Array>((resolve, reject) => {
    zip(entries, (err, data) => (err ? reject(err) : resolve(data)))
  })
  return new Blob([out as BlobPart], { type: "application/zip" })
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
