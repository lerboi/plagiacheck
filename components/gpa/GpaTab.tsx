"use client"

import { useMemo } from "react"
import { Plus, Trash2, X } from "lucide-react"

import { Segmented } from "@/components/tool-kit/Segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { downloadText } from "@/lib/files/download"

import {
  LETTERS,
  NOT_COUNTED,
  SCALES,
  courseValue,
  cumulative,
  fmt,
  num,
  scaleMeta,
  termResult,
  toCsv,
  ukClass,
  type CourseRow,
  type ScaleId,
  type Semester,
} from "./logic"
import { blankCourse, blankSemester, type GpaInputs } from "./state"
import { NumInput, ResultCard, ToolActions, enterAdds, nativeSelect, useFocusRow } from "./ui"

interface GpaTabProps {
  value: GpaInputs
  onChange: (fn: (prev: GpaInputs) => GpaInputs) => void
  onReset: () => void
}

export function GpaTab({ value, onChange, onReset }: GpaTabProps) {
  const { scale, aPlus43, semesters } = value
  const meta = scaleMeta(scale)
  const { scope, focusRow } = useFocusRow()
  const defaultCredits = scale === "uk" ? "20" : "3"

  const terms = useMemo(() => semesters.map((s) => termResult(s.courses, scale, aPlus43)), [semesters, scale, aPlus43])
  const prior = { value: num(value.priorValue), credits: num(value.priorCredits) }
  const total = cumulative(terms, prior)
  const hasPrior = prior.value !== null && (prior.credits ?? 0) > 0
  const isGpa = meta.result === "gpa"
  const maxGpa = aPlus43 ? 4.3 : 4.0

  const setSemester = (id: string, fn: (s: Semester) => Semester) => onChange((p) => ({ ...p, semesters: p.semesters.map((s) => (s.id === id ? fn(s) : s)) }))
  const setCourse = (semId: string, rowId: string, patch: Partial<CourseRow>) =>
    setSemester(semId, (s) => ({ ...s, courses: s.courses.map((c) => (c.id === rowId ? { ...c, ...patch } : c)) }))
  const addCourse = (semId: string, afterId?: string) => {
    const row = blankCourse(defaultCredits)
    setSemester(semId, (s) => {
      const i = afterId ? s.courses.findIndex((c) => c.id === afterId) : -1
      const courses = [...s.courses]
      courses.splice(i >= 0 ? i + 1 : courses.length, 0, row)
      return { ...s, courses }
    })
    focusRow(row.id)
  }
  const removeCourse = (semId: string, rowId: string) =>
    setSemester(semId, (s) => ({ ...s, courses: s.courses.length > 1 ? s.courses.filter((c) => c.id !== rowId) : [blankCourse(defaultCredits)] }))
  const addSemester = () => {
    const s = blankSemester(semesters.length + 1, defaultCredits)
    onChange((p) => ({ ...p, semesters: [...p.semesters, s] }))
    focusRow(s.courses[0].id)
  }
  const removeSemester = (id: string) => onChange((p) => ({ ...p, semesters: p.semesters.length > 1 ? p.semesters.filter((s) => s.id !== id) : p.semesters }))

  const display = (v: number | null) => (v === null ? "–" : isGpa ? fmt(v, 2) : `${fmt(v, 1)}%`)

  const exportCsv = () => {
    const rows: (string | number | null)[][] = [["Semester", "Course", "Credits", isGpa ? "Grade" : "Mark (%)", isGpa ? "Grade points" : "Weighted"]]
    semesters.forEach((s, i) => {
      for (const c of s.courses) {
        const v = courseValue(c, scale, aPlus43)
        if (!c.name && v.value === null) continue
        const grade = scale === "us-letter" ? c.letter : c.percent
        rows.push([s.name, c.name, c.credits, scale === "us-percent" && v.letter ? `${grade} (${v.letter})` : grade, v.value === null ? "" : fmt(v.value, 2)])
      }
      rows.push([s.name, isGpa ? "Semester GPA" : "Semester average", fmt(terms[i].credits, 1), "", terms[i].value === null ? "" : fmt(terms[i].value!, 2)])
    })
    if (hasPrior) rows.push(["Earlier study", "", value.priorCredits, "", value.priorValue])
    rows.push(["", isGpa ? "Cumulative GPA" : "Overall average", fmt(total.credits, 1), "", total.value === null ? "" : fmt(total.value, 2)])
    downloadText(toCsv(rows), "gpa.csv", "text/csv;charset=utf-8")
  }

  const uk = !isGpa && scale === "uk" && total.value !== null ? ukClass(total.value) : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 print:hidden">
        <Segmented
          label="Grade scale"
          value={scale}
          onChange={(v: ScaleId) => onChange((p) => ({ ...p, scale: v }))}
          options={SCALES.map((s) => ({ value: s.id, label: s.label, hint: s.hint }))}
        />
        {isGpa ? (
          <Segmented
            label="A+ counts as"
            size="sm"
            value={aPlus43 ? "4.3" : "4.0"}
            onChange={(v) => onChange((p) => ({ ...p, aPlus43: v === "4.3" }))}
            options={[
              { value: "4.0", label: "4.0" },
              { value: "4.3", label: "4.3" },
            ]}
          />
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div ref={scope} className="min-w-0 space-y-4">
          {semesters.map((sem, si) => (
            <div key={sem.id} className="overflow-hidden rounded-xl border border-border bg-card print:break-inside-avoid">
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <Input
                  value={sem.name}
                  onChange={(e) => setSemester(sem.id, (s) => ({ ...s, name: e.target.value.slice(0, 120) }))}
                  aria-label={`Name of semester ${si + 1}`}
                  className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-1.5 text-sm font-medium shadow-none hover:border-input focus-visible:border-input"
                />
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {terms[si].value === null ? null : (
                    <>
                      <span className="font-medium text-foreground">{display(terms[si].value)}</span>
                      {" · "}
                    </>
                  )}
                  {fmt(terms[si].credits, terms[si].credits % 1 ? 1 : 0)} cr
                </span>
                {semesters.length > 1 ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive print:hidden"
                    onClick={() => removeSemester(sem.id)}
                    aria-label={`Remove ${sem.name || `semester ${si + 1}`}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>

              <div className="px-3 pb-1 pt-2">
                <div className="hidden grid-cols-[minmax(0,1fr)_4.5rem_6rem_3rem_1.75rem] gap-2 px-0.5 pb-1.5 text-[11px] font-medium text-muted-foreground sm:grid">
                  <span>Course</span>
                  <span>Credits</span>
                  <span>{meta.input === "letter" ? "Grade" : "Mark"}</span>
                  <span className="text-right">{isGpa ? "Points" : ""}</span>
                  <span />
                </div>
                <div className="space-y-1.5">
                  {sem.courses.map((c, ci) => {
                    const v = courseValue(c, scale, aPlus43)
                    const label = c.name || `course ${ci + 1}`
                    return (
                      <div
                        key={c.id}
                        data-row-id={c.id}
                        onKeyDown={(e) => enterAdds(e, () => addCourse(sem.id, c.id))}
                        className="grid grid-cols-[minmax(0,1fr)_3.75rem_5rem_1.75rem] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_4.5rem_6rem_3rem_1.75rem] sm:gap-2"
                      >
                        <Input
                          data-first
                          value={c.name}
                          onChange={(e) => setCourse(sem.id, c.id, { name: e.target.value.slice(0, 200) })}
                          placeholder={`Course ${ci + 1}`}
                          aria-label={`Course ${ci + 1} name`}
                          autoComplete="off"
                        />
                        <NumInput value={c.credits} onChange={(credits) => setCourse(sem.id, c.id, { credits })} aria-label={`Credits for ${label}`} placeholder="Cr" />
                        {meta.input === "letter" ? (
                          <select
                            value={c.letter}
                            onChange={(e) => setCourse(sem.id, c.id, { letter: e.target.value })}
                            aria-label={`Grade for ${label}`}
                            className={nativeSelect}
                          >
                            <option value="">Grade</option>
                            {LETTERS.map((l) => (
                              <option key={l} value={l}>
                                {l}
                              </option>
                            ))}
                            <optgroup label="Not counted">
                              {NOT_COUNTED.map((l) => (
                                <option key={l} value={l}>
                                  {l}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        ) : (
                          <NumInput
                            value={c.percent}
                            onChange={(percent) => setCourse(sem.id, c.id, { percent })}
                            suffix="%"
                            placeholder="0-100"
                            aria-label={`Mark for ${label}, percent`}
                          />
                        )}
                        <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block" aria-hidden={!isGpa}>
                          {isGpa && v.value !== null ? (
                            <>
                              {scale === "us-percent" && v.letter ? <span className="mr-1 text-foreground/70">{v.letter}</span> : null}
                              {fmt(v.value, 1)}
                            </>
                          ) : null}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground print:hidden"
                          onClick={() => removeCourse(sem.id, c.id)}
                          aria-label={`Remove ${label}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 px-2 pb-2 print:hidden">
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => addCourse(sem.id)}>
                  <Plus className="mr-1 h-3 w-3" />
                  Add course
                </Button>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">Enter adds a row</span>
              </div>
              {terms[si].missingCredits ? (
                <p className="border-t border-border px-3 py-2 text-[11px] text-amber-600 dark:text-amber-400">
                  {terms[si].missingCredits} graded course{terms[si].missingCredits === 1 ? " has" : "s have"} no credits, so {terms[si].missingCredits === 1 ? "it isn't" : "they aren't"} counted.
                </p>
              ) : null}
            </div>
          ))}

          <Button variant="outline" size="sm" className="print:hidden" onClick={addSemester}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add semester
          </Button>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <ResultCard
            label={isGpa ? (semesters.length > 1 || hasPrior ? "Cumulative GPA" : "GPA") : semesters.length > 1 || hasPrior ? "Overall average" : "Average"}
            value={display(total.value)}
            unit={isGpa && total.value !== null ? `of ${fmt(maxGpa, 1)}` : undefined}
            badge={uk?.short}
            sub={
              total.value === null
                ? meta.input === "letter"
                  ? "Add credits and a grade for at least one course."
                  : "Add credits and a mark for at least one course."
                : `${fmt(total.credits, total.credits % 1 ? 1 : 0)} credits counted${uk ? ` · ${uk.label}` : ""}`
            }
          >
            {total.value !== null && (semesters.length > 1 || hasPrior) ? (
              <ul className="mt-3 space-y-1 border-t border-border pt-3 text-xs">
                {hasPrior ? (
                  <li className="flex justify-between gap-2 text-muted-foreground">
                    <span>Earlier study</span>
                    <span className="tabular-nums">{display(prior.value)}</span>
                  </li>
                ) : null}
                {semesters.map((s, i) => (
                  <li key={s.id} className="flex justify-between gap-2 text-muted-foreground">
                    <span className="truncate">{s.name || `Semester ${i + 1}`}</span>
                    <span className="tabular-nums text-foreground/80">{display(terms[i].value)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </ResultCard>

          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div>
              <div className="text-xs font-medium">Earlier study</div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Optional. Your {isGpa ? "cumulative GPA" : "average"} so far, to fold into the total.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] text-muted-foreground">
                {isGpa ? "GPA" : "Average"}
                <NumInput value={value.priorValue} onChange={(v) => onChange((p) => ({ ...p, priorValue: v }))} placeholder={isGpa ? "3.20" : "65"} suffix={isGpa ? undefined : "%"} />
              </label>
              <label className="space-y-1 text-[11px] text-muted-foreground">
                Credits
                <NumInput value={value.priorCredits} onChange={(v) => onChange((p) => ({ ...p, priorCredits: v }))} placeholder="45" />
              </label>
            </div>
            {scale === "uk" ? (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Classes use the usual 70 / 60 / 50 / 40 boundaries. Universities weight years differently and have their own borderline rules, so check your handbook.
              </p>
            ) : null}
          </div>

          <ToolActions onCsv={exportCsv} onReset={onReset} />
        </aside>
      </div>
    </div>
  )
}
