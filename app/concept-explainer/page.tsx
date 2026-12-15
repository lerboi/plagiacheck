"use client"

import { useRef, useState } from "react"
import { ArrowRight, ChevronDown, ChevronsDown, ChevronsUp, Lightbulb, Loader2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { ExplanationView } from "@/components/study/ExplanationView"
import { SourceText, StudyNotices } from "@/components/study/StudyControls"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useHandoff } from "@/hooks/use-handoff"
import { EXPLAIN_LEVELS, STUDY_LIMITS, studyTokenCost, type ExplainLevel, type Explanation } from "@/lib/study/config"
import { fileSlug } from "@/lib/study/decks"
import { EXPLAIN_LEVEL_LABELS, explanationToMarkdown } from "@/lib/study/explain"
import { oneOf, usePersistentState } from "@/lib/study/use-persistent-state"
import { useStudyRunner } from "@/lib/study/use-study-runner"
import { cn } from "@/lib/utils"

interface ExplainResult {
  explanation: Explanation
  level: ExplainLevel
  concept: string
  subject: string
  context: string
}

const LEVEL_HINTS: Record<ExplainLevel, string> = {
  simple: "Everyday words, as if you were 12.",
  student: "The proper terms, at exam depth.",
  expert: "Precise, with assumptions and edge cases.",
}

const EXAMPLES = ["Opportunity cost", "Natural selection", "Recursion", "Electronegativity", "The separation of powers"]

const FAQ_ITEMS = [
  {
    question: "What do the three levels mean?",
    answer:
      "Simple uses everyday words and comparisons, as if you were 12. Student uses the correct terminology at the depth a typical exam expects. Expert is precise and covers assumptions, limits and edge cases. Use Explain simpler or Go deeper to switch after reading.",
  },
  {
    question: "Why add a subject or context?",
    answer:
      "Many words mean different things in different fields: \"mercury\" in chemistry or astronomy, \"power\" in physics or politics. The subject picks the right meaning. Pasting a paragraph from your notes or textbook means the explanation uses the concept the way your course does.",
  },
  {
    question: "Can I trust the explanation?",
    answer:
      "It is written to be accurate at every level and to point out where a simplification leaves something out. Like any study aid it can still be wrong, so check key facts against your textbook or lecture notes, especially for exams.",
  },
  {
    question: "What is the self-check for?",
    answer:
      "Explaining something back is the fastest way to find gaps. Try to answer each question in your own words before you reveal the answer. If you get stuck, read that part again or go a level simpler.",
  },
  {
    question: "Can I keep the explanation?",
    answer:
      "Yes. Copy it, download it as a Word or text file, or send it to the Flashcard Generator or Quiz Generator to practise it.",
  },
  {
    question: "How many tokens does it cost?",
    answer:
      "20 text tokens per explanation. If you paste context, it costs 1 token per 6 characters of context when that is more than 20. Explain simpler and Go deeper are new explanations and cost the same again. Failed runs are refunded.",
  },
]

export default function ConceptExplainerPage() {
  const runner = useStudyRunner("/concept-explainer")
  const [concept, setConcept] = usePersistentState("study:explain:concept", "")
  const [subject, setSubject] = usePersistentState("study:explain:subject", "")
  const [context, setContext] = usePersistentState("study:explain:context", "")
  const [level, setLevel] = usePersistentState<ExplainLevel>("study:explain:level", "student", { validate: oneOf(EXPLAIN_LEVELS), storage: "local" })
  const [showContext, setShowContext] = useState(false)
  const [result, setResult] = useState<ExplainResult | null>(null)
  const [pending, setPending] = useState<{ source: "main" | "followup"; level: ExplainLevel } | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useHandoff((t) => {
    setContext(t)
    setShowContext(true)
  })

  const contextOpen = showContext || !!context.trim()
  const cost = studyTokenCost("explain", context)

  const blockedReason = !concept.trim()
    ? "Enter a concept to start."
    : concept.length > STUDY_LIMITS.topicMax
      ? `Keep the concept under ${STUDY_LIMITS.topicMax} characters. Put longer text in the context box.`
      : context.length > STUDY_LIMITS.textMax
        ? `Context is over the ${STUDY_LIMITS.textMax.toLocaleString()} character limit.`
        : subject.length > STUDY_LIMITS.subjectMax
          ? "Keep the subject short."
          : null

  const run = async (req: { concept: string; subject: string; context: string; level: ExplainLevel }, source: "main" | "followup") => {
    setPending({ source, level: req.level })
    const res = await runner.run({
      tool: "explain",
      topic: req.concept.trim(),
      text: req.context.trim() || undefined,
      options: { level: req.level, subject: req.subject.trim() || undefined },
    })
    setPending(null)
    if (!res) return
    setLevel(req.level)
    setResult({ explanation: res.result, ...req })
    if (source === "main") requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const submit = () => {
    if (blockedReason || runner.running) return
    void run({ concept, subject, context, level }, "main")
  }

  const rerun = (lvl: ExplainLevel) => {
    if (!result || runner.running) return
    void run({ concept: result.concept, subject: result.subject, context: result.context, level: lvl }, "followup")
  }

  const levelIndex = result ? EXPLAIN_LEVELS.indexOf(result.level) : -1
  const simpler = levelIndex > 0 ? EXPLAIN_LEVELS[levelIndex - 1] : null
  const deeper = levelIndex >= 0 && levelIndex < EXPLAIN_LEVELS.length - 1 ? EXPLAIN_LEVELS[levelIndex + 1] : null
  const rerunCost = result ? studyTokenCost("explain", result.context) : cost
  const mainRunning = runner.running && pending?.source === "main"
  const followUpRunning = (lvl: ExplainLevel | null) => runner.running && pending?.source === "followup" && pending.level === lvl

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Lightbulb}
        title="Concept Explainer"
        description="Get any idea explained at the level you need, with an analogy, a worked example, common mistakes and a quick self-check."
        category="Study Tools"
        iconColor="text-amber-500"
        iconBg="bg-amber-500/10 border-amber-500/20"
        categoryColor="text-lime-700 dark:text-lime-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
          className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
        >
          <div className="space-y-2">
            <label htmlFor="concept" className="text-xs font-medium text-muted-foreground">
              What do you want explained?
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="concept"
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                placeholder="e.g. Opportunity cost, mitosis, Big O notation"
                maxLength={STUDY_LIMITS.topicMax}
                autoComplete="off"
                className="h-11 flex-1 text-base md:text-[15px]"
              />
              <Button type="submit" className="h-11 sm:px-6" disabled={runner.running || !!blockedReason}>
                {mainRunning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {mainRunning ? "Explaining..." : "Explain"}
                {!mainRunning ? <ArrowRight className="ml-2 h-4 w-4" /> : null}
              </Button>
            </div>
            {!concept.trim() ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="mr-1 text-xs text-muted-foreground">Try:</span>
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setConcept(ex)}
                    className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
            <div className="space-y-1.5">
              <Segmented
                label="Level"
                value={level}
                onChange={setLevel}
                size="sm"
                options={[
                  { value: "simple", label: "Simple" },
                  { value: "student", label: "Student" },
                  { value: "expert", label: "Expert" },
                ]}
              />
              <p className="text-[11px] text-muted-foreground">{LEVEL_HINTS[level]}</p>
            </div>
            <div className="space-y-1.5 sm:w-60">
              <label htmlFor="subject" className="text-xs font-medium text-muted-foreground">
                Subject <span className="font-normal">(optional)</span>
              </label>
              <Input
                id="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Economics, AP Chemistry"
                maxLength={STUDY_LIMITS.subjectMax}
                className="h-8 text-sm"
              />
            </div>
          </div>

          {contextOpen ? (
            <SourceText
              id="explain-context"
              label="Context from your notes"
              optional
              value={context}
              onChange={setContext}
              placeholder="Paste the paragraph or section where the concept appears, so the explanation matches your course."
              maxLength={STUDY_LIMITS.textMax}
              heightClass="min-h-[140px]"
              disabled={runner.running}
            />
          ) : (
            <button
              type="button"
              onClick={() => setShowContext(true)}
              className="flex w-full items-center justify-between rounded-xl border border-dashed border-border px-4 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
            >
              <span>
                Add context from your notes <span className="text-xs">(optional)</span>
              </span>
              <ChevronDown className="h-4 w-4" />
            </button>
          )}

          <p className="text-[11px] text-muted-foreground" aria-live="polite">
            {runner.running ? (
              "This usually takes 5 to 20 seconds."
            ) : blockedReason && concept.trim() ? (
              blockedReason
            ) : (
              <>
                Costs ~{cost.toLocaleString()} text tokens
                {runner.user ? <> · you have {runner.remainingWords.toLocaleString()}</> : null}
              </>
            )}
          </p>
        </form>

        <StudyNotices
          needsSignIn={runner.needsSignIn}
          user={runner.user}
          signInHref={runner.signInHref}
          error={runner.error}
          onDismiss={runner.clearError}
        />

        {result ? (
          <div ref={resultRef} className="scroll-mt-24 space-y-4" aria-busy={runner.running}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {result.subject.trim() ? `${result.subject.trim()} · ` : ""}
                  {EXPLAIN_LEVEL_LABELS[result.level]} level
                </p>
                <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-pretty sm:text-2xl">{result.explanation.title}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => simpler && rerun(simpler)}
                  disabled={!simpler || runner.running}
                  title={simpler ? `Re-explain at ${EXPLAIN_LEVEL_LABELS[simpler]} level (~${rerunCost} tokens)` : "Already at the simplest level"}
                >
                  {followUpRunning(simpler) ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ChevronsDown className="mr-1 h-3.5 w-3.5" />
                  )}
                  Explain simpler
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={() => deeper && rerun(deeper)}
                  disabled={!deeper || runner.running}
                  title={deeper ? `Re-explain at ${EXPLAIN_LEVEL_LABELS[deeper]} level (~${rerunCost} tokens)` : "Already at the most detailed level"}
                >
                  {followUpRunning(deeper) ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ChevronsUp className="mr-1 h-3.5 w-3.5" />
                  )}
                  Go deeper
                </Button>
                <ResultActions
                  text={explanationToMarkdown(result.explanation, result.level)}
                  markdown
                  fileName={fileSlug(result.explanation.title, "explanation")}
                  docTitle={result.explanation.title}
                  excludeTargets={["/ai-humanizer", "/ai-detector", "/plagiarism-checker", "/paraphraser", "/grammar-checker"]}
                />
              </div>
            </div>
            <div className={cn("transition-opacity", runner.running && "pointer-events-none opacity-50")}>
              <ExplanationView key={`${result.explanation.title}-${result.level}`} explanation={result.explanation} />
            </div>
          </div>
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Name the concept", body: "Type the idea, and add the subject or a passage from your notes if it helps." },
            { title: "Pick a level", body: "Simple, Student or Expert. Switch up or down after reading." },
            { title: "Check yourself", body: "Answer the self-check questions, then turn it into flashcards or a quiz." },
          ]}
        />
        <RelatedTools className="pt-2" title="Also useful for revision" slugs={["flashcards", "quiz-generator", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

