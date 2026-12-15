/**
 * Get plain text out of a file the user picked, entirely in the browser.
 * Used by every "Import file" button on the writing and study tools.
 */
import { extensionOf } from "./format"

export const TEXT_IMPORT_ACCEPT = ".txt,.md,.markdown,.csv,.html,.htm,.rtf,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"

export class ImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ImportError"
  }
}

/** Strip RTF control words; good enough for text that came out of WordPad or TextEdit. */
function rtfToText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, "\n")
    .replace(/\{\\\*[^{}]*\}/g, "")
    .replace(/\\'([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((parseInt(n, 10) + 65536) % 65536))
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html")
  doc.querySelectorAll("script,style,noscript").forEach((n) => n.remove())
  doc.querySelectorAll("p,div,br,li,h1,h2,h3,h4,h5,h6,tr").forEach((n) => n.append("\n"))
  return (doc.body.textContent ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
}

export async function extractTextFromFile(file: File): Promise<string> {
  const ext = extensionOf(file.name)
  const maxBytes = 40 * 1024 * 1024
  if (file.size > maxBytes) throw new ImportError("That file is larger than 40 MB.")

  if (ext === "pdf" || file.type === "application/pdf") {
    const { pdfToPlainText, PdfPasswordError } = await import("./pdf")
    try {
      const text = await pdfToPlainText(await file.arrayBuffer())
      if (!text.trim()) {
        throw new ImportError(
          "No selectable text found. This PDF looks scanned; run it through Image to Text first.",
        )
      }
      return text
    } catch (error) {
      if (error instanceof PdfPasswordError) throw new ImportError("This PDF is password protected.")
      throw error instanceof ImportError ? error : new ImportError("This PDF could not be read.")
    }
  }

  if (ext === "docx" || file.type.includes("wordprocessingml")) {
    const mammoth = await import("mammoth")
    try {
      const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      return value.replace(/\n{3,}/g, "\n\n").trim()
    } catch {
      throw new ImportError("This Word file could not be read.")
    }
  }

  if (ext === "doc") {
    throw new ImportError("Old .doc files aren't supported. Save it as .docx and try again.")
  }

  const text = await file.text()
  if (ext === "rtf" || text.startsWith("{\\rtf")) return rtfToText(text)
  if (ext === "html" || ext === "htm") return htmlToText(text)
  if (/[\u0000-\u0008\u000E-\u001F]/.test(text.slice(0, 2000))) {
    throw new ImportError("That doesn't look like a text file. Try a .txt, .pdf or .docx.")
  }
  return text.trim()
}
