"use client"

import { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Info, ListTree, Pencil, Plus } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { OutlineDocument } from "@/components/study/OutlineDocument"
import { RunButton, SourceText, StudyNotices, ToggleChip } from "@/components/study/StudyControls"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { Segmented } from "@/components/tool-kit/Segmented"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useHandoff } from "@/hooks/use-handoff"
import {
  ESSAY_LEVELS,
  ESSAY_TYPES,
  ESSAY_WORDS,
  STUDY_LIMITS,
  studyTokenCost,
  type EssayLevel,
  type EssayOutline,
  type EssayType,
} from "@/lib/study/config"
import { fileSlug } from "@/lib/study/decks"
import { takeFromChat } from "@/lib/study/open-from-chat"
import { ESSAY_LEVEL_LABELS, ESSAY_TYPE_LABELS, outlineToMarkdown } from "@/lib/study/outline"
import { intIn, oneOf, usePersistentState } from "@/lib/study/use-persistent-state"
import { useStudyRunner } from "@/lib/study/use-study-runner"
import { cn } from "@/lib/utils"

interface OutlineResult {
  outline: EssayOutline
  essayType: EssayType
  level: EssayLevel
  wordCount: number
}

const WORD_PRESETS = [500, 1000, 1500, 2500, 5000]

const PROMPT_EXAMPLES = [
  "Should schools ban phones during the school day?",
  "Compare how Orwell and Huxley imagine control in 1984 and Brave New World",
  "Explain the main causes of the 2008 financial crisis",
]

const FAQ_ITEMS = [
  {
    question: "Does this write my essay?",
    answer:
      "No. It gives you a plan: a thesis, the sections in order, the points each one should make, what evidence to look for and how many words to spend on each part. The writing, the research and the final argument are yours.",
  },
  {
    question: "Where does the evidence come from?",
    answer:
      "The outline tells you what kind of evidence to find, such as a study, a dataset or a passage from a text, but it never makes up statistics, quotes or citations. If you add notes or sources, it points to the ones that fit with \"From your notes\". Use the Citation Generator to reference what you find.",
  },
  {
    question: "What do the essay types change?",
    answer:
      "The structure. Argumentative and persuasive plans include a counterargument and rebuttal, compare plans go point by point across both subjects, narrative plans follow a story arc, and research plans add background, method and limitations.",
  },
  {
    question: "How are the word budgets worked out?",
    answer:
      "The introduction and conclusion get roughly 10% each and the rest is shared across the body by how much each section has to do. Budgets always add up to your target. If you edit them, use Rebalance to bring the total back to the target.",
  },
  {
    question: "Can I change the outline?",
    answer:
      "Yes. Click Edit outline to rewrite the title, thesis, headings, points, evidence and budgets, add or remove sections, then copy it or download it as a Word document. Your current outline stays in this tab if you reload.",
  },
  {
    question: "How many tokens does an outline cost?",
    answer:
      "20 text tokens for a prompt on its own. If you add notes, it costs 1 token per 6 characters of notes when that is more than 20. Failed runs are refunded.",
  },
]

const isOutlineResult = (v: unknown): boolean =>
  v === null ||
  (!!v &&
    typeof v === "object" &&
    typeof (v as OutlineResult).wordCount === "number" &&
    Array.isArray((v as OutlineResult).outline?.sections))

export default function EssayOutlinerPage() {
  const runner = useStudyRunner("/essay-outliner")
  const [prompt, setPrompt] = usePersistentState("study:outline:prompt", "")
  const [notes, setNotes] = usePersistentState("study:outline:notes", "")
  const [showNotes, setShowNotes] = useState(false)
  const [essayType, setEssayType] = usePersistentState<EssayType>("study:outline:type", "argumentative", { validate: oneOf(ESSAY_TYPES) })
  const [level, setLevel] = usePersistentState<EssayLevel>("study:outline:level", "undergraduate", { validate: oneOf(ESSAY_LEVELS) })
  const [wordCount, setWordCount] = usePersistentState<number>("study:outline:words", ESSAY_WORDS.default, { validate: intIn(0, 100_000) })
  const [result, setResult] = usePersistentState<OutlineResult | null>("study:outline:result", null, { validate: isOutlineResult })
  const [editing, setEditing] = useState(false)

  // An outline PlagiaAI made, opened with "Edit in Essay Outliner". Runs after
  // the stored result loads, so it replaces it.
  useEffect(() => {
    const fromChat = takeFromChat("outline")
    if (!fromChat) return
    setEssayType(fromChat.essayType)
    setLevel(fromChat.level)
    setWordCount(fromChat.wordCount)
    setResult({ outline: fromChat.outline, essayType: fromChat.essayType, level: fromChat.level, wordCount: fromChat.wordCount })
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const resultRef = useRef<HTMLDivElement>(null)

  useHandoff((t) => {
    setNotes(t)
    setShowNotes(true)
  })

  const notesOpen = showNotes || !!notes.trim()
  const cost = studyTokenCost("outline", notesOpen ? notes : "")

  const blockedReason = !prompt.trim()
    ? "Enter your essay prompt or topic to start."
    : prompt.length > STUDY_LIMITS.topicMax
      ? `Keep the prompt under ${STUDY_LIMITS.topicMax} characters. Put longer material in the notes.`
      : notes.length > STUDY_LIMITS.textMax
        ? `Notes are over the ${STUDY_LIMITS.textMax.toLocaleString()} character limit.`
        : !Number.isFinite(wordCount) || wordCount < ESSAY_WORDS.min || wordCount > ESSAY_WORDS.max
          ? `Set a length between ${ESSAY_WORDS.min} and ${ESSAY_WORDS.max.toLocaleString()} words.`
          : null

  const generate = async () => {
    if (blockedReason) return
    const options = { essayType, wordCount, level }
    const res = await runner.run({ tool: "outline", topic: prompt.trim(), text: notes.trim() || undefined, options })
    if (!res) return
    setResult({ outline: res.result, essayType, level, wordCount })
    setEditing(false)
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const markdown = result ? outlineToMarkdown(result.outline, { essayType: result.essayType, level: result.level }) : ""

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={ListTree}
        title="Essay Outliner"
        description="Turn an essay prompt into a clear plan: a thesis, sections with the points to make, evidence to look for and a word budget for each part."
        category="Study Tools"
        iconColor="text-fuchsia-500"
        iconBg="bg-fuchsia-500/10 border-fuchsia-500/20"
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

        {result ? (
          <div ref={resultRef} className="scroll-mt-24 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant={editing ? "default" : "outline"} size="sm" className="h-8" onClick={() => setEditing((e) => !e)}>
                {editing ? <Check className="mr-1 h-3.5 w-3.5" /> : <Pencil className="mr-1 h-3.5 w-3.5" />}
                {editing ? "Done editing" : "Edit outline"}
              </Button>
              <div className="flex flex-wrap items-center gap-1">
                <ResultActions
                  text={markdown}
                  markdown
                  fileName={fileSlug(result.outline.title, "essay-outline")}
                  docTitle={result.outline.title}
                  excludeTargets={["/essay-outliner", "/ai-humanizer", "/ai-detector", "/plagiarism-checker", "/paraphraser", "/summarizer"]}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setResult(null)
                    setEditing(false)
                  }}
                >
                  <Plus className="mr-1 h-3 w-3" />
                  New outline
                </Button>
              </div>
            </div>
            <OutlineDocument
              outline={result.outline}
              target={result.wordCount}
              editing={editing}
              meta={`${ESSAY_TYPE_LABELS[result.essayType]} essay · ${ESSAY_LEVEL_LABELS[result.level]}`}
              onChange={(outline) => setResult((r) => (r ? { ...r, outline } : r))}
            />
            <PlanNote />
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <div className="overflow-hidden rounded-xl border border-border bg-card focus-within:border-foreground/25">
                <div className="border-b border-border/70 px-3.5 py-2">
                  <label htmlFor="essay-prompt" className="text-xs font-medium text-muted-foreground">
                    Essay prompt or topic
                  </label>
                </div>
                <textarea
                  id="essay-prompt"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Paste the question you were set, or describe what you want to write about."
                  disabled={runner.running}
                  rows={4}
                  className="block min-h-[120px] w-full resize-y bg-transparent px-3.5 py-3 text-base leading-relaxed placeholder:text-muted-foreground/70 focus-visible:outline-none md:text-sm"
                />
                <div className="flex justify-end border-t border-border/70 px-3.5 py-1.5 text-[11px] text-muted-foreground">
                  <span className={cn("tabular-nums", prompt.length > STUDY_LIMITS.topicMax && "font-medium text-destructive")}>
                    {prompt.length} / {STUDY_LIMITS.topicMax}
                  </span>
                </div>
              </div>
              {!prompt.trim() ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted-foreground">Try:</span>
                  {PROMPT_EXAMPLES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPrompt(p)}
                      className="max-w-full truncate rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              ) : null}

              {notesOpen ? (
                <SourceText
                  id="essay-notes"
                  label="Your notes and sources"
                  optional
                  value={notes}
                  onChange={setNotes}
                  placeholder="Paste research notes, quotes you want to use, the marking criteria or reading. Or import a PDF, Word or text file."
                  maxLength={STUDY_LIMITS.textMax}
                  heightClass="min-h-[200px]"
                  footer="The plan will use these where they fit."
                  disabled={runner.running}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="flex w-full items-center justify-between rounded-xl border border-dashed border-border px-4 py-3 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
                >
                  <span>
                    Add notes or sources <span className="text-xs">(optional)</span>
                  </span>
                  <ChevronDown className="h-4 w-4" />
                </button>
              )}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <Segmented
                  label="Essay type"
                  value={essayType}
                  onChange={setEssayType}
                  size="sm"
                  options={[
                    { value: "argumentative", label: "Argumentative" },
                    { value: "expository", label: "Expository" },
                    { value: "compare", label: "Compare" },
                    { value: "persuasive", label: "Persuasive" },
                    { value: "narrative", label: "Narrative" },
                    { value: "research", label: "Research" },
                  ]}
                />
                <div className="space-y-2">
                  <label htmlFor="essay-words" className="text-xs font-medium text-muted-foreground">
                    Target length (words)
                  </label>
                  <Input
                    id="essay-words"
                    type="number"
                    inputMode="numeric"
                    min={ESSAY_WORDS.min}
                    max={ESSAY_WORDS.max}
                    step={100}
                    value={Number.isFinite(wordCount) && wordCount > 0 ? wordCount : ""}
                    onChange={(e) => setWordCount(parseInt(e.target.value, 10) || 0)}
                    className="h-9 font-mono tabular-nums"
                  />
                  <div className="flex flex-wrap gap-1">
                    {WORD_PRESETS.map((w) => (
                      <ToggleChip key={w} pressed={wordCount === w} onClick={() => setWordCount(w)}>
                        {w.toLocaleString()}
                      </ToggleChip>
                    ))}
                  </div>
                </div>
                <Segmented
                  label="Level"
                  value={level}
                  onChange={setLevel}
                  size="sm"
                  options={[
                    { value: "high-school", label: "High school" },
                    { value: "undergraduate", label: "Undergrad" },
                    { value: "postgraduate", label: "Postgrad" },
                  ]}
                />
              </div>
              <RunButton
                label="Plan my essay"
                runningLabel="Planning..."
                onRun={() => void generate()}
                running={runner.running}
                cost={cost}
                user={runner.user}
                remainingWords={runner.remainingWords}
                blockedReason={blockedReason}
              />
              <PlanNote />
            </aside>
          </div>
        )}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Paste the prompt", body: "Add the question you were set, plus any notes, sources or marking criteria." },
            { title: "Set the shape", body: "Choose the essay type, target length and level. The structure follows from them." },
            { title: "Edit and write", body: "Adjust the plan, download it as a Word file, then write the essay yourself." },
          ]}
        />
        <RelatedTools className="pt-2" title="Also useful for essays" slugs={["citation-generator", "grammar-checker", "concept-explainer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function PlanNote() {
  return (
    <p className="flex gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
      <Info className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>
        This plans your essay. It doesn&apos;t write it, and it never invents sources: the evidence list tells you what to look for.
      </span>
    </p>
  )
}
