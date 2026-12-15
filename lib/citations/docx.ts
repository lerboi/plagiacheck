/**
 * Word export for a bibliography. Built with the `docx` library directly
 * (rather than the generic block exporter) because reference lists need a
 * hanging indent, a centred heading and style-specific line spacing.
 * Import this module dynamically so `docx` only loads on download.
 */
import { AlignmentType, Document, Packer, Paragraph, TabStopType, TextRun } from "docx"

import { styleMeta, type FormattedEntry } from "./format"
import type { StyleId } from "./types"

const FONT = "Times New Roman"
const SIZE = 24 // half-points: 12 pt
const INDENT = 720 // twips: 0.5 inch

export function bibliographyDocument(entries: FormattedEntry[], style: StyleId): Document {
  const meta = styleMeta(style)
  // APA and MLA papers are double-spaced throughout; the others use single spacing with a gap.
  const double = style === "apa" || style === "mla"
  const spacing = double ? { line: 480, before: 0, after: 0 } : { line: 240, before: 0, after: 240 }

  const heading = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing,
    children: [new TextRun({ text: meta.listTitle, bold: style === "apa", font: FONT, size: SIZE })],
  })

  const paras = entries.map((e) => {
    const runs = e.runs.map((r) => new TextRun({ text: r.text, italics: r.italic || undefined, font: FONT, size: SIZE }))
    if (e.number) runs.unshift(new TextRun({ text: `[${e.number}]\t`, font: FONT, size: SIZE }))
    return new Paragraph({
      spacing,
      indent: { left: INDENT, hanging: INDENT },
      tabStops: e.number ? [{ type: TabStopType.LEFT, position: INDENT }] : undefined,
      children: runs,
    })
  })

  return new Document({
    title: meta.listTitle,
    creator: "Plagiacheck",
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    sections: [{ children: [heading, ...paras] }],
  })
}

export async function bibliographyDocx(entries: FormattedEntry[], style: StyleId): Promise<Blob> {
  return Packer.toBlob(bibliographyDocument(entries, style))
}
