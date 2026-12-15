"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { z } from "zod"

import type { CourseRow, ItemRow, ScaleId, Semester } from "./logic"

export type TabId = "gpa" | "course" | "final" | "target"

export interface GpaInputs {
  scale: ScaleId
  aPlus43: boolean
  semesters: Semester[]
  priorValue: string
  priorCredits: string
}

export interface CourseInputs {
  mode: "weighted" | "points"
  rows: ItemRow[]
}

export interface FinalInputs {
  current: string
  weight: string
  target: string
}

export interface TargetInputs {
  current: string
  completed: string
  target: string
  remaining: string
  max: "4.0" | "4.3" | "5.0"
}

export interface CalculatorState {
  tab: TabId
  gpa: GpaInputs
  course: CourseInputs
  final: FinalInputs
  target: TargetInputs
}

export function rowId(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function blankCourse(credits = "3", id = rowId()): CourseRow {
  return { id, name: "", credits, letter: "", percent: "" }
}

export function blankItem(): ItemRow {
  return { id: rowId(), name: "", weight: "", score: "", outOf: "100" }
}

export function blankSemester(n: number, credits = "3"): Semester {
  return { id: rowId(), name: `Semester ${n}`, courses: [blankCourse(credits), blankCourse(credits), blankCourse(credits), blankCourse(credits)] }
}

/** Fixed ids so the server-rendered markup matches the first client render. */
export function defaultState(): CalculatorState {
  return {
    tab: "gpa",
    gpa: {
      scale: "us-letter",
      aPlus43: false,
      semesters: [{ id: "sem-1", name: "Semester 1", courses: ["c-1", "c-2", "c-3", "c-4"].map((id) => blankCourse("3", id)) }],
      priorValue: "",
      priorCredits: "",
    },
    course: {
      mode: "weighted",
      rows: [
        { id: "i-1", name: "Homework", weight: "20", score: "", outOf: "100" },
        { id: "i-2", name: "Midterm", weight: "30", score: "", outOf: "100" },
        { id: "i-3", name: "Final exam", weight: "50", score: "", outOf: "100" },
      ],
    },
    final: { current: "", weight: "", target: "" },
    target: { current: "", completed: "", target: "", remaining: "", max: "4.0" },
  }
}

const str = (max: number) => z.string().max(max)
const CourseSchema = z.object({ id: str(40), name: str(200), credits: str(20), letter: str(4), percent: str(20) })
const SemesterSchema = z.object({ id: str(40), name: str(120), courses: z.array(CourseSchema).max(100) })
const ItemSchema = z.object({ id: str(40), name: str(200), weight: str(20), score: str(20), outOf: str(20) })

const StateSchema = z.object({
  tab: z.enum(["gpa", "course", "final", "target"]),
  gpa: z.object({
    scale: z.enum(["us-letter", "us-percent", "uk", "percent"]),
    aPlus43: z.boolean(),
    semesters: z.array(SemesterSchema).min(1).max(40),
    priorValue: str(20),
    priorCredits: str(20),
  }),
  course: z.object({ mode: z.enum(["weighted", "points"]), rows: z.array(ItemSchema).max(200) }),
  final: z.object({ current: str(20), weight: str(20), target: str(20) }),
  target: z.object({ current: str(20), completed: str(20), target: str(20), remaining: str(20), max: z.enum(["4.0", "4.3", "5.0"]) }),
})

const KEY = "plagiacheck.gpa.v1"

/** Calculator inputs, restored from and saved to localStorage after mount. */
export function useCalculatorState() {
  const [state, setState] = useState<CalculatorState>(defaultState)
  const [hydrated, setHydrated] = useState(false)
  const skipSave = useRef(true)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY)
      if (raw) {
        const parsed = StateSchema.safeParse(JSON.parse(raw))
        if (parsed.success) setState(parsed.data)
      }
    } catch {
      // Ignore unreadable storage.
    }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    if (skipSave.current) {
      skipSave.current = false
      return
    }
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(state))
      } catch {
        // Storage full or blocked; inputs still work for this visit.
      }
    }, 250)
    return () => clearTimeout(t)
  }, [state, hydrated])

  const update = useCallback(<K extends keyof CalculatorState>(key: K, value: CalculatorState[K] | ((prev: CalculatorState[K]) => CalculatorState[K])) => {
    setState((s) => ({ ...s, [key]: typeof value === "function" ? (value as (p: CalculatorState[K]) => CalculatorState[K])(s[key]) : value }))
  }, [])

  const reset = useCallback(<K extends Exclude<keyof CalculatorState, "tab">>(key: K) => {
    setState((s) => ({ ...s, [key]: defaultState()[key] }))
  }, [])

  return { state, hydrated, update, reset }
}
