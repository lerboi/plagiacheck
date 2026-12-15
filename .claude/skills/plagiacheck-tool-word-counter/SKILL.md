---
name: plagiacheck-tool-word-counter
description: How the Word Counter works. The free, browser-only /word-counter page (no API route, no tokens, no sign-in) and its Unicode-aware statistics engine in lib/voice/text-stats.ts (words, characters, sentences, paragraphs, unique words, reading and speaking time, pages, Flesch readability for English, longest sentence, keyword density and repeated phrases), selection counts, word or character goals, case conversion (lib/voice/text-case.ts) with undo, and the text saved in localStorage. Use when the user asks about word or character counting, reading time, page estimates, readability scores, keyword density, the free tool, or wants to change /word-counter.
---

# Word Counter

Free and fully in the browser (`isFree`, `localOnly`). Nothing is sent to the server.

## Files

| File | Role |
|------|------|
| `app/word-counter/page.tsx` | Page: textarea with toolbar (import, case buttons, undo, clear), headline stats, goal, detail rows, readability, keyword density and phrases |
| `lib/voice/text-stats.ts` | Pure stats engine (also used by the voice tools and their routes for `countWords`) |
| `lib/voice/text-case.ts` | `changeCase(text, "upper" | "lower" | "sentence" | "title")` |

## Counting rules (`lib/voice/text-stats.ts`)

- Words and sentences use `Intl.Segmenter` where available, with `\p{L}` fallbacks, so accented, Cyrillic, Arabic, CJK and Thai text count correctly. A word is a run of letters or digits; contractions and hyphenated words count once; punctuation alone never counts.
- `analyzeText(text)` returns `TextStats`: words, characters (with and without spaces), sentences, paragraphs, unique words, average word length, average sentence length, long sentences (over 25 words), longest sentence span, reading time (238 wpm), speaking time (140 wpm), pages (500 words single spaced, 250 double spaced, 250 handwritten), and `readability` (Flesch reading ease and grade level), which is `null` for short text or text that is not mostly Latin script (the formulas are English-only).
- `keywordStats(text, { includeStopWords, limit })` (density per word, stop words excluded unless toggled) and `phraseStats(text, 2 | 3, ...)` (repeated two- and three-word phrases).

## Page behaviour

- Text is restored from and saved to `localStorage` key `plagiacheck:word-counter:text` (debounced, up to 500,000 chars); the goal in `plagiacheck:word-counter:goal`.
- Stats update immediately for normal text; above 20,000 chars they wait for a 300 ms pause (`useDeferredValue`).
- Selecting text shows word and character counts for the selection. The longest sentence is shown with a button that selects it in the textarea.
- Goal: words or characters, with progress and how many are left or over.
- Case buttons (upper, lower, sentence, title) are undoable once; clear is undoable too. Sentence case keeps acronyms and fixes a lone "i".
- `ResultActions` sends the text to other tools (excluding itself); accepts handoff; `ImportTextButton` loads Word, PDF or text files.

## Common edits

- Change speeds or page sizes: the constants at the top of `lib/voice/text-stats.ts` (`READING_WPM`, `SPEAKING_WPM`, `WORDS_PER_PAGE_*`, `LONG_SENTENCE_WORDS`). The FAQ reads them, so the copy stays in sync.
- New stat: add it to `TextStats` / `analyzeText` and render a `Row` or `Stat` on the page.
