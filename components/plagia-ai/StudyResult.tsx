"use client"

import { ArrowUpRight } from "lucide-react"
import type { PlagiaAiToolName } from "@/lib/plagia-ai/types"
import {
  EXPLAIN_LEVELS,
  ESSAY_LEVELS,
  ESSAY_TYPES,
  type EssayLevel,
  type EssayOutline,
  type EssayType,
  type ExplainLevel,
  type Explanation,
  type Flashcard,
  type Quiz,
} from "@/lib/study/config"
import { newId, saveDeck, toDeckCards } from "@/lib/study/decks"
import { explanationToMarkdown } from "@/lib/study/explain"
import { outlineToMarkdown, outlineWordTotal } from "@/lib/study/outline"
import { quizToMarkdown } from "@/lib/study/quiz"
import { stashFromChat } from "@/lib/study/open-from-chat"

const STUDY_TOOL_NAMES = new Set<PlagiaAiToolName>(["make_flashcards", "make_quiz", "outline_essay", "explain_concept"])

export function isStudyTool(name: PlagiaAiToolName): boolean {
  return STUDY_TOOL_NAMES.has(name)
}

interface StudyPayload {
  result?: unknown
  options?: Record<string, unknown>
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/**
 * Markdown for a study result shown inside a chat tool card. Built with the
 * same exporters the tool pages use. Returns null when the stored result
 * doesn't have the expected shape (an old or truncated conversation).
 */
export function studyResultMarkdown(name: PlagiaAiToolName, payload: unknown): string | null {
  const p = (payload ?? {}) as StudyPayload
  const data = p.result as Record<string, unknown> | undefined
  if (!data || typeof data !== "object") return null
  try {
    switch (name) {
      case "make_flashcards": {
        const cards = Array.isArray(data.cards) ? (data.cards as Flashcard[]) : []
        if (!cards.length) return null
        const lines = [`**${String(data.title || "Flashcards")}** · ${cards.length} cards`, ""]
        cards.forEach((c, i) => {
          lines.push(`${i + 1}. **${c.front}**`, `   ${c.back}`)
        })
        return lines.join("\n")
      }
      case "make_quiz":
        return Array.isArray((data as unknown as Quiz).questions) ? quizToMarkdown(data as unknown as Quiz) : null
      case "outline_essay":
        return Array.isArray((data as unknown as EssayOutline).sections)
          ? outlineToMarkdown(data as unknown as EssayOutline, {
              essayType: pick(p.options?.essayType, ESSAY_TYPES, "argumentative"),
              level: pick(p.options?.level, ESSAY_LEVELS, "undergraduate"),
            })
          : null
      case "explain_concept": {
        const e = data as unknown as Explanation
        if (typeof e.explanation !== "string") return null
        return explanationToMarkdown(
          {
            ...e,
            keyTerms: Array.isArray(e.keyTerms) ? e.keyTerms : [],
            misconceptions: Array.isArray(e.misconceptions) ? e.misconceptions : [],
            checkQuestions: Array.isArray(e.checkQuestions) ? e.checkQuestions : [],
          },
          pick<ExplainLevel>(p.options?.level, EXPLAIN_LEVELS, "student"),
        )
      }
      default:
        return null
    }
  } catch {
    return null
  }
}

/** "Study these cards" / "Take the quiz" / "Open in Essay Outliner": opens the full tool in a new tab. */
export function StudyOpenLink({ name, payload }: { name: PlagiaAiToolName; payload: unknown }) {
  const p = (payload ?? {}) as StudyPayload
  const data = p.result as Record<string, unknown> | undefined
  if (!data || typeof data !== "object") return null

  let label: string
  let prepare: () => string | null

  switch (name) {
    case "make_flashcards": {
      const cards = Array.isArray(data.cards) ? (data.cards as Flashcard[]) : []
      if (!cards.length) return null
      label = `Study the ${cards.length} cards`
      prepare = () => {
        const now = Date.now()
        const id = newId()
        const saved = saveDeck({ id, title: String(data.title || "Flashcards"), cards: toDeckCards(cards), createdAt: now, updatedAt: now })
        return saved ? `/flashcards?deck=${encodeURIComponent(id)}` : "/flashcards"
      }
      break
    }
    case "make_quiz": {
      const quiz = data as unknown as Quiz
      if (!Array.isArray(quiz.questions) || !quiz.questions.length) return null
      label = "Take the quiz"
      prepare = () => (stashFromChat({ tool: "quiz", quiz }) ? "/quiz-generator?from=chat" : "/quiz-generator")
      break
    }
    case "outline_essay": {
      const outline = data as unknown as EssayOutline
      if (!Array.isArray(outline.sections)) return null
      label = "Edit in Essay Outliner"
      prepare = () =>
        stashFromChat({
          tool: "outline",
          outline,
          essayType: pick<EssayType>(p.options?.essayType, ESSAY_TYPES, "argumentative"),
          level: pick<EssayLevel>(p.options?.level, ESSAY_LEVELS, "undergraduate"),
          wordCount: typeof p.options?.wordCount === "number" ? p.options.wordCount : outlineWordTotal(outline),
        })
          ? "/essay-outliner?from=chat"
          : "/essay-outliner"
      break
    }
    default:
      return null
  }

  return (
    <a
      href={name === "make_flashcards" ? "/flashcards" : name === "make_quiz" ? "/quiz-generator" : "/essay-outliner"}
      target="_blank"
      rel="noopener"
      onClick={(e) => {
        e.preventDefault()
        const href = prepare()
        if (href) window.open(href, "_blank", "noopener")
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-violet-500/40 hover:text-violet-600 dark:hover:text-violet-400"
    >
      {label}
      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
    </a>
  )
}
