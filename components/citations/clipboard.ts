import { copyToClipboard } from "@/lib/files/download"

/**
 * Copy rich text (HTML with italics) and plain text together, so pasting
 * into Word or Google Docs keeps italics and a plain-text field gets clean
 * text. Falls back to plain text where ClipboardItem isn't supported.
 */
export async function copyRich(html: string, text: string): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ])
      return true
    }
  } catch {
    // Some browsers refuse text/html; try plain text below.
  }
  return copyToClipboard(text)
}
