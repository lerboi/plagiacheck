/**
 * Build a real .docx (Word) file from the shared block model. Loaded with a
 * dynamic import by callers, so the `docx` library only ships when someone
 * actually downloads a Word file.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx"

import { blocksFromMarkdown, type Block, type Run } from "./doc-model"

const ORDERED_REF = "plagiacheck-ordered"
/** Usable width of an A4/Letter page with 1-inch margins, in pixels (96 dpi). */
const CONTENT_WIDTH_PX = 624

function textRuns(runs: Run[]): ParagraphChild[] {
  return runs.map(
    (r) =>
      new TextRun({
        text: r.text,
        bold: r.bold || undefined,
        italics: r.italic || undefined,
        underline: r.underline ? {} : undefined,
      }),
  )
}

const HEADINGS = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
} as const

export interface DocxOptions {
  title?: string
  /** Add the title as a Title-styled first paragraph. */
  titleHeading?: boolean
  /** Page size and margin in PDF points (72 per inch). Default: Letter, 1in margins. */
  page?: { widthPt: number; heightPt: number; marginPt: number }
}

export function blocksToDocxDocument(blocks: Block[], opts: DocxOptions = {}): Document {
  const contentWidthPx = opts.page ? ((opts.page.widthPt - 2 * opts.page.marginPt) * 96) / 72 : CONTENT_WIDTH_PX
  const contentHeightPx = opts.page ? ((opts.page.heightPt - 2 * opts.page.marginPt) * 96) / 72 : 864
  const children: (Paragraph | Table)[] = []
  if (opts.title && opts.titleHeading) {
    children.push(new Paragraph({ text: opts.title, heading: HeadingLevel.TITLE }))
  }
  // Each run of ordered items is its own numbered list starting at 1.
  let listInstance = 0
  let inOrdered = false
  for (const block of blocks) {
    if (block.type !== "list-item" || !block.ordered) inOrdered = false
    switch (block.type) {
      case "heading":
        children.push(new Paragraph({ heading: HEADINGS[block.level], children: textRuns(block.runs) }))
        break
      case "paragraph":
        children.push(new Paragraph({ children: textRuns(block.runs), spacing: { after: 160 } }))
        break
      case "list-item":
        if (block.ordered) {
          if (!inOrdered) listInstance++
          inOrdered = true
          children.push(
            new Paragraph({
              children: textRuns(block.runs),
              numbering: { reference: ORDERED_REF, level: block.level, instance: listInstance },
            }),
          )
        } else {
          children.push(new Paragraph({ children: textRuns(block.runs), bullet: { level: block.level } }))
        }
        break
      case "table": {
        const cols = Math.max(1, ...block.rows.map((r) => r.length))
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: block.rows.map(
              (row) =>
                new TableRow({
                  children: Array.from({ length: cols }, (_, i) =>
                    new TableCell({
                      children: [new Paragraph({ children: textRuns(row[i] ?? []) })],
                      borders: {
                        top: { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" },
                        bottom: { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" },
                        left: { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" },
                        right: { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" },
                      },
                    }),
                  ),
                }),
            ),
          }),
        )
        break
      }
      case "image": {
        // Never wider than the text column or taller than the page.
        const scale = Math.min(1, contentWidthPx / block.width, (contentHeightPx * 0.995) / block.height)
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 240, before: 0, after: 0 },
            children: [
              new ImageRun({
                type: block.mime === "image/png" ? "png" : "jpg",
                data: block.data,
                transformation: {
                  width: Math.round(block.width * scale),
                  height: Math.round(block.height * scale),
                },
              }),
            ],
          }),
        )
        break
      }
      case "page-break":
        children.push(new Paragraph({ children: [new PageBreak()] }))
        break
    }
  }
  if (!children.length) children.push(new Paragraph({ text: "" }))

  return new Document({
    title: opts.title,
    creator: "Plagiacheck",
    styles: {
      default: {
        document: { run: { font: "Calibri", size: 22 }, paragraph: { spacing: { line: 276 } } },
      },
    },
    numbering: {
      config: [
        {
          reference: ORDERED_REF,
          levels: [0, 1, 2].map((level) => ({
            level,
            format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level],
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [
      {
        children,
        ...(opts.page
          ? {
              properties: {
                page: {
                  size: { width: Math.round(opts.page.widthPt * 20), height: Math.round(opts.page.heightPt * 20) },
                  margin: {
                    top: Math.round(opts.page.marginPt * 20),
                    bottom: Math.round(opts.page.marginPt * 20),
                    left: Math.round(opts.page.marginPt * 20),
                    right: Math.round(opts.page.marginPt * 20),
                    header: 0,
                    footer: 0,
                  },
                },
              },
            }
          : {}),
      },
    ],
  })
}

export async function blocksToDocx(blocks: Block[], opts: DocxOptions = {}): Promise<Blob> {
  return Packer.toBlob(blocksToDocxDocument(blocks, opts))
}

/** Markdown-ish AI output (headings, lists, **bold**) to a Word file. */
export async function markdownToDocx(markdown: string, opts: DocxOptions = {}): Promise<Blob> {
  return blocksToDocx(blocksFromMarkdown(markdown), opts)
}
