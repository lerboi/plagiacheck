/**
 * Pass text from one tool to another ("Check this for plagiarism") without
 * putting it in the URL. The sending page stores it in sessionStorage and
 * navigates; the receiving page consumes it once on mount.
 */
const KEY = "plagiacheck:handoff"
const MAX_AGE_MS = 5 * 60 * 1000

interface Handoff {
  text: string
  to: string
  from?: string
  at: number
}

export function stageHandoff(to: string, text: string, from?: string): void {
  try {
    const payload: Handoff = { text, to, from, at: Date.now() }
    sessionStorage.setItem(KEY, JSON.stringify(payload))
  } catch {
    // Storage full or disabled; the target page simply opens empty.
  }
}

/** Read and clear text staged for `path`, if any. */
export function takeHandoff(path: string): { text: string; from?: string } | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Handoff
    if (data.to !== path || Date.now() - data.at > MAX_AGE_MS) return null
    sessionStorage.removeItem(KEY)
    return { text: data.text, from: data.from }
  } catch {
    return null
  }
}
