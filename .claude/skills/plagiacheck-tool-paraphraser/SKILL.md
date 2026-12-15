---
name: plagiacheck-tool-paraphraser
description: How the Paraphraser works. The /paraphraser page, POST /api/ai-tools with tool "paraphrase" (handler lib/writing/server/paraphrase.ts), the six modes (standard, fluency, formal, simple, creative, academic), length shorter / same / longer, keep-unchanged terms, paraphrasing only a selection with surrounding context, per-sentence alternatives (variants), and the Clean / Changes diff view. Use when the user asks about paraphrasing, rewording, rewrite modes, length control, selection rewrites, alternative phrasings, or wants to change the paraphraser page or prompt.
---

# Paraphraser

Rewrites text in one of six modes at a chosen length, for a whole document or just a selected passage, with per-sentence alternatives.

## Files

| File | Role |
|------|------|
| `app/paraphraser/page.tsx` | Page: mode/length controls, keep-terms, selection paraphrase, result with clickable sentences and alternatives |
| `app/api/ai-tools/route.ts` | Shared writing route (auth, 50,000-char cap, tokens, refunds, history); see `plagiacheck-tool-ai-detector` for its error codes |
| `lib/writing/server/paraphrase.ts` | Handler, mode/length rules, single and variants prompts |
| `lib/writing/terms.ts` | Keep-terms parsing, missing-term check, paragraph chunker |
| `lib/writing/types.ts` | `PARAPHRASE_MODES`, `PARAPHRASE_LENGTHS`, `ParaphraseResult` |
| `components/writing/SentenceSpans.tsx` | Clickable sentences in the result |

## API

```
POST /api/ai-tools
{ "text": "...", "tool": "paraphrase",
  "options": { "mode": "academic", "length": "shorter", "keep": ["GDP"],
               "contextBefore": "...", "contextAfter": "...", "variants": 1 } }
```

| Option | Values | Default |
|--------|--------|---------|
| `mode` | `standard`, `fluency`, `formal`, `simple`, `creative`, `academic` (temperature 0.5-0.9 by mode) | `standard` |
| `length` | `shorter` (about 70-85% of the words), `same` (within about 10%), `longer` (about 115-135%) | `same` |
| `keep` | Terms to copy exactly (up to 25) | none |
| `contextBefore` / `contextAfter` | Up to 500 chars each; shown to the model but not rewritten (used for selections and alternatives) | none |
| `variants` | 1-4. Above 1, and only when `text` is at most 2,000 chars, returns distinct alternatives (temperature 0.95) | 1 |

Response `{ result, remainingTokens, tokensUsed }`, `result = { paraphrasedText, alternatives?, mode, length, missingTerms }`. `paraphrasedText` is the legacy field PlagiaAI reads; with variants it is the first alternative. Cost: `ceil(text.length / 6)` of the `text` sent (a selection or one sentence costs only that). History metadata `{ mode, length, keepTerms, selection, variants }`.

Long text is chunked by paragraph (12,000 chars) and rewritten in parallel, four at a time; context is attached only to the first/last chunk.

## UI

- Selecting text in the input enables "Paraphrase selection": only the trimmed selection is sent (with 400 chars of context each side), the page splices the rewrite back into the full text, and the result opens in Changes view.
- Clicking a sentence in the result offers "Get alternatives": a quiet call with `variants: 3`, `length: "same"` and 300 chars of context; picking one replaces that sentence locally.
- Clean / Changes view (`DiffView`), words-changed percentage, missing keep-terms warning, `ResultActions` (excludes itself). Import file, draft persistence, handoff and Ctrl/Cmd+Enter as on the other writing tools.
- PlagiaAI's `paraphrase` tool sends only `text` and `mode`.

## Common edits

- New mode: add it to `PARAPHRASE_MODES`, `MODE_RULES` and `TEMPERATURE` in `paraphrase.ts`, `MODES` in the page, and the enum in `lib/plagia-ai/tools.ts` if chat should offer it.
- Length bands live in `LENGTH_RULES`; the page's `LENGTHS` hints repeat them.
