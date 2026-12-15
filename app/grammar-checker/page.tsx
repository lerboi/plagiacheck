"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import { CheckCircle2, Download, Trash2, Undo2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { DiffView } from "@/components/tool-kit/DiffView"
import { ImportTextButton } from "@/components/tool-kit/ImportTextButton"
import { ResultActions } from "@/components/tool-kit/ResultActions"
import { Segmented } from "@/components/tool-kit/Segmented"
import { HowItWorks, RelatedTools } from "@/components/tool-kit/ToolExtras"
import { ToolPageHeader } from "@/components/tool-page-header"
import { Button } from "@/components/ui/button"
import { CATEGORY_STYLE, GrammarEditor, IssueCardBody, type GrammarEditorHandle } from "@/components/writing/GrammarEditor"
import { ToolNotice } from "@/components/writing/ToolNotice"
import { InputStats, Pane, RunButton, ShortcutHint } from "@/components/writing/ToolShell"
import { useDraft, useRunShortcut } from "@/components/writing/use-input-helpers"
import { useWritingTool } from "@/components/writing/use-writing-tool"
import { useHandoff } from "@/hooks/use-handoff"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { GRAMMAR_CATEGORIES, remapIssues, shiftIssue, writingScore, type GrammarIssue } from "@/lib/writing/grammar"
import { countWords, estimateTokens, MAX_INPUT_CHARS } from "@/lib/writing/text-stats"
import type { EnglishVariant, GrammarResult, WritingGoal } from "@/lib/writing/types"

const PATH = "/grammar-checker"

const GOALS: { value: WritingGoal; label: string; hint: string }[] = [
  { value: "general", label: "General", hint: "Flag what most careful readers would notice" },
  { value: "academic", label: "Academic", hint: "Also flags contractions, informal and vague wording" },
  { value: "business", label: "Business", hint: "Concise, direct and polite" },
  { value: "casual", label: "Casual", hint: "Only clear mistakes; informal style is fine" },
]

const FAQ_ITEMS = [
  {
    question: "What does it check?",
    answer:
      "Grammar, spelling and punctuation, plus optional style and clarity suggestions. Each issue is underlined in your text in its own colour, with a short explanation and a suggested fix.",
  },
  {
    question: "How do I accept or ignore a suggestion?",
    answer:
      "Click or tap an underlined word, or move the cursor onto it, to open the suggestion, then choose Accept or Ignore. You can also work through the list beside the editor. Accept all applies every remaining suggestion to your current text, including any edits you've made since the check. Undo reverses the last accept or ignore.",
  },
  {
    question: "Can I keep editing after the check?",
    answer:
      "Yes. The editor stays editable and the underlines move with your text. If you change the words a suggestion points at, that suggestion is dropped rather than applied to the wrong place. Run the check again to review new text.",
  },
  {
    question: "What do the English and goal settings change?",
    answer:
      "US or UK English sets spelling and punctuation conventions, such as color or colour. The goal adjusts what's worth flagging: Academic also points out contractions and informal wording, Business favours concise sentences, and Casual only flags clear mistakes.",
  },
  {
    question: "What is the score?",
    answer:
      "It starts at 100 and goes down for each open issue, weighted by severity and scaled by the length of your text. Accepting or ignoring suggestions updates it. It's a quick progress gauge, not a grade.",
  },
  {
    question: "How much does a check cost, and is there a limit?",
    answer:
      "One text token per 6 characters, up to 50,000 characters per check. Accepting, ignoring and editing are free. If a check fails, the tokens are refunded automatically.",
  },
]

type IssueStatus = "open" | "accepted" | "ignored" | "stale"
type TrackedIssue = GrammarIssue & { status: IssueStatus }

interface Doc {
  text: string
  issues: TrackedIssue[]
}

interface Checked {
  /** The text exactly as it was checked. */
  text: string
  variant: EnglishVariant
  goal: WritingGoal
  style: boolean
  initialScore: number
}

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end

export default function GrammarCheckerPage() {
  const { toast } = useToast()
  const { user, remaining, failure, clearFailure, call } = useWritingTool()
  const [doc, setDoc] = useState<Doc>({ text: "", issues: [] })
  const [checked, setChecked] = useState<Checked | null>(null)
  const [undo, setUndo] = useState<Doc[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [variant, setVariant] = useState<EnglishVariant>("us")
  const [goal, setGoal] = useState<WritingGoal>("general")
  const [style, setStyle] = useState(true)
  const [running, setRunning] = useState(false)
  const [view, setView] = useState<"edit" | "changes">("edit")
  const editorRef = useRef<GrammarEditorHandle>(null)

  /** New text from outside (import, hand-off, draft, clear): previous results no longer apply. */
  const replaceText = useCallback((text: string) => {
    setDoc({ text, issues: [] })
    setChecked(null)
    setUndo([])
    setActiveId(null)
    setView("edit")
  }, [])

  useDraft("grammar-checker", doc.text, replaceText)
  useHandoff(replaceText)

  const text = doc.text
  const latestText = useRef(text)
  latestText.current = text
  const open = useMemo(() => doc.issues.filter((i) => i.status === "open").sort((a, b) => a.start - b.start), [doc.issues])
  const counts = useMemo(() => {
    const c = { accepted: 0, ignored: 0, stale: 0 }
    for (const i of doc.issues) if (i.status !== "open") c[i.status]++
    return c
  }, [doc.issues])
  const words = countWords(text)
  const score = writingScore(words, open)
  const cost = estimateTokens(text)
  const tooLong = text.length > MAX_INPUT_CHARS
  const canRun = !!text.trim() && !tooLong && !running

  const run = async () => {
    if (!canRun) return
    const source = text
    setRunning(true)
    setActiveId(null)
    const res = await call<GrammarResult>("grammar", source, { variant, goal, style })
    setRunning(false)
    if (!res.ok) return
    const r = res.data.result
    // Only apply results to the exact text that was checked.
    if (latestText.current !== source) {
      toast({ title: "Text changed during the check", description: "Run the check again to see suggestions for the new text." })
      return
    }
    setDoc({ text: source, issues: r.issues.map((i) => ({ ...i, status: "open" as const })) })
    setChecked({ text: source, variant: r.variant, goal: r.goal, style: r.style, initialScore: r.score })
    setUndo([])
    setView("edit")
    if (!r.issues.length) toast({ title: "No issues found", description: "Nothing to fix in this text.", variant: "success" })
  }

  useRunShortcut(() => void run())

  const onEdit = (next: string) => {
    setDoc((d) => {
      const openIssues = d.issues.filter((i) => i.status === "open")
      if (!openIssues.length) return { ...d, text: next }
      const { kept, stale } = remapIssues(d.text, next, openIssues)
      const keptById = new Map(kept.map((i) => [i.id, i]))
      const staleIds = new Set(stale.map((i) => i.id))
      return {
        text: next,
        issues: d.issues.map((i) => keptById.get(i.id) ?? (staleIds.has(i.id) ? { ...i, status: "stale" as const } : i)),
      }
    })
  }

  const snapshot = () => setUndo((u) => [...u.slice(-29), doc])

  const accept = (id: string) => {
    const issue = doc.issues.find((i) => i.id === id && i.status === "open")
    if (!issue) return
    if (doc.text.slice(issue.start, issue.end) !== issue.original) {
      setDoc({ ...doc, issues: doc.issues.map((i) => (i.id === id ? { ...i, status: "stale" } : i)) })
      return
    }
    snapshot()
    const delta = issue.replacement.length - issue.original.length
    setDoc({
      text: doc.text.slice(0, issue.start) + issue.replacement + doc.text.slice(issue.end),
      issues: doc.issues.map((i) => {
        if (i.id === id) return { ...i, status: "accepted" }
        if (i.status !== "open") return i
        if (i.start >= issue.end) return shiftIssue(i, delta)
        if (overlaps(i, issue)) return { ...i, status: "stale" }
        return i
      }),
    })
  }

  const ignore = (id: string) => {
    snapshot()
    setDoc({ ...doc, issues: doc.issues.map((i) => (i.id === id && i.status === "open" ? { ...i, status: "ignored" } : i)) })
  }

  const acceptAll = () => {
    if (!open.length) return
    snapshot()
    let next = doc.text
    let floor = Infinity
    const status = new Map<string, IssueStatus>()
    for (const issue of [...open].sort((a, b) => b.start - a.start)) {
      if (issue.end > floor || next.slice(issue.start, issue.end) !== issue.original) {
        status.set(issue.id, "stale")
        continue
      }
      next = next.slice(0, issue.start) + issue.replacement + next.slice(issue.end)
      floor = issue.start
      status.set(issue.id, "accepted")
    }
    setDoc({ text: next, issues: doc.issues.map((i) => (status.has(i.id) ? { ...i, status: status.get(i.id)! } : i)) })
    setActiveId(null)
    toast({ title: `Applied ${[...status.values()].filter((s) => s === "accepted").length} fixes`, description: "Use Undo to reverse." })
  }

  const undoLast = () => {
    const prev = undo[undo.length - 1]
    if (!prev) return
    setUndo(undo.slice(0, -1))
    setDoc(prev)
    setActiveId(null)
  }

  const downloadReport = async () => {
    if (!checked) return
    const { generateGrammarReport } = await import("@/lib/pdf-generator")
    const opened = generateGrammarReport({
      originalText: checked.text,
      correctedText: doc.text,
      issues: doc.issues
        .filter((i) => i.status !== "stale")
        .map((i) => ({ type: i.severity, text: i.original, replacement: i.replacement, message: i.message })),
      date: new Date(),
    })
    if (!opened) toast({ title: "Popup blocked", description: "Allow popups for this site to save the PDF report.", variant: "destructive" })
  }

  const byCategory = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of open) m.set(i.category, (m.get(i.category) ?? 0) + 1)
    return m
  }, [open])

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={CheckCircle2}
        title="Grammar Checker"
        description="Find grammar, spelling and punctuation mistakes, with optional style tips. Every issue is underlined in your text and fixed with one click."
        category="Writing Tools"
        iconColor="text-emerald-500"
        iconBg="bg-emerald-500/10 border-emerald-500/20"
        categoryColor="text-emerald-600 dark:text-emerald-400"
      />

      <section className="container mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4 rounded-xl border border-border bg-card p-4">
          <Segmented
            label="English"
            value={variant}
            onChange={setVariant}
            size="sm"
            options={[
              { value: "us", label: "US", hint: "American spelling: color, organize" },
              { value: "uk", label: "UK", hint: "British spelling: colour, organise" },
            ]}
          />
          <div className="space-y-1">
            <Segmented label="Goal" value={goal} onChange={setGoal} options={GOALS} size="sm" />
            <p className="text-[11px] text-muted-foreground">{GOALS.find((g) => g.value === goal)?.hint}.</p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">Suggestions</div>
            <label className="flex h-[30px] cursor-pointer items-center gap-2 text-[13px]">
              <button
                type="button"
                role="switch"
                aria-checked={style}
                onClick={() => setStyle(!style)}
                className={cn(
                  "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  style ? "border-transparent bg-foreground" : "border-border bg-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-block h-3.5 w-3.5 rounded-full bg-background shadow transition-transform",
                    style ? "translate-x-[18px]" : "translate-x-[3px]",
                  )}
                />
              </button>
              Style and clarity
            </label>
          </div>
        </div>

        <ToolNotice failure={failure} path={PATH} onRetry={() => void run()} onDismiss={clearFailure} />

        {checked ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-semibold tabular-nums">{score}</span>
              <span className="text-xs text-muted-foreground">/ 100</span>
              {score !== checked.initialScore ? (
                <span className="text-xs text-muted-foreground">(was {checked.initialScore})</span>
              ) : null}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm" aria-live="polite">
                {open.length ? (
                  <>
                    <span className="font-medium">{open.length}</span> open issue{open.length === 1 ? "" : "s"}
                  </>
                ) : (
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">No open issues</span>
                )}
                <span className="text-muted-foreground">
                  {counts.accepted ? ` · ${counts.accepted} fixed` : ""}
                  {counts.ignored ? ` · ${counts.ignored} ignored` : ""}
                  {counts.stale ? ` · ${counts.stale} dropped after your edits` : ""}
                </span>
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {GRAMMAR_CATEGORIES.map((c) => (
                  <span key={c} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className={cn("h-1.5 w-1.5 rounded-full", CATEGORY_STYLE[c].dot)} aria-hidden="true" />
                    {CATEGORY_STYLE[c].label}
                    <span className="tabular-nums text-foreground">{byCategory.get(c) ?? 0}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" className="h-8 text-xs" onClick={acceptAll} disabled={!open.length}>
                Accept all ({open.length})
              </Button>
              <Button size="sm" variant="outline" className="h-8 text-xs" onClick={undoLast} disabled={!undo.length}>
                <Undo2 className="mr-1 h-3.5 w-3.5" />
                Undo
              </Button>
              <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => void downloadReport()}>
                <Download className="mr-1 h-3.5 w-3.5" />
                PDF report
              </Button>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Pane
            className="focus-within:border-foreground/25"
            title={
              checked ? (
                <span className="flex flex-wrap items-center gap-x-1.5">
                  <label htmlFor="grammar-input">Your text</label>
                  <span className="font-normal text-muted-foreground">
                    · {checked.variant.toUpperCase()} English, {GOALS.find((g) => g.value === checked.goal)?.label.toLowerCase()}
                  </span>
                </span>
              ) : (
                <label htmlFor="grammar-input">Your text</label>
              )
            }
            actions={
              <>
                {checked ? (
                  <Segmented
                    label="View"
                    hideLabel
                    size="sm"
                    value={view}
                    onChange={setView}
                    options={[
                      { value: "edit", label: "Editor" },
                      { value: "changes", label: "Changes" },
                    ]}
                  />
                ) : null}
                <ImportTextButton onText={(t) => replaceText(t)} disabled={running} />
                {text ? (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => replaceText("")} disabled={running}>
                    <Trash2 className="mr-1 h-3 w-3" />
                    Clear
                  </Button>
                ) : null}
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2">
                <InputStats text={text} cost={cost} remaining={user ? remaining : null} />
                <div className="flex items-center gap-2">
                  {checked ? <ResultActions text={text} fileName="checked-text" docTitle="Checked text" excludeTargets={[PATH]} /> : null}
                  <ShortcutHint />
                  <RunButton
                    label={checked ? "Check again" : "Check text"}
                    runningLabel="Checking..."
                    running={running}
                    disabled={!canRun}
                    onClick={() => void run()}
                  />
                </div>
              </div>
            }
          >
            {view === "changes" && checked ? (
              <div className="max-h-[600px] min-h-[340px] overflow-y-auto px-3 py-3">
                {checked.text === text ? (
                  <p className="text-sm text-muted-foreground">No changes yet. Accept a suggestion or edit the text to see it here.</p>
                ) : (
                  <DiffView before={checked.text} after={text} className="text-base md:text-[15px]" />
                )}
              </div>
            ) : (
              <GrammarEditor
                ref={editorRef}
                id="grammar-input"
                value={text}
                onChange={onEdit}
                issues={open}
                activeId={activeId}
                onActivate={setActiveId}
                onAccept={accept}
                onIgnore={ignore}
                readOnly={running}
                describedBy="grammar-help"
                placeholder="Type or paste your text, then check it. Underlined words open a suggestion when you click them."
              />
            )}
          </Pane>

          <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start" aria-label="Issues">
            <p id="grammar-help" className="text-xs text-muted-foreground">
              {checked
                ? "Click an underline or an item below to review it."
                : "Choose your settings, then check the text. Suggestions appear here and in the editor."}
            </p>
            {checked && open.length ? (
              <ul className="max-h-[560px] space-y-2 overflow-y-auto pr-0.5">
                {open.map((issue) => (
                  <li
                    key={issue.id}
                    className={cn(
                      "rounded-xl border bg-card p-3 transition-colors",
                      issue.id === activeId ? "border-foreground/30" : "border-border",
                    )}
                  >
                    <button
                      type="button"
                      className="mb-1 w-full truncate text-left text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => {
                        setView("edit")
                        setActiveId(issue.id)
                        requestAnimationFrame(() => editorRef.current?.focusAt(issue.start))
                      }}
                    >
                      Show in text: &ldquo;{text.slice(Math.max(0, issue.start - 24), issue.end + 24).trim()}&rdquo;
                    </button>
                    <IssueCardBody issue={issue} compact onAccept={() => accept(issue.id)} onIgnore={() => ignore(issue.id)} />
                  </li>
                ))}
              </ul>
            ) : checked ? (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {doc.issues.length ? "All suggestions reviewed." : "No issues found."}
              </div>
            ) : null}
          </aside>
        </div>

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your text", body: "Type, paste or import a .docx, .pdf or .txt file. Pick US or UK English and your goal." },
            { title: "Review the underlines", body: "Each colour is a kind of issue. Open one to see why it was flagged and the suggested fix." },
            { title: "Accept what helps", body: "Accept or ignore one at a time, or all at once. Keep editing; underlines follow your text." },
          ]}
        />
        <RelatedTools className="pt-2" slugs={["paraphraser", "word-counter", "citation-generator"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}
