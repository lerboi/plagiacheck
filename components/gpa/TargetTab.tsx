"use client"

import { Segmented } from "@/components/tool-kit/Segmented"
import { Button } from "@/components/ui/button"

import { fmt, gpaToLetter, num, requiredGpa } from "./logic"
import type { TargetInputs } from "./state"
import { LabeledNum, ResultCard, ToolActions } from "./ui"

interface TargetTabProps {
  value: TargetInputs
  onChange: (fn: (prev: TargetInputs) => TargetInputs) => void
  onReset: () => void
  /** Cumulative GPA and credits from the GPA tab, if any. */
  fromGpa: { value: number; credits: number } | null
}

export function TargetTab({ value, onChange, onReset, fromGpa }: TargetTabProps) {
  const set = (patch: Partial<TargetInputs>) => onChange((p) => ({ ...p, ...patch }))
  const max = Number(value.max)
  const current = num(value.current)
  const completed = num(value.completed)
  const target = num(value.target)
  const remaining = num(value.remaining)

  const tooHigh = (current !== null && current > max) || (target !== null && target > max)
  const result =
    current !== null && completed !== null && target !== null && remaining !== null && !tooHigh ? requiredGpa(current, completed, target, remaining, max) : null

  let label = "GPA needed in remaining credits"
  let display = "–"
  let tone: "default" | "good" | "warn" | "bad" = "default"
  let sub: React.ReactNode = "Fill in all four fields."
  if (tooHigh) sub = `GPAs can't be above ${value.max} on this scale.`
  if (result && target !== null && remaining !== null) {
    if (result.status === "secured") {
      display = "Any"
      tone = "good"
      label = "Target already secured"
      sub = `You stay at or above ${fmt(target, 2)} whatever you earn in the next ${fmt(remaining, 0)} credits.`
    } else if (result.status === "impossible") {
      display = fmt(result.required, 2)
      tone = "bad"
      label = "Not reachable in these credits"
      sub = `Even straight ${value.max}s would bring you to ${fmt(result.best, 2)}. Plan more credits, or aim for ${fmt(result.best, 2)}.`
    } else {
      display = fmt(result.required, 2)
      tone = result.required > max - 0.3 ? "warn" : "default"
      sub = `An average of ${fmt(result.required, 2)} (about ${gpaToLetter(result.required)}) over ${fmt(remaining, 0)} credits gets you to ${fmt(target, 2)}.`
    }
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
        <Segmented
          label="Scale"
          size="sm"
          value={value.max}
          onChange={(m) => set({ max: m })}
          options={[
            { value: "4.0", label: "4.0" },
            { value: "4.3", label: "4.3" },
            { value: "5.0", label: "5.0 (weighted)" },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <LabeledNum id="target-current" label="Current GPA" value={value.current} onChange={(v) => set({ current: v })} placeholder="3.20" />
          <LabeledNum id="target-completed" label="Credits completed" value={value.completed} onChange={(v) => set({ completed: v })} placeholder="60" />
          <LabeledNum id="target-goal" label="Target GPA" value={value.target} onChange={(v) => set({ target: v })} placeholder="3.50" />
          <LabeledNum id="target-remaining" label="Credits still to take" value={value.remaining} onChange={(v) => set({ remaining: v })} placeholder="30" />
        </div>
        {fromGpa ? (
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs print:hidden"
            onClick={() => set({ current: fmt(fromGpa.value, 2), completed: String(Math.round(fromGpa.credits * 10) / 10) })}
          >
            Use my GPA from the GPA tab ({fmt(fromGpa.value, 2)}, {fmt(fromGpa.credits, fromGpa.credits % 1 ? 1 : 0)} credits)
          </Button>
        ) : null}
      </div>

      <div className="space-y-4">
        <ResultCard label={label} value={display} tone={tone} sub={sub} />
        <ToolActions onReset={onReset} />
      </div>
    </div>
  )
}
