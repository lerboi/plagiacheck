/**
 * Client-side quiz helpers: grading answers and building exports.
 */
import type { Quiz, QuizQuestion } from "./config"

export type AnswerValue = number | boolean | string

export const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"]

function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}.%\- ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a|an) /, "")
    .replace(/[.\s]+$/, "")
    .trim()
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

const NUMBER = /^-?\d[\d,]*(\.\d+)?\s*%?$/

/**
 * Lenient check for short answers: ignores case, accents, punctuation and
 * articles, compares numbers by value and forgives small typos. Anything
 * else is marked wrong and the student can override it.
 */
export function checkShortAnswer(given: string, expected: string): boolean {
  const g = normalizeAnswer(given)
  const e = normalizeAnswer(expected)
  if (!g || !e) return false
  if (g === e) return true
  if (NUMBER.test(g) && NUMBER.test(e)) {
    return parseFloat(g.replace(/[,%\s]/g, "")) === parseFloat(e.replace(/[,%\s]/g, ""))
  }
  if (e.length >= 4 && e.length <= 60) {
    const distance = levenshtein(g, e)
    return distance <= Math.max(1, Math.floor(e.length * 0.15))
  }
  return false
}

export function isCorrect(q: QuizQuestion, value: AnswerValue | null | undefined): boolean {
  if (value === null || value === undefined) return false
  if (q.type === "mcq") return value === q.answer
  if (q.type === "truefalse") return value === q.answer
  return typeof value === "string" && checkShortAnswer(value, q.answer)
}

export function correctAnswerText(q: QuizQuestion): string {
  if (q.type === "mcq") return `${OPTION_LETTERS[q.answer]}. ${q.options[q.answer]}`
  if (q.type === "truefalse") return q.answer ? "True" : "False"
  return q.answer
}

export function answerText(q: QuizQuestion, value: AnswerValue | null | undefined): string {
  if (value === null || value === undefined || value === "") return "No answer"
  if (q.type === "mcq" && typeof value === "number") return `${OPTION_LETTERS[value]}. ${q.options[value] ?? ""}`
  if (q.type === "truefalse") return value ? "True" : "False"
  return String(value)
}

export const TYPE_LABEL: Record<QuizQuestion["type"], string> = {
  mcq: "Multiple choice",
  truefalse: "True or false",
  short: "Short answer",
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/** Markdown for the Word export: questions, then the answer key. */
export function quizToMarkdown(quiz: Quiz): string {
  const out: string[] = [`# ${quiz.title}`, "", "## Questions", ""]
  quiz.questions.forEach((q, i) => {
    const prefix = q.type === "truefalse" ? "True or false: " : ""
    out.push(`**${i + 1}.** ${prefix}${q.question}`, "")
    if (q.type === "mcq") {
      q.options.forEach((o, j) => out.push(`- ${OPTION_LETTERS[j]}. ${o}`))
      out.push("")
    } else if (q.type === "short") {
      out.push("Answer: ____________________", "")
    }
  })
  out.push("## Answer key", "")
  quiz.questions.forEach((q, i) => {
    out.push(`**${i + 1}.** **${correctAnswerText(q)}**${q.explanation ? ` ${q.explanation}` : ""}`)
    if (q.sourceQuote) out.push(`*Source: "${q.sourceQuote}"*`)
    out.push("")
  })
  return out.join("\n").trim() + "\n"
}

/** Plain text version of the same thing. */
export function quizToText(quiz: Quiz): string {
  const out: string[] = [quiz.title, "", "QUESTIONS", ""]
  quiz.questions.forEach((q, i) => {
    const prefix = q.type === "truefalse" ? "True or false: " : ""
    out.push(`${i + 1}. ${prefix}${q.question}`)
    if (q.type === "mcq") q.options.forEach((o, j) => out.push(`   ${OPTION_LETTERS[j]}. ${o}`))
    if (q.type === "short") out.push("   Answer: ____________________")
    out.push("")
  })
  out.push("ANSWER KEY", "")
  quiz.questions.forEach((q, i) => {
    out.push(`${i + 1}. ${correctAnswerText(q)}`)
    if (q.explanation) out.push(`   ${q.explanation}`)
    if (q.sourceQuote) out.push(`   Source: "${q.sourceQuote}"`)
    out.push("")
  })
  return out.join("\n").trim() + "\n"
}
