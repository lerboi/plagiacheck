import type { Explanation, ExplainLevel } from "./config"

export const EXPLAIN_LEVEL_LABELS: Record<ExplainLevel, string> = {
  simple: "Simple",
  student: "Student",
  expert: "Expert",
}

/** Markdown for copy / .docx / "Use in". */
export function explanationToMarkdown(e: Explanation, level: ExplainLevel): string {
  const out: string[] = [`# ${e.title}`, "", `*Level: ${EXPLAIN_LEVEL_LABELS[level]}*`, "", `**In short:** ${e.summary}`, ""]
  out.push("## Explanation", "", e.explanation, "")
  if (e.analogy) out.push("## Analogy", "", e.analogy, "")
  if (e.example) out.push("## Worked example", "", e.example, "")
  if (e.keyTerms.length) {
    out.push("## Key terms", "")
    e.keyTerms.forEach((k) => out.push(`- **${k.term}:** ${k.definition}`))
    out.push("")
  }
  if (e.misconceptions.length) {
    out.push("## Common misconceptions", "")
    e.misconceptions.forEach((m) => out.push(`- ${m}`))
    out.push("")
  }
  if (e.checkQuestions.length) {
    out.push("## Check your understanding", "")
    e.checkQuestions.forEach((q, i) => out.push(`**Q${i + 1}.** ${q.question}`, "", `*Answer:* ${q.answer}`, ""))
  }
  return out.join("\n").trim() + "\n"
}
