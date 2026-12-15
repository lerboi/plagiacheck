"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, Copy, Download, FileText, Layers, Plus, Printer, Trash2 } from "lucide-react"

import { FAQ } from "@/components/FAQ"
import { Nav } from "@/components/nav"
import { FlashcardEditor } from "@/components/study/FlashcardEditor"
import { FlashcardStudy } from "@/components/study/FlashcardStudy"
import { RangeField, RunButton, SourceText, StudyNotices } from "@/components/study/StudyControls"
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
import { copyToClipboard, downloadText } from "@/lib/files/download"
import {
  DIFFICULTIES,
  FLASHCARD_COUNT,
  FLASHCARD_STYLES,
  STUDY_LIMITS,
  studyTokenCost,
  type Difficulty,
  type FlashcardStyle,
} from "@/lib/study/config"
import {
  MAX_SAVED_DECKS,
  deckToCsv,
  deckToPlainText,
  deckToTsv,
  deleteSavedDeck,
  fileSlug,
  listSavedDecks,
  newId,
  printDeck,
  saveDeck,
  toDeckCards,
  type DeckCard,
  type SavedDeck,
} from "@/lib/study/decks"
import { intIn, oneOf, timeAgo, usePersistentState } from "@/lib/study/use-persistent-state"
import { useStudyRunner } from "@/lib/study/use-study-runner"

type Source = "notes" | "topic"

const STYLE_HINTS: Record<FlashcardStyle, string> = {
  qa: "A question on the front, the answer on the back.",
  term: "A term on the front, its definition on the back.",
  cloze: "A sentence with one key word blanked out to fill in.",
}

const TOPIC_EXAMPLES = ["Cell organelles and their functions", "Causes of the First World War", "Supply and demand", "Newton's laws of motion"]

const FAQ_ITEMS = [
  {
    question: "What can I make flashcards from?",
    answer:
      "Paste your notes, a chapter or lecture slides, or import a .pdf, .docx or .txt file. Scanned PDFs are pictures with no text in them, so run those through Image to Text first. You can also enter just a topic.",
  },
  {
    question: "Do the cards stick to my notes?",
    answer:
      "Yes. When you give notes, every card is written from them and nothing is padded. If your notes only support 12 good cards, you get 12 even if you asked for 20. Decks made from a topic use general textbook knowledge, so check them against your course.",
  },
  {
    question: "How do I move a deck into Anki or Quizlet?",
    answer:
      "For Anki, choose Export, then Anki (.txt) and open the file with File > Import in Anki; it maps to the Front and Back fields. For Quizlet, choose Copy for Quizlet, create a set, click Import and paste. Quizlet reads it as tab between term and definition, new line between cards.",
  },
  {
    question: "How does study mode work?",
    answer:
      "Flip a card with a click or the Space bar, then sort it into I knew it or Still learning (or press K or L). Arrow keys move between cards. At the end of a round you can study just the cards you missed, as many rounds as you need.",
  },
  {
    question: "Where are my decks saved?",
    answer: `In this browser only, using local storage. The ${MAX_SAVED_DECKS} most recent decks are kept and your edits save automatically. They are not synced to your account, so export a copy if you switch devices or clear your browser data.`,
  },
  {
    question: "How many tokens does a deck cost?",
    answer:
      "At least 30 text tokens, or 1 token per 6 characters of notes when that is more (about 500 tokens for 3,000 characters). A deck from a topic costs 30. Studying, editing and exporting are free, and failed runs are refunded.",
  },
]

export default function FlashcardsPage() {
  const { toast } = useToast()
  const runner = useStudyRunner("/flashcards")
  const [source, setSource] = usePersistentState<Source>("study:flashcards:source", "notes", { validate: oneOf(["notes", "topic"]) })
  const [text, setText] = usePersistentState("study:flashcards:text", "")
  const [topic, setTopic] = usePersistentState("study:flashcards:topic", "")
  const [count, setCount] = usePersistentState<number>("study:flashcards:count", FLASHCARD_COUNT.default, {
    validate: intIn(FLASHCARD_COUNT.min, FLASHCARD_COUNT.max),
  })
  const [style, setStyle] = usePersistentState<FlashcardStyle>("study:flashcards:style", "qa", { validate: oneOf(FLASHCARD_STYLES) })
  const [difficulty, setDifficulty] = usePersistentState<Difficulty>("study:flashcards:difficulty", "medium", {
    validate: oneOf(DIFFICULTIES),
  })
  const [deck, setDeck] = useState<SavedDeck | null>(null)
  const [view, setView] = useState<"study" | "edit">("study")
  const [recent, setRecent] = useState<SavedDeck[]>([])
  const resultRef = useRef<HTMLDivElement>(null)

  useHandoff((t) => {
    setText(t)
    setSource("notes")
  })

  useEffect(() => {
    const saved = listSavedDecks()
    setRecent(saved)
    // PlagiaAI saves its deck, then links here with ?deck=<id>.
    const params = new URLSearchParams(window.location.search)
    const wanted = params.get("deck")
    if (!wanted) return
    params.delete("deck")
    const qs = params.toString()
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`)
    const found = saved.find((d) => d.id === wanted)
    if (found) {
      setDeck(found)
      setView("study")
    }
  }, [])

  // Save the open deck (and every edit) to this browser.
  useEffect(() => {
    if (!deck) return
    const t = setTimeout(() => {
      const next = saveDeck(deck)
      if (next) setRecent(next)
    }, 400)
    return () => clearTimeout(t)
  }, [deck])

  const sourceText = source === "notes" ? text : ""
  const cost = studyTokenCost("flashcards", sourceText)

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
        : topic.length > STUDY_LIMITS.topicMax
          ? `Keep the topic under ${STUDY_LIMITS.topicMax} characters.`
          : null

  const generate = async () => {
    if (blockedReason) return
    const options = { count, style, difficulty }
    const res = await runner.run(
      source === "notes" ? { tool: "flashcards", text, options } : { tool: "flashcards", topic: topic.trim(), options },
    )
    if (!res) return
    const now = Date.now()
    setDeck({ id: newId(), title: res.result.title, cards: toDeckCards(res.result.cards), createdAt: now, updatedAt: now })
    setView("study")
    if (res.result.cards.length < count) {
      toast({
        title: `Made ${res.result.cards.length} cards`,
        description:
          source === "notes"
            ? "Your notes supported fewer distinct cards than you asked for."
            : "You can add more cards yourself in Edit cards.",
      })
    }
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const updateDeck = (patch: Partial<Pick<SavedDeck, "title" | "cards">>) =>
    setDeck((d) => (d ? { ...d, ...patch, updatedAt: Date.now() } : d))

  const openDeck = (d: SavedDeck) => {
    setDeck(d)
    setView("study")
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  const removeDeck = (id: string) => {
    setRecent(deleteSavedDeck(id))
    if (deck?.id === id) setDeck(null)
  }

  const studyCards = useMemo(() => (deck?.cards ?? []).filter((c) => c.front.trim() && c.back.trim()), [deck?.cards])
  const studyKey = studyCards.map((c) => c.id).join(",")

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <ToolPageHeader
        icon={Layers}
        title="Flashcard Generator"
        description="Turn notes, slides or a chapter into flashcards. Study them here with flip cards and spaced rounds, or export to Anki and Quizlet."
        category="Study Tools"
        iconColor="text-lime-600"
        iconBg="bg-lime-500/10 border-lime-500/20"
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

        {deck ? (
          <div ref={resultRef} className="scroll-mt-24 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {deck.cards.length} card{deck.cards.length === 1 ? "" : "s"} · Saved in this browser
                </p>
                {view === "edit" ? (
                  <Input
                    value={deck.title}
                    onChange={(e) => updateDeck({ title: e.target.value })}
                    aria-label="Deck title"
                    className="mt-1 h-10 max-w-lg text-lg font-semibold"
                  />
                ) : (
                  <h2 className="mt-0.5 truncate text-xl font-semibold tracking-tight sm:text-2xl">{deck.title || "Untitled deck"}</h2>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  label="View"
                  hideLabel
                  size="sm"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "study", label: "Study" },
                    { value: "edit", label: "Edit cards" },
                  ]}
                />
                <ExportMenu title={deck.title || "Flashcards"} cards={studyCards} />
                <Button variant="ghost" size="sm" className="h-8" onClick={() => setDeck(null)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  New deck
                </Button>
              </div>
            </div>

            {view === "study" ? (
              <FlashcardStudy key={studyKey} cards={studyCards} onEdit={() => setView("edit")} />
            ) : (
              <FlashcardEditor cards={deck.cards} onChange={(cards: DeckCard[]) => updateDeck({ cards })} />
            )}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-3">
              <Segmented
                label="Make cards from"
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
                  id="flashcard-notes"
                  label="Your notes"
                  value={text}
                  onChange={setText}
                  placeholder="Paste lecture notes, a textbook section or slides. Or import a PDF, Word or text file."
                  maxLength={STUDY_LIMITS.textMax}
                  heightClass="min-h-[300px]"
                  footer="Cards are written only from this text."
                  disabled={runner.running}
                />
              ) : (
                <TopicBox value={topic} onChange={setTopic} disabled={runner.running} />
              )}
            </div>

            <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
              <div className="space-y-5 rounded-xl border border-border bg-card p-4">
                <RangeField
                  label="Number of cards"
                  value={count}
                  min={FLASHCARD_COUNT.min}
                  max={FLASHCARD_COUNT.max}
                  onChange={setCount}
                  disabled={runner.running}
                />
                <div className="space-y-1.5">
                  <Segmented
                    label="Card style"
                    value={style}
                    onChange={setStyle}
                    size="sm"
                    options={[
                      { value: "qa", label: "Q & A" },
                      { value: "term", label: "Term" },
                      { value: "cloze", label: "Fill the blank" },
                    ]}
                  />
                  <p className="text-[11px] text-muted-foreground">{STYLE_HINTS[style]}</p>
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
                label="Make flashcards"
                runningLabel="Writing cards..."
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

        {recent.length ? (
          <RecentDecks decks={recent} activeId={deck?.id} onOpen={openDeck} onDelete={removeDeck} />
        ) : null}

        <HowItWorks
          className="mt-10"
          steps={[
            { title: "Add your material", body: "Paste notes, import a PDF, Word or text file, or just enter a topic." },
            { title: "Pick the cards", body: "Choose how many, the card style and the difficulty. Edit anything you want to change." },
            { title: "Study or export", body: "Flip and sort cards, review the ones you missed, or export to Anki, Quizlet or paper." },
          ]}
        />
        <RelatedTools className="pt-2" title="Also useful for revision" slugs={["quiz-generator", "concept-explainer", "summarizer"]} />
      </section>

      <FAQ items={FAQ_ITEMS} />
    </div>
  )
}

function TopicBox({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <label htmlFor="flashcard-topic" className="text-xs font-medium text-muted-foreground">
        Topic
      </label>
      <Input
        id="flashcard-topic"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. The structure of the heart, A-level Biology"
        maxLength={STUDY_LIMITS.topicMax}
        disabled={disabled}
        className="h-11 text-base md:text-sm"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Try:</span>
        {TOPIC_EXAMPLES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            disabled={disabled}
            className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
          >
            {t}
          </button>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Topic decks use general textbook knowledge. For cards that match your course exactly, use your own notes.
      </p>
    </div>
  )
}

function ExportMenu({ title, cards }: { title: string; cards: DeckCard[] }) {
  const { toast } = useToast()
  const slug = fileSlug(title, "flashcards")
  const disabled = cards.length === 0

  const copy = async (text: string, what: string, description?: string) => {
    const ok = await copyToClipboard(text)
    toast(
      ok
        ? { title: `${what} copied`, description }
        : { title: "Copy failed", description: "Your browser blocked the clipboard.", variant: "destructive" },
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8" disabled={disabled}>
          <Download className="mr-1 h-3.5 w-3.5" />
          Export
          <ChevronDown className="ml-0.5 h-3 w-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{cards.length} cards</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => downloadText(deckToTsv(cards, { anki: true }), `${slug}-anki.txt`)}>
          <FileText className="mr-2 h-3.5 w-3.5" />
          Anki (.txt, tab-separated)
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            void copy(deckToTsv(cards), "Deck", "In Quizlet, create a set, choose Import and paste. Keep Tab and New line selected.")
          }
        >
          <Copy className="mr-2 h-3.5 w-3.5" />
          Copy for Quizlet
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => downloadText(deckToCsv(cards), `${slug}.csv`, "text/csv;charset=utf-8")}>
          <FileText className="mr-2 h-3.5 w-3.5" />
          Spreadsheet (.csv)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            if (!printDeck(title, cards)) {
              toast({ title: "Couldn't open the print view", description: "Allow pop-ups for this site and try again.", variant: "destructive" })
            }
          }}
        >
          <Printer className="mr-2 h-3.5 w-3.5" />
          Print cards
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void copy(deckToPlainText(title, cards), "Cards")}>
          <Copy className="mr-2 h-3.5 w-3.5" />
          Copy as text
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function RecentDecks({
  decks,
  activeId,
  onOpen,
  onDelete,
}: {
  decks: SavedDeck[]
  activeId?: string
  onOpen: (d: SavedDeck) => void
  onDelete: (id: string) => void
}) {
  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Recent decks</h2>
        <span className="text-[11px] text-muted-foreground">Saved in this browser</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {decks.map((d) => (
          <li
            key={d.id}
            className="group flex items-center gap-3 rounded-xl border border-border bg-card/40 px-3.5 py-2.5 transition-colors hover:border-foreground/20 hover:bg-card"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-500/10">
              <Layers className="h-4 w-4 text-lime-600 dark:text-lime-400" strokeWidth={1.75} />
            </span>
            <button
              type="button"
              onClick={() => onOpen(d)}
              className="min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block truncate text-sm font-medium group-hover:underline group-hover:decoration-border group-hover:underline-offset-4">
                {d.title || "Untitled deck"}
              </span>
              <span className="block text-xs text-muted-foreground">
                {d.cards.length} cards · {timeAgo(d.updatedAt)}
                {d.id === activeId ? " · open" : ""}
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={() => onDelete(d.id)}
              aria-label={`Delete ${d.title || "deck"}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
