import { Fragment, type ReactNode } from "react"

import { cn } from "@/lib/utils"

/**
 * A tiny, safe markdown renderer for AI text. Supports the subset the study
 * tools ask for: paragraphs, line breaks, - / * / 1. lists, **bold**,
 * *italic*, `code`, and # headings (rendered as bold lines). Everything is
 * emitted as React elements, never as HTML strings, so model output can't
 * inject markup.
 */

type MdBlock =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number }

const UL = /^\s*[-*•+]\s+(.*)$/
const OL = /^\s*(\d{1,3})[.)]\s+(.*)$/
const HEADING = /^\s*#{1,6}\s+(.*)$/

export function parseMarkdownBlocks(src: string): MdBlock[] {
  const blocks: MdBlock[] = []
  let current: MdBlock | null = null
  const close = () => {
    if (current) blocks.push(current)
    current = null
  }

  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "")
    if (!line.trim()) {
      close()
      continue
    }
    const h = HEADING.exec(line)
    if (h) {
      close()
      blocks.push({ kind: "h", text: h[1] })
      continue
    }
    const ul = UL.exec(line)
    if (ul) {
      if (current?.kind !== "ul") {
        close()
        current = { kind: "ul", items: [] }
      }
      current.items.push(ul[1])
      continue
    }
    const ol = OL.exec(line)
    if (ol) {
      if (current?.kind !== "ol") {
        close()
        current = { kind: "ol", items: [], start: parseInt(ol[1], 10) || 1 }
      }
      current.items.push(ol[2])
      continue
    }
    // An indented line right after a list item continues that item.
    if ((current?.kind === "ul" || current?.kind === "ol") && /^\s{2,}\S/.test(raw)) {
      current.items[current.items.length - 1] += ` ${line.trim()}`
      continue
    }
    if (current?.kind !== "p") {
      close()
      current = { kind: "p", lines: [] }
    }
    current.lines.push(line.trim())
  }
  close()
  return blocks
}

// `code` | **bold** | __bold__ | *italic* | _italic_ (underscores only at word edges, so snake_case stays literal)
const INLINE =
  /`([^`\n]+)`|\*\*(?!\s)(.+?)(?<!\s)\*\*|__(?!\s)(.+?)(?<!\s)__|(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])|(?<![\w_])_(?![\s_])(.+?)(?<![\s_])_(?![\w_])/g

export function renderInline(text: string, keyPrefix = "i"): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let n = 0
  const re = new RegExp(INLINE.source, "g")
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = `${keyPrefix}-${n++}`
    if (m[1] !== undefined) {
      out.push(
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
          {m[1]}
        </code>,
      )
    } else if (m[2] !== undefined || m[3] !== undefined) {
      out.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInline(m[2] ?? m[3], key)}
        </strong>,
      )
    } else {
      out.push(<em key={key}>{renderInline(m[4] ?? m[5], key)}</em>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** Strip markdown markers for plain-text uses (aria labels, .txt export). */
export function stripInlineMarkdown(text: string): string {
  return text.replace(new RegExp(INLINE.source, "g"), (_m, code, b1, b2, i1, i2) => code ?? b1 ?? b2 ?? i1 ?? i2 ?? "")
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdownBlocks(text)
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed", className)}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h":
            return (
              <p key={i} className="font-semibold text-foreground">
                {renderInline(b.text, `h${i}`)}
              </p>
            )
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-1 pl-5 marker:text-muted-foreground">
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item, `u${i}-${j}`)}</li>
                ))}
              </ul>
            )
          case "ol":
            return (
              <ol key={i} start={b.start} className="list-decimal space-y-1 pl-5 marker:text-muted-foreground">
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item, `o${i}-${j}`)}</li>
                ))}
              </ol>
            )
          default:
            return (
              <p key={i}>
                {b.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 ? <br /> : null}
                    {renderInline(line, `p${i}-${j}`)}
                  </Fragment>
                ))}
              </p>
            )
        }
      })}
    </div>
  )
}
