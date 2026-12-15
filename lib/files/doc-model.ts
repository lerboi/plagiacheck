/**
 * A tiny document model shared by the converters: PDF -> Word builds it
 * from pdf.js text, Word -> PDF builds it from mammoth's HTML, and the AI
 * tools use it to export results as .docx.
 */

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

export type Block =
  | { type: "heading"; level: 1 | 2 | 3; runs: Run[] }
  | { type: "paragraph"; runs: Run[] }
  | { type: "list-item"; ordered: boolean; level: number; runs: Run[] }
  | { type: "table"; rows: Run[][][] }
  | { type: "image"; data: Uint8Array; mime: "image/png" | "image/jpeg"; width: number; height: number }
  | { type: "page-break" }

export function plainText(runs: Run[]): string {
  return runs.map((r) => r.text).join("")
}

/** Merge neighbouring runs with identical formatting. */
export function normalizeRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (!r.text) continue
    const prev = out[out.length - 1]
    if (prev && !!prev.bold === !!r.bold && !!prev.italic === !!r.italic && !!prev.underline === !!r.underline) {
      prev.text += r.text
    } else {
      out.push({ ...r })
    }
  }
  return out
}

/**
 * Parse light Markdown (what the AI tools return) into blocks: #/##/###
 * headings, - / * / 1. lists, **bold**, *italic*, and paragraphs.
 */
export function blocksFromMarkdown(md: string): Block[] {
  const blocks: Block[] = []
  const lines = md.replace(/\r\n/g, "\n").split("\n")
  let para: string[] = []
  const flush = () => {
    if (para.length) {
      blocks.push({ type: "paragraph", runs: inlineMarkdown(para.join(" ")) })
      para = []
    }
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    if (!line.trim()) {
      flush()
      continue
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line.trim())
    if (h) {
      flush()
      const level = Math.min(3, h[1].length) as 1 | 2 | 3
      blocks.push({ type: "heading", level, runs: inlineMarkdown(h[2]) })
      continue
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (li) {
      flush()
      const level = Math.min(3, Math.floor(li[1].replace(/\t/g, "  ").length / 2))
      blocks.push({ type: "list-item", ordered: /\d/.test(li[2]), level, runs: inlineMarkdown(li[3]) })
      continue
    }
    para.push(line.trim())
  }
  flush()
  return blocks
}

/** **bold**, __bold__, *italic*, _italic_ -> runs. Unmatched markers stay literal. */
export function inlineMarkdown(text: string): Run[] {
  const runs: Run[] = []
  const re = /(\*\*|__)(.+?)\1|(\*|_)(?!\s)(.+?)(?<!\s)\3/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index) })
    if (m[1]) runs.push({ text: m[2], bold: true })
    else runs.push({ text: m[4], italic: true })
    last = m.index + m[0].length
  }
  if (last < text.length) runs.push({ text: text.slice(last) })
  return normalizeRuns(runs)
}
