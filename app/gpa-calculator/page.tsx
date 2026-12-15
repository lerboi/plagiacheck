"use client"

import { useMemo } from "react"
import { Calculator } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { CourseGradeTab } from "@/components/gpa/CourseGradeTab"
import { FinalExamTab } from "@/components/gpa/FinalExamTab"
import { GpaTab } from "@/components/gpa/GpaTab"
import { cumulative, fmt, num, scaleMeta, termResult } from "@/components/gpa/logic"
import { useCalculatorState, type TabId } from "@/components/gpa/state"
import { TargetTab } from "@/components/gpa/TargetTab"
import { Nav } from "@/components/nav"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const TABS: { value: TabId; label: string; short: string; title: string }[] = [
  { value: "gpa", label: "GPA", short: "GPA", title: "GPA" },
  { value: "course", label: "Course grade", short: "Course", title: "Course grade" },
  { value: "final", label: "Final exam", short: "Final", title: "Final exam" },
  { value: "target", label: "Target GPA", short: "Target", title: "Target GPA" },
]

const FAQ_ITEMS = [
  {
    question: "How is GPA calculated?",
    answer:
      "Each grade is converted to grade points (A = 4.0, A- = 3.7, B+ = 3.3 and so on), multiplied by the course's credits, added up, and divided by the total credits. An A- in a 4-credit course adds 14.8 points. Pass, no-pass and withdrawn courses aren't counted.",
  },
  {
    question: "Should an A+ count as 4.0 or 4.3?",
    answer:
      "It depends on your school. Most US colleges cap grades at 4.0, so an A+ is worth the same as an A; some award 4.3. Choose the option your school uses (it's usually explained on the transcript key).",
  },
  {
    question: "How do I get my cumulative GPA across semesters?",
    answer:
      "Add a semester for each term, or enter your existing cumulative GPA and total credits under Earlier study. Cumulative GPA is weighted by credits, so it isn't simply the average of your semester GPAs.",
  },
  {
    question: "How are UK degree classifications worked out here?",
    answer:
      "The tool takes the credit-weighted average of your module marks and applies the usual boundaries: 70+ First, 60-69 2:1, 50-59 2:2, 40-49 Third. Many universities weight later years more, leave out the first year, or have borderline rules, so enter only the modules that count and treat the result as an estimate.",
  },
  {
    question: "What if my course weights don't add up to 100%?",
    answer:
      "They're scaled so they add up to 100%, and the calculator tells you it did. Leave the score blank for work that hasn't been graded yet: your current grade is then based only on what's been marked so far.",
  },
  {
    question: "How is the score needed on the final calculated?",
    answer:
      "Needed = (goal - current x (1 - w)) / w, where w is the final's share of the course grade. If the answer is above 100%, the goal is out of reach without extra credit; if it's zero or below, you've already secured it. Your inputs stay in this browser and are never uploaded.",
  },
]

const PRINT_CSS = `
@media print {
  nav, footer, header, [data-print-hide] { display: none !important; }
  html, body { background: #fff !important; }
  [data-gpa-root], [data-gpa-root] * { color: #000 !important; background: transparent !important; box-shadow: none !important; }
  [data-gpa-root] * { border-color: #d4d4d4 !important; }
  [data-gpa-root] input, [data-gpa-root] select { border-color: transparent !important; appearance: none; -webkit-appearance: none; }
  [data-gpa-root] aside { position: static !important; }
  @page { margin: 14mm; }
}
`

export default function GpaCalculatorPage() {
  const { state, update, reset } = useCalculatorState()

  // Cumulative GPA from the GPA tab, offered to the Target tab.
  const fromGpa = useMemo(() => {
    const g = state.gpa
    if (scaleMeta(g.scale).result !== "gpa") return null
    const terms = g.semesters.map((s) => termResult(s.courses, g.scale, g.aPlus43))
    const total = cumulative(terms, { value: num(g.priorValue), credits: num(g.priorCredits) })
    return total.value === null ? null : { value: total.value, credits: total.credits }
  }, [state.gpa])

  const activeTitle = TABS.find((t) => t.value === state.tab)?.title ?? ""

  return (
    <div className="min-h-screen bg-background">
      <style>{PRINT_CSS}</style>
      <Nav />
      <ToolPageHeader
        icon={Calculator}
        title="GPA & Grade Calculator"
        description="Work out your GPA, your weighted course grade, and the score you need on the final."
        category="Study Tools"
        iconColor="text-emerald-600"
        iconBg="bg-emerald-500/10 border-emerald-500/20"
        categoryColor="text-lime-700 dark:text-lime-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6" data-gpa-root>
        <h2 className="hidden text-lg font-semibold print:block">GPA &amp; Grade Calculator: {activeTitle}</h2>
        <Tabs value={state.tab} onValueChange={(v) => update("tab", v as TabId)}>
          <TabsList className="grid h-auto w-full grid-cols-4 sm:inline-flex sm:w-auto print:hidden">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="px-2 text-xs sm:px-3 sm:text-sm">
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="gpa" className="mt-5">
            <GpaTab value={state.gpa} onChange={(fn) => update("gpa", fn)} onReset={() => reset("gpa")} />
          </TabsContent>
          <TabsContent value="course" className="mt-5">
            <CourseGradeTab
              value={state.course}
              onChange={(fn) => update("course", fn)}
              onReset={() => reset("course")}
              onUseInFinal={(grade, remaining) => {
                update("final", (f) => ({ ...f, current: fmt(grade, 1), weight: remaining !== null ? String(Math.round(remaining * 10) / 10) : f.weight }))
                update("tab", "final")
              }}
            />
          </TabsContent>
          <TabsContent value="final" className="mt-5">
            <FinalExamTab value={state.final} onChange={(fn) => update("final", fn)} onReset={() => reset("final")} />
          </TabsContent>
          <TabsContent value="target" className="mt-5">
            <TargetTab value={state.target} onChange={(fn) => update("target", fn)} onReset={() => reset("target")} fromGpa={fromGpa} />
          </TabsContent>
        </Tabs>

        <div data-print-hide className="space-y-6">
          <HowItWorks
            className="mt-10"
            steps={[
              { title: "Pick your scale", body: "US letter grades, percentages converted to 4.0, UK degree classes, or a plain average." },
              { title: "Enter your courses", body: "Add credits and grades. Enter adds a row, and everything is saved in this browser." },
              { title: "Plan ahead", body: "See your course grade, the score you need on the final, and the GPA a target takes." },
            ]}
          />
          <RelatedTools className="pt-2" slugs={["flashcards", "quiz-generator", "concept-explainer"]} />
        </div>
      </section>

      <div data-print-hide>
        <FAQ items={FAQ_ITEMS} />
      </div>
    </div>
  )
}
