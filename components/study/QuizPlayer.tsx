"use client"

import { useEffect, useRef, useState, type RefObject } from "react"
import { ArrowLeft, ArrowRight, Check, CircleSlash, Quote, RotateCcw, RotateCw, X } from "lucide-react"

import { renderInline } from "@/components/study/Markdown"
import { Segmented } from "@/components/tool-kit/Segmented"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Quiz, QuizQuestion } from "@/lib/study/config"
import {
  OPTION_LETTERS,
  TYPE_LABEL,
  answerText,
  correctAnswerText,
  isCorrect,
  type AnswerValue,
} from "@/lib/study/quiz"
import { oneOf, usePersistentState } from "@/lib/study/use-persistent-state"
import { cn } from "@/lib/utils"

type Layout = "single" | "all"
type Feedback = "instant" | "end"

interface Response {
  value: AnswerValue | null
  checked: boolean
  /** Student marked a short answer as right after seeing the model answer. */
  override?: boolean
}

interface Attempt {
  /** Question indexes in this attempt. */
  ids: number[]
  responses: Record<number, Response>
  /** Position in ids (one-at-a-time layout). */
  position: number
  finished: boolean
  round: number
}

const newAttempt = (ids: number[], round: number): Attempt => ({ ids, responses: {}, position: 0, finished: false, round })

const hasValue = (r?: Response) => !!r && r.value !== null && r.value !== ""

/**
 * Take a generated quiz: one question at a time or all on one page, with
 * feedback after each answer or at the end, a score summary with
 * explanations and source quotes, and a retry round for missed questions.
 */
export function QuizPlayer({ quiz, onNewQuiz }: { quiz: Quiz; onNewQuiz: () => void }) {
  const [layout, setLayout] = usePersistentState<Layout>("study:quiz:layout", "single", { validate: oneOf(["single", "all"]), storage: "local" })
  const [feedback, setFeedback] = usePersistentState<Feedback>("study:quiz:feedback", "instant", {
    validate: oneOf(["instant", "end"]),
    storage: "local",
  })
  const [attempt, setAttempt] = useState<Attempt>(() => newAttempt(quiz.questions.map((_, i) => i), 1))
  const headingRef = useRef<HTMLHeadingElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const focusNext = useRef(false)

  const started = attempt.ids.some((i) => hasValue(attempt.responses[i]) || attempt.responses[i]?.checked)
  const correct = (i: number) => {
    const r = attempt.responses[i]
    return !!r?.override || isCorrect(quiz.questions[i], r?.value)
  }

  useEffect(() => {
    if (focusNext.current) {
      focusNext.current = false
      headingRef.current?.focus()
    }
  }, [attempt.position, attempt.finished])

  const setValue = (i: number, value: AnswerValue) =>
    setAttempt((a) => {
      if (a.responses[i]?.checked) return a
      return { ...a, responses: { ...a.responses, [i]: { value, checked: false } } }
    })

  const check = (i: number) =>
    setAttempt((a) => ({
      ...a,
      responses: { ...a.responses, [i]: { value: a.responses[i]?.value ?? null, checked: true } },
    }))

  const override = (i: number) =>
    setAttempt((a) => ({ ...a, responses: { ...a.responses, [i]: { ...a.responses[i], override: true, checked: true } } }))

  const goTo = (pos: number) => {
    focusNext.current = true
    setAttempt((a) => ({ ...a, position: Math.max(0, Math.min(a.ids.length - 1, pos)) }))
  }

  const finish = () => {
    focusNext.current = true
    setAttempt((a) => {
      const responses = { ...a.responses }
      for (const i of a.ids) responses[i] = { value: responses[i]?.value ?? null, checked: true, override: responses[i]?.override }
      return { ...a, responses, finished: true }
    })
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const restart = (ids: number[], round: number) => {
    focusNext.current = true
    setAttempt(newAttempt(ids, round))
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  // ----- Finished: score + review -----
  if (attempt.finished) {
    return (
      <div ref={topRef} className="scroll-mt-24">
        <QuizResults
          quiz={quiz}
          attempt={attempt}
          correct={correct}
          onOverride={override}
          headingRef={headingRef}
          onRetryMissed={(ids) => restart(ids, attempt.round + 1)}
          onRetakeAll={() => restart(quiz.questions.map((_, i) => i), 1)}
          onNewQuiz={onNewQuiz}
        />
      </div>
    )
  }

  const instant = feedback === "instant"
  const answeredCount = attempt.ids.filter((i) => hasValue(attempt.responses[i])).length

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Layout"
          hideLabel
          size="sm"
          value={layout}
          onChange={(v) => {
            setLayout(v)
            setAttempt((a) => ({ ...a, position: Math.min(a.position, a.ids.length - 1) }))
          }}
          options={[
            { value: "single", label: "One at a time" },
            { value: "all", label: "All on one page" },
          ]}
        />
        <Segmented
          label="Feedback"
          hideLabel
          size="sm"
          value={feedback}
          onChange={setFeedback}
          options={[
            { value: "instant", label: "Check as I go", disabled: started && feedback !== "instant", hint: started ? "Restart the quiz to change this" : undefined },
            { value: "end", label: "Check at the end", disabled: started && feedback !== "end", hint: started ? "Restart the quiz to change this" : undefined },
          ]}
        />
      </div>

      {attempt.round > 1 ? (
        <p className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-3 py-2 text-xs text-muted-foreground">
          Retry round: {attempt.ids.length} question{attempt.ids.length === 1 ? "" : "s"} you missed last time.
        </p>
      ) : null}

      {layout === "single" ? (
        <SingleView
          quiz={quiz}
          attempt={attempt}
          instant={instant}
          headingRef={headingRef}
          correct={correct}
          onValue={setValue}
          onCheck={check}
          onOverride={override}
          onGoTo={goTo}
          onFinish={finish}
        />
      ) : (
        <div className="space-y-3">
          {attempt.ids.map((qi, pos) => {
            const r = attempt.responses[qi]
            return (
              <QuestionCard
                key={qi}
                q={quiz.questions[qi]}
                qi={qi}
                number={pos + 1}
                total={attempt.ids.length}
                response={r}
                showFeedback={!!r?.checked}
                isRight={correct(qi)}
                onValue={(v) => setValue(qi, v)}
                onCheck={instant ? () => check(qi) : undefined}
                onOverride={() => override(qi)}
                headingRef={pos === 0 ? headingRef : undefined}
              />
            )
          })}
          <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card/40 p-4 sm:flex-row sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {answeredCount} of {attempt.ids.length} answered
              {answeredCount < attempt.ids.length ? ". Unanswered questions count as missed." : "."}
            </p>
            <Button onClick={finish} className="w-full sm:w-auto">
              {instant ? "See results" : "Submit answers"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// One question at a time
// ---------------------------------------------------------------------------

function SingleView({
  quiz,
  attempt,
  instant,
  headingRef,
  correct,
  onValue,
  onCheck,
  onOverride,
  onGoTo,
  onFinish,
}: {
  quiz: Quiz
  attempt: Attempt
  instant: boolean
  headingRef: RefObject<HTMLHeadingElement | null>
  correct: (i: number) => boolean
  onValue: (i: number, v: AnswerValue) => void
  onCheck: (i: number) => void
  onOverride: (i: number) => void
  onGoTo: (pos: number) => void
  onFinish: () => void
}) {
  const pos = Math.min(attempt.position, attempt.ids.length - 1)
  const qi = attempt.ids[pos]
  const r = attempt.responses[qi]
  const last = pos === attempt.ids.length - 1
  const checked = !!r?.checked
  const advance = () => (last ? onFinish() : onGoTo(pos + 1))

  return (
    <div className="space-y-4">
      {/* Question navigator */}
      <nav aria-label="Questions" className="flex flex-wrap gap-1">
        {attempt.ids.map((id, p) => {
          const resp = attempt.responses[id]
          const state = resp?.checked ? (correct(id) ? "right" : "wrong") : hasValue(resp) ? "answered" : "empty"
          return (
            <button
              key={id}
              type="button"
              onClick={() => onGoTo(p)}
              aria-current={p === pos ? "step" : undefined}
              aria-label={`Question ${p + 1}${state === "right" ? ", correct" : state === "wrong" ? ", missed" : state === "answered" ? ", answered" : ""}`}
              className={cn(
                "h-7 min-w-7 rounded-md border px-1.5 font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                p === pos ? "border-foreground/40 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                state === "right" && "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                state === "wrong" && "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400",
                state === "answered" && "bg-foreground/5",
              )}
            >
              {p + 1}
            </button>
          )
        })}
      </nav>

      <QuestionCard
        key={qi}
        q={quiz.questions[qi]}
        qi={qi}
        number={pos + 1}
        total={attempt.ids.length}
        response={r}
        showFeedback={checked}
        isRight={correct(qi)}
        onValue={(v) => onValue(qi, v)}
        onCheck={instant ? () => onCheck(qi) : undefined}
        onSubmitShort={() => {
          if (!instant || checked) advance()
          else if (hasValue(r)) onCheck(qi)
        }}
        onOverride={() => onOverride(qi)}
        headingRef={headingRef}
        hideCheckButton
      />

      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" className="h-9" onClick={() => onGoTo(pos - 1)} disabled={pos === 0}>
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
          Previous
        </Button>
        <div className="flex items-center gap-2">
          {instant && !checked ? (
            <>
              <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={advance}>
                {last ? "Finish" : "Skip"}
              </Button>
              <Button className="h-9" onClick={() => onCheck(qi)} disabled={!hasValue(r)}>
                Check answer
              </Button>
            </>
          ) : (
            <Button className="h-9" onClick={advance}>
              {last ? (instant ? "See results" : "Finish quiz") : "Next question"}
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// A single question
// ---------------------------------------------------------------------------

function QuestionCard({
  q,
  qi,
  number,
  total,
  response,
  showFeedback,
  isRight,
  onValue,
  onCheck,
  onSubmitShort,
  onOverride,
  headingRef,
  hideCheckButton,
}: {
  q: QuizQuestion
  qi: number
  number: number
  total: number
  response?: Response
  showFeedback: boolean
  isRight: boolean
  onValue: (v: AnswerValue) => void
  /** Present in "check as I go" mode. */
  onCheck?: () => void
  onSubmitShort?: () => void
  onOverride: () => void
  headingRef?: RefObject<HTMLHeadingElement | null>
  hideCheckButton?: boolean
}) {
  const value = response?.value ?? null
  const locked = showFeedback
  const name = `q-${qi}`
  const headingId = `${name}-heading`

  return (
    <fieldset
      aria-labelledby={headingId}
      className={cn(
        "rounded-xl border bg-card p-4 sm:p-5",
        showFeedback ? (isRight ? "border-emerald-500/40" : "border-red-500/40") : "border-border",
      )}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Question {number} of {total} · {TYPE_LABEL[q.type]}
      </p>
      <h3 id={headingId} ref={headingRef} tabIndex={-1} className="mt-2 text-base font-medium leading-snug focus:outline-none sm:text-lg">
        {renderInline(q.question)}
      </h3>

      <div className="mt-4">
        {q.type === "mcq" ? (
          <div className="grid gap-2">
            {q.options.map((o, j) => {
              const chosen = value === j
              const isAnswer = j === q.answer
              return (
                <label
                  key={j}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    locked && "cursor-default",
                    !locked && (chosen ? "border-foreground/40 bg-foreground/5" : "border-border hover:border-foreground/20 hover:bg-muted/40"),
                    locked && isAnswer && "border-emerald-500/50 bg-emerald-500/10",
                    locked && chosen && !isAnswer && "border-red-500/50 bg-red-500/10",
                    locked && !chosen && !isAnswer && "border-border opacity-70",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    className="sr-only"
                    checked={chosen}
                    disabled={locked}
                    onChange={() => onValue(j)}
                  />
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[11px]",
                      chosen ? "border-foreground/40 bg-foreground text-background" : "border-border text-muted-foreground",
                      locked && isAnswer && "border-emerald-500 bg-emerald-500 text-white",
                      locked && chosen && !isAnswer && "border-red-500 bg-red-500 text-white",
                    )}
                    aria-hidden="true"
                  >
                    {locked && isAnswer ? <Check className="h-3.5 w-3.5" /> : locked && chosen ? <X className="h-3.5 w-3.5" /> : OPTION_LETTERS[j]}
                  </span>
                  <span className="pt-0.5 leading-snug">{renderInline(o)}</span>
                </label>
              )
            })}
          </div>
        ) : q.type === "truefalse" ? (
          <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
            {[true, false].map((b) => {
              const chosen = value === b
              const isAnswer = q.answer === b
              return (
                <label
                  key={String(b)}
                  className={cn(
                    "flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    locked && "cursor-default",
                    !locked && (chosen ? "border-foreground/40 bg-foreground/5" : "border-border hover:border-foreground/20 hover:bg-muted/40"),
                    locked && isAnswer && "border-emerald-500/50 bg-emerald-500/10",
                    locked && chosen && !isAnswer && "border-red-500/50 bg-red-500/10",
                    locked && !chosen && !isAnswer && "border-border opacity-70",
                  )}
                >
                  <input type="radio" name={name} className="sr-only" checked={chosen} disabled={locked} onChange={() => onValue(b)} />
                  {b ? "True" : "False"}
                </label>
              )
            })}
          </div>
        ) : (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault()
              if (onSubmitShort) onSubmitShort()
              else if (onCheck && hasValue(response)) onCheck()
            }}
          >
            <Input
              value={typeof value === "string" ? value : ""}
              onChange={(e) => onValue(e.target.value)}
              disabled={locked}
              placeholder="Type your answer"
              aria-labelledby={headingId}
              className={cn(
                "h-10 text-base md:text-sm",
                locked && (isRight ? "border-emerald-500/50" : "border-red-500/50"),
              )}
            />
          </form>
        )}
      </div>

      {onCheck && !showFeedback && !hideCheckButton ? (
        <div className="mt-3 flex justify-end">
          <Button size="sm" className="h-8" onClick={onCheck} disabled={!hasValue(response)}>
            Check answer
          </Button>
        </div>
      ) : null}

      <div aria-live="polite">
        {showFeedback ? <Feedback q={q} value={value} isRight={isRight} overridden={!!response?.override} onOverride={onOverride} /> : null}
      </div>
    </fieldset>
  )
}

function Feedback({
  q,
  value,
  isRight,
  overridden,
  onOverride,
}: {
  q: QuizQuestion
  value: AnswerValue | null
  isRight: boolean
  overridden: boolean
  onOverride: () => void
}) {
  const skipped = value === null || value === ""
  return (
    <div className="mt-4 space-y-2 rounded-lg bg-muted/40 p-3.5 text-sm">
      <p className={cn("flex items-center gap-1.5 font-medium", isRight ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}>
        {isRight ? <Check className="h-4 w-4" /> : skipped ? <CircleSlash className="h-4 w-4" /> : <X className="h-4 w-4" />}
        {isRight ? (overridden ? "Marked correct" : "Correct") : skipped ? "Not answered" : "Not quite"}
      </p>
      {!isRight || q.type === "short" ? (
        <p>
          <span className="text-muted-foreground">{q.type === "short" ? "Model answer: " : "Answer: "}</span>
          <span className="font-medium">{correctAnswerText(q)}</span>
        </p>
      ) : null}
      {q.explanation ? <p className="leading-relaxed text-muted-foreground">{renderInline(q.explanation)}</p> : null}
      {q.sourceQuote ? (
        <blockquote className="flex gap-2 border-l-2 border-yellow-500/50 pl-3 text-[13px] italic leading-relaxed text-muted-foreground">
          <Quote className="mt-0.5 h-3 w-3 shrink-0 not-italic opacity-60" aria-hidden="true" />
          <span>
            <span className="sr-only">From your text: </span>
            {q.sourceQuote}
          </span>
        </blockquote>
      ) : null}
      {q.type === "short" && !isRight && !skipped ? (
        <button
          type="button"
          onClick={onOverride}
          className="text-xs font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          My answer means the same. Count it as correct.
        </button>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

function QuizResults({
  quiz,
  attempt,
  correct,
  onOverride,
  headingRef,
  onRetryMissed,
  onRetakeAll,
  onNewQuiz,
}: {
  quiz: Quiz
  attempt: Attempt
  correct: (i: number) => boolean
  onOverride: (i: number) => void
  headingRef: RefObject<HTMLHeadingElement | null>
  onRetryMissed: (ids: number[]) => void
  onRetakeAll: () => void
  onNewQuiz: () => void
}) {
  const [filter, setFilter] = useState<"all" | "missed">("all")
  const right = attempt.ids.filter(correct)
  const missed = attempt.ids.filter((i) => !correct(i))
  const total = attempt.ids.length
  const pct = total ? Math.round((right.length / total) * 100) : 0
  const shown = filter === "missed" ? missed : attempt.ids
  const band = pct >= 80 ? "text-emerald-600 dark:text-emerald-400" : pct >= 50 ? "text-yellow-600 dark:text-yellow-400" : "text-red-600 dark:text-red-400"
  const bar = pct >= 80 ? "bg-emerald-500" : pct >= 50 ? "bg-yellow-500" : "bg-red-500"

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-7" role="status">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{attempt.round > 1 ? `Retry round ${attempt.round - 1}` : "Your score"}</p>
            <h3 ref={headingRef} tabIndex={-1} className="mt-1 text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl">
              <span className={band}>{right.length}</span>
              <span className="text-muted-foreground"> / {total}</span>
              <span className="ml-3 align-middle text-base font-medium text-muted-foreground">{pct}%</span>
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {missed.length === 0
                ? "Every answer right."
                : `${missed.length} to review. Read the explanations below, then retry just those.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {missed.length ? (
              <Button onClick={() => onRetryMissed(missed)}>
                <RotateCw className="mr-2 h-4 w-4" />
                Retry {missed.length} missed
              </Button>
            ) : null}
            <Button variant="outline" onClick={onRetakeAll}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Retake all {quiz.questions.length}
            </Button>
            <Button variant="ghost" onClick={onNewQuiz}>
              New quiz
            </Button>
          </div>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full transition-[width] duration-500", bar)} style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Review</h3>
        {missed.length && right.length ? (
          <Segmented
            label="Show"
            hideLabel
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All ${total}` },
              { value: "missed", label: `Missed ${missed.length}` },
            ]}
          />
        ) : null}
      </div>

      <ol className="space-y-3">
        {shown.map((qi) => {
          const q = quiz.questions[qi]
          const r = attempt.responses[qi]
          const ok = correct(qi)
          const pos = attempt.ids.indexOf(qi)
          return (
            <li key={qi} className={cn("rounded-xl border bg-card p-4 sm:p-5", ok ? "border-border" : "border-red-500/30")}>
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                    ok ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-red-500/15 text-red-700 dark:text-red-400",
                  )}
                >
                  {ok ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <X className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span className="sr-only">{ok ? "Correct." : "Missed."}</span>
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-medium leading-snug">
                    <span className="mr-1.5 font-mono text-xs text-muted-foreground">{pos + 1}.</span>
                    {renderInline(q.question)}
                  </p>
                  <dl className="grid gap-1 text-sm sm:grid-cols-[110px_minmax(0,1fr)]">
                    <dt className="text-muted-foreground">Your answer</dt>
                    <dd className={cn(!ok && "text-red-700 dark:text-red-400")}>{answerText(q, r?.value)}</dd>
                    {!ok || q.type === "short" ? (
                      <>
                        <dt className="text-muted-foreground">{q.type === "short" ? "Model answer" : "Correct answer"}</dt>
                        <dd className="font-medium text-emerald-700 dark:text-emerald-400">{correctAnswerText(q)}</dd>
                      </>
                    ) : null}
                  </dl>
                  {q.explanation ? <p className="text-sm leading-relaxed text-muted-foreground">{renderInline(q.explanation)}</p> : null}
                  {q.sourceQuote ? (
                    <blockquote className="border-l-2 border-yellow-500/50 pl-3 text-[13px] italic leading-relaxed text-muted-foreground">
                      <span className="sr-only">From your text: </span>
                      {q.sourceQuote}
                    </blockquote>
                  ) : null}
                  {q.type === "short" && !ok && r?.value ? (
                    <button
                      type="button"
                      onClick={() => onOverride(qi)}
                      className="text-xs font-medium underline decoration-border underline-offset-4 hover:decoration-foreground"
                    >
                      My answer means the same. Count it as correct.
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
