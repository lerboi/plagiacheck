/**
 * Flashcard decks on the client: ids, saving recent decks in localStorage
 * (this browser only) and export formats for Anki, Quizlet, CSV and print.
 */
import type { Flashcard } from "./config"

export interface DeckCard extends Flashcard {
  id: string
}

export interface SavedDeck {
  id: string
  title: string
  cards: DeckCard[]
  createdAt: number
  updatedAt: number
}

const STORAGE_KEY = "plagiacheck:study:decks"
export const MAX_SAVED_DECKS = 20

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export function toDeckCards(cards: Flashcard[]): DeckCard[] {
  return cards.map((c) => ({ ...c, id: newId() }))
}

function isDeck(v: unknown): v is SavedDeck {
  if (!v || typeof v !== "object") return false
  const d = v as Record<string, unknown>
  return (
    typeof d.id === "string" &&
    typeof d.title === "string" &&
    typeof d.updatedAt === "number" &&
    Array.isArray(d.cards) &&
    d.cards.every(
      (c) =>
        !!c &&
        typeof c === "object" &&
        typeof (c as DeckCard).id === "string" &&
        typeof (c as DeckCard).front === "string" &&
        typeof (c as DeckCard).back === "string",
    )
  )
}

export function listSavedDecks(): SavedDeck[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isDeck).sort((a, b) => b.updatedAt - a.updatedAt) : []
  } catch {
    return []
  }
}

function writeDecks(decks: SavedDeck[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(decks))
    return true
  } catch {
    return false
  }
}

/** Insert or update a deck; keeps the most recent MAX_SAVED_DECKS. Returns the new list, or null if storage failed. */
export function saveDeck(deck: SavedDeck): SavedDeck[] | null {
  const rest = listSavedDecks().filter((d) => d.id !== deck.id)
  const next = [deck, ...rest].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SAVED_DECKS)
  return writeDecks(next) ? next : null
}

export function deleteSavedDeck(id: string): SavedDeck[] {
  const next = listSavedDecks().filter((d) => d.id !== id)
  writeDecks(next)
  return next
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/** Tabs and line breaks would split a field; flatten them. */
const flat = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim()

/**
 * Tab-separated front/back, one card per line. Quizlet's import box and
 * Anki's text importer both read this. The Anki version adds header lines
 * so Anki picks the tab separator and plain-text mode automatically.
 */
export function deckToTsv(cards: Flashcard[], { anki = false }: { anki?: boolean } = {}): string {
  const lines = cards.filter((c) => c.front.trim() || c.back.trim()).map((c) => `${flat(c.front)}\t${flat(c.back)}`)
  return (anki ? "#separator:tab\n#html:false\n" : "") + lines.join("\n") + "\n"
}

const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`

export function deckToCsv(cards: Flashcard[]): string {
  const rows = [["Front", "Back", "Hint"], ...cards.map((c) => [c.front, c.back, c.hint ?? ""])]
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n"
}

export function deckToPlainText(title: string, cards: Flashcard[]): string {
  return (
    `${title}\n\n` +
    cards
      .map((c, i) => `${i + 1}. ${c.front}\n   ${c.back}${c.hint ? `\n   Hint: ${c.hint}` : ""}`)
      .join("\n\n") +
    "\n"
  )
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** A self-contained print page: one row per card, front | back, with cut lines. */
export function deckPrintHtml(title: string, cards: Flashcard[]): string {
  const rows = cards
    .map(
      (c, i) => `<tr>
  <td class="n">${i + 1}</td>
  <td>${escapeHtml(c.front)}${c.hint ? `<div class="hint">Hint: ${escapeHtml(c.hint)}</div>` : ""}</td>
  <td>${escapeHtml(c.back)}</td>
</tr>`,
    )
    .join("\n")
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  *{box-sizing:border-box}
  body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#111;margin:32px}
  h1{font-size:20px;margin:0 0 4px} p.meta{color:#666;margin:0 0 20px;font-size:12px}
  table{width:100%;border-collapse:collapse}
  th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#666;padding:6px 10px;border-bottom:1px solid #999}
  td{vertical-align:top;padding:14px 10px;border-bottom:1px dashed #bbb;width:46%}
  td.n{width:8%;color:#888;font-variant-numeric:tabular-nums}
  td+td+td{border-left:1px dashed #bbb}
  tr{break-inside:avoid}
  .hint{margin-top:6px;color:#666;font-size:12px}
  @media print{body{margin:0}}
</style></head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${cards.length} card${cards.length === 1 ? "" : "s"}. Fold or cut along the dashed lines.</p>
<table><thead><tr><th></th><th>Front</th><th>Back</th></tr></thead><tbody>
${rows}
</tbody></table>
</body></html>`
}

/** Open the print page in a new tab and show the print dialog. Returns false if pop-ups are blocked. */
export function printDeck(title: string, cards: Flashcard[]): boolean {
  const w = window.open("", "_blank")
  if (!w) return false
  w.document.open()
  w.document.write(deckPrintHtml(title, cards))
  w.document.close()
  w.focus()
  // Let layout settle before opening the dialog.
  setTimeout(() => w.print(), 250)
  return true
}

/** File-name-safe slug from a title. */
export function fileSlug(title: string, fallback = "study"): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return slug || fallback
}
