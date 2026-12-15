/**
 * Word-level diff for "what changed" views (paraphraser, humanizer, grammar).
 * LCS over word tokens, done paragraph by paragraph when the paragraph
 * counts line up, which keeps the table small for long essays.
 */

export type DiffOp = { type: "same" | "add" | "del"; text: string }

/** Words with their trailing whitespace attached, so joins stay exact. */
function tokenize(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? []
}

const MAX_CELLS = 4_000_000

function diffTokens(a: string[], b: string[]): DiffOp[] {
  const n = a.length
  const m = b.length
  if (!n) return b.length ? [{ type: "add", text: b.join("") }] : []
  if (!m) return [{ type: "del", text: a.join("") }]
  if (n * m > MAX_CELLS) return [{ type: "del", text: a.join("") }, { type: "add", text: b.join("") }]
  const key = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}']/gu, "")
  const ka = a.map(key)
  const kb = b.map(key)
  // dp[i][j] = LCS length of a[i:] and b[j:]
  const w = m + 1
  const dp = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = ka[i] === kb[j] && ka[i] !== "" ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1])
    }
  }
  const ops: DiffOp[] = []
  const push = (type: DiffOp["type"], text: string) => {
    const last = ops[ops.length - 1]
    if (last && last.type === type) last.text += text
    else ops.push({ type, text })
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (ka[i] === kb[j] && ka[i] !== "") {
      // Same word; if only punctuation/case changed, show the new form as an edit.
      if (a[i].trim() === b[j].trim()) push("same", b[j])
      else {
        push("del", a[i])
        push("add", b[j])
      }
      i++
      j++
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      push("del", a[i++])
    } else {
      push("add", b[j++])
    }
  }
  while (i < n) push("del", a[i++])
  while (j < m) push("add", b[j++])
  return ops
}

export function diffWords(before: string, after: string): DiffOp[] {
  const pa = before.split(/(\n\s*\n)/)
  const pb = after.split(/(\n\s*\n)/)
  if (pa.length === pb.length && pa.length > 1) {
    return pa.flatMap((p, idx) => (idx % 2 === 1 ? [{ type: "same" as const, text: pb[idx] }] : diffTokens(tokenize(p), tokenize(pb[idx]))))
  }
  return diffTokens(tokenize(before), tokenize(after))
}

/** Share of the original's words that were changed or removed, 0-100. */
export function changedPercent(before: string, after: string, ops = diffWords(before, after)): number {
  const total = tokenize(before).filter((t) => t.trim()).length
  if (!total) return 0
  const removed = ops.filter((o) => o.type === "del").reduce((n, o) => n + tokenize(o.text).filter((t) => t.trim()).length, 0)
  return Math.min(100, Math.round((removed / total) * 100))
}
