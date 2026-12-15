/**
 * Plain text and Markdown -> layout model, so .txt and .md files can be
 * turned into PDFs with the same engine as Word documents.
 */
import { blocksFromMarkdown, type Run } from "../files/doc-model"
import type { Block, DocModel, ListBlock, ParagraphBlock, Span } from "./model"

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g

/** Runs -> spans, turning Markdown links into real links. */
function spansOf(runs: Run[]): Span[] {
  const out: Span[] = []
  for (const r of runs) {
    const base: Span = { text: "" }
    if (r.bold) base.bold = true
    if (r.italic) base.italic = true
    if (r.underline) base.underline = true
    let last = 0
    LINK_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = LINK_RE.exec(r.text))) {
      if (m.index > last) out.push({ ...base, text: r.text.slice(last, m.index) })
      out.push({ ...base, text: m[1], href: m[2] })
      last = m.index + m[0].length
    }
    if (last < r.text.length) out.push({ ...base, text: r.text.slice(last) })
  }
  return out
}

const para = (spans: Span[], heading?: number): ParagraphBlock => (heading ? { kind: "paragraph", heading, spans, props: {} } : { kind: "paragraph", spans, props: {} })

export function markdownToModel(md: string): DocModel {
  const blocks: Block[] = []
  // Each open list level; index 0 is the outermost list.
  let stack: ListBlock[] = []
  for (const b of blocksFromMarkdown(md)) {
    if (b.type !== "list-item") {
      stack = []
      if (b.type === "heading") blocks.push(para(spansOf(b.runs), b.level))
      else if (b.type === "paragraph") blocks.push(para(spansOf(b.runs)))
      else if (b.type === "page-break") blocks.push({ kind: "page-break" })
      else if (b.type === "table") {
        blocks.push({
          kind: "table",
          rows: b.rows.map((row) => ({ cells: row.map((cell) => ({ blocks: [para(spansOf(cell))], colSpan: 1, rowSpan: 1 })) })),
        })
      } else if (b.type === "image") {
        blocks.push({ kind: "image", data: b.data, mime: b.mime, width: b.width * 0.75, height: b.height * 0.75 })
      }
      continue
    }
    const level = Math.max(0, Math.min(stack.length, b.level))
    stack = stack.slice(0, level + 1)
    if (!stack[level] || (level === 0 && stack[0].ordered !== b.ordered)) {
      const list: ListBlock = { kind: "list", ordered: b.ordered, items: [] }
      if (level === 0) blocks.push(list)
      else {
        const parent = stack[level - 1]
        let host = parent.items[parent.items.length - 1]
        if (!host) {
          host = { blocks: [para([])] }
          parent.items.push(host)
        }
        host.blocks.push(list)
      }
      stack[level] = list
    }
    stack[level].items.push({ blocks: [para(spansOf(b.runs))] })
  }
  const title = blocks.find((b): b is ParagraphBlock => b.kind === "paragraph" && !!b.heading)
  return { blocks, meta: { title: title?.spans.map((s) => s.text).join("") || undefined } }
}

export function plainTextToModel(text: string): DocModel {
  const blocks: Block[] = []
  const pages = text.replace(/\r\n?/g, "\n").split("\f")
  pages.forEach((page, i) => {
    if (i > 0) blocks.push({ kind: "page-break" })
    for (const chunk of page.split(/\n[ \t]*\n/)) {
      const body = chunk.replace(/^\n+|\s+$/g, "")
      if (!body) continue
      blocks.push(para([{ text: body }]))
    }
  })
  return { blocks, meta: {} }
}
