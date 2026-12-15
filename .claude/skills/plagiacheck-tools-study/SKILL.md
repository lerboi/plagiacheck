---
name: plagiacheck-tools-study
description: How Plagiacheck's six Study tools work. The four AI tools (/flashcards, /quiz-generator, /essay-outliner, /concept-explainer) share one route, POST /api/study-tools, with prompts, JSON schemas and zod validators in lib/study/ and UI in components/study/. /citation-generator is free (formatting engine in lib/citations/, metadata lookup at /api/citation-lookup for DOI, ISBN and URL, UI in components/citations/). /gpa-calculator is free and browser-only (components/gpa/). Use when the user asks about flashcards, Anki or Quizlet export, quizzes, essay outlines or word budgets, concept explanations, citations (APA, MLA, Chicago, Harvard, IEEE), DOI/ISBN lookup, bibliographies, GPA or final-grade maths, study-tool token costs, or wants to change any of these.
---

# Study Tools

Six tools in the `study` catalog category. Four spend text tokens through one route; the citation generator and GPA calculator are free.

| Tool | Route | Cost | History tool |
|------|-------|------|--------------|
| `/flashcards` | `/api/study-tools` `tool: "flashcards"` | max(30, ceil(chars/6)) | `flashcards` |
| `/quiz-generator` | `/api/study-tools` `tool: "quiz"` | max(30, ceil(chars/6)) | `quiz` |
| `/essay-outliner` | `/api/study-tools` `tool: "outline"` | max(20, ceil(chars/6)) | `essay-outline` |
| `/concept-explainer` | `/api/study-tools` `tool: "explain"` | max(20, ceil(chars/6)) | `explain` |
| `/citation-generator` | `/api/citation-lookup` (lookup only) | free, no sign-in | not logged |
| `/gpa-calculator` | none | free, browser only | not logged |

## In PlagiaAI chat

The four AI tools are `runsInChat` (PlagiaAI runs 16 tools in total). Citation generator and GPA calculator are free tools the chat only links to.

| Chat tool | Args (`lib/plagia-ai/tools.ts`) | Route `tool` |
|-----------|---------------------------------|--------------|
| `make_flashcards` | `notes?`, `topic?`, `count` 5-40, `style` qa / term / cloze, `difficulty` | `flashcards` |
| `make_quiz` | `notes?`, `topic?`, `count` 3-25, `types[]` mcq / truefalse / short, `difficulty` | `quiz` |
| `outline_essay` | `prompt` (required), `notes?`, `essay_type`, `word_count` 300-10,000, `level` | `outline` |
| `explain_concept` | `concept`, `level` simple / student / expert, `subject?`, `context?` | `explain` |

- `lib/plagia-ai/dispatcher.ts` has one case for all four. `studyRequestBody()` builds the `/api/study-tools` body: numbers are clamped into the route's ranges, unknown enum values fall back to defaults, and `fitTopic` shortens a prompt over 500 chars into `topic` and moves the full prompt into `text`. The result carries the request options as `result.options`.
- Cost confirmation uses `studyTokenCost` (per-tool minimum or `ceil(chars / 6)` of notes / context) in `lib/plagia-ai/config.ts`. `summarizeArgs`, `toolDisplayName` (`tools.ts`) and fallback follow-ups (`followups.ts`) have cases for all four.
- System prompt (`app/api/plagia-ai/route.ts`): a "Study" section, and an exception to the "ask for source text" rule, since a topic alone is enough for these tools.
- Chat UI: `components/plagia-ai/StudyResult.tsx` (`isStudyTool`, `studyResultMarkdown` reusing the quiz / outline / explanation Markdown helpers, `StudyOpenLink`). Study result cards start expanded and render with `AssistantMarkdown`.
- Opening in the full tool: "Study the N cards" saves the deck with `saveDeck` and opens `/flashcards?deck=<id>` (the page opens it on mount and strips the param). "Take the quiz" and "Edit in Essay Outliner" use `lib/study/open-from-chat.ts`: `stashFromChat` writes `localStorage` key `plagiacheck:study:from-chat`; the page reads it once with `takeFromChat` when its URL has `?from=chat` (validated, deleted on read, ignored after 10 minutes). `localStorage` is used because the tool opens in a new tab.

## AI study tools: files

| File | Role |
|------|------|
| `app/api/study-tools/route.ts` | Auth, validation, deduct, `generateJson`, refund, history. `maxDuration = 60`, internal deadline 52 s |
| `lib/study/config.ts` | Client-safe contract: `StudyTool`, `STUDY_LIMITS`, `STUDY_MIN_TOKENS`, `studyTokenCost()`, option enums and counts, request/result types |
| `lib/study/schemas.ts` | `StudyRequestSchema` (zod, discriminated on `tool`), per-tool JSON Schemas for the model and lenient zod validators for the reply |
| `lib/study/prompts.ts` | System prompts, prompt builders, `STUDY_TEMPERATURE` |
| `lib/study/use-study-runner.ts` | Client hook: session, sign-in prompt, POST, 401 redirects to `/signin?next=`, 402 shows a tokens error, success calls `decrementWords()` |
| `lib/study/use-persistent-state.ts` | `usePersistentState(key, init)`: sessionStorage by default, keys prefixed `plagiacheck:` (e.g. `plagiacheck:study:quiz:text`) |
| `lib/study/decks.ts` | Saved decks (localStorage `plagiacheck:study:decks`, newest 20), Anki/Quizlet TSV, CSV, plain text, print view |
| `lib/study/quiz.ts` | Answer checking (`isCorrect`, lenient `checkShortAnswer`), `quizToMarkdown` / `quizToText` (questions first, answer key after) |
| `lib/study/outline.ts` | Labels, `balanceWordBudgets`, `outlineToMarkdown` |
| `lib/study/explain.ts` | Level labels, `explanationToMarkdown` |
| `components/study/` | `StudyControls` (SourceText with import, RunButton with cost, StudyNotices, ToggleChip, RangeField), `FlashcardStudy`, `FlashcardEditor`, `QuizPlayer`, `OutlineDocument`, `ExplanationView`, `Markdown` |

## API: `POST /api/study-tools`

Body: `{ tool, text?, topic?, options }`. Response: `{ result, remainingTokens, tokensUsed }`.

| tool | Input rule | options (defaults) | result |
|------|-----------|--------------------|--------|
| `flashcards` | `text` (notes, at least 40 chars unless a topic is also given) or `topic` | `count` 5-40 (15), `style` `qa` \| `term` \| `cloze` (`qa`), `difficulty` easy/medium/hard (medium) | `{ title, cards: { front, back, hint? }[] }` |
| `quiz` | same as flashcards | `count` 3-25 (10), `types` subset of `mcq` / `truefalse` / `short` (mcq + truefalse), `difficulty` | `{ title, questions[] }`: `mcq` has `options` + `answer` index, `truefalse` boolean answer, `short` string answer; each has `explanation` and optional `sourceQuote` |
| `outline` | `topic` (the essay prompt) required; `text` = optional notes | `essayType` argumentative / expository / compare / persuasive / narrative / research (argumentative), `wordCount` 300-10,000 (1500), `level` high-school / undergraduate / postgraduate (undergraduate) | `{ title, thesis, sections: { heading, purpose, points, evidence, wordBudget }[], counterargument?, conclusion, researchQuestions }` |
| `explain` | `topic` (the concept) required; `text` = optional context | `level` simple / student / expert (student), `subject?` (120 chars) | `{ title, summary, explanation, analogy, example, keyTerms, misconceptions, checkQuestions }` (explanation and example are light Markdown) |

Limits: `text` 30,000 chars, `topic` 500 chars.

Errors: 401 sign in; 400 with the zod message ("Paste your notes or enter a topic.", "Enter your essay prompt or topic.", too long); 500 AI not configured; 503 balance check failed (nothing charged); 402 `INSUFFICIENT_TOKENS` with `required`; 502 AI failed or 504 past the 52 s deadline, both refunded (`refunded` flag in the body).

Validation is lenient per item and strict overall: a malformed card or question is dropped, duplicates removed, but if most items are unusable the zod check fails so `generateJson` retries once. Quiz `sourceQuote` is kept only if it really appears in the source text. Outline word budgets are rebalanced to sum to `wordCount`. Quiz runs with `thinking: "low"`; explain uses it only at `expert`.

Cost: `Math.max(STUDY_MIN_TOKENS[tool], calculateTextTokenCost(text))`. Only the notes/context text is charged; topic-only runs cost the minimum. `studyTokenCost()` in `lib/study/config.ts` mirrors it for the button label.

## AI study tools: UI

- All four accept handoff (`useHandoff`) and are `SEND_TARGETS`; inputs persist per tab via `usePersistentState`.
- **Flashcards:** study mode (flip with click or Space, K / L to sort into known / still learning, arrows to move, rounds of missed cards), card editor, recent decks saved in localStorage, Export menu: Anki (.txt, tab separated), Copy for Quizlet, CSV, print.
- **Quiz:** `QuizPlayer` with "check as I go" or "check at the end", retry missed questions, "Count it as correct" for short answers; export as .docx or .txt.
- **Essay outliner:** `OutlineDocument` with an Edit mode (title, thesis, sections, budgets, Rebalance), `ResultActions` with Markdown .docx. The prompt forbids inventing statistics, quotes or citations.
- **Concept explainer:** `ExplanationView` (summary, explanation, analogy, worked example, key terms, misconceptions, self-check with reveal), "Explain simpler" / "Go deeper" re-run at another level (charged again), `ResultActions` to copy or send to Flashcards or Quiz.

## Citation Generator (`/citation-generator`)

Free and anonymous. Formatting runs in the browser; only lookups hit the server.

| File | Role |
|------|------|
| `app/citation-generator/page.tsx` | Lookup box, form, bibliography; reads `?q=` (the plagiarism report's "Cite this source" uses it), so `layout.tsx` wraps in `<Suspense>` |
| `app/api/citation-lookup/route.ts` | `GET ?q=` or `POST { q }`; detects DOI / ISBN / URL; per-IP rate limit (20 per minute per server instance, 429 with `Retry-After`); 10-minute in-memory cache; `maxDuration = 20` |
| `lib/citations/lookup-server.ts` | Crossref for DOIs, Open Library for ISBNs, the page itself for URLs via `safeFetch` |
| `lib/citations/safe-fetch.ts` | SSRF-hardened fetcher (public addresses only, pinned DNS, redirects re-checked, size and time caps). Also wrapped by `lib/server/safe-fetch.ts` for other server code |
| `lib/citations/format.ts`, `styles/*.ts` | `STYLES` (APA 7, MLA 9, Chicago 17 notes-bibliography and author-date, Harvard Cite Them Right, IEEE), `formatReference`, `formatInText`, `formatBibliography`, `bibliographyText` / `bibliographyHtml`, `missingFields` |
| `lib/citations/schema.ts`, `types.ts`, `fields.ts` | Source types (website, book, journal, newspaper, video, report, thesis), field specs, zod `LookupResultSchema` / `sanitizeFields` (upstream data is never trusted) |
| `lib/citations/storage.ts` + `components/citations/use-citation-store.ts` | Named bibliographies ("projects") in localStorage key `plagiacheck.citations.v1`, each with its own style |
| `lib/citations/docx.ts` | `bibliographyDocx` (Word export with italics) |
| `components/citations/` | `CitationForm`, `AuthorsEditor`, `BibliographyList`, `ProjectMenu`, `RunsText`, `clipboard.ts` (`copyRich` copies HTML + text) |

Lookup response: `{ ok: true, source: "doi" | "isbn" | "url", result: { type, fields }, note? }` or `{ ok: false, error }`. Tests: `lib/citations/__tests__/citations.test.ts` (plain Node script; the run command is in its header comment).

## GPA & Grade Calculator (`/gpa-calculator`)

Free, `localOnly`, no API. Four tabs: GPA (per-semester courses, cumulative with prior GPA), Course grade (weighted or points), Final exam (score needed for a target), Target GPA.

- `components/gpa/logic.ts`: pure maths. Scales `us-letter` (A+ to F, optional A+ = 4.3), `us-percent`, `uk` (credit-weighted average and degree class), `percent`; P / NP / W are not counted; `requiredFinal`, `requiredGpa`, CSV helpers.
- `components/gpa/state.ts`: inputs persisted to localStorage key `plagiacheck.gpa.v1`.
- `components/gpa/*Tab.tsx`, `ui.tsx`: the tab UIs. Tests: `components/gpa/__tests__/logic.test.ts`.

## Gotchas

- Change a minimum cost or limit in `lib/study/config.ts` only; the route, the button label and the FAQ text that interpolates it all read from there (some FAQ answers hard-code "30" and "20", so check them too).
- Adding a study tool to history needs the `HISTORY_TOOL` map in the route, the `ToolHistoryTool` union and `TOOL_META` in `app/history/page.tsx`.
- Server code that fetches a user-supplied URL must use the safe fetchers, never a plain `fetch`.
