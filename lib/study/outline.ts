/**
 * Essay outline helpers shared by the route and the page.
 */
import type { EssayLevel, EssayOutline, EssayType } from "./config"

export const ESSAY_TYPE_LABELS: Record<EssayType, string> = {
  argumentative: "Argumentative",
  expository: "Expository",
  compare: "Compare and contrast",
  persuasive: "Persuasive",
  narrative: "Narrative",
  research: "Research paper",
}

export const ESSAY_LEVEL_LABELS: Record<EssayLevel, string> = {
  "high-school": "High school",
  undergraduate: "Undergraduate",
  postgraduate: "Postgraduate",
}

/**
 * Scale word budgets so they add up exactly to the target, rounded to tens
 * (fives for short essays). Any rounding remainder goes to the largest section.
 */
export function balanceWordBudgets(budgets: number[], target: number): number[] {
  if (!budgets.length) return []
  const step = target < 1000 ? 5 : 10
  const clean = budgets.map((b) => (Number.isFinite(b) && b > 0 ? b : 0))
  const fallback = target / budgets.length
  const filled = clean.map((b) => b || fallback)
  const total = filled.reduce((a, b) => a + b, 0)
  const scaled = filled.map((b) => Math.max(step, Math.round(((b / total) * target) / step) * step))
  const diff = target - scaled.reduce((a, b) => a + b, 0)
  let largest = 0
  scaled.forEach((b, i) => {
    if (b > scaled[largest]) largest = i
  })
  scaled[largest] = Math.max(step, scaled[largest] + diff)
  return scaled
}

export function outlineWordTotal(outline: EssayOutline): number {
  return outline.sections.reduce((n, s) => n + (Number.isFinite(s.wordBudget) ? s.wordBudget : 0), 0)
}

/** Markdown for copy / .docx / "Use in". */
export function outlineToMarkdown(
  outline: EssayOutline,
  meta?: { essayType?: EssayType; level?: EssayLevel },
): string {
  const out: string[] = [`# ${outline.title}`, ""]
  const total = outlineWordTotal(outline)
  const metaBits = [
    meta?.essayType ? `${ESSAY_TYPE_LABELS[meta.essayType]} essay` : null,
    meta?.level ? ESSAY_LEVEL_LABELS[meta.level] : null,
    `${total.toLocaleString("en-US")} words`,
  ].filter(Boolean)
  out.push(`*${metaBits.join(" · ")}*`, "")
  out.push(`**Thesis:** ${outline.thesis}`, "")
  outline.sections.forEach((s, i) => {
    out.push(`## ${i + 1}. ${s.heading} (about ${s.wordBudget.toLocaleString("en-US")} words)`, "")
    if (s.purpose) out.push(`*${s.purpose}*`, "")
    const points = s.points.filter((p) => p.trim())
    if (points.length) {
      points.forEach((p) => out.push(`- ${p}`))
      out.push("")
    }
    const evidence = s.evidence.filter((e) => e.trim())
    if (evidence.length) {
      out.push("**Evidence to find:**", "")
      evidence.forEach((e) => out.push(`- ${e}`))
      out.push("")
    }
  })
  if (outline.counterargument) {
    out.push("## Counterargument", "")
    out.push(`**Opposing view:** ${outline.counterargument.claim}`, "")
    out.push(`**Your response:** ${outline.counterargument.rebuttal}`, "")
  }
  if (outline.conclusion) out.push("## Final takeaway", "", outline.conclusion, "")
  const questions = outline.researchQuestions.filter((q) => q.trim())
  if (questions.length) {
    out.push("## Questions to research", "")
    questions.forEach((q) => out.push(`- ${q}`))
    out.push("")
  }
  return out.join("\n").trim() + "\n"
}
