"use client"

import { useRef } from "react"
import { Plus, Trash2 } from "lucide-react"

import { AutoTextarea } from "@/components/study/StudyControls"
import { Button } from "@/components/ui/button"
import { newId, type DeckCard } from "@/lib/study/decks"

/** Editable list of cards: change front, back and hint, delete, or add new cards. */
export function FlashcardEditor({ cards, onChange }: { cards: DeckCard[]; onChange: (cards: DeckCard[]) => void }) {
  const listRef = useRef<HTMLOListElement>(null)

  const update = (id: string, patch: Partial<DeckCard>) =>
    onChange(cards.map((c) => (c.id === id ? { ...c, ...patch } : c)))

  const remove = (id: string) => onChange(cards.filter((c) => c.id !== id))

  const add = () => {
    const card: DeckCard = { id: newId(), front: "", back: "" }
    onChange([...cards, card])
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector<HTMLTextAreaElement>(`[data-card="${card.id}"] textarea`)
      el?.focus()
      el?.scrollIntoView({ block: "center", behavior: "smooth" })
    })
  }

  return (
    <div className="space-y-3">
      <ol ref={listRef} className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {cards.map((c, i) => (
          <li key={c.id} data-card={c.id} className="grid gap-2 px-3 py-3 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_36px] sm:items-start sm:gap-3">
            <div className="flex items-center justify-between sm:block">
              <span className="font-mono text-xs tabular-nums text-muted-foreground sm:pt-1.5">{i + 1}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive sm:hidden"
                onClick={() => remove(c.id)}
                aria-label={`Delete card ${i + 1}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="space-y-1">
              <span className="px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Front</span>
              <AutoTextarea
                value={c.front}
                onChange={(e) => update(c.id, { front: e.target.value })}
                aria-label={`Card ${i + 1} front`}
                placeholder="Question or term"
                className="font-medium"
              />
              <input
                value={c.hint ?? ""}
                onChange={(e) => update(c.id, { hint: e.target.value || undefined })}
                aria-label={`Card ${i + 1} hint`}
                placeholder="Hint (optional)"
                className="block w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xs text-muted-foreground transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-ring focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <span className="px-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Back</span>
              <AutoTextarea
                value={c.back}
                onChange={(e) => update(c.id, { back: e.target.value })}
                aria-label={`Card ${i + 1} back`}
                placeholder="Answer"
              />
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="hidden h-8 w-8 text-muted-foreground hover:text-destructive sm:inline-flex"
              onClick={() => remove(c.id)}
              aria-label={`Delete card ${i + 1}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
        {!cards.length ? <li className="px-4 py-8 text-center text-sm text-muted-foreground">No cards yet.</li> : null}
      </ol>
      <Button variant="outline" size="sm" className="h-9" onClick={add}>
        <Plus className="mr-1.5 h-3.5 w-3.5" />
        Add card
      </Button>
    </div>
  )
}
