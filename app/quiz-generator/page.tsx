"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronDown, Copy, Download, FileText, ListChecks, Plus } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { QuizPlayer } from "@/components/study/QuizPlayer"
import { RangeField, RunButton, SourceText, StudyNotices, ToggleChip } from "@/components/study/StudyControls"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { copyToClipboard, downloadBlob, downloadText } from "@/lib/files/download"
import {
  DIFFICULTIES,
  QUIZ_COUNT,
  QUIZ_TYPES,
  STUDY_LIMITS,
  studyTokenCost,
  type Difficulty,
  type Quiz,
  type QuizQuestionType,
} from "@/lib/study/config"
import { fileSlug } from "@/lib/study/decks"
import { takeFromChat } from "@/lib/study/open-from-chat"
import { quizToMarkdown, quizToText } from "@/lib/study/quiz"
import { intIn, oneOf, usePersistentState } from "@/lib/study/use-persistent-state"
import { useStudyRunner } from "@/lib/study/use-study-runner"

type Source = "notes" | "topic"

const TYPE_OPTIONS: { value: QuizQuestionType; label: string }[] = [
  { value: "mcq", label: "Multiple choice" },
  { value: "truefalse", label: "True / false" },
  { value: "short", label: "Short answer" },
]

const FAQ_ITEMS = [
  {
    question: "Are the questions based on my notes?",
    answer:
      "Yes. When you paste or import notes, every question and answer comes from that text, and most answers show the exact sentence they are based on so you can check. If your notes only support a few good questions, you get fewer rather than padded ones.",
  },
  {
    question: "Which question types can I choose?",
    answer:
      "Multiple choice (four options, one correct), true or false, and short answer. Pick any mix. Distractors in multiple choice are based on common mistakes, so a wrong pick usually points to a real gap.",
  },
  {
    question: "How are short answers marked?",
    answer:
      "Your answer is compared with the model answer, ignoring capitals, punctuation, small typos and number formatting. If you wrote the same thing in different words, use \"Count it as correct\" after you see the model answer.",
  },
  {
    question: "What is the difference between checking as I go and at the end?",
    answer:
      "Check as I go shows whether you were right, with an explanation, after each answer. Check at the end works like a real test: you see your score and all the explanations once you finish. Either way, you can retry just the questions you missed.",
  },
  {
    question: "Can I print or share the quiz?",
    answer:
      "Yes. Export it as a Word document or a text file. The questions come first and the answer key, with explanations, follows at the end, so you can print it as a practice paper.",
  },
  {
    question: "How many tokens does a quiz cost?",
    answer:
      "At least 30 text tokens, or 1 token per 6 characters of notes when that is more. A quiz from a topic costs 30. Taking and retaking the quiz is free, and failed runs are refunded.",
  },
]

export default function QuizGeneratorPage() {
  const { toast } = useToast()
  const runner = useStudyRunner("/quiz-generator")
  const [source, setSource] = usePersistentState<Source>("study:quiz:source", "notes", { validate: oneOf(["notes", "topic"]) })
  const [text, setText] = usePersistentState("study:quiz:text", "")
  const [topic, setTopic] = usePersistentState("study:quiz:topic", "")
  const [count, setCount] = usePersistentState<number>("study:quiz:count", QUIZ_COUNT.default, {
    validate: intIn(QUIZ_COUNT.min, QUIZ_COUNT.max),
  })
  const [types, setTypes] = usePersistentState<QuizQuestionType[]>("study:quiz:types", ["mcq", "truefalse"], {
    validate: (v) => Array.isArray(v) && v.length > 0 && v.every((t) => (QUIZ_TYPES as readonly string[]).includes(t)),
  })
  const [difficulty, setDifficulty] = usePersistentState<Difficulty>("study:quiz:difficulty", "medium", { validate: oneOf(DIFFICULTIES) })
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [quizKey, setQuizKey] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)

  // A quiz PlagiaAI made, opened with "Take the quiz".
  useEffect(() => {
    const fromChat = takeFromChat("quiz")
    if (fromChat) {
      setQuiz(fromChat.quiz)
      setQuizKey((k) => k + 1)
    }
  }, [])

  useHandoff((t) => {
    setText(t)
    setSource("notes")
  })

  const cost = studyTokenCost("quiz", source === "notes" ? text : "")

  const toggleType = (t: QuizQuestionType) =>
    setTypes((prev) => (prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : QUIZ_TYPES.filter((x) => x === t || prev.includes(x))))

  const blockedReason =
    source === "notes"
      ? !text.trim()
        ? "Paste or import your notes to start."
        : text.length > STUDY_LIMITS.textMax
          ? `Notes are over the ${STUDY_LIMITS.textMax.toLocaleString()} character limit. Trim them or split into parts.`
          : text.trim().length < STUDY_LIMITS.notesMin
            ? "Add a few more sentences of notes."
            : null
      : !topic.trim()
        ? "Enter a topic to start."
        : null

  const generate = async () => {
    if (blockedReason) return
    const options = { count, types, difficulty }
    const res = await runner.run(
      source === "notes" ? { tool: "quiz", text, options } : { tool: "quiz", topic: topic.trim(), options },
    )
    if (!res) return
    setQuiz(res.result)
    setQuizKey((k) => k + 1)
    if (res.result.questions.length < count) {
      toast({
        title: `Made ${res.result.questions.length} questions`,
        description:
          source === "notes"
            ? "Your notes supported fewer distinct questions than you asked for."
            : "Some questions didn't pass our checks and were left out.",
      })
    }
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={ListChecks}
        title="Quiz Generator"
        description="Make a practice quiz from your notes or any topic. Answer it here, see explanations for what you missed, and retry until it sticks."
        category="Study Tools"
        iconColor="text-yellow-600"
        iconBg="bg-yellow-500/10 border-yellow-500/20"
        categoryColor="text-lime-700 dark:text-lime-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <StudyNotices
          needsSignIn={runner.needsSignIn}
          user={runner.user}
          signInHref={runner.signInHref}
          error={runner.error}
          onDismiss={runner.clearError}
        />

        {quiz ? (
          <div ref={resultRef} className="scroll-mt-24 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} · {difficulty} difficulty
                </p>
                <h2 className="mt-0.5 text-xl font-semibold tracking-tight sm:text-2xl">{quiz.title}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <QuizExportMenu quiz={quiz} />
                <Button variant="ghost" size="sm" className="h-8" onClick={() => setQuiz(null)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  New quiz
                </Button>
              </div>
            </div>
            <QuizPlayer key={quizKey} quiz={quiz} onNewQuiz={() => setQuiz(null)} />
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <Segmented
                label="Make a quiz from"
                hideLabel
                value={source}
                onChange={setSource}
                options={[
                  { value: "notes", label: "From my notes" },
                  { value: "topic", label: "From a topic" },
                ]}
              />
              {source === "notes" ? (
                <SourceText
                  id="quiz-notes"
                  label="Your notes"
                  value={text}
                  onChange={setText}
                  placeholder="Paste a chapter, lecture notes or an article. Or import a PDF, Word or text file."
                  maxLength={STUDY_LIMITS.textMax}
                  heightClass="min-h-[300px]"
                  footer="Questions are written only from this text."
                  disabled={runner.running}
                />
              ) : (
                <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <label htmlFor="quiz-topic" className="text-xs font-medium text-muted-foreground">
                    Topic
                  </label>
                  <Input
                    id="quiz-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g. The French Revolution, high school history"
                    maxLength={STUDY_LIMITS.topicMax}
                    disabled={runner.running}
                    className="h-11 text-base md:text-sm"
                  />
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Add your level or course for better questions. Topic quizzes use general textbook knowledge; for questions that match your
                    course, use your notes.
                  </p>
                </div>
              )}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <RangeField
                  label="Number of questions"
                  value={count}
                  min={QUIZ_COUNT.min}
                  max={QUIZ_COUNT.max}
                  onChange={setCount}
                  disabled={runner.running}
                />
                <div className="space-y-1.5">
                  <div id="quiz-types-label" className="text-xs font-medium text-muted-foreground">
                    Question types
                  </div>
                  <div role="group" aria-labelledby="quiz-types-label" className="flex flex-wrap gap-1.5">
                    {TYPE_OPTIONS.map((t) => (
                      <ToggleChip key={t.value} pressed={types.includes(t.value)} onClick={() => toggleType(t.value)}>
                        {t.label}
                      </ToggleChip>
                    ))}
                  </div>
                </div>
                <Segmented
                  label="Difficulty"
                  value={difficulty}
                  onChange={setDifficulty}
                  size="sm"
                  options={[
                    { value: "easy", label: "Easy" },
                    { value: "medium", label: "Medium" },
                    { value: "hard", label: "Hard" },
                  ]}
                />
              </div>
              <RunButton
                label="Make quiz"
                runningLabel="Writing questions..."
                onRun={() => void generate()}
                running={runner.running}
                cost={cost}
                user={runner.user}
                remainingWords={runner.remainingWords}
                blockedReason={blockedReason}
              />
            </aside>
          </div>
        )}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your material", body: "Paste notes, import a PDF, Word or text file, or enter a topic." },
            { title: "Choose the questions", body: "Pick how many, the question types and the difficulty." },
            { title: "Take it and review", body: "Answer here, read why each answer is right, and retry the ones you missed." },
          ]}
        />
        <RelatedTools className="pt-2" title="Also useful for revision" slugs={["flashcards", "concept-explainer", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function QuizExportMenu({ quiz }: { quiz: Quiz }) {
  const { toast } = useToast()
  const slug = fileSlug(quiz.title, "quiz")

  const docx = async () => {
    try {
      const { markdownToDocx } = await import("@/lib/files/docx-build")
      const blob = await markdownToDocx(quizToMarkdown(quiz), { title: quiz.title })
      downloadBlob(blob, `${slug}.docx`)
    } catch {
      toast({ title: "Couldn't build the Word file", variant: "destructive" })
    }
  }

  const copy = async () => {
    const ok = await copyToClipboard(quizToText(quiz))
    toast(ok ? { title: "Quiz copied" } : { title: "Copy failed", description: "Your browser blocked the clipboard.", variant: "destructive" })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8">
          <Download className="mr-1 h-3.5 w-3.5" />
          Export
          <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Questions, then answer key</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void docx()}>
          <FileText className="mr-2 h-3.5 w-3.5" />
          Word document (.docx)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => downloadText(quizToText(quiz), `${slug}.txt`)}>
          <FileText className="mr-2 h-3.5 w-3.5" />
          Plain text (.txt)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copy()}>
          <Copy className="mr-2 h-3.5 w-3.5" />
          Copy to clipboard
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
