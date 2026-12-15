"use client"

import { cn } from "@/lib/utils"

import { fmt, gradeWithFinal, num, percentToLetter, requiredFinal } from "./logic"
import type { FinalInputs } from "./state"
import { LabeledNum, ResultCard, ToolActions } from "./ui"

const TARGETS = [
  { label: "A", value: "90" },
  { label: "B", value: "80" },
  { label: "C", value: "70" },
  { label: "D", value: "60" },
]

interface FinalExamTabProps {
  value: FinalInputs
  onChange: (fn: (prev: FinalInputs) => FinalInputs) => void
  onReset: () => void
}

export function FinalExamTab({ value, onChange, onReset }: FinalExamTabProps) {
  const current = num(value.current)
  const weight = num(value.weight)
  const target = num(value.target)
  const set = (patch: Partial<FinalInputs>) => onChange((p) => ({ ...p, ...patch }))

  const weightBad = weight !== null && (weight <= 0 || weight > 100)
  const result = current !== null && weight !== null && target !== null && !weightBad ? requiredFinal(current, weight, target) : null

  let label = "Score needed on the final"
  let display = "–"
  let tone: "default" | "good" | "warn" | "bad" = "default"
  let sub: React.ReactNode = "Fill in all three fields."
  if (weightBad) sub = "The final's weight must be between 0 and 100%."
  if (result && target !== null) {
    if (result.status === "secured") {
      display = "0%"
      tone = "good"
      label = "You've already secured it"
      sub = `Even with 0% on the final you finish with ${fmt(result.floor, 1)}%, at or above your ${fmt(target, 1)}% goal.`
    } else if (result.status === "impossible") {
      display = `${fmt(result.required, 1)}%`
      tone = "bad"
      label = "Out of reach"
      sub = `You'd need more than 100% on the final. A perfect score gives ${fmt(result.ceiling, 1)}% (${percentToLetter(result.ceiling)}), unless there's extra credit.`
    } else {
      display = `${fmt(result.required, 1)}%`
      tone = result.required > 90 ? "warn" : "default"
      sub = `That gets you a ${fmt(target, 1)}% (${percentToLetter(target)}) in the course. Range: ${fmt(result.floor, 1)}% with 0, ${fmt(result.ceiling, 1)}% with 100.`
    }
  }

  const scenarios = current !== null && weight !== null && !weightBad ? [100, 90, 80, 70, 60, 50] : []

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <LabeledNum id="final-current" label="Current grade" hint="Your grade before the final." value={value.current} onChange={(v) => set({ current: v })} suffix="%" placeholder="84" />
        <LabeledNum
          id="final-weight"
          label="Final exam weight"
          hint="How much of the course grade the final is worth."
          value={value.weight}
          onChange={(v) => set({ weight: v })}
          suffix="%"
          placeholder="30"
        />
        <div className="space-y-1.5">
          <LabeledNum id="final-target" label="Grade you want" value={value.target} onChange={(v) => set({ target: v })} suffix="%" placeholder="90" />
          <div className="flex flex-wrap gap-1.5 print:hidden" role="group" aria-label="Common targets">
            {TARGETS.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => set({ target: t.value })}
                aria-pressed={value.target === t.value}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors",
                  value.target === t.value
                    ? "border-foreground/30 bg-foreground/5 text-foreground"
                    : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                )}
              >
                {t.label} ({t.value}%)
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <ResultCard label={label} value={display} tone={tone} sub={sub} />
        {scenarios.length && current !== null && weight !== null ? (
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs font-medium text-muted-foreground">If you score...</div>
            <table className="mt-2 w-full text-sm tabular-nums">
              <caption className="sr-only">Course grade for different final exam scores</caption>
              <thead>
                <tr className="text-left text-[11px] text-muted-foreground">
                  <th className="pb-1 font-medium">On the final</th>
                  <th className="pb-1 text-right font-medium">Course grade</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => {
                  const g = gradeWithFinal(current, weight, s)
                  const hit = target !== null && g >= target - 1e-9
                  return (
                    <tr key={s} className="border-t border-border/60">
                      <td className="py-1.5">{s}%</td>
                      <td className={cn("py-1.5 text-right", hit && "text-emerald-600 dark:text-emerald-400")}>
                        {fmt(g, 1)}% <span className="text-xs text-muted-foreground">{percentToLetter(g)}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        <ToolActions onReset={onReset} />
      </div>
    </div>
  )
}
