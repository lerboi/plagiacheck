/**
 * Open a study result that PlagiaAI made in the full tool page.
 *
 * The chat opens the tool in a new tab, so the result travels through
 * localStorage (sessionStorage is not shared with a new tab). The receiving
 * page takes it once, on mount, when its URL has ?from=chat, and the entry
 * is deleted as it is read. Flashcard decks don't need this: they are saved
 * as a normal recent deck and opened with ?deck=<id>.
 */
import type { EssayLevel, EssayOutline, EssayType, Quiz } from "./config"

const KEY = "plagiacheck:study:from-chat"
/** A stash older than this is stale (the user never opened the tab). */
const MAX_AGE_MS = 10 * 60 * 1000

export type ChatStudyPayload =
  | { tool: "quiz"; quiz: Quiz }
  | { tool: "outline"; outline: EssayOutline; essayType: EssayType; level: EssayLevel; wordCount: number }

type Stored = ChatStudyPayload & { at: number }

export function stashFromChat(payload: ChatStudyPayload): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...payload, at: Date.now() } satisfies Stored))
    return true
  } catch {
    return false
  }
}

/** Read and delete the stash for `tool`, when the page was opened from the chat. */
export function takeFromChat<T extends ChatStudyPayload["tool"]>(tool: T): Extract<ChatStudyPayload, { tool: T }> | null {
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get("from") !== "chat") return null
    params.delete("from")
    const qs = params.toString()
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`)

    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as Partial<Stored>
    if (stored.tool !== tool) return null
    window.localStorage.removeItem(KEY)
    if (typeof stored.at !== "number" || Date.now() - stored.at > MAX_AGE_MS) return null
    if (tool === "quiz" && !isQuiz((stored as { quiz?: unknown }).quiz)) return null
    if (tool === "outline" && !isOutline((stored as { outline?: unknown }).outline)) return null
    return stored as Extract<ChatStudyPayload, { tool: T }>
  } catch {
    return null
  }
}

function isQuiz(v: unknown): v is Quiz {
  if (!v || typeof v !== "object") return false
  const q = v as Quiz
  return (
    typeof q.title === "string" &&
    Array.isArray(q.questions) &&
    q.questions.length > 0 &&
    q.questions.every(
      (x) =>
        !!x &&
        typeof x.question === "string" &&
        ((x.type === "mcq" && Array.isArray(x.options) && typeof x.answer === "number") ||
          (x.type === "truefalse" && typeof x.answer === "boolean") ||
          (x.type === "short" && typeof x.answer === "string")),
    )
  )
}

function isOutline(v: unknown): v is EssayOutline {
  if (!v || typeof v !== "object") return false
  const o = v as EssayOutline
  return (
    typeof o.title === "string" &&
    typeof o.thesis === "string" &&
    Array.isArray(o.sections) &&
    o.sections.every((s) => !!s && typeof s.heading === "string" && Array.isArray(s.points) && Array.isArray(s.evidence))
  )
}
