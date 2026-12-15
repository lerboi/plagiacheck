/**
 * The chart editor's table model, and conversion between it, pasted
 * CSV / TSV / Markdown tables, and the ChartSpec that lib/svg-templates.ts
 * renders. Pure functions, so they run in the browser and in tests.
 */

import {
  CHART_LIMITS,
  chartSeries,
  normalizeChartSpec,
  parseNumericValue,
  type ChartSpec,
  type ChartType,
  type DataChartType,
} from "@/lib/svg-templates"

export interface ChartGrid {
  /** Column headers. The first `shape.fixed.length` are fixed labels. */
  columns: string[]
  rows: string[][]
}

/** Everything the editor needs to redraw a chart without another paid run. */
export interface ChartDraft {
  chartType: ChartType
  title: string
  description: string
  xLabel: string
  yLabel: string
  /** Mind map centre. */
  center: string
  grid: ChartGrid
}

export interface GridShape {
  /** Leading columns with fixed meaning, e.g. ["Label"] or ["Date", "Event"]. */
  fixed: string[]
  /** Whether more columns can be added (series or compared items). */
  dynamic: boolean
  dynamicLabel: string
  minDynamic: number
  maxDynamic: number
  maxRows: number
  /** Extra columns hold numbers. */
  numeric: boolean
}

export function gridShape(type: ChartType): GridShape {
  switch (type) {
    case "bar":
    case "line":
    case "pie":
      return {
        fixed: ["Label"],
        dynamic: true,
        dynamicLabel: "Series",
        minDynamic: 1,
        maxDynamic: CHART_LIMITS.series,
        maxRows: CHART_LIMITS.categories[type],
        numeric: true,
      }
    case "flowchart":
      return { fixed: ["Step"], dynamic: false, dynamicLabel: "", minDynamic: 0, maxDynamic: 0, maxRows: CHART_LIMITS.nodes, numeric: false }
    case "mindmap":
      return { fixed: ["Branch"], dynamic: false, dynamicLabel: "", minDynamic: 0, maxDynamic: 0, maxRows: CHART_LIMITS.branches, numeric: false }
    case "timeline":
      return { fixed: ["Date", "Event"], dynamic: false, dynamicLabel: "", minDynamic: 0, maxDynamic: 0, maxRows: CHART_LIMITS.events, numeric: false }
    case "comparison":
      return {
        fixed: ["Attribute"],
        dynamic: true,
        dynamicLabel: "Item",
        minDynamic: 1,
        maxDynamic: CHART_LIMITS.items,
        maxRows: CHART_LIMITS.rows,
        numeric: false,
      }
  }
}

function numCell(v: number | null | undefined): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return ""
  return String(Number(v.toPrecision(12)))
}

function padRow(row: string[], width: number): string[] {
  const out = row.slice(0, width)
  while (out.length < width) out.push("")
  return out
}

/** Turn a rendered spec back into an editable draft. */
export function specToDraft(spec: ChartSpec): ChartDraft {
  const base = {
    chartType: spec.chartType,
    title: spec.title,
    description: spec.description ?? "",
    xLabel: "",
    yLabel: "",
    center: "",
  }
  switch (spec.chartType) {
    case "bar":
    case "line":
    case "pie": {
      const { categories, series } = chartSeries(spec)
      return {
        ...base,
        xLabel: spec.xLabel ?? "",
        yLabel: spec.yLabel ?? "",
        grid: {
          columns: ["Label", ...series.map((s) => s.name)],
          rows: categories.map((c, i) => [c, ...series.map((s) => numCell(s.values[i]))]),
        },
      }
    }
    case "flowchart":
      return { ...base, grid: { columns: ["Step"], rows: spec.nodes.map((n) => [n.label]) } }
    case "mindmap":
      return { ...base, center: spec.center, grid: { columns: ["Branch"], rows: spec.branches.map((b) => [b]) } }
    case "timeline":
      return { ...base, grid: { columns: ["Date", "Event"], rows: spec.events.map((e) => [e.date, e.label]) } }
    case "comparison":
      return {
        ...base,
        grid: {
          columns: ["Attribute", ...spec.items],
          rows: spec.rows.map((r) => [r.attribute, ...padRow(r.values, spec.items.length)]),
        },
      }
  }
}

/** Build a clean spec from the editor state (numbers parsed, blanks dropped). */
export function draftToSpec(d: ChartDraft): ChartSpec {
  const { columns, rows } = d.grid
  const common = { title: d.title, description: d.description }
  let raw: Record<string, unknown>
  switch (d.chartType) {
    case "bar":
    case "line":
    case "pie":
      raw = {
        ...common,
        xLabel: d.xLabel,
        yLabel: d.yLabel,
        categories: rows.map((r) => r[0] ?? ""),
        series: columns.slice(1).map((name, j) => ({ name, values: rows.map((r) => r[j + 1] ?? "") })),
      }
      break
    case "flowchart":
      raw = { ...common, nodes: rows.map((r) => r[0] ?? "") }
      break
    case "mindmap":
      raw = { ...common, center: d.center, branches: rows.map((r) => r[0] ?? "") }
      break
    case "timeline":
      raw = { ...common, events: rows.map((r) => ({ date: r[0] ?? "", label: r[1] ?? "" })) }
      break
    case "comparison":
      raw = {
        ...common,
        items: columns.slice(1),
        rows: rows.map((r) => ({ attribute: r[0] ?? "", values: r.slice(1) })),
      }
      break
  }
  return normalizeChartSpec(raw, d.chartType) ?? { chartType: "bar", title: d.title || "Chart", data: [] }
}

/** Change between bar, line and pie. The table is kept, so switching back restores every series. */
export function switchDataType(d: ChartDraft, type: DataChartType): ChartDraft {
  return { ...d, chartType: type }
}

// ---------------------------------------------------------------------------
// Pasted tables
// ---------------------------------------------------------------------------

const MD_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function count(s: string, ch: string): number {
  return s.split(ch).length - 1
}

/** Parse CSV, TSV, semicolon-separated or Markdown table text into rows of cells. */
export function parseDelimited(text: string): { rows: string[][]; delimiter: string } {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n")
  const lines = src.split("\n").filter((l) => l.trim())
  if (!lines.length) return { rows: [], delimiter: "," }

  const piped = lines.filter((l) => l.trim().startsWith("|")).length
  if (piped >= Math.max(1, lines.length - 1)) {
    const rows = lines
      .filter((l) => !MD_SEPARATOR.test(l))
      .map((l) => {
        let t = l.trim()
        if (t.startsWith("|")) t = t.slice(1)
        if (t.endsWith("|")) t = t.slice(0, -1)
        return t.split("|").map((c) => c.trim().replace(/^\*\*(.*)\*\*$/, "$1"))
      })
    return { rows, delimiter: "|" }
  }

  const first = lines[0]
  const delimiter = first.includes("\t")
    ? "\t"
    : count(first, ";") > count(first, ",")
      ? ";"
      : count(first, ",") > 0
        ? ","
        : ""

  // No delimiter at all: accept "Label: 12" or "Label 12" lines.
  if (!delimiter) {
    const rows = lines.map((l) => {
      const m = l.trim().match(/^(.*?)[\s:=]+([-+(]?[$€£¥₹]?[\d.,]+[kKmMbB%]?\)?)$/)
      return m ? [m[1].replace(/[\s:=-]+$/, "").trim(), m[2]] : [l.trim()]
    })
    return { rows, delimiter: ":" }
  }

  // Quote-aware split over the whole text so quoted cells may hold delimiters or newlines.
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
      continue
    }
    if (ch === '"' && cell.trim() === "") {
      quoted = true
      cell = ""
    } else if (ch === delimiter) {
      row.push(cell.trim())
      cell = ""
    } else if (ch === "\n") {
      row.push(cell.trim())
      if (row.some((c) => c)) rows.push(row)
      row = []
      cell = ""
    } else cell += ch
  }
  row.push(cell.trim())
  if (row.some((c) => c)) rows.push(row)
  return { rows, delimiter }
}

function isNumeric(cell: string): boolean {
  return cell !== "" && Number.isFinite(parseNumericValue(cell))
}

/** 1500-2199: a year used as a column or row label, e.g. "Quarter, 2024, 2025". */
function isYear(cell: string): boolean {
  return /^(1[5-9]|20|21)\d{2}$/.test(cell.trim())
}

/** Cells that read as labels: words, or years in a row whose other rows hold ordinary numbers. */
function labelRow(row: string[], body: string[][]): boolean {
  const cells = row.slice(1).filter(Boolean)
  if (!cells.length) return false
  if (cells.some((c) => !isNumeric(c))) return true
  return cells.every(isYear) && body.some((r) => r.slice(1).some((c) => isNumeric(c) && !isYear(c)))
}

export interface PastedTable {
  draft?: ChartDraft
  error?: string
  /** Something was trimmed or skipped; tell the user. */
  note?: string
}

/**
 * Turn pasted table text into a data-chart draft. The first column holds
 * labels and every other column is a series. A header row is detected when
 * its value cells are not numbers.
 */
export function tableToDraft(text: string, chartType: DataChartType, title = ""): PastedTable {
  const { rows: parsed, delimiter } = parseDelimited(text)
  if (!parsed.length) return { error: "Paste a table first: labels in the first column, numbers in the next." }

  // European CSV (semicolon-separated) often uses a decimal comma.
  const fix = (c: string) =>
    delimiter === ";" && /^[-+]?[\d.]*\d,\d+%?$/.test(c) ? c.replace(/\./g, "").replace(",", ".") : c
  let rows = parsed.map((r) => r.map(fix))

  let width = Math.max(...rows.map((r) => r.length))
  if (width < 2) return { error: "Each row needs a label and at least one number, separated by a comma or tab." }
  rows = rows.map((r) => padRow(r, width))

  // A horizontal table (labels across the top, numbers below) is turned on its side.
  const first = rows[0]
  if (
    rows.length >= 2 &&
    rows.length <= 1 + CHART_LIMITS.series &&
    width > rows.length + 1 &&
    first.every((c) => !isNumeric(c) || isYear(c)) &&
    rows.slice(1).every((r) => r.slice(1).every((c) => !c || isNumeric(c)))
  ) {
    const named = rows.slice(1).every((r) => r[0] && !isNumeric(r[0]))
    const header = named ? first.slice(1) : first
    const body = rows.slice(1).map((r) => (named ? r.slice(1) : r))
    const series = named ? rows.slice(1).map((r) => r[0]) : body.map((_, i) => (body.length === 1 ? "Value" : `Series ${i + 1}`))
    rows = [[named ? first[0] : "", ...series], ...header.map((label, j) => [label, ...body.map((r) => r[j] ?? "")])]
    width = rows[0].length
  }

  const head = rows[0]
  const hasHeader = labelRow(head, rows.slice(1)) || (head.slice(1).every((c) => !c) && rows.length > 1)
  let body = hasHeader ? rows.slice(1) : rows
  const seriesNames = hasHeader
    ? head.slice(1).map((c, j) => c || `Series ${j + 1}`)
    : Array.from({ length: width - 1 }, (_, j) => (width === 2 ? "Value" : `Series ${j + 1}`))

  const notes: string[] = []
  let names = seriesNames
  if (names.length > CHART_LIMITS.series) {
    notes.push(`Only the first ${CHART_LIMITS.series} value columns are used.`)
    names = names.slice(0, CHART_LIMITS.series)
  }
  const maxRows = CHART_LIMITS.categories.line
  if (body.length > maxRows) {
    notes.push(`Only the first ${maxRows} rows are used.`)
    body = body.slice(0, maxRows)
  }
  body = body.map((r) => padRow(r, names.length + 1))
  if (!body.some((r) => r.slice(1).some(isNumeric))) {
    return { error: "No numbers found. Put labels in the first column and numbers in the columns after it." }
  }
  const skipped = body.filter((r) => !r.slice(1).some(isNumeric)).length
  if (skipped) notes.push(`${skipped} row${skipped === 1 ? " has" : "s have"} no numbers and will be skipped.`)

  return {
    draft: {
      chartType,
      title,
      description: "",
      xLabel: hasHeader && head[0] && !isNumeric(head[0]) ? head[0] : "",
      yLabel: "",
      center: "",
      grid: { columns: ["Label", ...names], rows: body },
    },
    note: notes.length ? notes.join(" ") : undefined,
  }
}

/** CSV text of the editor table, for download. */
export function gridToCsv(grid: ChartGrid): string {
  const esc = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)
  return [grid.columns, ...grid.rows].map((r) => r.map((c) => esc(c ?? "")).join(",")).join("\n")
}

export const SAMPLE_TABLE = `Quarter,2024,2025
Q1,42000,51000
Q2,48500,56200
Q3,45100,60300
Q4,53800,64900`
