/**
 * Node test script for the GPA & Grade Calculator maths:
 *
 *   npx sucrase components/gpa -d /tmp/gpa --transforms typescript,imports
 *   node /tmp/gpa/__tests__/logic.test.js
 */
import assert from "node:assert/strict"

import {
  courseGrade,
  cumulative,
  fmt,
  gpaToLetter,
  gradeWithFinal,
  letterPoints,
  num,
  percentToLetter,
  requiredFinal,
  requiredGpa,
  termResult,
  toCsv,
  ukClass,
  type CourseRow,
  type ItemRow,
} from "../logic"

let passed = 0
let failed = 0
function test(name: string, fn: () => void) {
  try {
    fn()
    passed++
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL ${name}\n       ${err instanceof Error ? err.message.split("\n").join("\n       ") : String(err)}`)
  }
}
const close = (a: number | null, b: number, eps = 1e-9) => assert.ok(a !== null && Math.abs(a - b) < eps, `${a} != ${b}`)
let n = 0
const course = (credits: string, letter: string, percent = ""): CourseRow => ({ id: `r${++n}`, name: "", credits, letter, percent })
const item = (weight: string, score: string, outOf = "100"): ItemRow => ({ id: `i${++n}`, name: "", weight, score, outOf })

test("letter points, including A+ option and not-counted grades", () => {
  assert.equal(letterPoints("A+"), 4.0)
  assert.equal(letterPoints("A+", true), 4.3)
  assert.equal(letterPoints("b-"), 2.7)
  assert.equal(letterPoints("F"), 0)
  assert.equal(letterPoints("P"), null)
  assert.equal(letterPoints("W"), null)
  assert.equal(letterPoints(""), null)
})

test("percentage to letter boundaries", () => {
  assert.equal(percentToLetter(97), "A+")
  assert.equal(percentToLetter(96.99), "A")
  assert.equal(percentToLetter(90), "A-")
  assert.equal(percentToLetter(89.5), "B+")
  assert.equal(percentToLetter(60), "D-")
  assert.equal(percentToLetter(59.9), "F")
})

test("UK classification boundaries", () => {
  assert.equal(ukClass(70).short, "First")
  assert.equal(ukClass(69.99).short, "2:1")
  assert.equal(ukClass(50).short, "2:2")
  assert.equal(ukClass(40).short, "Third")
  assert.equal(ukClass(39.9).short, "Fail")
})

test("semester GPA is credit-weighted and skips blanks and P/W", () => {
  // (4*3.7 + 3*3.0 + 3*4.0) / 10 = 35.8 / 10 = 3.58
  const t = termResult([course("4", "A-"), course("3", "B"), course("3", "A"), course("3", ""), course("2", "P")], "us-letter", false)
  close(t.value, 3.58)
  assert.equal(t.credits, 10)
  const none = termResult([course("3", "")], "us-letter", false)
  assert.equal(none.value, null)
  const noCredits = termResult([course("", "A"), course("3", "B")], "us-letter", false)
  assert.equal(noCredits.missingCredits, 1)
  close(noCredits.value, 3.0)
})

test("percent-to-4.0 and averages", () => {
  // 95 -> A (4.0), 85 -> B (3.0): (3*4 + 3*3)/6 = 3.5
  close(termResult([course("3", "", "95"), course("3", "", "85")], "us-percent", false).value, 3.5)
  // UK: (20*72 + 40*58) / 60 = (1440 + 2320)/60 = 62.666...
  close(termResult([course("20", "", "72"), course("40", "", "58")], "uk", false).value, 3760 / 60)
  close(termResult([course("1", "", "80"), course("1", "", "90")], "percent", false).value, 85)
})

test("cumulative across semesters and earlier study", () => {
  const a = termResult([course("3", "A"), course("3", "B")], "us-letter", false) // 3.5 over 6
  const b = termResult([course("4", "C")], "us-letter", false) // 2.0 over 4
  close(cumulative([a, b]).value, (21 + 8) / 10)
  // Earlier study: 3.2 over 30 credits
  close(cumulative([a, b], { value: 3.2, credits: 30 }).value, (21 + 8 + 96) / 40)
  close(cumulative([a], { value: 3.2, credits: null }).value, 3.5)
})

test("weighted course grade, normalisation and ungraded work", () => {
  // 20% at 90, 30% at 80, 50% ungraded -> (18 + 24) / 50 = 84
  const r = courseGrade([item("20", "90"), item("30", "40", "50"), item("50", "")], "weighted")
  close(r.grade, 84)
  assert.equal(r.totalWeight, 100)
  assert.equal(r.gradedWeight, 50)
  assert.equal(r.normalized, false)
  // Weights summing to 90 are scaled.
  const s = courseGrade([item("45", "100"), item("45", "50")], "weighted")
  close(s.grade, 75)
  assert.equal(s.normalized, true)
  // Score without a maximum is flagged and ignored.
  const bad = courseGrade([item("50", "80", ""), item("50", "70")], "weighted")
  assert.equal(bad.invalid, 1)
  close(bad.grade, 70)
})

test("points course grade", () => {
  const r = courseGrade([item("", "18", "20"), item("", "45", "50"), item("", "", "100")], "points")
  close(r.grade, (63 / 70) * 100)
  assert.equal(r.possible, 70)
})

test("score needed on the final", () => {
  // current 84, final 30%, want 90: (90 - 84*0.7)/0.3 = (90 - 58.8)/0.3 = 104
  const imp = requiredFinal(84, 30, 90)!
  close(imp.required, 104, 1e-9)
  assert.equal(imp.status, "impossible")
  close(imp.ceiling, 88.8, 1e-9)
  const ok = requiredFinal(84, 30, 80)!
  close(ok.required, (80 - 58.8) / 0.3, 1e-9)
  assert.equal(ok.status, "possible")
  const done = requiredFinal(95, 20, 70)!
  assert.equal(done.status, "secured")
  assert.equal(requiredFinal(80, 0, 90), null)
  assert.equal(requiredFinal(80, 120, 90), null)
  close(gradeWithFinal(84, 30, 100), 88.8, 1e-9)
})

test("GPA needed for a target", () => {
  // 3.2 over 60, want 3.5 after 30 more: (3.5*90 - 192) / 30 = (315 - 192)/30 = 4.1 -> impossible on 4.0
  const r = requiredGpa(3.2, 60, 3.5, 30, 4.0)!
  close(r.required, 4.1, 1e-9)
  assert.equal(r.status, "impossible")
  close(r.best, (192 + 120) / 90, 1e-9)
  assert.equal(requiredGpa(3.2, 60, 3.4, 30, 4.0)!.status, "possible")
  assert.equal(requiredGpa(3.9, 100, 3.0, 10, 4.0)!.status, "secured")
  assert.equal(requiredGpa(3.0, 0, 3.5, 15, 4.0)!.required, 3.5)
  assert.equal(requiredGpa(3, 10, 3, 0, 4), null)
})

test("helpers: num, fmt, gpaToLetter and CSV escaping", () => {
  assert.equal(num(" 3,5 "), 3.5)
  assert.equal(num("85%"), 85)
  assert.equal(num(""), null)
  assert.equal(num("abc"), null)
  assert.equal(fmt(3.456), "3.46")
  assert.equal(fmt(87.25, 1), "87.3")
  assert.equal(gpaToLetter(3.62), "A-")
  assert.equal(gpaToLetter(3.2), "B+")
  assert.equal(toCsv([["a,b", 'say "hi"', "=SUM(A1)", -3, null]]), '"a,b","say ""hi""",\'=SUM(A1),-3,')
})

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
