"use client"

import { ArrowRight, Plus, X } from "lucide-react"

import { Segmented } from "@/components/tool-kit/Segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { downloadText } from "@/lib/files/download"

import { courseGrade, fmt, itemPercent, percentToLetter, toCsv, type ItemRow } from "./logic"
import { blankItem, type CourseInputs } from "./state"
import { NumInput, ResultCard, ToolActions, enterAdds, useFocusRow } from "./ui"

interface CourseGradeTabProps {
  value: CourseInputs
  onChange: (fn: (prev: CourseInputs) => CourseInputs) => void
  onReset: () => void
  /** Send the current grade to the final exam calculator. */
  onUseInFinal: (grade: number, remainingWeight: number | null) => void
}

export function CourseGradeTab({ value, onChange, onReset, onUseInFinal }: CourseGradeTabProps) {
  const { mode, rows } = value
  const weighted = mode === "weighted"
  const result = courseGrade(rows, mode)
  const { scope, focusRow } = useFocusRow()

  const setRow = (id: string, patch: Partial<ItemRow>) => onChange((p) => ({ ...p, rows: p.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
  const addRow = (afterId?: string) => {
    const row = blankItem()
    onChange((p) => {
      const i = afterId ? p.rows.findIndex((r) => r.id === afterId) : -1
      const next = [...p.rows]
      next.splice(i >= 0 ? i + 1 : next.length, 0, row)
      return { ...p, rows: next }
    })
    focusRow(row.id)
  }
  const removeRow = (id: string) => onChange((p) => ({ ...p, rows: p.rows.length > 1 ? p.rows.filter((r) => r.id !== id) : [blankItem()] }))

  const ungradedWeight = weighted ? Math.max(0, result.totalWeight - result.gradedWeight) : 0
  const gradedShare = weighted && result.totalWeight > 0 ? (result.gradedWeight / result.totalWeight) * 100 : null

  const exportCsv = () => {
    const out: (string | number | null)[][] = [weighted ? ["Item", "Weight (%)", "Score", "Out of", "Percent"] : ["Item", "Score", "Out of", "Percent"]]
    for (const r of rows) {
      if (!r.name && !r.score && !r.weight) continue
      const pct = itemPercent(r)
      const pctText = pct === null ? "" : fmt(pct, 1)
      out.push(weighted ? [r.name, r.weight, r.score, r.outOf, pctText] : [r.name, r.score, r.outOf, pctText])
    }
    const grade = result.grade === null ? "" : fmt(result.grade, 2)
    out.push(weighted ? ["Current grade", fmt(result.totalWeight, 1), "", "", grade] : ["Current grade", fmt(result.earned, 2), fmt(result.possible, 2), grade])
    downloadText(toCsv(out), "course-grade.csv", "text/csv;charset=utf-8")
  }

  const cols = weighted
    ? "grid-cols-[minmax(0,1fr)_3.75rem_6.5rem_1.75rem] sm:grid-cols-[minmax(0,1fr)_5rem_9rem_3.5rem_1.75rem]"
    : "grid-cols-[minmax(0,1fr)_6.5rem_1.75rem] sm:grid-cols-[minmax(0,1fr)_9rem_3.5rem_1.75rem]"

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div ref={scope} className="min-w-0 space-y-4">
        <Segmented
          className="print:hidden"
          label="Grading"
          value={mode}
          onChange={(m) => onChange((p) => ({ ...p, mode: m }))}
          options={[
            { value: "weighted", label: "Weighted categories", hint: "Each item counts for a percentage of the grade" },
            { value: "points", label: "Total points", hint: "Grade = points earned / points possible" },
          ]}
        />

        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="px-3 pb-1 pt-3">
            <div className={`hidden gap-2 px-0.5 pb-1.5 text-[11px] font-medium text-muted-foreground sm:grid ${cols}`}>
              <span>Assignment or category</span>
              {weighted ? <span>Weight</span> : null}
              <span>Score / out of</span>
              <span className="text-right">%</span>
              <span />
            </div>
            <div className="space-y-1.5">
              {rows.map((r, i) => {
                const pct = itemPercent(r)
                const label = r.name || `item ${i + 1}`
                return (
                  <div key={r.id} data-row-id={r.id} onKeyDown={(e) => enterAdds(e, () => addRow(r.id))} className={`grid items-center gap-1.5 sm:gap-2 ${cols}`}>
                    <Input
                      data-first
                      value={r.name}
                      onChange={(e) => setRow(r.id, { name: e.target.value.slice(0, 200) })}
                      placeholder={`Item ${i + 1}`}
                      aria-label={`Item ${i + 1} name`}
                      autoComplete="off"
                    />
                    {weighted ? <NumInput value={r.weight} onChange={(weight) => setRow(r.id, { weight })} suffix="%" aria-label={`Weight of ${label}, percent`} placeholder="0" inputClassName="pl-2 pr-6" /> : null}
                    <div className="flex items-center gap-1">
                      <NumInput value={r.score} onChange={(score) => setRow(r.id, { score })} aria-label={`Score for ${label}`} placeholder="Score" className="min-w-0 flex-1" inputClassName="px-2" />
                      <span className="text-xs text-muted-foreground" aria-hidden="true">
                        /
                      </span>
                      <NumInput value={r.outOf} onChange={(outOf) => setRow(r.id, { outOf })} aria-label={`Maximum score for ${label}`} placeholder="100" className="min-w-0 flex-1" inputClassName="px-2" />
                    </div>
                    <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block">{pct === null ? "" : fmt(pct, 1)}</span>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground print:hidden" onClick={() => removeRow(r.id)} aria-label={`Remove ${label}`}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs print:hidden" onClick={() => addRow()}>
              <Plus className="mr-1 h-3 w-3" />
              Add item
            </Button>
            {weighted ? (
              <span className={`px-1 text-[11px] tabular-nums ${result.normalized ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}>
                Weights total {fmt(result.totalWeight, result.totalWeight % 1 ? 1 : 0)}%
              </span>
            ) : null}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground print:hidden">
          Leave the score blank for work that isn&apos;t graded yet. Enter adds a row.
        </p>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <ResultCard
          label="Current grade"
          value={result.grade === null ? "–" : `${fmt(result.grade, 1)}%`}
          badge={result.grade === null ? undefined : percentToLetter(result.grade)}
          sub={
            result.grade === null
              ? weighted
                ? "Add a weight and a score for at least one item."
                : "Add a score and a maximum for at least one item."
              : weighted
                ? gradedShare !== null && gradedShare < 99.95
                  ? `Based on the ${fmt(result.gradedWeight, result.gradedWeight % 1 ? 1 : 0)}% of the course graded so far.`
                  : "Based on all the work you entered."
                : `${fmt(result.earned, 1)} of ${fmt(result.possible, 1)} points.`
          }
        >
          {weighted && result.normalized && result.grade !== null ? (
            <p className="mt-2 text-xs leading-relaxed text-amber-600 dark:text-amber-400">
              Your weights add up to {fmt(result.totalWeight, result.totalWeight % 1 ? 1 : 0)}%, not 100%, so they were scaled to 100%.
            </p>
          ) : null}
          {result.invalid ? (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              {result.invalid} item{result.invalid === 1 ? " has" : "s have"} a score but no maximum, so {result.invalid === 1 ? "it isn't" : "they aren't"} counted.
            </p>
          ) : null}
          {result.grade !== null ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 h-8 w-full text-xs print:hidden"
              onClick={() => onUseInFinal(result.grade!, weighted && ungradedWeight > 0 && Math.abs(result.totalWeight - 100) < 0.01 ? ungradedWeight : null)}
            >
              What do I need on the final?
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          ) : null}
        </ResultCard>
        <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">Letters use the common US scale (90+ A-, 93+ A, 97+ A+). Your school may differ.</p>
        <ToolActions onCsv={exportCsv} onReset={onReset} />
      </aside>
    </div>
  )
}
