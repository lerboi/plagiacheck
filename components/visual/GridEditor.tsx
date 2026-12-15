"use client"

import { Plus, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { ChartGrid, GridShape } from "@/lib/visual/chart-grid"
import { cn } from "@/lib/utils"

interface GridEditorProps {
  grid: ChartGrid
  shape: GridShape
  onChange: (grid: ChartGrid) => void
  /** Columns past this index are greyed out with a note (pie uses one value column). */
  activeColumns?: number
  className?: string
}

const cellInput =
  "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-ring focus:bg-background focus-visible:ring-1 focus-visible:ring-ring"

/** A small spreadsheet for chart data: edit cells, rename series, add or remove rows and columns. */
export function GridEditor({ grid, shape, onChange, activeColumns, className }: GridEditorProps) {
  const { columns, rows } = grid
  const fixed = shape.fixed.length
  const dynamicCount = columns.length - fixed
  const canAddColumn = shape.dynamic && dynamicCount < shape.maxDynamic
  const canAddRow = rows.length < shape.maxRows

  const setCell = (r: number, c: number, value: string) => {
    onChange({ columns, rows: rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row)) })
  }
  const setHeader = (c: number, value: string) => {
    onChange({ columns: columns.map((h, j) => (j === c ? value : h)), rows })
  }
  const addRow = () => onChange({ columns, rows: [...rows, columns.map(() => "")] })
  const removeRow = (r: number) => onChange({ columns, rows: rows.filter((_, i) => i !== r) })
  const addColumn = () =>
    onChange({
      columns: [...columns, `${shape.dynamicLabel} ${dynamicCount + 1}`],
      rows: rows.map((row) => [...row, ""]),
    })
  const removeColumn = (c: number) =>
    onChange({ columns: columns.filter((_, j) => j !== c), rows: rows.map((row) => row.filter((_, j) => j !== c)) })

  const muted = (c: number) => activeColumns !== undefined && c >= activeColumns

  return (
    <div className={cn("space-y-2", className)}>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-muted/40">
              <th scope="col" className="w-8 px-1 text-[11px] font-normal text-muted-foreground">
                <span className="sr-only">Row</span>#
              </th>
              {columns.map((h, c) => (
                <th
                  key={c}
                  scope="col"
                  className={cn("min-w-[7.5rem] border-l border-border px-1 py-1 text-left font-medium", muted(c) && "opacity-50")}
                >
                  {c < fixed ? (
                    <span className="block px-2 text-xs text-muted-foreground">{h}</span>
                  ) : (
                    <div className="flex items-center gap-0.5">
                      <input
                        value={h}
                        onChange={(e) => setHeader(c, e.target.value)}
                        aria-label={`${shape.dynamicLabel} ${c - fixed + 1} name`}
                        className={cn(cellInput, "font-medium")}
                        maxLength={40}
                      />
                      {dynamicCount > shape.minDynamic ? (
                        <button
                          type="button"
                          onClick={() => removeColumn(c)}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Remove ${h || `${shape.dynamicLabel} ${c - fixed + 1}`}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  )}
                </th>
              ))}
              <th className="w-8" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-t border-border">
                <td className="px-1 text-center font-mono text-[11px] text-muted-foreground">{r + 1}</td>
                {row.map((cell, c) => {
                  const numeric = shape.numeric && c >= fixed
                  return (
                    <td key={c} className={cn("border-l border-border p-0.5", muted(c) && "opacity-50")}>
                      <input
                        value={cell}
                        onChange={(e) => setCell(r, c, e.target.value)}
                        inputMode={numeric ? "decimal" : undefined}
                        aria-label={`Row ${r + 1}, ${columns[c] || `column ${c + 1}`}`}
                        className={cn(cellInput, numeric && "text-right font-mono tabular-nums")}
                        maxLength={c < fixed ? 120 : numeric ? 24 : 80}
                      />
                    </td>
                  )
                })}
                <td className="p-0.5 text-center">
                  <button
                    type="button"
                    onClick={() => removeRow(r)}
                    disabled={rows.length <= 1}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30"
                    aria-label={`Remove row ${r + 1}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={addRow} disabled={!canAddRow}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          Add row
        </Button>
        {shape.dynamic ? (
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={addColumn} disabled={!canAddColumn}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add {shape.dynamicLabel.toLowerCase()}
          </Button>
        ) : null}
        <span className="text-[11px] text-muted-foreground">
          {rows.length}/{shape.maxRows} rows
          {shape.dynamic ? ` · ${dynamicCount}/${shape.maxDynamic} ${plural(shape.dynamicLabel.toLowerCase())}` : ""}
        </span>
      </div>
    </div>
  )
}

/** "series" stays "series"; everything else gets an "s". */
function plural(noun: string): string {
  return noun.endsWith("s") ? noun : `${noun}s`
}
